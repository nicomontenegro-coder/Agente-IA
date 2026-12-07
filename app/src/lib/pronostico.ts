/**
 * Rango de pronóstico: cuánto puede moverse el costo si los datos no están
 * confirmados.
 *
 * Cuando un cliente pregunta "¿cuánto me saldría?", casi nunca tienes todo
 * firme: la cotización es referencial, el flete es de hace un mes, el dólar se
 * mueve. En vez de un número falsamente exacto, se corre el costeo tres veces:
 *
 *   bajo      = todo a favor: precio −p%, gastos −g%, dólar −c%
 *   probable  = los datos tal como están
 *   alto      = todo en contra: precio +p%, gastos +g%, dólar +c%
 *
 * Los tres se mueven juntos a propósito: es el peor y el mejor caso
 * razonable, no un promedio estadístico. El arancel y el IVA son tasas fijas,
 * así que se mueven solos con el Valor CIF.
 *
 * El tipo de cambio afecta la conversión a la moneda en que ves el resultado
 * (USD → CLP): "¿cuántos pesos me cuesta si el dólar sube 5%?".
 */

import { calcularCosteo, type CostingInput, type CostingResult } from './costing'

export interface Incertidumbre {
  /** Fracción: 0.05 = ±5%. */
  precio: number
  costos: number
  cambio: number
}

export const SIN_INCERTIDUMBRE: Incertidumbre = { precio: 0, costos: 0, cambio: 0 }

export function hayIncertidumbre(i: Incertidumbre): boolean {
  return i.precio > 0 || i.costos > 0 || i.cambio > 0
}

export interface Escenario {
  resultado: CostingResult
  /** Multiplica montos en moneda base para verlos en la moneda de vista. */
  factorVista: number
}

export interface Rango {
  bajo: Escenario
  probable: Escenario
  alto: Escenario
}

function escenario(input: CostingInput, inc: Incertidumbre, signo: -1 | 0 | 1): Escenario {
  const f = (x: number) => 1 + signo * x
  const resultado = calcularCosteo({
    ...input,
    items: input.items.map((i) => ({ ...i, precioUnitario: i.precioUnitario * f(inc.precio) })),
    costos: input.costos.map((c) => ({ ...c, monto: c.monto * f(inc.costos) }))
  })
  // Si la vista es la misma moneda base, el tipo de cambio no aplica.
  const aplicaCambio = resultado.monedaVisualizacion !== resultado.monedaBase
  return {
    resultado,
    factorVista: resultado.factorVisualizacion * (aplicaCambio ? f(inc.cambio) : 1)
  }
}

export function calcularRango(input: CostingInput, inc: Incertidumbre): Rango {
  return {
    bajo: escenario(input, inc, -1),
    probable: escenario(input, inc, 0),
    alto: escenario(input, inc, 1)
  }
}

/** Costo unitario sin IVA de un ítem en los tres escenarios, en moneda de vista. */
export function unitarioEnRango(r: Rango, itemId: string) {
  const de = (e: Escenario) =>
    (e.resultado.items.find((i) => i.itemId === itemId)?.costoUnitarioSinIva ?? 0) * e.factorVista
  return { bajo: de(r.bajo), probable: de(r.probable), alto: de(r.alto) }
}

/** Costo unitario sin IVA de un ítem en los tres escenarios, en moneda base. */
export function unitarioBaseEnRango(r: Rango, itemId: string) {
  const de = (e: Escenario) =>
    e.resultado.items.find((i) => i.itemId === itemId)?.costoUnitarioSinIva ?? 0
  return { bajo: de(r.bajo), probable: de(r.probable), alto: de(r.alto) }
}
