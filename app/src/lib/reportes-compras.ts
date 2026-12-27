/**
 * Los reportes de Comprar (Fase 1, grupo A): seguimiento de RFQ, cartera de
 * compras, comparativo por landed, acta de adjudicación y compromisos en
 * dólares. Reciben datos ya leídos de la base y no calculan nada que otra
 * función ya calcule: el estado de la RFQ, el landed y lo por pagar vienen de
 * sus módulos (un número que se muestra en dos lugares se calcula en uno).
 *
 * Funciones puras.
 */

import { fecha, moneda, numero } from './formato'
import { ETIQUETA_INVITACION, type EstadoInvitacion } from './proveedores'
import { ETIQUETA_COTIZACION, type EstadoCotizacion } from './estado-cotizacion'
import { t, n, type Reporte } from './reportes'

const DIA = 86_400_000
const soloDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

// ───────────────────────── Seguimiento de RFQ ─────────────────────────

export interface FilaRfq {
  id: string
  compra: string
  compraId: string
  proveedor: string
  estado: EstadoInvitacion
  enviadaEl: Date | null
  plazo: Date | null
  recibidaEl: Date | null
}

export function seguimientoRfq(filas: FilaRfq[], hoy: Date): Reporte {
  const orden: EstadoInvitacion[] = ['SIN_RESPUESTA', 'ENVIADA', 'POR_ENVIAR', 'RESPONDIDA', 'DECLINO']
  const ordenadas = [...filas].sort((a, b) => orden.indexOf(a.estado) - orden.indexOf(b.estado) || a.compra.localeCompare(b.compra))
  const sin = filas.filter((f) => f.estado === 'SIN_RESPUESTA').length
  const esperando = filas.filter((f) => f.estado === 'ENVIADA').length
  return {
    titulo: 'Seguimiento de RFQ',
    pregunta: 'A qué proveedores se les pidió cotización, quién respondió y quién pasó su plazo',
    origen: 'Invitaciones de cada compra: fecha de envío, plazo de respuesta de la compra y cotización recibida. Al día de hoy.',
    titular:
      filas.length === 0
        ? 'No hay RFQ enviadas'
        : sin
          ? `${sin} ${sin === 1 ? 'proveedor pasó' : 'proveedores pasaron'} su plazo sin responder${esperando ? `; ${esperando} todavía en plazo` : ''}`
          : esperando
            ? `${esperando} ${esperando === 1 ? 'RFQ espera' : 'RFQ esperan'} respuesta, todas en plazo`
            : 'Todas las RFQ enviadas tienen respuesta',
    columnas: [
      { clave: 'compra', titulo: 'Compra' },
      { clave: 'proveedor', titulo: 'Proveedor' },
      { clave: 'estado', titulo: 'Estado' },
      { clave: 'enviada', titulo: 'Enviada' },
      { clave: 'plazo', titulo: 'Plazo' },
      { clave: 'dias', titulo: 'Días', derecha: true }
    ],
    filas: ordenadas.map((f) => {
      // Días: de atraso si pasó el plazo; de espera si sigue en plazo; lo que tardó si respondió.
      const dias =
        f.estado === 'SIN_RESPUESTA' && f.plazo
          ? Math.round((soloDia(hoy) - soloDia(f.plazo)) / DIA)
          : f.enviadaEl
            ? Math.round((soloDia(f.recibidaEl ?? hoy) - soloDia(f.enviadaEl)) / DIA)
            : null
      const sub = f.estado === 'SIN_RESPUESTA' ? 'de atraso' : f.estado === 'RESPONDIDA' ? 'en responder' : f.enviadaEl ? 'esperando' : undefined
      return {
        id: f.id,
        enlace: `/compras/${f.compraId}`,
        celdas: {
          compra: t(f.compra),
          proveedor: t(f.proveedor),
          estado: t(ETIQUETA_INVITACION[f.estado]),
          enviada: n(f.enviadaEl?.getTime() ?? null, f.enviadaEl ? fecha(f.enviadaEl) : '—'),
          plazo: n(f.plazo?.getTime() ?? null, f.plazo ? fecha(f.plazo) : 'sin plazo'),
          dias: n(dias, dias != null ? String(dias) : '—', sub)
        }
      }
    }),
    filtrarPor: 'estado'
  }
}

