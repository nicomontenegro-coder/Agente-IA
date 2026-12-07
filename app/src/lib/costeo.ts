/**
 * El costeo (GESI-C): de la cotización del proveedor al landed estimado.
 *
 * El cálculo es el motor de Importa (costing.ts y pronostico.ts, traídos sin
 * cambios). Aquí solo se traduce lo guardado a la entrada del motor y se lee
 * su resultado, para que el costeo, la oferta y la compra digan el mismo
 * número (una sola función: `landedDe`).
 *
 * Lo que agrega esta app: un costo puede ir «por contenedor». El flete y la
 * internación se cotizan así —un galpón en tres contenedores paga tres
 * fletes— y escribirlos ya multiplicados obliga a recalcular a mano cuando
 * cambia la cantidad de contenedores.
 *
 * Funciones puras.
 */

import type { CostingInput, CostingResult, BaseCosto } from './costing'
import { calcularRango } from './pronostico'
import { INCOTERMS, STAGES, type Incoterm, type Stage } from './incoterms'

export const IVA_IMPORTACION = 0.19

export interface ItemCosteo {
  id: string
  nombre: string
  cantidad: number
  unidad: string | null
  precioUnitario: number
  moneda: string
  incoterm: string
  /** Fracción: 0,06 = 6%. */
  arancel: number
}

export interface CostoCosteo {
  id: string
  etapa: string
  descripcion: string
  /** MONTO, FOB, CFR o CIF (estas tres, en %). */
  base: string
  monto: number
  /** USD o CLP. */
  moneda: string
  porContenedor: boolean
}

export interface DatosCosteo {
  /** Pesos por dólar, congelado en el costeo. */
  tipoCambio: number | null
  contenedores: number
  viaZonaFranca: boolean
  /** Fracciones: 0,05 = ±5%. */
  incertidumbrePrecio: number
  incertidumbreCostos: number
  items: ItemCosteo[]
  costos: CostoCosteo[]
}

export interface Landed {
  /** Costo puesto en destino sin IVA (el IVA de importación se recupera). */
  usd: number
  clp: number
  /** Rango de pronóstico, en dólares; igual a `usd` si nada es incierto. */
  bajoUsd: number
  altoUsd: number
  resultado: CostingResult
}

const esIncoterm = (x: string): x is Incoterm => (INCOTERMS as readonly string[]).includes(x)
const esEtapa = (x: string): x is Stage => (STAGES as readonly string[]).includes(x)
const esBase = (x: string): x is BaseCosto => ['MONTO', 'FOB', 'CFR', 'CIF'].includes(x)

/** Qué le falta al costeo para calcular; null si está completo. */
export function faltaEnCosteo(c: DatosCosteo): string | null {
  if (c.tipoCambio == null || !(c.tipoCambio > 0)) return 'Falta el dólar observado'
  if (c.items.length === 0) return 'Falta al menos un producto con su precio'
  const malo = c.items.find((i) => !(i.cantidad > 0) || !(i.precioUnitario > 0))
  if (malo) return `«${malo.nombre}» necesita cantidad y precio`
  const sinIncoterm = c.items.find((i) => !esIncoterm(i.incoterm))
  if (sinIncoterm) return `«${sinIncoterm.nombre}» tiene un incoterm desconocido`
  const moneda = [...c.items, ...c.costos].find((x) => x.moneda !== 'USD' && x.moneda !== 'CLP')
  if (moneda) return `Solo se costea en dólares o pesos: «${'nombre' in moneda ? moneda.nombre : moneda.descripcion}» está en ${moneda.moneda}`
  const costoMalo = c.costos.find((x) => !esEtapa(x.etapa) || !esBase(x.base))
  if (costoMalo) return `«${costoMalo.descripcion}» tiene una etapa o base desconocida`
  if (c.costos.some((x) => x.porContenedor) && !(c.contenedores > 0)) return 'Hay costos por contenedor, pero el costeo dice cero contenedores'
  return null
}

