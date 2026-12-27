/**
 * Las reglas del agente único que no dependen de lo que el modelo decida.
 *
 *   Leer, calcular y preparar borradores: lo hace solo.
 *   Lo que va a terceros, compromete precio o plata, o cambia datos
 *   maestros: deja una Propuesta y espera la aprobación de Nico.
 *
 * Esa frontera no está en las instrucciones del modelo (que puede no
 * seguirlas): está en qué herramientas existen. Ninguna herramienta escribe
 * algo que requiera aprobación; la única que toca esas acciones es
 * proponer_accion, y solo crea la propuesta. Aplicarla es un botón de Nico.
 *
 * Funciones puras.
 */

import { fecha as formatoFecha } from './formato'

export type Nivel = 'LEER' | 'CALCULAR' | 'BORRADOR' | 'PROPONER'

/** Qué puede hacer cada herramienta. Una herramienta que no está aquí no existe. */
export const HERRAMIENTAS: Record<string, { nivel: Nivel; modulo: string; descripcion: string }> = {
  buscar_productos: { nivel: 'LEER', modulo: 'M1', descripcion: 'Productos con su código, familia, clase, código HS y lo que les falta' },
  buscar_proveedores: { nivel: 'LEER', modulo: 'M2', descripcion: 'Proveedores con país, familias, certificados y si aceptan carta de crédito' },
  ver_compras: { nivel: 'LEER', modulo: 'M3', descripcion: 'Compras con su etapa, RFQ, cotizaciones (estado y motivo) y OC' },
  buscar_costeos: { nivel: 'LEER', modulo: 'M5', descripcion: 'Costeos con su fecha, dólar con origen, landed y costos' },
  buscar_fletes: { nivel: 'LEER', modulo: 'M5', descripcion: 'Fletes cotizados en costeos y en el historial de Importa, con fecha y fuente' },
  buscar_clientes: { nivel: 'LEER', modulo: 'M6', descripcion: 'Clientes con etapa, próxima acción y ofertas' },
  ver_ofertas: { nivel: 'LEER', modulo: 'M7', descripcion: 'Ofertas con estado, total y vencimiento; listas de venta' },
  ver_reporte: { nivel: 'LEER', modulo: 'M9', descripcion: 'Cualquier reporte de gestión: pagos, compromisos, cartera, agenda, márgenes…' },
  dolar_de_hoy: { nivel: 'LEER', modulo: 'M0', descripcion: 'El dólar observado vigente, con fecha y fuente' },
  calcular_precio: { nivel: 'CALCULAR', modulo: 'M7', descripcion: 'Precio desde landed, dólar y margen; o margen desde un monto' },
  borrador_oferta: { nivel: 'BORRADOR', modulo: 'M7', descripcion: 'Crea una oferta en borrador (no se envía)' },
  borrador_rfq: { nivel: 'BORRADOR', modulo: 'M3', descripcion: 'Arma el texto de una RFQ (no se envía)' },
  vista_previa_oc: { nivel: 'CALCULAR', modulo: 'M4', descripcion: 'Cómo quedaría la OC y sus pagos, sin emitirla' },
  proponer_accion: { nivel: 'PROPONER', modulo: 'M0', descripcion: 'Deja una propuesta para que Nico la apruebe' }
}

/** Las acciones que solo ocurren con una propuesta aprobada. */
export const TIPOS_PROPUESTA = {
  MARCAR_OFERTA_ENVIADA: { porQue: 'va a un cliente y compromete un precio', etiqueta: 'Marcar oferta como enviada' },
  SELECCIONAR_COTIZACION: { porQue: 'decide a quién se le compra', etiqueta: 'Seleccionar cotización' },
  DESCARTAR_COTIZACION: { porQue: 'decide a quién no se le compra', etiqueta: 'Descartar cotización' },
  REGISTRAR_PAGO: { porQue: 'registra plata que salió', etiqueta: 'Registrar pago' },
  CAMBIAR_ETAPA_CLIENTE: { porQue: 'cambia un dato maestro del cliente', etiqueta: 'Cambiar etapa del cliente' }
} as const
export type TipoPropuesta = keyof typeof TIPOS_PROPUESTA

