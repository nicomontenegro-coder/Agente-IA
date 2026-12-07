/**
 * Pruebas de la oferta al cliente.
 * Correr con:  npx tsx src/lib/ofertas.test.ts
 *
 * Caso real: galpón de 38 × 19 m para Puerto Natales, cotización de Xinghe
 * (FOB 48.459,93 en tres contenedores de 40'), dólar observado del 7-12-2026.
 */

import { precioOferta, faltaParaPrecio, netoPorMedida, venceOferta, validezSugerida, renglones, porGrupo, lineasDesdeDesglose } from './ofertas'
import { igual, grupo, terminar } from './prueba'

const galpon = { fobUsd: 48459.93, contenedores: 3, costoPorContenedor: 8000, tipoCambio: 1035.9, margenPct: 25 }

grupo('Del FOB del proveedor al precio en pesos')
const p = precioOferta(galpon)
igual('cada contenedor suma su flete e internación al FOB: 48.459,93 + 3 × 8.000', p?.landedUsd, 72459.93)
igual('el costo en pesos usa el dólar observado congelado', p?.costoClp, 75061241.487, 0.001)
igual('el neto deja 25% de margen sobre el precio de venta', p?.neto, 100081655)
igual('el IVA es 19% del neto', p?.iva, 19015514)
igual('el total es neto más IVA', p?.total, 119097169)
igual('el margen en pesos es neto menos costo', p?.margenClp, 25020414)
igual('el margen es sobre el precio, no markup', Math.round((p!.margenClp / p!.neto) * 100), 25)
igual('un contenedor más sube el precio en 8.000 dólares con margen', precioOferta({ ...galpon, contenedores: 4 })!.neto - p!.neto, Math.round((8000 * 1035.9) / 0.75), 1)
igual('sin contenedores el landed es el FOB', precioOferta({ ...galpon, contenedores: 0, costoPorContenedor: null })?.landedUsd, 48459.93)

grupo('Sin un dato no hay precio, y se dice cuál')
igual('sin FOB', faltaParaPrecio({ ...galpon, fobUsd: null }), 'Falta el FOB del proveedor')
igual('sin dólar', faltaParaPrecio({ ...galpon, tipoCambio: null }), 'Falta el dólar observado')
igual('con contenedores pero sin su costo', faltaParaPrecio({ ...galpon, costoPorContenedor: null }), 'Falta el costo por contenedor')
igual('un margen de 100% no existe', precioOferta({ ...galpon, margenPct: 100 }), null)
igual('medio contenedor no existe', faltaParaPrecio({ ...galpon, contenedores: 2.5 }), 'Falta cuántos contenedores son')

grupo('Lo que ve el cliente')
igual('el galpón de 722 m² sale a $138.617 neto por m²', netoPorMedida(100081655, 722), 138617)
igual('sin medida no hay precio por m²', netoPorMedida(100081655, null), null)
igual('ofertada el 7-12 con 4 días, vale hasta el 11-12', venceOferta(new Date('2026-12-07T12:00:00'), 4).toISOString().slice(0, 10), '2026-12-11')

grupo('Validez: no se ofrece más de lo que sostiene el proveedor')
const xinghe = { recibidaEl: new Date('2026-12-01T12:00:00'), validezDias: 10 }
igual('Xinghe cotizó el 1-12 por 10 días: el 7-12 le quedan 4', validezSugerida(xinghe, new Date('2026-12-07T12:00:00')).dias, 4)
igual('vencida, se avisa en vez de ofrecer', validezSugerida(xinghe, new Date('2026-12-15T12:00:00')).dias, 0)
igual('sin validez del proveedor, quince días', validezSugerida({ recibidaEl: new Date(), validezDias: null }).dias, 15)
igual('sin cotización, quince días', validezSugerida(null).dias, 15)

grupo('Textos de varias líneas')
igual('una línea por condición, sin viñetas ni vacías', renglones('- Fundaciones y radier.\n\n• Montaje.\n'), ['Fundaciones y radier.', 'Montaje.'])
igual('vacío es lista vacía', renglones(null), [])

grupo('Las líneas del documento')
const lineas = [
  { grupo: 'Estructura de acero', descripcion: 'Columnas y vigas' },
  { grupo: 'Estructura de acero', descripcion: 'Arriostramientos' },
  { grupo: 'Revestimiento', descripcion: 'Techo' },
  { grupo: null, descripcion: 'Pernos' }
]
igual('se agrupan en el orden escrito', porGrupo(lineas).map((g) => [g.grupo, g.lineas.length]), [['Estructura de acero', 2], ['Revestimiento', 1], [null, 1]])
const desglose = [
  { descripcion: 'Steel column and beam H section Q355B', unidad: 'ton', cantidad: 20.5 },
  { descripcion: 'Roof panel 0.5mm PPGI', unidad: 'm2', cantidad: 759 },
  { descripcion: 'Packing and inland freight to port', unidad: null, cantidad: null }
]
const copiadas = lineasDesdeDesglose(desglose)
igual('se copian cantidades del desglose del proveedor', copiadas.map((l) => [l.cantidad, l.unidad]), [[20.5, 'ton'], [759, 'm2']])
igual('el embalaje y el flete interno no son algo que el cliente reciba', copiadas.length, 2)
igual('del desglose nunca se copia el precio', Object.keys(copiadas[0]).includes('precioUnitario'), false)

terminar()
