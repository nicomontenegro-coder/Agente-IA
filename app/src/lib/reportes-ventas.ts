/**
 * Los reportes de Vender (Fase 1, grupo A): cartera de ofertas, embudo,
 * agenda, hoja de márgenes, vigencia de listas y lista por canal. El precio de
 * la oferta sale de precioOferta y el de la lista de filasDeVenta: aquí solo
 * se ordenan y se cuentan.
 *
 * La hoja de márgenes es interna: muestra costo y margen, y nunca se imprime
 * para un cliente.
 *
 * Funciones puras.
 */

import { fecha, moneda, numero } from './formato'
import { ETIQUETA_ESTADO_OFERTA, type EstadoOferta } from './ofertas'
import { ETIQUETA_ETAPA, ETIQUETA_PENDIENTE, clasificarPendiente, resumenEmbudo, type EtapaCliente, type Pendiente } from './embudo'
import { t, n, type Reporte } from './reportes'

const DIA = 86_400_000
const soloDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
const diasEntre = (a: Date, b: Date) => Math.round((soloDia(b) - soloDia(a)) / DIA)

// ───────────────────────── Cartera de ofertas ─────────────────────────

export interface FilaOferta {
  id: string
  codigo: string
  cliente: string
  titulo: string
  estado: string
  fecha: Date
  vence: Date
  /** Total con IVA; null si a la oferta le falta costeo, dólar o margen. */
  total: number | null
  falta: string | null
}

export function carteraOfertas(filas: FilaOferta[], hoy: Date): Reporte {
  const enviadas = filas.filter((f) => f.estado === 'ENVIADA')
  const vigentes = enviadas.filter((f) => diasEntre(hoy, f.vence) >= 0)
  const monto = vigentes.reduce((a, f) => a + (f.total ?? 0), 0)
  const vencidas = enviadas.length - vigentes.length
  return {
    titulo: 'Cartera de ofertas',
    pregunta: 'Qué ofertas están en la calle, por cuánto y cuándo vencen',
    origen: 'Ofertas con su estado; el total sale del costeo, el dólar congelado y el margen de cada una. Vence = fecha + días de validez.',
    titular:
      filas.length === 0
        ? 'No hay ofertas'
        : `${vigentes.length} ${vigentes.length === 1 ? 'oferta enviada vigente' : 'ofertas enviadas vigentes'} por ${moneda(monto, 'CLP')} con IVA${vencidas ? `; ${vencidas} ${vencidas === 1 ? 'venció' : 'vencieron'} sin respuesta` : ''}`,
    columnas: [
      { clave: 'codigo', titulo: 'Oferta' },
      { clave: 'cliente', titulo: 'Cliente' },
      { clave: 'titulo', titulo: 'Qué' },
      { clave: 'estado', titulo: 'Estado' },
      { clave: 'vence', titulo: 'Vence' },
      { clave: 'total', titulo: 'Total con IVA', derecha: true }
    ],
    filas: [...filas]
      .sort((a, b) => a.vence.getTime() - b.vence.getTime())
      .map((f) => {
        const d = diasEntre(hoy, f.vence)
        const abierta = f.estado === 'ENVIADA' || f.estado === 'BORRADOR'
        return {
          id: f.id,
          enlace: `/ofertas/${f.id}`,
          celdas: {
            codigo: t(f.codigo, fecha(f.fecha)),
            cliente: t(f.cliente),
            titulo: t(f.titulo),
            estado: t(ETIQUETA_ESTADO_OFERTA[f.estado as EstadoOferta] ?? f.estado),
            vence: n(f.vence.getTime(), fecha(f.vence), abierta ? (d < 0 ? `venció hace ${-d} d` : d === 0 ? 'vence hoy' : `quedan ${d} d`) : undefined),
            total: n(f.total, f.total != null ? moneda(f.total, 'CLP') : (f.falta ?? '—'))
          }
        }
      }),
    filtrarPor: 'estado'
  }
}

// ───────────────────────── Embudo ─────────────────────────