export interface DatosPropuesta {
  tipo: string
  /** El código GESI o el id del registro. */
  objetivo: string
  motivo?: string | null
  etapa?: string | null
  monto?: number | null
  tipoPago?: string | null
  fecha?: string | null
}

export function validarPropuesta(d: DatosPropuesta): string | null {
  if (!(d.tipo in TIPOS_PROPUESTA)) return `No existe la acción ${d.tipo}`
  if (!d.objetivo?.trim()) return 'Falta a qué registro se aplica'
  if (d.tipo === 'DESCARTAR_COTIZACION' && !d.motivo?.trim()) return 'Descartar una cotización pide motivo'
  if (d.tipo === 'CAMBIAR_ETAPA_CLIENTE' && !d.etapa) return 'Falta la etapa nueva'
  if (d.tipo === 'REGISTRAR_PAGO') {
    if (!['ANTICIPO', 'SALDO', 'CARTA_CREDITO'].includes(d.tipoPago ?? '')) return 'El pago es ANTICIPO, SALDO o CARTA_CREDITO'
    if (d.monto != null && !(d.monto > 0)) return 'El monto del pago debe ser mayor que cero'
  }
  if (d.fecha && Number.isNaN(new Date(d.fecha).getTime())) return 'La fecha no se entiende'
  return null
}

// ───────────────────────── Precio y margen ─────────────────────────

/** El margen sobre el precio que deja un monto neto: 1 − costo / precio. */
export function margenDePrecio(costoClp: number, netoClp: number): number | null {
  if (!(costoClp > 0) || !(netoClp > 0)) return null
  return Math.round((1 - costoClp / netoClp) * 1000) / 10
}

/**
 * El monto que da Nico («por tanto dinero») puede venir con o sin IVA; el
 * agente pregunta si no lo sabe. Aquí se pasa a neto.
 */
export function netoDeMonto(monto: number, conIva: boolean, iva = 0.19): number {
  return Math.round(conIva ? monto / (1 + iva) : monto)
}

export function avisoMargen(margenPct: number | null, minimoPct: number | null): string | null {
  if (margenPct == null) return null
  if (margenPct < 0) return `Ese precio queda bajo el costo: pierdes ${Math.abs(margenPct).toLocaleString('es-CL')}% del precio`
  if (minimoPct != null && margenPct < minimoPct) return `Margen ${margenPct.toLocaleString('es-CL')}%, bajo el mínimo de ${minimoPct.toLocaleString('es-CL')}% (Ajustes)`
  return null
}

// ───────────────────────── Fechas dichas en palabras ─────────────────────────

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

/**
 * «Septiembre» sin año es el último septiembre que ya empezó: en enero de
 * 2027, septiembre de 2026. Devuelve el rango [desde, hasta).
 */
export function rangoDeMes(texto: string, hoy: Date): { desde: Date; hasta: Date; etiqueta: string } | null {
  const t = texto.toLowerCase().replace('setiembre', 'septiembre')
  const m = MESES.findIndex((x) => t.includes(x))
  if (m < 0) return null
  const anio = t.match(/\b(20\d\d)\b/)
  const y = anio ? Number(anio[1]) : m <= hoy.getMonth() ? hoy.getFullYear() : hoy.getFullYear() - 1
  return { desde: new Date(y, m, 1), hasta: new Date(y, m + 1, 1), etiqueta: `${MESES[m]} de ${y}` }
}

// ───────────────────────── Fuentes ─────────────────────────

/** Cómo se cita un dato: «GESI-C1, 23 dic 2026». Sin código ni fecha no es una fuente. */
export function fuente(codigo: string | null, fecha: Date | null, extra?: string | null): string {
  return [codigo, fecha ? formatoFecha(fecha) : null, extra].filter(Boolean).join(', ') || 'sin fuente'
}
