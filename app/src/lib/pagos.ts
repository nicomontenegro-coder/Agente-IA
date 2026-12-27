/**
 * Los pagos a proveedores (M9). En importación la plata sale meses antes de
 * volver: el anticipo contra la proforma, el saldo contra los documentos de
 * embarque o la carta de crédito por el total. Al emitir la OC quedan
 * programados con su vencimiento; registrar el pago les pone la fecha.
 *
 * El estado no se escribe: se deduce del vencimiento y de si tiene fecha de pago.
 *
 * Funciones puras.
 */

import { fecha as fechaCorta, moneda as dinero } from './formato'
import { t, n, type Reporte } from './reportes'

export type EstadoPago = 'HECHO' | 'VENCIDO' | 'PENDIENTE' | 'SIN_FECHA'

export const ETIQUETA_PAGO: Record<string, string> = { CARTA_CREDITO: 'Carta de crédito', ANTICIPO: 'Anticipo', SALDO: 'Saldo' }

const inicioDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())

export function estadoPago(p: { vencimiento: Date | null; fecha: Date | null }, hoy: Date): EstadoPago {
  if (p.fecha) return 'HECHO'
  if (!p.vencimiento) return 'SIN_FECHA'
  return inicioDia(p.vencimiento) < inicioDia(hoy) ? 'VENCIDO' : 'PENDIENTE'
}

const redondear = (x: number) => Math.round(x * 100) / 100

export function pagosAlEmitir(o: {
  fecha: Date
  etd: Date | null
  formaPago: string
  anticipoPct: number | null
  total: number
  anticipoPorDefecto?: number
}): { tipo: string; monto: number; vencimiento: Date | null; nota: string }[] {
  if (o.formaPago === 'CARTA_CREDITO') {
    return [{ tipo: 'CARTA_CREDITO', monto: redondear(o.total), vencimiento: o.fecha, nota: 'Programado al emitir la OC: abrir la carta de crédito por el total' }]
  }
  const pct = o.anticipoPct ?? o.anticipoPorDefecto ?? 30
  const anticipo = redondear((o.total * pct) / 100)
  return [
    { tipo: 'ANTICIPO', monto: anticipo, vencimiento: o.fecha, nota: `Programado al emitir la OC: ${pct}% contra la proforma (PI)` },
    {
      tipo: 'SALDO',
      monto: redondear(o.total - anticipo),
      vencimiento: o.etd,
      nota: `Programado al emitir la OC: ${100 - pct}% contra documentos de embarque, ${o.etd ? 'a la ETD' : 'sin ETD todavía'}`
    }
  ]
}

/** Lo comprometido que falta pagar de una OC: su total menos lo pagado. */
export function porPagarDeOrden(o: { total: number; anulada: boolean; pagos: { monto: number | null; fecha: Date | null }[] }): number {
  if (o.anulada) return 0
  const pagado = o.pagos.filter((p) => p.fecha).reduce((a, p) => a + (p.monto ?? 0), 0)
  return Math.max(0, redondear(o.total - pagado))
}

export interface PagoCalendario {
  id: string
  tipo: string
  monto: number | null
  moneda: string
  vencimiento: Date | null
  fecha: Date | null
  orden: string
  proveedor: string
  compraId: string
}

/** El lunes de la semana de una fecha. */
const lunes = (d: Date) => {
  const r = inicioDia(d)
  r.setDate(r.getDate() - ((r.getDay() + 6) % 7))
  return r
}

const suma = (xs: PagoCalendario[]) => {
  const porMoneda = new Map<string, number>()
  for (const x of xs) porMoneda.set(x.moneda, (porMoneda.get(x.moneda) ?? 0) + (x.monto ?? 0))
  return [...porMoneda].map(([m, v]) => dinero(v, m)).join(' + ') || '0'
}

export function calendarioPagos(pagos: PagoCalendario[], hoy: Date): Reporte {
  const pendientes = pagos
    .map((p) => ({ p, estado: estadoPago(p, hoy) }))
    .filter((x) => x.estado !== 'HECHO')
    .sort((a, b) => (a.p.vencimiento?.getTime() ?? Infinity) - (b.p.vencimiento?.getTime() ?? Infinity))
  const vencidos = pendientes.filter((x) => x.estado === 'VENCIDO').map((x) => x.p)
  const porVencer = pendientes.filter((x) => x.estado !== 'VENCIDO').map((x) => x.p)
  return {
    titulo: 'Calendario de pagos a proveedores',
    pregunta: 'Qué anticipos, saldos y cartas de crédito vienen, cuándo y por cuánto',
    origen: 'Pagos programados al emitir cada OC (anticipo contra PI, saldo a la ETD, carta de crédito al emitir) y su vencimiento editable. Solo lo que falta pagar.',
    titular: pendientes.length === 0 ? 'No hay pagos pendientes' : `${vencidos.length ? `${suma(vencidos)} vencidos y ` : ''}${suma(porVencer)} por vencer`,
    columnas: [
      { clave: 'vence', titulo: 'Vence' },
      { clave: 'tipo', titulo: 'Pago' },
      { clave: 'orden', titulo: 'OC' },
      { clave: 'proveedor', titulo: 'Proveedor' },
      { clave: 'monto', titulo: 'Monto', derecha: true }
    ],
    filas: pendientes.map(({ p, estado }) => ({
      id: p.id,
      seccion: estado === 'VENCIDO' ? 'Vencidos' : estado === 'SIN_FECHA' ? 'Sin fecha de vencimiento' : `Semana del ${fechaCorta(lunes(p.vencimiento!))}`,
      enlace: `/compras/${p.compraId}`,
      celdas: {
        vence: n(p.vencimiento?.getTime() ?? null, p.vencimiento ? fechaCorta(p.vencimiento) : '—'),
        tipo: t(ETIQUETA_PAGO[p.tipo] ?? p.tipo),
        orden: t(p.orden),
        proveedor: t(p.proveedor),
        monto: n(p.monto, p.monto != null ? dinero(p.monto, p.moneda) : '—')
      }
    })),
    filtrarPor: 'tipo'
  }
}
