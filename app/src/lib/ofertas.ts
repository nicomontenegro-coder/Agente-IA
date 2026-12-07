/**
 * La oferta al cliente (GESI-OF): del precio del proveedor al precio en pesos.
 *
 *   landed en dólares = FOB + costo por contenedor × contenedores
 *   costo en pesos    = landed × dólar observado
 *   precio neto       = costo ÷ (1 − margen)
 *   total             = neto + IVA 19%
 *
 * El flete y la internación van por contenedor y no como un % del FOB: un
 * galpón en tres contenedores paga tres fletes, cueste lo que cueste el acero.
 * El margen es sobre el precio de venta (25% de margen sobre un costo de 75
 * da 100), igual que en la lista de venta.
 *
 * Funciones puras.
 */

export const IVA = 0.19

export const ESTADOS_OFERTA = ['BORRADOR', 'ENVIADA', 'ACEPTADA', 'RECHAZADA'] as const
export type EstadoOferta = (typeof ESTADOS_OFERTA)[number]

export const ETIQUETA_ESTADO_OFERTA: Record<EstadoOferta, string> = {
  BORRADOR: 'Borrador',
  ENVIADA: 'Enviada',
  ACEPTADA: 'Aceptada',
  RECHAZADA: 'Rechazada'
}

export interface CostoOferta {
  fobUsd: number | null
  contenedores: number | null
  costoPorContenedor: number | null
  tipoCambio: number | null
  margenPct: number | null
}

export interface PrecioOferta {
  landedUsd: number
  costoClp: number
  /** Pesos sin decimales. */
  neto: number
  iva: number
  total: number
  /** Lo que queda para GESI: interno, nunca va al documento del cliente. */
  margenClp: number
}

const redondear = (x: number, d: number) => Math.round(x * 10 ** d) / 10 ** d

/** Qué le falta al costeo para tener precio; null si está completo. */
export function faltaParaPrecio(c: CostoOferta): string | null {
  if (c.fobUsd == null || !(c.fobUsd > 0)) return 'Falta el FOB del proveedor'
  if (c.contenedores == null || !Number.isInteger(c.contenedores) || c.contenedores < 0) return 'Falta cuántos contenedores son'
  if (c.contenedores > 0 && (c.costoPorContenedor == null || c.costoPorContenedor < 0)) return 'Falta el costo por contenedor'
  if (c.tipoCambio == null || !(c.tipoCambio > 0)) return 'Falta el dólar observado'
  if (c.margenPct == null || c.margenPct < 0 || c.margenPct >= 100) return 'El margen va entre 0 y 99%'
  return null
}

export function precioOferta(c: CostoOferta): PrecioOferta | null {
  if (faltaParaPrecio(c)) return null
  const landedUsd = redondear(c.fobUsd! + (c.costoPorContenedor ?? 0) * c.contenedores!, 6)
  const costoClp = redondear(landedUsd * c.tipoCambio!, 4)
  const neto = Math.round(costoClp / (1 - c.margenPct! / 100))
  const iva = Math.round(neto * IVA)
  return { landedUsd, costoClp, neto, iva, total: neto + iva, margenClp: Math.round(neto - costoClp) }
}

/** Precio neto por unidad de medida (por m² de galpón): el número con que el cliente compara. */
export function netoPorMedida(neto: number, medida: number | null): number | null {
  return medida != null && medida > 0 ? Math.round(neto / medida) : null
}

/** Hasta qué día vale la oferta. */
export function venceOferta(fecha: Date, validezDias: number): Date {
  const d = new Date(fecha)
  d.setDate(d.getDate() + validezDias)
  return d
}

/**
 * Cuántos días se le dan al cliente, si no se escribe otro número: los que le
 * quedan a la cotización del proveedor. Ofrecer más allá es sostener un
 * precio que el proveedor ya no sostiene. Sin dato del proveedor, quince.
 */
export function validezSugerida(cotizacion: { recibidaEl: Date; validezDias: number | null } | null, hoy = new Date()): { dias: number; origen: string } {
  if (!cotizacion || cotizacion.validezDias == null) return { dias: 15, origen: 'quince días, la cotización del proveedor no dice hasta cuándo vale' }
  const vence = venceOferta(cotizacion.recibidaEl, cotizacion.validezDias)
  const dia = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
  const dias = Math.round((dia(vence) - dia(hoy)) / 86400000)
  if (dias <= 0) return { dias: 0, origen: 'la cotización del proveedor ya venció: pídele que la confirme antes de ofertar' }
  return { dias, origen: `los días que le quedan a la cotización del proveedor` }
}

/** Texto de varias líneas → una lista, sin líneas vacías ni viñetas escritas a mano. */
export function renglones(texto: string | null | undefined): string[] {
  return (texto ?? '')
    .split('\n')
    .map((l) => l.replace(/^\s*[-•*·]\s*/, '').trim())
    .filter(Boolean)
}

export interface LineaOferta {
  grupo: string | null
  descripcion: string
  especificacion: string | null
  cantidad: number | null
  unidad: string | null
}

/** Las líneas agrupadas en el orden en que se escribieron, para el documento. */
export function porGrupo<T extends { grupo: string | null }>(lineas: T[]): { grupo: string | null; lineas: T[] }[] {
  const grupos: { grupo: string | null; lineas: T[] }[] = []
  for (const l of lineas) {
    const g = l.grupo?.trim() || null
    const ultimo = grupos[grupos.length - 1]
    if (ultimo && ultimo.grupo === g) ultimo.lineas.push(l)
    else grupos.push({ grupo: g, lineas: [l] })
  }
  return grupos
}

/**
 * Del desglose del proveedor a las líneas de la oferta: se copia lo que se
 * entrega y cuánto, nunca el precio. Las líneas de gastos (embalaje, flete
 * interno) no son algo que el cliente reciba, y se dejan fuera.
 */
export function lineasDesdeDesglose(desglose: { descripcion: string; unidad: string | null; cantidad: number | null }[]): LineaOferta[] {
  const gasto = /packing|package|packaging|freight|inland|transport|loading|embalaje|flete|transporte|carga|document|fee|tax|commission/i
  return desglose
    .filter((d) => !gasto.test(d.descripcion))
    .map((d) => ({ grupo: null, descripcion: d.descripcion.trim(), especificacion: null, cantidad: d.cantidad, unidad: d.unidad?.trim() || null }))
}

