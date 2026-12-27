import 'server-only'

import { db } from './db'
import { codigo, leerCodigo } from './codigos'
import { comprasCompletas, empresa } from './compras-db'
import { ETIQUETA_ETAPA as ETAPA_COMPRA, type EtapaCompra } from './compra'
import { INCLUDE_COSTEO, INCLUDE_PRECIO_OFERTA, costoDeOferta, landedDeCosteo } from './costeo-db'
import { precioOferta, venceOferta, faltaParaPrecio } from './ofertas'
import { etapaEfectiva, ETIQUETA_ETAPA as ETAPA_CLIENTE, ETAPAS_CLIENTE } from './embudo'
import { faltantesProducto } from './maestro-productos'
import { puntajeCertificados } from './proveedores'
import { totalesOrden, type Idioma } from './documentos'
import { pagosAlEmitir } from './pagos'
import { esFlete } from './historial-importa'
import { dolarDeHoy } from './tipo-cambio-db'
import { origenDolar } from './tipo-cambio'
import { crearOfertaBorrador, rfqDeInvitacion } from './ofertas-db'
import { REPORTES } from './reportes-db'
import { fuente, rangoDeMes, margenDePrecio, netoDeMonto, avisoMargen, validarPropuesta, TIPOS_PROPUESTA, type DatosPropuesta, type TipoPropuesta } from './agente-reglas'
import type { DefAtributo } from './clases'

/**
 * Las herramientas del agente, como funciones normales que devuelven JSON.
 * Cada dato lleva su fuente (código GESI y fecha) para que la respuesta la
 * cite; cuando algo no existe, la herramienta lo dice en vez de devolver
 * vacío, para que el modelo no lo rellene.
 */

const contiene = (a: string | null | undefined, b: string | null | undefined) =>
  !b || (a ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes(b.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase())
const dia = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null)
const nada = (que: string) => JSON.stringify({ resultado: [], nota: `No hay ${que}.`, paraElAgente: 'Dilo así; no lo inventes.' })

// ───────────────────────── M1 · Productos ─────────────────────────

export async function buscarProductos(texto?: string) {
  const ps = await db.producto.findMany({ orderBy: { nombre: 'asc' }, include: { familia: true, clase: { include: { atributos: true } } } })
  const filtrados = ps.filter((p) => contiene(`${p.codigo} ${p.nombre} ${p.especificacion} ${p.familia?.nombre}`, texto))
  if (!filtrados.length) return nada(`productos que calcen con «${texto}»`)
  return JSON.stringify(
    filtrados.slice(0, 40).map((p) => ({
      id: p.id,
      codigo: p.codigo,
      nombre: p.nombre,
      especificacion: p.especificacion,
      unidad: p.unidad,
      familia: p.familia?.nombre ?? null,
      clase: p.clase?.nombre ?? null,
      codigoHS: p.codigoHS,
      faltantes: faltantesProducto({
        id: p.id,
        codigo: p.codigo,
        nombre: p.nombre,
        familia: p.familia?.nombre ?? null,
        clase: p.clase?.nombre ?? null,
        codigoHS: p.codigoHS,
        unidad: p.unidad,
        certificacionLocal: p.certificacionLocal,
        atributos: p.atributos ? JSON.parse(p.atributos) : {},
        defs: (p.clase?.atributos ?? []).map((a): DefAtributo => ({ clave: a.clave, nombre: a.nombre, tipo: a.tipo, unidad: a.unidad, opciones: a.opciones, soloSi: a.soloSi, obligatorio: a.obligatorio }))
      }),
      fuente: `Maestro de productos${p.codigo ? `, ${p.codigo}` : ''}`
    }))
  )
}

// ───────────────────────── M2 · Proveedores ─────────────────────────

