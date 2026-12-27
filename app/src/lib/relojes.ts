/**
 * Los relojes del BPMN: las esperas con plazo de Comprar y de Vender.
 *
 *   RFQ sin respuesta        → recordarle al proveedor
 *   OC que pasó su ETD       → preguntarle al proveedor por el embarque
 *   Próxima acción del día   → avisarle a Nico que le toca el cliente
 *   Oferta por vencer        → hacerle seguimiento al cliente
 *
 * Ningún reloj cancela la espera: avisa y la espera sigue. Los plazos los
 * confirmó Nico y se editan en Ajustes; las fechas salen de lo registrado.
 */

import { codigo } from './codigos'
import { fecha } from './formato'
import { venceOferta } from './ofertas'

export interface PlazosRelojes {
  /** Si la RFQ no tiene plazo de respuesta: días desde que se envió. */
  rfqSinPlazoDias: number
  /** Días después del ETD sin aviso de embarque. */
  etdDias: number
  /** Días antes de la próxima acción (0: el mismo día). */
  proximaDias: number
  /** Días antes de que venza la oferta. */
  ofertaDias: number
}

/** Los que confirmó Nico el 27-12-2026; son el valor inicial de Ajustes. */
export const PLAZOS_CONFIRMADOS: PlazosRelojes = { rfqSinPlazoDias: 7, etdDias: 1, proximaDias: 0, ofertaDias: 2 }

export const CAMPOS_PLAZOS: { campo: keyof PlazosRelojes; etiqueta: string; ayuda: string }[] = [
  { campo: 'rfqSinPlazoDias', etiqueta: 'RFQ sin plazo: días desde que se envió', ayuda: 'Con plazo de respuesta, el reloj suena ese día.' },
  { campo: 'etdDias', etiqueta: 'Días después del ETD', ayuda: 'Si no se ha registrado el embarque.' },
  { campo: 'proximaDias', etiqueta: 'Días antes de la próxima acción', ayuda: '0: el mismo día.' },
  { campo: 'ofertaDias', etiqueta: 'Días antes de que venza la oferta', ayuda: 'Solo ofertas enviadas, sin respuesta.' }
]

export function validarPlazos(p: PlazosRelojes): string | null {
  for (const { campo, etiqueta } of CAMPOS_PLAZOS) {
    const v = p[campo]
    if (!Number.isInteger(v) || v < 0 || v > 90) return `${etiqueta}: un número entero entre 0 y 90`
  }
  return null
}

export type TipoReloj = 'RFQ' | 'ETD' | 'PROXIMA' | 'OFERTA'

export const ETIQUETA_RELOJ: Record<TipoReloj, string> = {
  RFQ: 'Recordar al proveedor',
  ETD: 'Consultar el embarque',
  PROXIMA: 'Toca la gestión',
  OFERTA: 'Hacer seguimiento'
}

export interface DatosRelojes {
  rfqs: {
    compraId: string
    compraNumero: number
    titulo: string
    proveedor: string
    enviadaEl: Date | null
    plazoRespuesta: Date | null
    respondida: boolean
    declino: boolean
    /** Cancelada o cerrada: ya nadie espera esa cotización. */
    compraCerrada: boolean
  }[]
  ordenes: { id: string; numero: number; compraId: string; proveedor: string; etd: Date | null; anulada: boolean; embarcada: boolean }[]
  clientes: { id: string; nombre: string; proximaAccion: string | null; proximaFecha: Date | null; etapa: string }[]
  ofertas: { id: string; numero: number; cliente: string; titulo: string; estado: string; fecha: Date; validezDias: number }[]
}

export interface Pendiente {
  reloj: TipoReloj
  codigo: string
  /** Con quién: el proveedor o el cliente. */
  quien: string
  que: string
  enlace: string
  /** El día en que suena el reloj. */
  suena: Date
  diasAtraso: number
  /** De dónde sale ese día, para poder defenderlo. */
  origen: string
}

/** Cuántos días adelante se listan los relojes que van a sonar. */
export const DIAS_PROXIMOS = 7

