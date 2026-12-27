/**
 * El historial que vivía en Importa, traducido al de compras.gesi.cl. Se trae
 * lo que sirve para decidir con fecha: cuánto costó un flete en septiembre,
 * qué precio dio un proveedor, qué se ofreció a un cliente. Cada fila guarda
 * de dónde vino («Simulación 12», «Tarifa Ningbo–San Antonio») para citarla.
 *
 * Los clientes se traen a la tabla de clientes, solo los que no existan ya
 * (por RUT o por nombre): el mismo cliente no puede quedar dos veces.
 *
 * Funciones puras: el guion scripts/migrar-importa.ts lee la base de Importa
 * y escribe lo que estas funciones arman.
 */

export interface FilaHistorico {
  origen: 'IMPORTA'
  referencia: string
  tipo: 'COSTEO' | 'FLETE' | 'PRECIO_PROVEEDOR' | 'OFERTA'
  fecha: Date
  titulo: string
  descripcion: string | null
  monto: number | null
  moneda: string | null
  detalle: string | null
}

/**
 * Prisma guarda las fechas en SQLite como milisegundos o como texto según la
 * versión: se aceptan las dos. Un texto sin zona es UTC, que es como lo escribe.
 */
export function fechaSqlite(v: unknown): Date | null {
  if (v == null || v === '') return null
  if (typeof v === 'number') return new Date(v)
  const s = String(v).trim()
  if (/^\d{10,}$/.test(s)) return new Date(Number(s))
  const iso = s.includes('T') ? s : s.replace(' ', 'T')
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`)
  return Number.isNaN(d.getTime()) ? null : d
}

/** Un costo es flete si está en esa etapa o si su descripción lo dice. */
export const esFlete = (etapa: string | null, descripcion: string | null) => etapa === 'FLETE' || /\b(flete|freight|ocean|maritimo|marítimo)\b/i.test(descripcion ?? '')

const json = (x: Record<string, unknown>) => {
  const limpio = Object.fromEntries(Object.entries(x).filter(([, v]) => v != null && v !== ''))
  return Object.keys(limpio).length ? JSON.stringify(limpio) : null
}

export interface SimulacionImporta {
  id: string
  numero: number | null
  nombre: string
  fecha: unknown
  contenedor: string | null
  cantidadContenedores: number | null
  proveedor: string | null
  ruta: string | null
  estado: string | null
}

export interface CostoImporta {
  id: string
  simulacionId: string
  etapa: string
  descripcion: string
  base: string | null
  monto: number
  moneda: string
}

const tituloSimulacion = (s: SimulacionImporta) => `${s.numero ? `Simulación ${s.numero}` : 'Simulación'} · ${s.nombre}`

/** Cada simulación es un costeo histórico; sus fletes van además como fletes, con la fecha de la simulación. */
export function desdeSimulaciones(sims: SimulacionImporta[], costos: CostoImporta[]): FilaHistorico[] {
  const filas: FilaHistorico[] = []
  for (const s of sims) {
    const fecha = fechaSqlite(s.fecha)
    if (!fecha) continue
    const propios = costos.filter((c) => c.simulacionId === s.id)
    filas.push({
      origen: 'IMPORTA',
      referencia: `Simulacion:${s.id}`,
      tipo: 'COSTEO',
      fecha,
      titulo: tituloSimulacion(s),
      descripcion: s.estado,
      monto: null,
      moneda: null,
      detalle: json({ proveedor: s.proveedor, ruta: s.ruta, contenedor: s.contenedor, contenedores: s.cantidadContenedores, costos: propios.map((c) => `${c.descripcion}: ${c.monto} ${c.moneda}`) })
    })
    for (const c of propios.filter((x) => esFlete(x.etapa, x.descripcion))) {
      filas.push({
        origen: 'IMPORTA',
        referencia: `SimulacionCosto:${c.id}`,
        tipo: 'FLETE',
        fecha,
        titulo: tituloSimulacion(s),
        descripcion: c.descripcion,
        monto: c.monto,
        moneda: c.moneda,
        detalle: json({ fuente: 'Cotizado en un costeo de Importa', ruta: s.ruta, contenedor: s.contenedor, contenedores: s.cantidadContenedores, base: c.base })
      })
    }
  }
  return filas
}

export interface TarifaImporta {
  id: string
  rutaId: string
  ruta: string
  origen: string
  destino: string
  modalidad: string
  contenedor: string | null
  actualizadaEn: unknown
  etapa: string
  descripcion: string
  monto: number
  moneda: string
}

/** Las tarifas de flete por ruta: valen desde la última vez que se actualizó la ruta. */
export function desdeTarifas(lineas: TarifaImporta[]): FilaHistorico[] {
  return lineas.flatMap((l) => {
    const fecha = fechaSqlite(l.actualizadaEn)
    if (!fecha || !esFlete(l.etapa, l.descripcion)) return []
    return [
      {
        origen: 'IMPORTA' as const,
        referencia: `TarifaLinea:${l.id}`,
        tipo: 'FLETE' as const,
        fecha,
        titulo: `Tarifa ${l.ruta} (${l.origen}–${l.destino})`,
        descripcion: l.descripcion,
        monto: l.monto,
        moneda: l.moneda,
        detalle: json({ fuente: 'Tarifa por ruta de Importa', modalidad: l.modalidad, contenedor: l.contenedor })
      }
    ]
  })
}

export interface GastoImporta {
  id: string
  operacion: string
  etapa: string
  descripcion: string
  monto: number
  moneda: string
  fecha: unknown
  factura: string | null
}

/** Los fletes pagados en una operación: el costo real, no el cotizado. */
export function desdeGastos(gastos: GastoImporta[]): FilaHistorico[] {
  return gastos.flatMap((g) => {
    const fecha = fechaSqlite(g.fecha)
    if (!fecha || !esFlete(g.etapa, g.descripcion)) return []
    return [
      {
        origen: 'IMPORTA' as const,
        referencia: `OperacionGasto:${g.id}`,
        tipo: 'FLETE' as const,
        fecha,
        titulo: `Operación ${g.operacion}`,
        descripcion: g.descripcion,
        monto: g.monto,
        moneda: g.moneda,
        detalle: json({ fuente: 'Pagado en una operación de Importa', factura: g.factura })
      }
    ]
  })
}

export interface PrecioImporta {
  id: string
  producto: string
  proveedor: string
  precioUnitario: number
  moneda: string
  unidad: string | null
  incoterm: string
  lugar: string | null
  fecha: unknown
  validaHasta: unknown
}

export function desdePrecios(precios: PrecioImporta[]): FilaHistorico[] {
  return precios.flatMap((p) => {
    const fecha = fechaSqlite(p.fecha)
    if (!fecha) return []
    return [
      {
        origen: 'IMPORTA' as const,
        referencia: `Cotizacion:${p.id}`,
        tipo: 'PRECIO_PROVEEDOR' as const,
        fecha,
        titulo: `${p.proveedor} · ${p.producto}`,
        descripcion: `${p.incoterm}${p.lugar ? ` ${p.lugar}` : ''}${p.unidad ? `, por ${p.unidad}` : ''}`,
        monto: p.precioUnitario,
        moneda: p.moneda,
        detalle: json({ validaHasta: fechaSqlite(p.validaHasta)?.toISOString().slice(0, 10) })
      }
    ]
  })
}

export interface OfertaImporta {
  id: string
  numero: number | null
  cliente: string
  fecha: unknown
  estado: string
  moneda: string
  total: number | null
}

export function desdeOfertas(ofertas: OfertaImporta[]): FilaHistorico[] {
  return ofertas.flatMap((o) => {
    const fecha = fechaSqlite(o.fecha)
    if (!fecha) return []
    return [
      {
        origen: 'IMPORTA' as const,
        referencia: `Oferta:${o.id}`,
        tipo: 'OFERTA' as const,
        fecha,
        titulo: `${o.numero ? `Oferta ${o.numero} de Importa` : 'Oferta de Importa'} · ${o.cliente}`,
        descripcion: o.estado,
        monto: o.total,
        moneda: o.moneda,
        detalle: null
      }
    ]
  })
}

export interface ClienteImporta {
  nombre: string
  rut: string | null
  contacto: string | null
  email: string | null
  telefono: string | null
  notas: string | null
  etapa: string | null
  proximaAccion: string | null
  proximaFecha: unknown
}

const normal = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')
const rutNormal = (s: string | null) => (s ? s.replace(/[^0-9kK]/g, '').toUpperCase() : '')

/** Los clientes de Importa que no están todavía, por RUT o por nombre. */
export function clientesNuevos(importa: ClienteImporta[], existentes: { nombre: string; rut: string | null }[], etapas: readonly string[]) {
  const nombres = new Set(existentes.map((e) => normal(e.nombre)))
  const ruts = new Set(existentes.map((e) => rutNormal(e.rut)).filter(Boolean))
  const vistos = new Set<string>()
  return importa.flatMap((c) => {
    const n = normal(c.nombre)
    const r = rutNormal(c.rut)
    if (!n || nombres.has(n) || (r && ruts.has(r)) || vistos.has(n)) return []
    vistos.add(n)
    return [
      {
        nombre: c.nombre.trim(),
        rut: c.rut?.trim() || null,
        contacto: c.contacto,
        email: c.email,
        telefono: c.telefono,
        notas: [c.notas, 'Traído de Importa.'].filter(Boolean).join('\n'),
        etapa: c.etapa && etapas.includes(c.etapa) ? c.etapa : 'IDENTIFICADO',
        proximaAccion: c.proximaAccion,
        proximaFecha: fechaSqlite(c.proximaFecha)
      }
    ]
  })
}