export async function buscarProveedores(texto?: string) {
  const ps = await db.proveedor.findMany({ orderBy: { nombre: 'asc' }, include: { familias: { include: { familia: true } }, certificados: true } })
  const filtrados = ps.filter((p) => contiene(`${p.nombre} ${p.pais} ${p.familias.map((f) => f.familia.nombre).join(' ')}`, texto))
  if (!filtrados.length) return nada(`proveedores que calcen con «${texto}»`)
  const hoy = new Date()
  return JSON.stringify(
    filtrados.map((p) => ({
      id: p.id,
      nombre: p.nombre,
      pais: p.pais,
      familias: p.familias.map((f) => f.familia.nombre),
      aceptaCartaCredito: p.aceptaCartaCredito,
      certificados: p.certificados.map((c) => ({ nombre: c.nombre, tipo: c.tipo, vigenteHasta: dia(c.vigenteHasta), vencido: c.vigenteHasta ? c.vigenteHasta < hoy : null })),
      puntajeCertificados: puntajeCertificados(p.certificados, hoy),
      fuente: `Ficha del proveedor ${p.nombre}`
    }))
  )
}

// ───────────────────────── M3 · Compras ─────────────────────────

export async function verCompras(cod?: string) {
  const cs = await comprasCompletas()
  const buscado = cod ? leerCodigo(cod) : null
  const lista = buscado?.tipo === 'compra' ? cs.filter((c) => c.numero === buscado.numero) : cod ? cs.filter((c) => contiene(c.titulo, cod)) : cs
  if (!lista.length) return nada(cod ? `una compra ${cod}` : 'compras')
  return JSON.stringify(
    lista.map((c) => ({
      codigo: codigo('compra', c.numero),
      titulo: c.titulo,
      etapa: ETAPA_COMPRA[c.etapaVale as EtapaCompra] ?? c.etapaVale,
      origenEtapa: c.origenEtapa,
      incoterm: `${c.incoterm} ${c.lugar ?? ''}`.trim(),
      destino: c.destino,
      plazoRespuesta: dia(c.plazoRespuesta),
      lineas: c.lineas.map((l) => `${l.cantidad} ${l.unidad} ${l.descripcion}`),
      rfq: c.invitaciones.map((i) => ({
        invitacionId: i.id,
        proveedor: i.proveedor.nombre,
        estado: i.estado,
        enviada: dia(i.enviadaEl),
        cotizacion: i.cotizacion
          ? {
              id: i.cotizacion.id,
              estado: i.cotizacion.estado,
              motivo: i.cotizacion.motivoEstado,
              total: i.total,
              moneda: i.cotizacion.moneda,
              incoterm: i.cotizacion.incoterm,
              recibida: dia(i.cotizacion.recibidaEl),
              filtros: i.evaluacion.eliminado ? `Eliminado: ${i.evaluacion.motivos.join(', ')}` : i.evaluacion.pendientes.length ? `Pendiente: ${i.evaluacion.pendientes.join(', ')}` : 'Pasa'
            }
          : null
      })),
      ordenes: c.ordenes.map((o) => ({
        codigo: codigo('orden', o.numero),
        fecha: dia(o.fecha),
        anulada: !!o.anuladaEl,
        proveedor: o.cotizacion.invitacion.proveedor.nombre,
        total: totalesOrden(o.lineas, o.descuentoPct).total,
        moneda: o.moneda,
        etd: dia(o.etd),
        pagos: o.pagos.map((p) => ({ tipo: p.tipo, monto: p.monto, vence: dia(p.vencimiento), pagado: dia(p.fecha) }))
      })),
      enlace: `/compras/${c.id}`,
      fuente: fuente(codigo('compra', c.numero), c.actualizadoEn)
    }))
  )
}

// ───────────────────────── M5 · Costeos y fletes ─────────────────────────

