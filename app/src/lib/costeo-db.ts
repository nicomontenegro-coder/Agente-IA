/**
 * La lectura del costeo y de la oferta, en un solo lugar. El costeo, la
 * oferta, el documento del cliente y la ficha del cliente leen aquí con el
 * mismo `include` y la misma conversión, para que nunca digan dos landed
 * distintos del mismo negocio.
 */

import type { Prisma } from '@prisma/client'

import { landedDe, type DatosCosteo, type Landed } from './costeo'
import type { CostoOferta } from './ofertas'

const ORDEN = { orderBy: { posicion: 'asc' as const } }

export const INCLUDE_COSTEO = { items: ORDEN, costos: ORDEN } satisfies Prisma.CosteoInclude

/** Lo que trae una oferta para tener precio. */
export const INCLUDE_PRECIO_OFERTA = { costeo: { include: INCLUDE_COSTEO } } satisfies Prisma.OfertaInclude

export type CosteoCompleto = Prisma.CosteoGetPayload<{ include: typeof INCLUDE_COSTEO }>

/** De la fila de la base al modelo, campo por campo. */
export function datosCosteo(c: CosteoCompleto): DatosCosteo {
  return {
    tipoCambio: c.tipoCambio,
    contenedores: c.contenedores,
    viaZonaFranca: c.viaZonaFranca,
    incertidumbrePrecio: c.incertidumbrePrecio,
    incertidumbreCostos: c.incertidumbreCostos,
    items: c.items.map((i) => ({
      id: i.id,
      nombre: i.nombre,
      cantidad: i.cantidad,
      unidad: i.unidad,
      precioUnitario: i.precioUnitario,
      moneda: i.moneda,
      incoterm: i.incoterm,
      arancel: i.arancel
    })),
    costos: c.costos.map((x) => ({
      id: x.id,
      etapa: x.etapa,
      descripcion: x.descripcion,
      base: x.base,
      monto: x.monto,
      moneda: x.moneda,
      porContenedor: x.porContenedor
    }))
  }
}

export function landedDeCosteo(c: CosteoCompleto): Landed | null {
  return landedDe(datosCosteo(c))
}

/** Lo que necesita `precioOferta`: el landed y el dólar del costeo, el margen de la oferta. */
export function costoDeOferta(o: { margenPct: number | null; costeo: CosteoCompleto | null }): CostoOferta {
  const landed = o.costeo ? landedDeCosteo(o.costeo) : null
  return { landedUsd: landed?.usd ?? null, tipoCambio: o.costeo?.tipoCambio ?? null, margenPct: o.margenPct }
}

/** Un costeo queda fijo cuando una oferta que sale de él ya la vio el cliente. */
export function costeoCongelado(ofertas: { estado: string }[]): boolean {
  return ofertas.some((o) => o.estado !== 'BORRADOR')
}