// ───────────────────────── Cartera de compras ─────────────────────────

export interface FilaCartera {
  id: string
  codigo: string
  titulo: string
  etapa: string
  etapaEtiqueta: string
  proveedor: string | null
  oc: string | null
  moneda: string | null
  total: number | null
  porPagar: number | null
  etd: Date | null
  sigue: string
}

export function carteraCompras(filas: FilaCartera[]): Reporte {
  const abiertas = filas.filter((f) => !['RECIBIDA', 'CANCELADA'].includes(f.etapa))
  const comprometido = abiertas.filter((f) => f.porPagar && f.moneda === 'USD').reduce((a, f) => a + f.porPagar!, 0)
  return {
    titulo: 'Cartera de compras',
    pregunta: 'Qué compras están abiertas, en qué etapa y qué sigue en cada una',
    origen: 'Compras con la etapa que vale (deducida de RFQ, cotizaciones, OC, pagos y embarques) y sus OC vigentes.',
    titular:
      filas.length === 0
        ? 'No hay compras'
        : `${abiertas.length} ${abiertas.length === 1 ? 'compra abierta' : 'compras abiertas'}${comprometido ? `, con ${moneda(comprometido, 'USD')} por pagar a proveedores` : ''}`,
    columnas: [
      { clave: 'codigo', titulo: 'Compra' },
      { clave: 'titulo', titulo: 'Qué' },
      { clave: 'etapa', titulo: 'Etapa' },
      { clave: 'proveedor', titulo: 'Proveedor' },
      { clave: 'total', titulo: 'Total OC', derecha: true },
      { clave: 'porPagar', titulo: 'Por pagar', derecha: true },
      { clave: 'etd', titulo: 'ETD' },
      { clave: 'sigue', titulo: 'Qué sigue' }
    ],
    filas: filas.map((f) => ({
      id: f.id,
      enlace: `/compras/${f.id}`,
      celdas: {
        codigo: t(f.codigo),
        titulo: t(f.titulo),
        etapa: t(f.etapaEtiqueta),
        proveedor: t(f.proveedor, f.oc ?? undefined),
        total: n(f.total, f.total != null && f.moneda ? moneda(f.total, f.moneda) : '—'),
        porPagar: n(f.porPagar, f.porPagar != null && f.moneda ? moneda(f.porPagar, f.moneda) : '—'),
        etd: n(f.etd?.getTime() ?? null, f.etd ? fecha(f.etd) : '—'),
        sigue: t(f.sigue)
      }
    })),
    filtrarPor: 'etapa'
  }
}

// ───────────────────────── Comparativo por landed ─────────────────────────

export interface FilaComparativo {
  id: string
  compra: string
  compraId: string
  proveedor: string
  estado: string
  incoterm: string
  /** Lo que cotizó el proveedor, en su moneda e incoterm. */
  totalCotizado: number | null
  monedaCotizada: string
  /** Del costeo de esa cotización; null si no tiene costeo o le falta algo. */
  costeo: string | null
  costeoFecha: Date | null
  landedUsd: number | null
  landedClp: number | null
}

/**
 * El precio que cotiza cada fábrica no se compara directo: una cotiza FOB y
 * otra CIF. Se compara el costo puesto en destino, que sale del costeo de
 * cada cotización.
 */
