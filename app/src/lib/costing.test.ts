/**
 * Pruebas del motor de costeo.
 *
 * Cada caso está calculado a mano en el comentario, para que puedas
 * verificar tú mismo que los números son los correctos.
 *
 * Correr con:  npx tsx src/lib/costing.test.ts
 */

import { calcularCosteo, type CostingInput, type CostLine } from './costing'

let pasadas = 0
let fallidas = 0

function cerca(a: number, b: number, tol = 0.01): boolean {
  return Math.abs(a - b) < tol
}

function checkTexto(nombre: string, actual: string, esperado: string) {
  if (actual === esperado) {
    pasadas++
    console.log(`  ✓ ${nombre}: ${actual}`)
  } else {
    fallidas++
    console.log(`  ✗ ${nombre}: esperaba ${esperado}, obtuve ${actual}`)
  }
}

function check(nombre: string, actual: number, esperado: number, tol = 0.01) {
  if (cerca(actual, esperado, tol)) {
    pasadas++
    console.log(`  ✓ ${nombre}: ${actual.toFixed(2)}`)
  } else {
    fallidas++
    console.log(`  ✗ ${nombre}: esperaba ${esperado.toFixed(2)}, obtuve ${actual.toFixed(2)}`)
  }
}

const FX = { base: 'USD', rates: { USD: 1, CLP: 0.001, EUR: 1.08, CNY: 0.14 } }

const costo = (
  id: string,
  etapa: CostLine['etapa'],
  monto: number,
  alcance: CostLine['alcance'] = 'COMPARTIDO',
  itemId?: string
): CostLine => ({
  id,
  etapa,
  descripcion: id,
  monto,
  moneda: 'USD',
  alcance,
  itemId
})

// ══════════════════════════════════════════════════════════════════
console.log('\n▸ Caso 1 — FOB simple')
// 100 u × USD 10 = 1.000 FOB
// + flete 800 + seguro 50            → CIF = 1.850
// arancel 6% de 1.850                → 111,00
// IVA 19% de (1.850 + 111)           → 372,59
// gastos locales: agente 200 + transporte 150 = 350
// costo sin IVA = 1.850 + 111 + 350  → 2.311,00   → unitario 23,11
// ══════════════════════════════════════════════════════════════════
{
  const input: CostingInput = {
    items: [
      {
        id: 'a',
        nombre: 'Producto A',
        cantidad: 100,
        precioUnitario: 10,
        moneda: 'USD',
        incoterm: 'FOB',
        arancel: 0.06
      }
    ],
    costos: [
      costo('flete', 'FLETE', 800),
      costo('seguro', 'SEGURO', 50),
      costo('agente', 'AGENTE_ADUANA', 200),
      costo('transporte', 'TRANSPORTE_DESTINO', 150)
    ],
    iva: 0.19,
    fx: FX,
    baseProrrateo: 'VALOR'
  }

  const r = calcularCosteo(input)
  const i = r.items[0]
  check('Valor CIF', i.valorCif, 1850)
  check('Arancel', i.arancel, 111)
  check('IVA', i.iva, 372.59)
  check('Costo total sin IVA', i.costoTotalSinIva, 2311)
  check('Costo unitario sin IVA', i.costoUnitarioSinIva, 23.11)
  check('Factor sobrecosto', i.factorSobrecosto, 2.311)
  // El resumen mostraba la cantidad y el total de la línea, pero no el
  // unitario que los une: no había cómo cuadrar 1.000 contra el PDF. El
  // unitario viaja tal como se cotizó, sin convertir ni redondear.
  check('El unitario cotizado llega entero al resumen', i.precioUnitario, 10)
  checkTexto('…y con su moneda', i.moneda, 'USD')
  check('cantidad × unitario es el precio de lista', i.cantidad * i.precioUnitario, i.valorCotizado)
}