export async function buscarCosteos(texto?: string) {
  const buscado = texto ? leerCodigo(texto) : null
  const cs = await db.costeo.findMany({ orderBy: { fecha: 'desc' }, include: { ...INCLUDE_COSTEO, cotizacion: { include: { invitacion: { include: { proveedor: true } } } } } })
  const lista = buscado?.tipo === 'costeo' ? cs.filter((c) => c.numero === buscado.numero) : cs.filter((c) => contiene(`${c.nombre} ${c.cotizacion?.invitacion.proveedor.nombre}`, texto))
  if (!lista.length) return nada(texto ? `costeos que calcen con «${texto}»` : 'costeos')
  return JSON.stringify(
    lista.slice(0, 15).map((c) => {
      const l = landedDeCosteo(c)
      return {
        id: c.id,
        codigo: codigo('costeo', c.numero),
        nombre: c.nombre,
        fecha: dia(c.fecha),
        proveedor: c.cotizacion?.invitacion.proveedor.nombre ?? null,
        dolar: c.tipoCambio,
        origenDolar: c.tipoCambio && c.tipoCambioFecha && c.tipoCambioFuente ? origenDolar({ fecha: c.tipoCambioFecha, fuente: c.tipoCambioFuente }) : 'sin origen registrado',
        contenedores: c.contenedores,
        landedUsd: l?.usd ?? null,
        landedClp: l ? Math.round(l.clp) : null,
        landedNota: l ? 'Costo puesto en destino sin IVA (el IVA de importación se recupera)' : 'Al costeo le falta algo para calcular el landed',
        items: c.items.map((i) => `${i.cantidad} ${i.unidad ?? ''} ${i.nombre} a ${i.precioUnitario} ${i.moneda} ${i.incoterm}`),
        costos: c.costos.map((x) => `${x.descripcion}: ${x.monto} ${x.base === 'MONTO' ? x.moneda : `% sobre ${x.base}`}${x.porContenedor ? ' por contenedor' : ''}`),
        fuente: fuente(codigo('costeo', c.numero), c.fecha)
      }
    })
  )
}

export async function buscarFletes(periodo?: string, texto?: string) {
  const hoy = new Date()
  const rango = periodo ? rangoDeMes(periodo, hoy) : null
  const [costos, historicos] = await Promise.all([
    db.costeoCosto.findMany({ include: { costeo: true } }),
    db.historico.findMany({ where: { tipo: 'FLETE' }, orderBy: { fecha: 'desc' } })
  ])
  const todos = [
    ...costos
      .filter((c) => esFlete(c.etapa, c.descripcion))
      .map((c) => ({
        fecha: c.costeo.fecha,
        descripcion: c.descripcion,
        monto: c.monto,
        moneda: c.moneda,
        porContenedor: c.porContenedor,
        origen: 'Cotizado en un costeo de la app',
        fuente: fuente(codigo('costeo', c.costeo.numero), c.costeo.fecha, c.costeo.nombre)
      })),
    ...historicos.map((h) => {
      const det = h.detalle ? (JSON.parse(h.detalle) as Record<string, unknown>) : {}
      return {
        fecha: h.fecha,
        descripcion: h.descripcion ?? h.titulo,
        monto: h.monto,
        moneda: h.moneda,
        porContenedor: null,
        origen: String(det.fuente ?? 'Historial de Importa'),
        fuente: fuente(`Importa: ${h.titulo}`, h.fecha, [det.ruta, det.contenedor].filter(Boolean).join(', ') || null)
      }
    })
  ].filter((f) => contiene(`${f.descripcion} ${f.fuente}`, texto))
  const enRango = rango ? todos.filter((f) => f.fecha >= rango.desde && f.fecha < rango.hasta) : todos
  const salida = (xs: typeof todos) => xs.sort((a, b) => b.fecha.getTime() - a.fecha.getTime()).map((f) => ({ ...f, fecha: dia(f.fecha) }))
  if (enRango.length) return JSON.stringify({ periodo: rango?.etiqueta ?? 'todos', fletes: salida(enRango) })
  // No hay en ese mes: se dice, y se ofrecen los más cercanos para no dejar a Nico sin nada.
  const cercanos = rango ? [...todos].sort((a, b) => Math.abs(a.fecha.getTime() - rango.desde.getTime()) - Math.abs(b.fecha.getTime() - rango.desde.getTime())).slice(0, 3) : []
  return JSON.stringify({
    periodo: rango?.etiqueta ?? 'todos',
    fletes: [],
    nota: `No hay fletes ${rango ? `cotizados en ${rango.etiqueta}` : 'registrados'}, ni en costeos de la app ni en el historial de Importa.`,
    paraElAgente: 'Dilo así; puedes mostrar los más cercanos, con su fecha, aclarando que no son del periodo pedido.',
    masCercanos: salida(cercanos)
  })
}

