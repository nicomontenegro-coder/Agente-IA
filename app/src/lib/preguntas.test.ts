/**
 * Pruebas de las preguntas que la lectura le hace a la persona.
 * Correr con:  npx tsx src/lib/preguntas.test.ts
 *
 * Casos reales: cotización de Ridge (plazo 30-45 días) y lista de precios de
 * Lvzhou (PPR PN16 a US$0,311 por metro, pedido en unidades).
 */

import { aplicarRespuesta, convertirUnidad, itemsSinMonto, resolverItemSinMonto, type Respondible } from './preguntas'
import { igual, grupo, terminar } from './prueba'

const ridge: Respondible = {
  leadTimeDias: 45,
  validezDias: 10,
  gastosHastaFob: 1400,
  total: 49752.16,
  subtotal: 48352.16,
  aceptaCartaCredito: null,
  preciosPorLinea: [],
  preguntas: [
    { campo: 'leadTimeDias', pregunta: 'El documento dice 30-45 días. ¿Qué plazo uso para comparar?', opciones: [{ etiqueta: '30 días', valor: '30' }, { etiqueta: '45 días', valor: '45' }] }
  ],
  dudas: [],
  respuestas: []
}

grupo('Responder una pregunta llena el campo')
const r1 = aplicarRespuesta(ridge, 0, '30')
igual('el plazo queda en 30', r1.ok && r1.lectura.leadTimeDias, 30)
igual('la pregunta desaparece', r1.ok && r1.lectura.preguntas.length, 0)
igual('queda anotado qué se decidió', r1.ok && r1.lectura.respuestas, ['El documento dice 30-45 días. ¿Qué plazo uso para comparar? → 30 días'])
igual('una respuesta que no es número no se acepta', aplicarRespuesta(ridge, 0, 'pronto'), { ok: false, error: 'Ingresa un número' })
igual('una pregunta que no existe no se acepta', aplicarRespuesta(ridge, 3, '30'), { ok: false, error: 'La pregunta ya fue respondida' })
const cc: Respondible = { ...ridge, preguntas: [{ campo: 'aceptaCartaCredito', pregunta: '¿Acepta carta de crédito?', opciones: [] }] }
const r2 = aplicarRespuesta(cc, 0, 'NO')
igual('la carta de crédito se responde con sí o no', r2.ok && r2.lectura.aceptaCartaCredito, false)

grupo('Convertir la unidad del precio')
const lvzhou: Respondible = {
  ...ridge,
  preguntas: [],
  preciosPorLinea: [{ lineaId: 'ppr', precioUnitario: 0.311, montoTotal: null, unidad: 'meter', cita: 'PPR cold & hot water pipe 20×2.8 US$0.311' }]
}
const r3 = convertirUnidad(lvzhou, 'ppr', 4, 'u')
igual('0,311 por metro con barras de 4 m da 1,244 por unidad', r3.ok && r3.lectura.preciosPorLinea[0].precioUnitario, 1.244)
igual('el precio queda en la unidad pedida', r3.ok && r3.lectura.preciosPorLinea[0].unidad, 'u')
igual('y dice de dónde salió', r3.ok && r3.lectura.respuestas, ['Precio convertido: 0,311 por meter × 4 meter por u = 1,244 por u'])
igual('un factor cero no se acepta', convertirUnidad(lvzhou, 'ppr', 0, 'u'), { ok: false, error: 'Ingresa cuántos meter tiene cada u' })

grupo('Un ítem que el documento lista sin monto (Lanying, galpón 38×19×8, 1-12-2026)')
const lanying: Respondible & { desglose: { descripcion: string; unidad: string | null; cantidad: number | null; precioUnitario: number | null; monto: number | null }[] } = {
  leadTimeDias: null, validezDias: null, aceptaCartaCredito: null, preguntas: [], dudas: [],
  subtotal: 49352.84, gastosHastaFob: 4603.89, total: 53956.73,
  preciosPorLinea: [{ lineaId: 'galpon', precioUnitario: 74.73, montoTotal: null, unidad: 'm2', cita: 'Unit price: $74.73/m²' }], respuestas: [],
  desglose: [
    { descripcion: 'Roof panel 0.5mm', unidad: 'm2', cantidad: 805, precioUnitario: 4.04, monto: 3252.2 },
    { descripcion: 'Wall panel 0.5mm', unidad: 'm2', cantidad: 937, precioUnitario: 4.2, monto: null }
  ]
}
igual('detecta el wall panel sin monto: 937 × 4,20 = 3.935,40', itemsSinMonto(lanying.desglose), [{ indice: 1, descripcion: 'Wall panel 0.5mm', cantidad: 937, precioUnitario: 4.2, monto: 3935.4 }])
const incluido = resolverItemSinMonto(lanying, 1, true, { galpon: 722 })
if (incluido.ok) {
  const x = incluido.lectura
  igual('incluirlo llena el monto, el subtotal y el total de una vez', [x.desglose[1].monto, x.subtotal, x.total], [3935.4, 53288.24, 57892.13])
  igual('y el precio del galpón pasa a cubrir el nuevo total, sin redondear por m²', [x.preciosPorLinea[0].precioUnitario, x.preciosPorLinea[0].montoTotal], [null, 57892.13])
  igual('queda escrito de dónde sale', x.respuestas!.at(-1), 'Wall panel 0.5mm: 937 × 4,20 = 3.935,40 no estaba sumado en el documento: se incluye (subtotal 49.352,84 → 53.288,24, total 53.956,73 → 57.892,13)')
}
const yaSumado = resolverItemSinMonto({ ...lanying, total: 57892.13 }, 1, true, { galpon: 722 })
igual('si el total ya lo incluía (se respondió antes), no se suma dos veces', yaSumado.ok && [yaSumado.lectura.total, yaSumado.lectura.subtotal], [57892.13, 53288.24])
const fuera = resolverItemSinMonto(lanying, 1, false, { galpon: 722 })
igual('dejarlo fuera lo saca del desglose y no toca los totales', fuera.ok && [fuera.lectura.desglose.length, fuera.lectura.total], [1, 53956.73])
igual('un ítem ya resuelto no se resuelve dos veces', resolverItemSinMonto(incluido.ok ? incluido.lectura : lanying, 1, true, {}).ok, false)

terminar()