// ══════════════════════════════════════════════════════════════════
console.log('\n▸ Caso 2 — EXW equivalente da el mismo CIF que el FOB')
// El proveedor cotiza EXW 9,00 en vez de FOB 10,00, y tú pagas los
// gastos de origen: 50 + 30 + 20 = 100.  900 + 100 = 1.000 = el FOB.
// Todo lo demás igual → debe dar exactamente el mismo costo.
// Esta es la prueba de que se pueden comparar incoterms distintos.
// ══════════════════════════════════════════════════════════════════
{
  const r = calcularCosteo({
    items: [
      {
        id: 'a',
        nombre: 'Producto A',
        cantidad: 100,
        precioUnitario: 9,
        moneda: 'USD',
        incoterm: 'EXW',
        arancel: 0.06
      }
    ],
    costos: [
      costo('inland-origen', 'TRANSPORTE_ORIGEN', 50),
      costo('despacho', 'DESPACHO_EXPO', 30),
      costo('thc-origen', 'THC_ORIGEN', 20),
      costo('flete', 'FLETE', 800),
      costo('seguro', 'SEGURO', 50),
      costo('agente', 'AGENTE_ADUANA', 200),
      costo('transporte', 'TRANSPORTE_DESTINO', 150)
    ],
    iva: 0.19,
    fx: FX,
    baseProrrateo: 'VALOR'
  })
  const i = r.items[0]
  check('Valor CIF (igual al FOB)', i.valorCif, 1850)
  check('Costo unitario sin IVA', i.costoUnitarioSinIva, 23.11)
}

// ══════════════════════════════════════════════════════════════════
console.log('\n▸ Caso 3 — DDP: despejar el CIF escondido en el precio')
// El proveedor cotiza DDP puerta a puerta, todo incluido:
//   CIF 1.850 + arancel 111 + IVA 372,59 + THC dest 100 + agente 200
//   + transporte 150  =  USD 2.783,59
// Deducciones conocidas: 100 + 200 + 150 = 450
//   CIF = (2.783,59 - 450) / (1,06 × 1,19) = 2.333,59 / 1,2614 = 1.850
// Debe recuperar el CIF original.
// ══════════════════════════════════════════════════════════════════
{
  const r = calcularCosteo({
    items: [
      {
        id: 'a',
        nombre: 'Producto A',
        cantidad: 100,
        precioUnitario: 27.8359,
        moneda: 'USD',
        incoterm: 'DDP',
        arancel: 0.06,
        deducciones: {
          THC_DESTINO: 100,
          AGENTE_ADUANA: 200,
          TRANSPORTE_DESTINO: 150
        }
      }
    ],
    costos: [],
    iva: 0.19,
    fx: FX,
    baseProrrateo: 'VALOR'
  })
  const i = r.items[0]
  check('Valor CIF despejado', i.valorCif, 1850, 0.05)
  check('Arancel', i.arancel, 111, 0.05)
  check('IVA', i.iva, 372.59, 0.05)
}

// ══════════════════════════════════════════════════════════════════
console.log('\n▸ Caso 4 — Prorrateo por valor entre dos productos')
// Producto A: 100 u × USD 10 = 1.000  (75% del valor)
// Producto B:  50 u × USD  6 =   333,33... usamos 100 u × 3,3333 → simplifiquemos:
// A = 1.000, B = 1.000/3 ≈ 333,33  → total 1.333,33
// Flete compartido 800 → A: 600 (75%), B: 200 (25%)
// ══════════════════════════════════════════════════════════════════
{
  const r = calcularCosteo({
    items: [
      {
        id: 'a', nombre: 'A', cantidad: 100, precioUnitario: 10,
        moneda: 'USD', incoterm: 'FOB', arancel: 0
      },
      {
        id: 'b', nombre: 'B', cantidad: 100, precioUnitario: 3.3333333,
        moneda: 'USD', incoterm: 'FOB', arancel: 0
      }
    ],
    costos: [costo('flete', 'FLETE', 800)],
    iva: 0.19,
    fx: FX,
    baseProrrateo: 'VALOR'
  })
  check('A recibe 75% del flete', r.items[0].porEtapa.FLETE ?? 0, 600)
  check('B recibe 25% del flete', r.items[1].porEtapa.FLETE ?? 0, 200)
  check('CIF de A', r.items[0].valorCif, 1600)
  check('CIF de B', r.items[1].valorCif, 533.33)
}