// ───────────────────────── M6 · Clientes ─────────────────────────

export async function buscarClientes(texto?: string) {
  const cs = await db.cliente.findMany({ orderBy: { nombre: 'asc' }, include: { ofertas: { orderBy: { fecha: 'desc' } }, canal: true } })
  const lista = cs.filter((c) => contiene(`${c.nombre} ${c.rut} ${c.contacto}`, texto))
  if (!lista.length) return nada(`clientes que calcen con «${texto}». Si hay que crearlo, se crea en Clientes`)
  return JSON.stringify(
    lista.slice(0, 25).map((c) => {
      const e = etapaEfectiva(c.etapa, c.ofertas)
      return {
        id: c.id,
        nombre: c.nombre,
        rut: c.rut,
        canal: c.canal?.nombre ?? null,
        etapa: ETAPA_CLIENTE[e.etapa],
        origenEtapa: e.origen,
        proximaAccion: c.proximaAccion,
        proximaFecha: dia(c.proximaFecha),
        ofertas: c.ofertas.map((o) => ({ codigo: codigo('oferta', o.numero), estado: o.estado, fecha: dia(o.fecha) })),
        enlace: `/clientes/${c.id}`,
        fuente: `Ficha del cliente ${c.nombre}, actualizada ${dia(c.actualizadoEn)}`
      }
    })
  )
}

// ───────────────────────── M7 · Ofertas y listas ─────────────────────────

export async function verOfertas(texto?: string) {
  const buscado = texto ? leerCodigo(texto) : null
  const os = await db.oferta.findMany({ orderBy: { numero: 'desc' }, include: { ...INCLUDE_PRECIO_OFERTA, cliente: true } })
  const lista = buscado?.tipo === 'oferta' ? os.filter((o) => o.numero === buscado.numero) : os.filter((o) => contiene(`${o.titulo} ${o.cliente.nombre}`, texto))
  const listas = await db.listaVenta.findMany({ include: { listaPrecios: { include: { proveedor: true } } } })
  if (!lista.length && !listas.length) return nada(texto ? `ofertas que calcen con «${texto}»` : 'ofertas ni listas de venta')
  return JSON.stringify({
    ofertas: lista.slice(0, 20).map((o) => {
      const c = costoDeOferta(o)
      const p = precioOferta(c)
      return {
        id: o.id,
        codigo: codigo('oferta', o.numero),
        cliente: o.cliente.nombre,
        titulo: o.titulo,
        estado: o.estado,
        fecha: dia(o.fecha),
        vence: dia(venceOferta(o.fecha, o.validezDias)),
        costeo: o.costeo ? codigo('costeo', o.costeo.numero) : null,
        margenPct: o.margenPct,
        neto: p?.neto ?? null,
        totalConIva: p?.total ?? null,
        falta: faltaParaPrecio(c),
        enlace: `/ofertas/${o.id}`,
        fuente: fuente(codigo('oferta', o.numero), o.fecha)
      }
    }),
    listasDeVenta: listas.map((l) => ({ id: l.id, titulo: l.titulo, proveedor: l.listaPrecios.proveedor.nombre, actualizada: dia(l.actualizadoEn), margenMinimoPct: l.margenMinimoPct, enlace: `/precios/venta/${l.id}` }))
  })
}