const DIA = 86_400_000
const inicioDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const sumarDias = (d: Date, n: number) => {
  const r = inicioDia(d)
  r.setDate(r.getDate() + n)
  return r
}
const dias = (n: number) => (n === 1 ? '1 día' : `${n} días`)

function todos(d: DatosRelojes, p: PlazosRelojes): Omit<Pendiente, 'diasAtraso'>[] {
  const lista: Omit<Pendiente, 'diasAtraso'>[] = []
  for (const r of d.rfqs) {
    if (!r.enviadaEl || r.respondida || r.declino || r.compraCerrada) continue
    lista.push({
      reloj: 'RFQ',
      codigo: codigo('compra', r.compraNumero) ?? '',
      quien: r.proveedor,
      que: `Cotización de «${r.titulo}»`,
      enlace: `/compras/${r.compraId}`,
      suena: r.plazoRespuesta ? inicioDia(r.plazoRespuesta) : sumarDias(r.enviadaEl, p.rfqSinPlazoDias),
      origen: r.plazoRespuesta
        ? `Plazo de respuesta de la RFQ: ${fecha(r.plazoRespuesta)}`
        : `Enviada el ${fecha(r.enviadaEl)}, sin plazo de respuesta: ${dias(p.rfqSinPlazoDias)} (Ajustes)`
    })
  }
  for (const o of d.ordenes) {
    if (!o.etd || o.anulada || o.embarcada) continue
    lista.push({
      reloj: 'ETD',
      codigo: codigo('orden', o.numero) ?? '',
      quien: o.proveedor,
      que: 'Embarque sin registrar',
      enlace: `/compras/${o.compraId}`,
      suena: sumarDias(o.etd, p.etdDias),
      origen: `ETD comprometido el ${fecha(o.etd)}, más ${dias(p.etdDias)} (Ajustes)`
    })
  }
  for (const c of d.clientes) {
    if (!c.proximaFecha || c.etapa === 'GANADO' || c.etapa === 'PERDIDO') continue
    lista.push({
      reloj: 'PROXIMA',
      codigo: '',
      quien: c.nombre,
      que: c.proximaAccion || 'Próxima acción sin descripción',
      enlace: `/clientes/${c.id}`,
      suena: sumarDias(c.proximaFecha, -p.proximaDias),
      origen: `Próxima acción anotada para el ${fecha(c.proximaFecha)}` + (p.proximaDias ? `, aviso ${dias(p.proximaDias)} antes (Ajustes)` : '')
    })
  }
  for (const o of d.ofertas) {
    if (o.estado !== 'ENVIADA') continue
    const vence = venceOferta(o.fecha, o.validezDias)
    lista.push({
      reloj: 'OFERTA',
      codigo: codigo('oferta', o.numero) ?? '',
      quien: o.cliente,
      que: `Respuesta a «${o.titulo}»`,
      enlace: `/ofertas/${o.id}`,
      suena: sumarDias(vence, -p.ofertaDias),
      origen: `Vence el ${fecha(vence)}, aviso ${dias(p.ofertaDias)} antes (Ajustes)`
    })
  }
  return lista
}

/**
 * Lo que sonó hasta hoy (lo más atrasado primero) y lo que suena en los
 * próximos siete días. Es lo que el agente revisa cada mañana.
 */
export function relojesDelDia(d: DatosRelojes, p: PlazosRelojes, hoy: Date): { sonaron: Pendiente[]; proximos: Pendiente[] } {
  const h = inicioDia(hoy)
  const conAtraso = todos(d, p)
    .map((x) => ({ ...x, diasAtraso: Math.round((h.getTime() - x.suena.getTime()) / DIA) }))
    .sort((a, b) => b.diasAtraso - a.diasAtraso)
  return {
    sonaron: conAtraso.filter((x) => x.diasAtraso >= 0),
    proximos: conAtraso.filter((x) => x.diasAtraso < 0 && x.diasAtraso >= -DIAS_PROXIMOS).reverse()
  }
}
