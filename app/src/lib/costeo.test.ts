/**
 * Pruebas del costeo: la traducción entre lo guardado y el motor de Importa.
 * El motor tiene sus propias pruebas (costing.test.ts, pronostico.test.ts).
 * Correr con:  npx tsx src/lib/costeo.test.ts
 *
 * Caso real: galpón de 38 × 19 m para Puerto Natales, Xinghe, FOB 48.459,93
 * en tres contenedores de 40', US$ 8.000 de flete e internación por contenedor.
 */

import { landedDe, faltaEnCosteo, arancelSugerido, itemsDesdeCotizacion, type DatosCosteo } from './costeo'
import { igual, grupo, terminar } from './prueba'

const galpon: DatosCosteo = {
  tipoCambio: 1035.9,
  contenedores: 3,
  viaZonaFranca: false,
  incertidumbrePrecio: 0,
  incertidumbreCostos: 0,
  items: [{ id: 'g', nombre: 'Galpón 38 × 19 × 8 m', cantidad: 1, unidad: 'conjunto', precioUnitario: 48459.93, moneda: 'USD', incoterm: 'FOB', arancel: 0 }],
  costos: [{ id: 'f', etapa: 'FLETE', descripcion: 'Flete e internación hasta Puerto Natales', base: 'MONTO', monto: 8000, moneda: 'USD', porContenedor: true }]
}

grupo('El landed del galpón')
const l = landedDe(galpon)!
igual('FOB + 3 contenedores × 8.000 = 72.459,93', l.usd, 72459.93)
igual('en pesos, al dólar del costeo', l.clp, 75061241.487, 0.01)
igual('sin incertidumbre el rango es un solo número', [l.bajoUsd, l.altoUsd].map((x) => Math.round(x * 100) / 100), [72459.93, 72459.93])
igual('el IVA de importación no es costo: se recupera', l.resultado.totales.costoTotalConIva - l.usd > 0, true)
igual('un cuarto contenedor suma 8.000', landedDe({ ...galpon, contenedores: 4 })!.usd - l.usd, 8000)

grupo('El arancel entra al landed sobre el CIF')
const conArancel = landedDe({ ...galpon, items: [{ ...galpon.items[0], arancel: 0.06 }] })!
igual('6% del CIF de 72.459,93 son 4.347,60', conArancel.usd - l.usd, 4347.6)

grupo('Costos que no van por contenedor')
const conAgente = landedDe({ ...galpon, costos: [...galpon.costos, { id: 'a', etapa: 'AGENTE_ADUANA', descripcion: 'Honorarios del agente de aduana', base: 'MONTO', monto: 518000, moneda: 'CLP', porContenedor: false }] })!
igual('un costo en pesos se pasa a dólares con el dólar del costeo (518.000 ÷ 1.035,9 = 500,05)', conAgente.usd - l.usd, 500.05, 0.01)
const conSeguro = landedDe({ ...galpon, costos: [...galpon.costos, { id: 's', etapa: 'SEGURO', descripcion: 'Seguro', base: 'CFR', monto: 0.5, moneda: 'USD', porContenedor: true }] })!
igual('un porcentaje no se multiplica por contenedor: 0,5% del CFR 72.459,93', conSeguro.usd - l.usd, 362.3, 0.01)

grupo('Rango de pronóstico')
const incierto = landedDe({ ...galpon, incertidumbreCostos: 0.1 })!
igual('flete ±10%: 3 × 8.000 se mueve 2.400 hacia cada lado', [incierto.altoUsd - incierto.usd, incierto.usd - incierto.bajoUsd].map((x) => Math.round(x)), [2400, 2400])

grupo('Sin un dato no hay landed, y se dice cuál')
igual('sin dólar', faltaEnCosteo({ ...galpon, tipoCambio: null }), 'Falta el dólar observado')
igual('sin productos', faltaEnCosteo({ ...galpon, items: [] }), 'Falta al menos un producto con su precio')
igual('costo por contenedor con cero contenedores', faltaEnCosteo({ ...galpon, contenedores: 0 }), 'Hay costos por contenedor, pero el costeo dice cero contenedores')
igual('un yuan no se costea sin su tipo de cambio', faltaEnCosteo({ ...galpon, items: [{ ...galpon.items[0], moneda: 'CNY' }] })?.startsWith('Solo se costea en dólares o pesos'), true)
igual('incompleto no da landed', landedDe({ ...galpon, tipoCambio: null }), null)

grupo('Arancel según el origen')
igual('China: 0% con TLC', arancelSugerido('China').tasa, 0)
igual('sin país: el general de 6%', arancelSugerido(null).tasa, 0.06)

grupo('Productos desde la cotización')
const compra = { titulo: 'Galpón 38 × 19 × 8 m', lineas: [{ id: 'L1', descripcion: 'Steel structure warehouse', cantidad: 1, unidad: 'set' }] }
const xinghe = { moneda: 'USD', incoterm: 'FOB', totalDocumento: 48459.93, gastosDocumento: null, lineas: [{ compraLineaId: 'L1', precioUnitario: 48459.93 }] }
igual('con precio por línea, una fila por lo que pidió GESI', itemsDesdeCotizacion(compra, xinghe, 0).map((i) => [i.nombre, i.cantidad, i.precioUnitario]), [['Steel structure warehouse', 1, 48459.93]])
const sinLinea = { ...xinghe, lineas: [{ compraLineaId: 'L1', precioUnitario: null }] }
igual('sin precio por línea, el total del documento como un conjunto', itemsDesdeCotizacion(compra, sinLinea, 0).map((i) => [i.nombre, i.unidad, i.precioUnitario]), [['Galpón 38 × 19 × 8 m', 'conjunto', 48459.93]])
igual('los gastos hasta FOB no van en el precio: van como costo aparte', itemsDesdeCotizacion(compra, { ...sinLinea, incoterm: 'EXW', gastosDocumento: 459.93 }, 0)[0].precioUnitario, 48000)

terminar()