export function comparativoLanded(filas: FilaComparativo[]): Reporte {
  const porCompra = new Map<string, FilaComparativo[]>()
  for (const f of filas) porCompra.set(f.compra, [...(porCompra.get(f.compra) ?? []), f])
  const sinCosteo = filas.filter((f) => f.landedUsd == null).length
  const conAhorro: string[] = []
  for (const [compra, fs] of porCompra) {
    const con = fs.filter((f) => f.landedUsd != null).sort((a, b) => a.landedUsd! - b.landedUsd!)
    if (con.length >= 2) conAhorro.push(`${compra}: ${con[0].proveedor} es ${moneda(con[1].landedUsd! - con[0].landedUsd!, 'USD')} más barato puesto en destino`)
  }
  return {
    titulo: 'Comparativo por costo puesto en destino',
    pregunta: 'Qué cotización sale más barata puesta en bodega, no en la fábrica',
    origen: 'Cotizaciones recibidas y el costeo de cada una (landed sin IVA, con el dólar congelado en el costeo).',
    titular:
      filas.length === 0
        ? 'No hay cotizaciones recibidas'
        : conAhorro[0] ?? (sinCosteo ? `${sinCosteo} de ${filas.length} cotizaciones sin costeo: costéalas para compararlas puestas en destino` : 'Una sola cotización costeada por compra: no hay con qué comparar'),
    columnas: [
      { clave: 'proveedor', titulo: 'Proveedor' },
      { clave: 'estado', titulo: 'Estado' },
      { clave: 'cotizado', titulo: 'Cotizado', derecha: true },
      { clave: 'landedUsd', titulo: 'Landed USD', derecha: true },
      { clave: 'landedClp', titulo: 'Landed CLP', derecha: true },
      { clave: 'costeo', titulo: 'Costeo' }
    ],
    filas: [...filas]
      .sort((a, b) => a.compra.localeCompare(b.compra) || (a.landedUsd ?? Infinity) - (b.landedUsd ?? Infinity))
      .map((f) => ({
        id: f.id,
        seccion: f.compra,
        enlace: `/compras/${f.compraId}`,
        celdas: {
          proveedor: t(f.proveedor),
          estado: t(ETIQUETA_COTIZACION[f.estado as EstadoCotizacion] ?? f.estado),
          cotizado: n(f.totalCotizado, f.totalCotizado != null ? moneda(f.totalCotizado, f.monedaCotizada) : 'incompleto', f.incoterm),
          landedUsd: n(f.landedUsd, f.landedUsd != null ? numero(f.landedUsd) : 'sin costeo'),
          landedClp: n(f.landedClp, f.landedClp != null ? moneda(f.landedClp, 'CLP') : '—'),
          costeo: t(f.costeo, f.costeoFecha ? fecha(f.costeoFecha) : undefined)
        }
      })),
    filtrarPor: 'estado',
    notas: conAhorro.slice(1)
  }
}

// ───────────────────────── Acta de adjudicación ─────────────────────────

export interface CotizacionActa {
  id: string
  proveedor: string
  estado: string
  motivo: string | null
  estadoEn: Date | null
  total: number | null
  moneda: string
  incoterm: string
  filtros: string
}