// ───────────────────────── M9 y todos: reportes ─────────────────────────

export const SLUGS_REPORTES = REPORTES.map((r) => r.slug) as [string, ...string[]]

export async function verReporte(slug: string) {
  const def = REPORTES.find((r) => r.slug === slug)
  if (!def) return `No existe el reporte ${slug}. Hay: ${SLUGS_REPORTES.join(', ')}`
  const r = await def.armar(new Date())
  return JSON.stringify({
    titulo: r.titulo,
    titular: r.titular,
    origen: r.origen,
    interno: !!def.interno,
    filas: r.filas.slice(0, 40).map((f) => ({ ...(f.seccion ? { seccion: f.seccion } : {}), ...Object.fromEntries(r.columnas.map((c) => [c.titulo, f.celdas[c.clave]?.sub ? `${f.celdas[c.clave].texto} (${f.celdas[c.clave].sub})` : f.celdas[c.clave]?.texto])) })),
    notas: r.notas,
    enlace: `/reportes/${slug}`
  })
}

export async function dolar() {
  const d = await dolarDeHoy()
  if (!d) return 'No hay dólar guardado. Se trae en Ajustes.'
  return JSON.stringify({ valor: d.valor, fecha: dia(d.fecha), fuente: origenDolar(d), diasAtras: d.diasAtras })
}

// ───────────────────────── Calcular ─────────────────────────

async function costeoPorCodigo(cod: string) {
  const k = leerCodigo(cod)
  if (k?.tipo !== 'costeo') return null
  return db.costeo.findFirst({ where: { numero: k.numero }, include: INCLUDE_COSTEO })
}

/** El precio desde un margen, o el margen desde un monto, sobre el landed de un costeo y su dólar congelado. */
export async function calcularPrecio(d: { costeo: string; margenPct?: number | null; monto?: number | null; conIva?: boolean | null }) {
  const c = await costeoPorCodigo(d.costeo)
  if (!c) return `No existe el costeo ${d.costeo}. Búscalo con buscar_costeos.`
  const l = landedDeCosteo(c)
  if (!l || !c.tipoCambio) return `Al costeo ${d.costeo} le falta algo para calcular el landed o el dólar: complétalo en la pantalla del costeo.`
  const minimo = (await empresa()).margenMinimoPct
  const costoClp = Math.round(l.usd * c.tipoCambio)
  let margenPct = d.margenPct ?? null
  if (d.monto != null) {
    if (d.conIva == null) return 'Falta saber si el monto es con o sin IVA: pregúntalo.'
    margenPct = margenDePrecio(costoClp, netoDeMonto(d.monto, d.conIva))
  }
  if (margenPct == null) return 'Falta el margen o el monto.'
  const p = margenPct < 100 && margenPct >= 0 ? precioOferta({ landedUsd: l.usd, tipoCambio: c.tipoCambio, margenPct }) : null
  return JSON.stringify({
    costeo: codigo('costeo', c.numero),
    landedUsd: l.usd,
    dolar: c.tipoCambio,
    origenDolar: c.tipoCambioFecha && c.tipoCambioFuente ? origenDolar({ fecha: c.tipoCambioFecha, fuente: c.tipoCambioFuente }) : 'sin origen',
    costoClp,
    margenPct,
    neto: d.monto != null ? netoDeMonto(d.monto, !!d.conIva) : (p?.neto ?? null),
    totalConIva: d.monto != null ? (d.conIva ? d.monto : Math.round(d.monto * 1.19)) : (p?.total ?? null),
    margenMinimoPct: minimo,
    aviso: avisoMargen(margenPct, minimo),
    fuente: fuente(codigo('costeo', c.numero), c.fecha)
  })
}