// ══════════════════════════════════════════════════════════════════
console.log('\n▸ Caso 5 — Prorrateo por volumen (carga voluminosa y barata)')
// A: barato pero ocupa mucho → debe cargar la mayor parte del flete.
// A: 100 u × 0,3 m³ = 30 m³ (75%)   B: 100 u × 0,1 m³ = 10 m³ (25%)
// ══════════════════════════════════════════════════════════════════
{
  const r = calcularCosteo({
    items: [
      {
        id: 'a', nombre: 'A', cantidad: 100, precioUnitario: 3,
        moneda: 'USD', incoterm: 'FOB', arancel: 0, volumenCbm: 0.3
      },
      {
        id: 'b', nombre: 'B', cantidad: 100, precioUnitario: 10,
        moneda: 'USD', incoterm: 'FOB', arancel: 0, volumenCbm: 0.1
      }
    ],
    costos: [costo('flete', 'FLETE', 800)],
    iva: 0.19,
    fx: FX,
    baseProrrateo: 'VOLUMEN'
  })
  check('A (voluminoso) carga 75% del flete', r.items[0].porEtapa.FLETE ?? 0, 600)
  check('B carga 25% del flete', r.items[1].porEtapa.FLETE ?? 0, 200)
}

// ══════════════════════════════════════════════════════════════════
console.log('\n▸ Caso 6 — Multi-moneda: cotización en CNY, costo en CLP')
// 100 u × CNY 70 = CNY 7.000 → × 0,14 = USD 980
// + flete EUR 500 → × 1,08 = USD 540    → CIF = USD 1.520
// arancel 0, IVA 19% → 288,80
// visualización en CLP: 1 CLP = 0,001 USD → factor 1.000
// ══════════════════════════════════════════════════════════════════
{
  const r = calcularCosteo({
    items: [
      {
        id: 'a', nombre: 'A', cantidad: 100, precioUnitario: 70,
        moneda: 'CNY', incoterm: 'FOB', arancel: 0
      }
    ],
    costos: [{
      id: 'f', etapa: 'FLETE', descripcion: 'flete',
      monto: 500, moneda: 'EUR', alcance: 'COMPARTIDO'
    }],
    iva: 0.19,
    fx: FX,
    baseProrrateo: 'VALOR',
    monedaVisualizacion: 'CLP'
  })
  const i = r.items[0]
  check('Valor CIF en USD', i.valorCif, 1520)
  check('IVA en USD', i.iva, 288.8)
  check('Factor a CLP', r.factorVisualizacion, 1000)
  check('Costo unitario en CLP', i.costoUnitarioSinIva * r.factorVisualizacion, 15200)
}

// ══════════════════════════════════════════════════════════════════
console.log('\n▸ Caso 7 — Advertencias que evitan errores caros')
// ══════════════════════════════════════════════════════════════════
{
  // 7a: cobrar flete sobre un CIF es contar dos veces
  const r1 = calcularCosteo({
    items: [{
      id: 'a', nombre: 'A', cantidad: 10, precioUnitario: 100,
      moneda: 'USD', incoterm: 'CIF', arancel: 0
    }],
    costos: [costo('flete', 'FLETE', 500)],
    iva: 0.19, fx: FX, baseProrrateo: 'VALOR'
  })
  const avisaDoble = r1.advertencias.some((a) => a.includes('dos veces'))
  console.log(avisaDoble ? '  ✓ Detecta doble cobro de flete en CIF' : '  ✗ No detectó el doble cobro')
  avisaDoble ? pasadas++ : fallidas++

  // 7b: un DAP sin deducciones infla la base aduanera
  const r2 = calcularCosteo({
    items: [{
      id: 'a', nombre: 'A', cantidad: 10, precioUnitario: 100,
      moneda: 'USD', incoterm: 'DAP', arancel: 0.06
    }],
    costos: [],
    iva: 0.19, fx: FX, baseProrrateo: 'VALOR'
  })
  const avisaDap = r2.advertencias.some((a) => a.includes('sobreestimado'))
  console.log(avisaDap ? '  ✓ Advierte DAP sin deducciones' : '  ✗ No advirtió sobre el DAP')
  avisaDap ? pasadas++ : fallidas++

  // 7c: un EXW sin gastos de origen se ve más barato de lo que es
  const r3 = calcularCosteo({
    items: [
      {
        id: 'a', nombre: 'A', cantidad: 100, precioUnitario: 10,
        moneda: 'USD', incoterm: 'FOB', arancel: 0
      },
      {
        id: 'b', nombre: 'B', cantidad: 100, precioUnitario: 9,
        moneda: 'USD', incoterm: 'EXW', arancel: 0
      }
    ],
    costos: [costo('flete', 'FLETE', 800)],
    iva: 0.19, fx: FX, baseProrrateo: 'VALOR'
  })
  const avisaOrigen = r3.advertencias.some(
    (a) => a.includes('"B"') && a.includes('subestimado')
  )
  console.log(
    avisaOrigen
      ? '  ✓ Advierte que al EXW le faltan los gastos de origen'
      : '  ✗ No advirtió sobre los gastos de origen faltantes'
  )
  avisaOrigen ? pasadas++ : fallidas++

  // El FOB no debe generar esa advertencia: sus gastos de origen ya vienen.
  const noAvisaFob = !r3.advertencias.some((a) => a.includes('"A"'))
  console.log(
    noAvisaFob
      ? '  ✓ No molesta con el FOB, que ya los incluye'
      : '  ✗ Advirtió de más sobre el FOB'
  )
  noAvisaFob ? pasadas++ : fallidas++

  // Con los gastos de origen cargados, la advertencia desaparece.
  const r4 = calcularCosteo({
    items: [{
      id: 'b', nombre: 'B', cantidad: 100, precioUnitario: 9,
      moneda: 'USD', incoterm: 'EXW', arancel: 0
    }],
    costos: [
      costo('inland', 'TRANSPORTE_ORIGEN', 50),
      costo('expo', 'DESPACHO_EXPO', 30),
      costo('thc', 'THC_ORIGEN', 20),
      costo('flete', 'FLETE', 800),
      costo('seguro', 'SEGURO', 50)
    ],
    iva: 0.19, fx: FX, baseProrrateo: 'VALOR'
  })
  const sinAviso = !r4.advertencias.some((a) => a.includes('subestimado'))
  console.log(
    sinAviso
      ? '  ✓ La advertencia desaparece al cargar los gastos de origen'
      : '  ✗ Siguió advirtiendo con los costos ya cargados'
  )
  sinAviso ? pasadas++ : fallidas++

  // 7d: falta el tipo de cambio
  try {
    calcularCosteo({
      items: [{
        id: 'a', nombre: 'A', cantidad: 1, precioUnitario: 1,
        moneda: 'JPY', incoterm: 'FOB', arancel: 0
      }],
      costos: [], iva: 0.19, fx: FX, baseProrrateo: 'VALOR'
    })
    console.log('  ✗ Debió fallar por falta de tipo de cambio')
    fallidas++
  } catch (e) {
    console.log(`  ✓ Error claro: "${(e as Error).message}"`)
    pasadas++
  }
}