export function embudo(clientes: { etapa: string }[]): Reporte {
  const r = resumenEmbudo(clientes.map((c) => c.etapa))
  const activos = r.filter((x) => !['GANADO', 'PERDIDO'].includes(x.etapa)).reduce((a, x) => a + x.cantidad, 0)
  const ganados = r.find((x) => x.etapa === 'GANADO')!.cantidad
  const perdidos = r.find((x) => x.etapa === 'PERDIDO')!.cantidad
  return {
    titulo: 'Embudo de clientes',
    pregunta: 'Cuántos clientes hay en cada etapa',
    origen: 'Clientes con la etapa que vale: la guardada, o la que dicen sus ofertas si van más adelante. Al día de hoy.',
    titular:
      clientes.length === 0
        ? 'No hay clientes'
        : `${activos} ${activos === 1 ? 'cliente activo' : 'clientes activos'}, ${ganados} ${ganados === 1 ? 'ganado' : 'ganados'} y ${perdidos} ${perdidos === 1 ? 'perdido' : 'perdidos'}`,
    columnas: [
      { clave: 'etapa', titulo: 'Etapa' },
      { clave: 'cantidad', titulo: 'Clientes', derecha: true },
      { clave: 'parte', titulo: '% del total', derecha: true }
    ],
    filas: r.map((x) => ({
      id: x.etapa,
      enlace: '/clientes',
      celdas: {
        etapa: t(ETIQUETA_ETAPA[x.etapa]),
        cantidad: n(x.cantidad, String(x.cantidad)),
        parte: n(clientes.length ? x.cantidad / clientes.length : null, clientes.length ? `${numero((x.cantidad / clientes.length) * 100, 0)}%` : '—')
      }
    })),
    filtrarPor: 'etapa'
  }
}

// ───────────────────────── Agenda ─────────────────────────

export interface FilaAgenda {
  id: string
  nombre: string
  etapa: string
  proximaAccion: string | null
  proximaFecha: Date | null
}

export function agenda(clientes: FilaAgenda[], hoy: Date): Reporte {
  const orden: Pendiente[] = ['ATRASADO', 'HOY', 'SEMANA', 'DESPUES', 'SIN_PASO']
  const con = clientes
    .map((c) => ({ c, p: clasificarPendiente(c, hoy) }))
    .filter((x): x is { c: FilaAgenda; p: Pendiente } => x.p != null)
    .sort((a, b) => orden.indexOf(a.p) - orden.indexOf(b.p) || (a.c.proximaFecha?.getTime() ?? 0) - (b.c.proximaFecha?.getTime() ?? 0))
  const cuenta = (p: Pendiente) => con.filter((x) => x.p === p).length
  const partes = [
    cuenta('ATRASADO') && `${cuenta('ATRASADO')} ${cuenta('ATRASADO') === 1 ? 'atrasado' : 'atrasados'}`,
    cuenta('HOY') && `${cuenta('HOY')} para hoy`,
    cuenta('SEMANA') && `${cuenta('SEMANA')} esta semana`,
    cuenta('SIN_PASO') && `${cuenta('SIN_PASO')} sin próximo paso`
  ].filter(Boolean)
  return {
    titulo: 'Agenda comercial',
    pregunta: 'A qué cliente le toca qué, y cuándo',
    origen: 'Próxima acción y fecha de cada cliente. Los ganados y perdidos solo aparecen si tienen fecha.',
    titular: con.length === 0 ? 'No hay acciones pendientes con clientes' : partes.join(', ') || `${con.length} acciones más adelante`,
    columnas: [
      { clave: 'cuando', titulo: 'Cuándo' },
      { clave: 'fecha', titulo: 'Fecha' },
      { clave: 'cliente', titulo: 'Cliente' },
      { clave: 'etapa', titulo: 'Etapa' },
      { clave: 'accion', titulo: 'Qué hacer' }
    ],
    filas: con.map(({ c, p }) => ({
      id: c.id,
      enlace: `/clientes/${c.id}`,
      celdas: {
        cuando: t(ETIQUETA_PENDIENTE[p]),
        fecha: n(c.proximaFecha?.getTime() ?? null, c.proximaFecha ? fecha(c.proximaFecha) : '—'),
        cliente: t(c.nombre),
        etapa: t(ETIQUETA_ETAPA[c.etapa as EtapaCliente] ?? c.etapa),
        accion: t(c.proximaAccion ?? 'Definir el próximo paso')
      }
    })),
    filtrarPor: 'cuando'
  }
}