export async function vistaPreviaOc(d: { compra: string; proveedor: string; formaPago: 'TT' | 'CARTA_CREDITO'; anticipoPct?: number | null; etd?: string | null }) {
  const cs = await comprasCompletas()
  const k = leerCodigo(d.compra)
  const c = cs.find((x) => k?.tipo === 'compra' && x.numero === k.numero)
  if (!c) return `No existe la compra ${d.compra}.`
  const i = c.invitaciones.find((x) => contiene(x.proveedor.nombre, d.proveedor) && x.cotizacion)
  if (!i) return `${d.proveedor} no tiene cotización en ${d.compra}.`
  const lineas = c.lineas.map((l) => ({ cantidad: l.cantidad, precioUnitario: i.cotizacion!.lineas.find((x) => x.compraLineaId === l.id)?.precioUnitario ?? null, descripcion: l.descripcion }))
  const sinPrecio = lineas.filter((l) => l.precioUnitario == null).map((l) => l.descripcion)
  if (sinPrecio.length) return `Falta el precio de: ${sinPrecio.join(', ')}. Sin eso no hay OC.`
  const total = totalesOrden(lineas as { cantidad: number; precioUnitario: number }[], null).total
  const e = await empresa()
  const etd = d.etd ? new Date(`${d.etd}T12:00:00`) : null
  return JSON.stringify({
    nota: 'Vista previa: la OC no se emitió. Se emite desde la pantalla de la compra.',
    proveedor: i.proveedor.nombre,
    moneda: i.cotizacion!.moneda,
    incoterm: i.cotizacion!.incoterm,
    total,
    pagos: pagosAlEmitir({ fecha: new Date(), etd, formaPago: d.formaPago, anticipoPct: d.anticipoPct ?? null, total, anticipoPorDefecto: e.anticipoPct }).map((p) => ({ ...p, vencimiento: dia(p.vencimiento) })),
    enlace: `/compras/${c.id}/orden/${i.cotizacion!.id}`,
    fuente: fuente(codigo('compra', c.numero), i.cotizacion!.recibidaEl, `cotización de ${i.proveedor.nombre}`)
  })
}

// ───────────────────────── Borradores ─────────────────────────

export async function borradorOferta(d: { cliente: string; costeo: string; titulo?: string | null; margenPct?: number | null; monto?: number | null; conIva?: boolean | null }): Promise<string> {
  const cs = await db.cliente.findMany()
  const cliente = cs.find((c) => c.id === d.cliente) ?? cs.find((c) => contiene(c.nombre, d.cliente))
  if (!cliente) return `No existe el cliente «${d.cliente}». Se crea en Clientes; no lo inventes.`
  const c = await costeoPorCodigo(d.costeo)
  if (!c) return `No existe el costeo ${d.costeo}.`
  const calc = await calcularPrecio({ costeo: d.costeo, margenPct: d.margenPct, monto: d.monto, conIva: d.conIva })
  if (!calc.startsWith('{')) return calc
  const p = JSON.parse(calc) as { margenPct: number; aviso: string | null; neto: number; totalConIva: number }
  if (p.margenPct < 0 || p.margenPct >= 100) return `Con ese monto el margen sería ${p.margenPct}%: no se arma la oferta. ${p.aviso ?? ''}`
  const r = await crearOfertaBorrador({ clienteId: cliente.id, costeoId: c.id, titulo: d.titulo, margenPct: p.margenPct })
  if (!r.ok) return r.error
  return JSON.stringify({
    hecho: `Borrador ${codigo('oferta', r.oferta.numero)} creado para ${cliente.nombre}. No se envió: enviarla pide la aprobación de Nico.`,
    codigo: codigo('oferta', r.oferta.numero),
    enlace: `/ofertas/${r.oferta.id}`,
    margenPct: p.margenPct,
    neto: p.neto,
    totalConIva: p.totalConIva,
    aviso: p.aviso,
    fuente: fuente(codigo('costeo', c.numero), c.fecha, 'landed y dólar del costeo')
  })
}

