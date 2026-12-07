/**
 * Pruebas del rango de pronóstico. Correr con:  npx tsx src/lib/pronostico.test.ts
 */

import type { CostingInput } from './costing'
import { calcularRango, unitarioEnRango, unitarioBaseEnRango, hayIncertidumbre } from './pronostico'

let pasadas = 0
let fallidas = 0

function igual(nombre: string, actual: number | boolean, esperado: number | boolean, tol = 0.01) {
  const ok =
    typeof actual === 'number' && typeof esperado === 'number'
      ? Math.abs(actual - esperado) < tol
      : actual === esperado
  if (ok) {
    pasadas++
    console.log(`  ✓ ${nombre}: ${actual}`)
  } else {
    fallidas++
    console.log(`  ✗ ${nombre}: esperaba ${esperado}, obtuve ${actual}`)
  }
}

// 100 unidades FOB a US$10, flete US$200, arancel 6%. Vista en CLP a 1.000.
//   CIF = 1.000 + 200 = 1.200 → arancel 72 → costo 1.272 → US$12,72 c/u
const entrada: CostingInput = {
  items: [
    { id: 'a', nombre: 'A', cantidad: 100, precioUnitario: 10, moneda: 'USD', incoterm: 'FOB', arancel: 0.06 }
  ],
  costos: [
    { id: 'f', etapa: 'FLETE', descripcion: 'Flete', monto: 200, moneda: 'USD', alcance: 'COMPARTIDO' }
  ],
  iva: 0.19,
  fx: { base: 'USD', rates: { USD: 1, CLP: 0.001 } },
  baseProrrateo: 'VALOR',
  monedaVisualizacion: 'CLP'
}

console.log('\nSin incertidumbre, los tres escenarios son iguales')
const plano = calcularRango(entrada, { precio: 0, costos: 0, cambio: 0 })
const u0 = unitarioBaseEnRango(plano, 'a')
igual('probable US$12,72', u0.probable, 12.72)
igual('bajo = probable', u0.bajo, 12.72)
igual('alto = probable', u0.alto, 12.72)
igual('hayIncertidumbre en cero', hayIncertidumbre({ precio: 0, costos: 0, cambio: 0 }), false)

console.log('\nPrecio ±10% y flete ±20%, en USD')
const r = calcularRango(entrada, { precio: 0.1, costos: 0.2, cambio: 0 })
const u = unitarioBaseEnRango(r, 'a')
// Alto: 1.100 + 240 = 1.340 → × 1,06 = 1.420,4 → 14,204
igual('alto', u.alto, 14.204)
// Bajo: 900 + 160 = 1.060 → × 1,06 = 1.123,6 → 11,236
igual('bajo', u.bajo, 11.236)
igual('probable no se mueve', u.probable, 12.72)

console.log('\nDólar ±5%, en CLP')
const c = calcularRango(entrada, { precio: 0, costos: 0, cambio: 0.05 })
const uc = unitarioEnRango(c, 'a')
// 12,72 USD × 1.000 = 12.720 CLP; ±5% → 12.084 y 13.356
igual('probable CLP', uc.probable, 12720, 0.5)
igual('alto CLP (dólar +5%)', uc.alto, 13356, 0.5)
igual('bajo CLP (dólar −5%)', uc.bajo, 12084, 0.5)
igual('en USD el dólar no mueve nada', unitarioBaseEnRango(c, 'a').alto, 12.72)

console.log('\nTodo junto')
const t = calcularRango(entrada, { precio: 0.1, costos: 0.2, cambio: 0.05 })
// 14,204 × 1.000 × 1,05 = 14.914,2
igual('alto CLP', unitarioEnRango(t, 'a').alto, 14914.2, 0.5)

console.log(`\n${'─'.repeat(50)}\n${pasadas} pasadas, ${fallidas} fallidas\n${'─'.repeat(50)}`)
if (fallidas > 0) process.exit(1)