// ───────────────────────── Hoja de márgenes ─────────────────────────

export interface FilaMargen {
  id: string
  tipo: 'Oferta' | 'Lista'
  nombre: string
  detalle: string
  enlace: string
  costoClp: number | null
  precioClp: number | null
  margenPct: number | null
  minimoPct: number | null
}

/** Interna: el costo y el margen de cada oferta y lista, contra el mínimo. Nunca va a un cliente. */
export function hojaMargenes(filas: FilaMargen[]): Reporte {
  const bajo = filas.filter((f) => f.margenPct != null && f.minimoPct != null && f.margenPct < f.minimoPct)
  return {
    titulo: 'Hoja de márgenes (interna)',
    pregunta: 'Cuánto deja cada oferta y cada familia de la lista, y cuáles quedan bajo el mínimo',
    origen: 'Ofertas: landed del costeo × dólar congelado y su margen. Listas de venta: margen de cada clase o familia, contra el mínimo de la lista. Margen sobre el precio, no sobre el costo.',
    titular:
      filas.length === 0
        ? 'No hay ofertas ni listas con margen'
        : bajo.length
          ? `${bajo.length} ${bajo.length === 1 ? 'queda' : 'quedan'} bajo el margen mínimo: ${bajo.map((f) => f.nombre).join(', ')}`
          : 'Todo sobre el margen mínimo',
    columnas: [
      { clave: 'tipo', titulo: 'Tipo' },
      { clave: 'nombre', titulo: 'Qué' },
      { clave: 'costo', titulo: 'Costo CLP', derecha: true },
      { clave: 'precio', titulo: 'Precio neto CLP', derecha: true },
      { clave: 'margen', titulo: 'Margen', derecha: true },
      { clave: 'minimo', titulo: 'Mínimo', derecha: true }
    ],
    filas: [...filas]
      .sort((a, b) => Number(bajo.includes(b)) - Number(bajo.includes(a)))
      .map((f) => ({
        id: f.id,
        enlace: f.enlace,
        celdas: {
          tipo: t(f.tipo),
          nombre: t(f.nombre, f.detalle),
          costo: n(f.costoClp, f.costoClp != null ? moneda(Math.round(f.costoClp), 'CLP') : '—'),
          precio: n(f.precioClp, f.precioClp != null ? moneda(f.precioClp, 'CLP') : '—'),
          margen: n(f.margenPct, f.margenPct != null ? `${numero(f.margenPct, 1)}%` : '—', bajo.includes(f) ? 'bajo el mínimo' : undefined),
          minimo: n(f.minimoPct, f.minimoPct != null ? `${numero(f.minimoPct, 0)}%` : 'sin mínimo')
        }
      })),
    filtrarPor: 'tipo'
  }
}

// ───────────────────────── Vigencia de listas ─────────────────────────

export interface FilaVigencia {
  id: string
  tipo: 'Del proveedor' | 'De venta'
  nombre: string
  fecha: Date
  vence: Date | null
  enlace: string
}

/**
 * Una lista de venta que se apoya en la de un proveedor vencida está
 * cotizando un precio que la fábrica ya no sostiene.
 */