/** Quién ganó, quién no y por qué: lo que se archiva con la compra y se defiende después. */
export function actaAdjudicacion(compra: { codigo: string; titulo: string; oc: string | null }, cots: CotizacionActa[]): Reporte {
  const sel = cots.find((c) => c.estado === 'SELECCIONADA')
  const orden: Record<string, number> = { SELECCIONADA: 0, EVALUADA: 1, INCOMPLETA: 2, RECIBIDA: 3, DESCARTADA: 4 }
  return {
    titulo: `Acta de adjudicación ${compra.codigo}`,
    pregunta: `A quién se le compró «${compra.titulo}», contra quién y por qué`,
    origen: 'Cotizaciones de la compra con su estado y el motivo escrito al cambiarlo. Los filtros son los de la evaluación del proveedor.',
    titular: sel ? `Se adjudicó a ${sel.proveedor}${compra.oc ? ` (OC ${compra.oc})` : ''}` : cots.length ? 'Sin adjudicar todavía' : 'No hay cotizaciones',
    columnas: [
      { clave: 'proveedor', titulo: 'Proveedor' },
      { clave: 'total', titulo: 'Total cotizado', derecha: true },
      { clave: 'filtros', titulo: 'Filtros' },
      { clave: 'estado', titulo: 'Decisión' },
      { clave: 'motivo', titulo: 'Motivo' }
    ],
    filas: [...cots]
      .sort((a, b) => (orden[a.estado] ?? 9) - (orden[b.estado] ?? 9))
      .map((c) => ({
        id: c.id,
        celdas: {
          proveedor: t(c.proveedor),
          total: n(c.total, c.total != null ? moneda(c.total, c.moneda) : 'incompleto', c.incoterm),
          filtros: t(c.filtros),
          estado: t(ETIQUETA_COTIZACION[c.estado as EstadoCotizacion] ?? c.estado, c.estadoEn ? fecha(c.estadoEn) : undefined),
          motivo: t(c.motivo ?? (c.estado === 'SELECCIONADA' || c.estado === 'DESCARTADA' ? 'Sin motivo escrito' : '—'))
        }
      })),
    filtrarPor: 'estado',
    notas: cots.some((c) => c.estado === 'DESCARTADA' && !c.motivo) ? ['Hay descartes sin motivo: se registraron antes de que la app lo exigiera.'] : undefined
  }
}

// ───────────────────────── Compromisos en dólares ─────────────────────────

export interface FilaCompromiso {
  id: string
  oc: string
  compraId: string
  proveedor: string
  moneda: string
  porPagar: number
  proximoVencimiento: Date | null
}

/**
 * Cuánto se debe en dólares y cuánto sería en pesos con el dólar de hoy: si
 * el dólar sube, esto es lo que se encarece. Lo pagado ya no se expone.
 */
export function compromisosDolares(filas: FilaCompromiso[], dolar: { valor: number; origen: string } | null): Reporte {
  const usd = filas.filter((f) => f.moneda === 'USD' && f.porPagar > 0)
  const total = usd.reduce((a, f) => a + f.porPagar, 0)
  return {
    titulo: 'Compromisos en dólares',
    pregunta: 'Cuánto se le debe a proveedores en dólares y cuánto sería en pesos hoy',
    origen: `OC vigentes: su total menos lo pagado. ${dolar ? `En pesos con el ${dolar.origen.charAt(0).toLowerCase()}${dolar.origen.slice(1)}` : 'Sin dólar del día: no se convierte a pesos'}.`,
    titular: usd.length === 0 ? 'No hay compromisos en dólares' : `${moneda(total, 'USD')} por pagar${dolar ? `, ${moneda(Math.round(total * dolar.valor), 'CLP')} al dólar de hoy` : ''}`,
    columnas: [
      { clave: 'oc', titulo: 'OC' },
      { clave: 'proveedor', titulo: 'Proveedor' },
      { clave: 'vence', titulo: 'Próximo vencimiento' },
      { clave: 'usd', titulo: 'Por pagar USD', derecha: true },
      { clave: 'clp', titulo: 'En pesos hoy', derecha: true }
    ],
    filas: usd
      .sort((a, b) => (a.proximoVencimiento?.getTime() ?? Infinity) - (b.proximoVencimiento?.getTime() ?? Infinity))
      .map((f) => ({
        id: f.id,
        enlace: `/compras/${f.compraId}`,
        celdas: {
          oc: t(f.oc),
          proveedor: t(f.proveedor),
          vence: n(f.proximoVencimiento?.getTime() ?? null, f.proximoVencimiento ? fecha(f.proximoVencimiento) : 'sin fecha'),
          usd: n(f.porPagar, numero(f.porPagar)),
          clp: n(dolar ? Math.round(f.porPagar * dolar.valor) : null, dolar ? moneda(Math.round(f.porPagar * dolar.valor), 'CLP') : '—')
        }
      })),
    filtrarPor: 'proveedor'
  }
}