console.log('\n▸ Caso 8 — Impuestos específicos (ILA, impuesto al lujo)')
{
  // 100 botellas de vino a US$5 CIF (500), arancel 6% → 30. Base = 530.
  //   ILA vino 20,5% no recuperable → 108,65 → costo 530 + 108,65 = 638,65
  //   IVA 19% sobre 530 = 100,7 (fuera del costo, como siempre)
  const r = calcularCosteo({
    items: [{
      id: 'v', nombre: 'Vino', cantidad: 100, precioUnitario: 5,
      moneda: 'USD', incoterm: 'CIF', arancel: 0.06,
      impuestos: [{ nombre: 'ILA vinos', tasa: 0.205 }]
    }],
    costos: [], iva: 0.19, fx: FX, baseProrrateo: 'VALOR'
  })
  const v = r.items[0]
  check('ILA sobre CIF + arancel', v.impuestosEspecificos, 108.65)
  check('costo sin IVA incluye el ILA', v.costoTotalSinIva, 638.65)
  check('IVA no cambia', v.iva, 100.7)
  check('total de impuestos específicos', r.totales.impuestosEspecificos, 108.65)

  // Si el impuesto es recuperable, se comporta como el IVA: fuera del costo.
  const rr = calcularCosteo({
    items: [{
      id: 'v', nombre: 'Vino', cantidad: 100, precioUnitario: 5,
      moneda: 'USD', incoterm: 'CIF', arancel: 0.06,
      impuestos: [{ nombre: 'ILA vinos', tasa: 0.205, recuperable: true }]
    }],
    costos: [], iva: 0.19, fx: FX, baseProrrateo: 'VALOR'
  })
  check('recuperable: fuera del costo', rr.items[0].costoTotalSinIva, 530)
  check('recuperable: dentro del total con IVA', rr.items[0].costoTotalConIva, 530 + 100.7 + 108.65)
}

// ══════════════════════════════════════════════════════════════════
console.log(`\n${'─'.repeat(50)}`)
console.log(`${pasadas} pasadas, ${fallidas} fallidas`)
console.log('─'.repeat(50))
if (fallidas > 0) process.exit(1)