export function vigenciaListas(filas: FilaVigencia[], hoy: Date): Reporte {
  const estado = (f: FilaVigencia) => (!f.vence ? 'Sin validez' : diasEntre(hoy, f.vence) < 0 ? 'Vencida' : diasEntre(hoy, f.vence) <= 7 ? 'Vence esta semana' : 'Vigente')
  const vencidas = filas.filter((f) => estado(f) === 'Vencida')
  const pronto = filas.filter((f) => estado(f) === 'Vence esta semana')
  return {
    titulo: 'Vigencia de listas',
    pregunta: 'Qué listas de proveedor y de venta siguen vigentes',
    origen: 'Listas del proveedor: fecha del documento + validez que indica. Listas de venta: última actualización + validez que se le dio al cliente.',
    titular:
      filas.length === 0
        ? 'No hay listas'
        : vencidas.length || pronto.length
          ? [vencidas.length && `${vencidas.length} ${vencidas.length === 1 ? 'vencida' : 'vencidas'}`, pronto.length && `${pronto.length} ${pronto.length === 1 ? 'vence' : 'vencen'} esta semana`].filter(Boolean).join(' y ')
          : 'Todas las listas vigentes',
    columnas: [
      { clave: 'tipo', titulo: 'Lista' },
      { clave: 'nombre', titulo: 'Cuál' },
      { clave: 'fecha', titulo: 'Fecha' },
      { clave: 'vence', titulo: 'Vence' },
      { clave: 'estado', titulo: 'Estado' }
    ],
    filas: [...filas]
      .sort((a, b) => (a.vence?.getTime() ?? Infinity) - (b.vence?.getTime() ?? Infinity))
      .map((f) => ({
        id: f.id,
        enlace: f.enlace,
        celdas: {
          tipo: t(f.tipo),
          nombre: t(f.nombre),
          fecha: n(f.fecha.getTime(), fecha(f.fecha)),
          vence: n(f.vence?.getTime() ?? null, f.vence ? fecha(f.vence) : '—', f.vence ? `${diasEntre(hoy, f.vence) < 0 ? `hace ${-diasEntre(hoy, f.vence)}` : `en ${diasEntre(hoy, f.vence)}`} d` : undefined),
          estado: t(estado(f))
        }
      })),
    filtrarPor: 'estado'
  }
}

// ───────────────────────── Lista por canal ─────────────────────────

export interface FilaCanal {
  listaId: string
  lista: string
  canalId: string | null
  canal: string
  descuentoPct: number
  productos: number
  /** El margen más bajo que queda en el canal, después del descuento. */
  margenMinimoCanal: number | null
  minimoPct: number | null
}

/** Cada lista de venta y su precio por canal, con el documento listo para cada uno. */
export function listaPorCanal(filas: FilaCanal[]): Reporte {
  const bajo = filas.filter((f) => f.margenMinimoCanal != null && f.minimoPct != null && f.margenMinimoCanal < f.minimoPct)
  return {
    titulo: 'Lista de precios por canal',
    pregunta: 'Qué precio ve cada canal (público, ferreterías, instaladores) y si alguno queda bajo el mínimo',
    origen: 'Listas de venta: precio de lista y descuento de cada canal. El margen del canal se calcula sobre el precio con descuento.',
    titular:
      filas.length === 0
        ? 'No hay listas de venta'
        : bajo.length
          ? `${bajo.length} ${bajo.length === 1 ? 'canal deja' : 'canales dejan'} productos bajo el margen mínimo`
          : `${filas.length} ${filas.length === 1 ? 'lista lista' : 'listas listas'} para enviar, todas sobre el mínimo`,
    columnas: [
      { clave: 'lista', titulo: 'Lista' },
      { clave: 'canal', titulo: 'Canal' },
      { clave: 'descuento', titulo: 'Descuento', derecha: true },
      { clave: 'productos', titulo: 'Productos', derecha: true },
      { clave: 'margen', titulo: 'Margen más bajo', derecha: true }
    ],
    filas: filas.map((f) => ({
      id: `${f.listaId}-${f.canalId ?? 'lista'}`,
      seccion: f.lista,
      enlace: `/imprimir/lista/${f.listaId}${f.canalId ? `?canal=${f.canalId}` : ''}`,
      celdas: {
        lista: t(f.lista),
        canal: t(f.canal),
        descuento: n(f.descuentoPct, `${numero(f.descuentoPct, 1)}%`),
        productos: n(f.productos, String(f.productos)),
        margen: n(f.margenMinimoCanal, f.margenMinimoCanal != null ? `${numero(f.margenMinimoCanal, 1)}%` : '—', bajo.includes(f) ? `bajo el mínimo de ${numero(f.minimoPct!, 0)}%` : undefined)
      }
    })),
    filtrarPor: 'canal'
  }
}