/** Lo guardado, como lo pide el motor de Importa. */
export function entradaMotor(c: DatosCosteo): CostingInput {
  return {
    items: c.items.map((i) => ({
      id: i.id,
      nombre: i.nombre,
      cantidad: i.cantidad,
      precioUnitario: i.precioUnitario,
      moneda: i.moneda,
      incoterm: i.incoterm as Incoterm,
      arancel: i.arancel
    })),
    costos: c.costos.map((x) => ({
      id: x.id,
      etapa: x.etapa as Stage,
      descripcion: x.descripcion,
      // Un porcentaje no se multiplica por contenedor: ya escala con la carga.
      monto: x.porContenedor && x.base === 'MONTO' ? x.monto * c.contenedores : x.monto,
      moneda: x.moneda,
      base: x.base as BaseCosto,
      alcance: 'COMPARTIDO' as const
    })),
    iva: IVA_IMPORTACION,
    viaZonaFranca: c.viaZonaFranca,
    fx: { base: 'USD', rates: { USD: 1, CLP: 1 / c.tipoCambio! } },
    baseProrrateo: 'VALOR',
    monedaVisualizacion: 'CLP'
  }
}

/** El landed del costeo: el número que usa la oferta. */
export function landedDe(c: DatosCosteo): Landed | null {
  if (faltaEnCosteo(c)) return null
  const entrada = entradaMotor(c)
  const r = calcularRango(entrada, { precio: c.incertidumbrePrecio, costos: c.incertidumbreCostos, cambio: 0 })
  const usd = r.probable.resultado.totales.costoTotalSinIva
  return {
    usd,
    clp: usd * c.tipoCambio!,
    bajoUsd: r.bajo.resultado.totales.costoTotalSinIva,
    altoUsd: r.alto.resultado.totales.costoTotalSinIva,
    resultado: r.probable.resultado
  }
}

/**
 * El arancel que corresponde por el origen, dicho con su porqué. China tiene
 * TLC con Chile: 0% presentando el certificado de origen. Sin TLC conocido,
 * el general de 6%. Es una sugerencia: se corrige en el costeo.
 */
export function arancelSugerido(pais: string | null): { tasa: number; origen: string } {
  const p = (pais ?? '').trim().toLowerCase()
  if (/china|^cn$/.test(p)) return { tasa: 0, origen: '0%: TLC Chile–China, con certificado de origen' }
  return { tasa: 0.06, origen: '6%: arancel general; revisa si hay TLC con el país de origen' }
}

interface CotizacionParaCostear {
  moneda: string
  incoterm: string
  totalDocumento: number | null
  gastosDocumento: number | null
  lineas: { compraLineaId: string; precioUnitario: number | null }[]
}

/**
 * Los productos del costeo salen de lo que pidió GESI con el precio que le
 * puso el proveedor. Si falta algún precio por línea pero el documento trae
 * total, el costeo se arma con el total: el cliente compra el conjunto.
 */
export function itemsDesdeCotizacion(
  compra: { titulo: string; lineas: { id: string; descripcion: string; cantidad: number; unidad: string }[] },
  cot: CotizacionParaCostear,
  arancel: number
): Omit<ItemCosteo, 'id'>[] {
  const base = { moneda: cot.moneda, incoterm: cot.incoterm, arancel }
  const conPrecio = compra.lineas.map((l) => ({ l, precio: cot.lineas.find((x) => x.compraLineaId === l.id)?.precioUnitario ?? null }))
  if (conPrecio.length > 0 && conPrecio.every((x) => x.precio != null)) {
    return conPrecio.map(({ l, precio }) => ({ ...base, nombre: l.descripcion, cantidad: l.cantidad, unidad: l.unidad, precioUnitario: precio! }))
  }
  // El total del documento incluye los gastos hasta FOB: esos van como costo aparte.
  const total = cot.totalDocumento != null ? cot.totalDocumento - (cot.gastosDocumento ?? 0) : null
  if (total != null && total > 0) return [{ ...base, nombre: compra.titulo, cantidad: 1, unidad: 'conjunto', precioUnitario: total }]
  return []
}