export async function borradorRfq(d: { compra: string; proveedor: string; idioma?: Idioma }) {
  const k = leerCodigo(d.compra)
  if (k?.tipo !== 'compra') return `«${d.compra}» no es un código de compra (GESI-CP…).`
  const invs = await db.invitacion.findMany({ where: { compra: { numero: k.numero } }, include: { proveedor: true } })
  const i = invs.find((x) => contiene(x.proveedor.nombre, d.proveedor))
  if (!i) return `${d.proveedor} no está invitado a ${d.compra}. Se invita desde la pantalla de la compra (no se envía nada solo).`
  const r = await rfqDeInvitacion(i.id, d.idioma ?? 'en')
  if (!r) return 'No se encontró la invitación.'
  return JSON.stringify({ nota: 'Borrador: no se envió. Nico lo envía desde la pantalla de la RFQ.', asunto: r.asunto, cuerpo: r.cuerpo, enlace: `/compras/${r.compra.id}/rfq/${i.id}`, pdf: `/imprimir/rfq/${i.id}` })
}

// ───────────────────────── Proponer ─────────────────────────

/** Encuentra el registro y deja la propuesta. No aplica nada. */
export async function prepararPropuesta(d: DatosPropuesta & { descripcion: string }) {
  const error = validarPropuesta(d)
  if (error) return { error }
  const tipo = d.tipo as TipoPropuesta
  const k = leerCodigo(d.objetivo)
  const datos: Record<string, unknown> = { motivo: d.motivo ?? null }
  if (tipo === 'MARCAR_OFERTA_ENVIADA') {
    const o = k?.tipo === 'oferta' ? await db.oferta.findFirst({ where: { numero: k.numero } }) : null
    if (!o) return { error: `No existe la oferta ${d.objetivo}` }
    if (o.estado !== 'BORRADOR') return { error: `${d.objetivo} ya está ${o.estado.toLowerCase()}` }
    Object.assign(datos, { ofertaId: o.id, codigo: d.objetivo })
  } else if (tipo === 'SELECCIONAR_COTIZACION' || tipo === 'DESCARTAR_COTIZACION') {
    const cot = await db.cotizacion.findUnique({ where: { id: d.objetivo }, include: { invitacion: { include: { proveedor: true, compra: true } } } })
    if (!cot) return { error: 'La cotización se indica por su id (sale de ver_compras)' }
    Object.assign(datos, { cotizacionId: cot.id, compraId: cot.invitacion.compraId, proveedor: cot.invitacion.proveedor.nombre, compra: codigo('compra', cot.invitacion.compra.numero) })
  } else if (tipo === 'REGISTRAR_PAGO') {
    const o = k?.tipo === 'orden' ? await db.ordenCompra.findFirst({ where: { numero: k.numero } }) : null
    if (!o) return { error: `No existe la OC ${d.objetivo}` }
    Object.assign(datos, { ordenId: o.id, compraId: o.compraId, tipoPago: d.tipoPago, monto: d.monto ?? null, fecha: d.fecha ?? null, codigo: d.objetivo })
  } else if (tipo === 'CAMBIAR_ETAPA_CLIENTE') {
    if (!ETAPAS_CLIENTE.includes(d.etapa as (typeof ETAPAS_CLIENTE)[number])) return { error: `La etapa es una de: ${ETAPAS_CLIENTE.join(', ')}` }
    const cs = await db.cliente.findMany()
    const c = cs.find((x) => x.id === d.objetivo) ?? cs.find((x) => contiene(x.nombre, d.objetivo))
    if (!c) return { error: `No existe el cliente ${d.objetivo}` }
    Object.assign(datos, { clienteId: c.id, cliente: c.nombre, etapa: d.etapa })
  }
  const p = await db.propuesta.create({ data: { contexto: 'global', tipo, descripcion: d.descripcion, cambios: JSON.stringify(datos) } })
  return { propuesta: p, porQue: TIPOS_PROPUESTA[tipo].porQue }
}
