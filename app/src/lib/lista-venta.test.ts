/**
 * Pruebas del paso de la lista de precios del proveedor a la lista de venta.
 * Correr con:  npx tsx src/lib/lista-venta.test.ts
 *
 * Caso real: lista de precios de Lvzhou (05-11-2026, FOB Shanghai, 10 días).
 * El factor y el tipo de cambio de estas pruebas son ilustrativos: los reales
 * los ingresa Nico.
 */

import { porClase, precioVenta, vigencia, familiasDe, filasDeVenta, pisoDeVenta, margenConDescuento, precioCanal, porSeccion, type ParametrosFamilia } from './lista-venta'
import { igual, grupo, terminar } from './prueba'

const tubos: ParametrosFamilia = { factor: 1.45, margenPct: 35 }

grupo('Del FOB al precio de venta')
const p = precioVenta(0.311, tubos, 950)
igual('landed en dólares: FOB × factor (0,311 × 1,45)', p?.landedUsd, 0.45095)
igual('landed en pesos: × tipo de cambio 950, sin redondear todavía', p?.landedClp, 428.4025)
igual('precio de venta: landed ÷ (1 − 35%), en pesos sin decimales', p?.precioClp, 659)
igual('el margen es sobre el precio, no sobre el costo (no es markup)', Math.round(((659 - 428.4025) / 659) * 100), 35)
igual('sin precio del proveedor no hay precio de venta', precioVenta(null, tubos, 950), null)
igual('sin factor no se inventa uno', precioVenta(0.311, { factor: null, margenPct: 35 }, 950), null)
igual('sin margen la familia no se vende', precioVenta(0.311, { factor: 1.45, margenPct: null }, 950), null)
igual('un margen de 100% o más no existe', precioVenta(0.311, { factor: 1.45, margenPct: 100 }, 950), null)
igual('sin tipo de cambio no hay pesos', precioVenta(0.311, tubos, null), null)

grupo('Vigencia de la lista del proveedor')
const v = vigencia(new Date('2026-11-05T12:00:00'), 10, new Date('2026-11-26T12:00:00'))
igual('la lista de Lvzhou venció el 15-11', v.vence?.toISOString().slice(0, 10), '2026-11-15')
igual('y hoy está vencida hace 11 días', [v.vencida, v.dias], [true, -11])
const v2 = vigencia(new Date('2026-11-25T12:00:00'), 10, new Date('2026-11-26T12:00:00'))
igual('una lista de ayer vale 9 días más', [v2.vencida, v2.dias], [false, 9])
igual('sin validez no se sabe cuándo vence', vigencia(new Date('2026-11-25T12:00:00'), null, new Date()).vence, null)

grupo('Familias de la lista')
igual(
  'cuenta los productos por familia, en el orden del documento',
  familiasDe([{ familia: 'Tubería PPR' }, { familia: 'Fittings PPR' }, { familia: 'Tubería PPR' }]),
  [{ familia: 'Tubería PPR', productos: 2 }, { familia: 'Fittings PPR', productos: 1 }]
)

grupo('Filas de la lista de venta')
const items = [
  { familia: 'Tubería PPR', descripcion: 'Tubo PPR', especificacion: '20×2.8', unidad: 'm', precio: 0.311 },
  { familia: 'Tubería PPR', descripcion: 'Tubo PPR', especificacion: '110×15.1', unidad: 'm', precio: null },
  { familia: 'Fittings PPR', descripcion: 'Codo 90°', especificacion: '20', unidad: 'pieza', precio: 0.039 }
]
const general = { factor: 1.45, tipoCambio: 950 }
const porMetro = filasDeVenta(items, general, { clases: [], excepciones: [], familias: [{ familia: 'Tubería PPR', margenPct: 35, unidadVenta: null, contenido: null }] })
igual('sin unidad de venta, el tubo se vende por metro: 659', [porMetro[0].unidadVenta, porMetro[0].precioClp], ['m', 659])
igual('la medida sin precio y la familia sin margen quedan fuera', porMetro.map((f) => f.especificacion), ['20×2.8'])
const porTira = filasDeVenta(items, general, { clases: [], excepciones: [], familias: [
  { familia: 'Tubería PPR', margenPct: 35, unidadVenta: 'tira de 4 m', contenido: 4 },
  { familia: 'Fittings PPR', margenPct: 40, unidadVenta: null, contenido: null }
] })
igual('por tira de 4 m: el FOB de la tira es 0,311 × 4 = 1,244', porTira[0].fobVenta, 1.244)
igual('landed de la tira: 1,244 × 1,45 × 950 = 1.714 pesos', Math.round(porTira[0].landedClp), 1714)
igual('precio de la tira con 35% de margen: 2.636', [porTira[0].unidadVenta, porTira[0].precioClp], ['tira de 4 m', 2636])
igual('el codo sigue por pieza: 0,039 × 1,45 × 950 ÷ 0,6 = 90', [porTira[1].unidadVenta, porTira[1].precioClp], ['pieza', 90])

grupo('Descuento máximo para cuidar el margen mínimo')
const lista65 = precioVenta(1.244, { factor: 1.45, margenPct: 65 }, 950)!
igual('tira 20×2.8 con 65% de margen: lista $4.896 (costo exacto 1.713,61 ÷ 0,35)', lista65.precioClp, 4896)
const piso = pisoDeVenta(lista65.landedClp, lista65.precioClp, 35)!
igual('el precio mínimo con 35% de margen es $2.637', piso.precioMinimo, 2637)
igual('el descuento máximo es 46,1%, no 30%: los márgenes no se restan', piso.descuentoMaxPct, 46.1)
igual('vendiendo al precio mínimo el margen es 35%', Math.round((1 - lista65.landedClp / piso.precioMinimo) * 100), 35)
igual('si el margen de lista ya es menor que el mínimo, no hay descuento', pisoDeVenta(1714, 2000, 35)?.descuentoMaxPct, 0)
igual('sin margen mínimo no hay piso', pisoDeVenta(1714, 4897, null), null)

grupo('Canales de venta (planilla de Nico: ferreterías −30%, instaladores −15%)')
igual('tira 20×2.8 a $4.553: ferreterías $3.187', precioCanal(4553, 30), 3187)
igual('y instaladores $3.870', precioCanal(4553, 15), 3870)
igual('con 65% de lista, ferreterías deja 50% de margen, no 35%', margenConDescuento(65, 30), 50)
igual('instaladores deja 58,8%', margenConDescuento(65, 15), 58.8)

grupo('Secciones')
const conPn = filasDeVenta(
  [
    { familia: 'Tubería PPR', descripcion: 'Tubo PPR', especificacion: '20×2.8', unidad: 'm', precio: 0.311 },
    { familia: 'Tubería PPR', descripcion: 'Tubo PPR', especificacion: '20×3.4', unidad: 'm', precio: 0.363 },
    { familia: 'Tubería PPR', descripcion: 'Tubo PPR', especificacion: '25×3.5', unidad: 'm', precio: 0.496 }
  ],
  { factor: 1.22, tipoCambio: 1050 },
  { clases: [], excepciones: [], familias: [{ familia: 'Tubería PPR', margenPct: 65, unidadVenta: 'tira de 4 m', contenido: 4 }] }
)
igual('sin enlazar, los tubos se agrupan por PN y se marcan sin clasificar', porSeccion(conPn).map((g) => [g.seccion, g.filas.length]), [['Sin clasificar · Tubería PPR · PN16 (DIN 8077)', 2], ['Sin clasificar · Tubería PPR · PN20 (DIN 8077)', 1]])
igual('con los parámetros de la planilla, la tira 20×2.8 da $4.553 como en el Excel', conPn[0].precioClp, 4553)

grupo('Por clase, con excepciones (productos enlazados)')
const tuboPN16 = { familia: 'Tubería PPR', descripcion: 'Tubo PPR', especificacion: '20×2.8', unidad: 'm', precio: 0.311, producto: { nombre: 'Tubo PPR desnudo 20×2,8 PN16', modelo: 'Tubo PPR desnudo PN16', claseId: 'tubo', atributos: { dn: 20, espesor: 2.8, presentacion: 'tira', largo: 4 } } }
const pert = { familia: 'Tubería PE-RT', descripcion: 'Tubo PE-RT calefacción por piso', especificacion: '16x2.0', unidad: 'm', precio: 0.19, producto: { nombre: 'Tubo PE-RT desnudo 16×2', modelo: 'Tubo PE-RT desnudo', claseId: 'tubo', atributos: { material: 'PE-RT', dn: 16, presentacion: 'rollo', largo: 200 } } }
const codo = { familia: 'Fittings PPR', descripcion: 'Codo 90°', especificacion: '20', unidad: 'pieza', precio: 0.039, producto: { nombre: 'Codo 90° PPR 20', modelo: 'Codo 90° PPR', claseId: 'fitting', atributos: { tipo: 'codo 90°', dn: 20 } } }
const terminalBronce = { familia: 'Fittings metálicos', descripcion: 'Adaptador hembra', especificacion: '20×1/2', unidad: 'pieza', precio: 0.9, producto: { nombre: 'Terminal PPR hembra inserto bronce 20×1/2"', modelo: 'Terminal PPR hembra inserto bronce', claseId: 'fitting', atributos: { tipo: 'terminal', inserto: 'bronce' } } }
const valvula = { familia: 'Válvulas', descripcion: 'Llave de paso', especificacion: '20', unidad: 'pieza', precio: 1.2, producto: null }
const reglas = {
  clases: [
    { claseId: 'tubo', margenPct: 65 },
    { claseId: 'fitting', margenPct: 65 }
  ],
  excepciones: [{ claseId: 'fitting', atributo: 'inserto', valor: 'bronce', margenPct: 55 }],
  familias: [{ familia: 'Válvulas', margenPct: 50, unidadVenta: null, contenido: null }]
}
const f = filasDeVenta([tuboPN16, codo, terminalBronce, valvula], { factor: 1.22, tipoCambio: 1050 }, reglas)
igual('el tubo se vende por tira según su clase: $4.553, como la planilla', [f[0].unidadVenta, f[0].precioClp, f[0].origen], ['tira de 4 m', 4553, 'clase'])
igual('se agrupa por modelo y la medida sale del nombre', [f[1].seccion, f[1].medidaVenta], ['Codo 90° PPR', '20'])
igual('la medida del tubo sale del nombre aunque el PN vaya al final', f[0].medidaVenta, '20×2,8')
igual('el terminal con inserto de bronce toma la excepción de margen', [f[2].margenPct, f[2].origen], [55, 'excepción: inserto = bronce'])
igual('la válvula sin enlazar se vende por la familia del proveedor, marcada', [f[3].seccion, f[3].origen], ['Sin clasificar · Válvulas', 'familia del proveedor'])
const r = filasDeVenta([pert], { factor: 1.22, tipoCambio: 1050 }, reglas)[0]
igual('el PE-RT, de la misma clase Tubo, se vende por rollo de 200 m: 0,19 × 200 × 1,22 × 1.050 ÷ 0,35', [r.unidadVenta, r.fobVenta, r.precioClp], ['rollo de 200 m', 38, 139080])
igual('si el proveedor no cotiza por metro, la presentación en metros no se aplica', filasDeVenta([{ ...pert, unidad: 'pieza' }], { factor: 1.22, tipoCambio: 1050 }, reglas)[0].unidadVenta, 'pieza')
igual('una clase sin reglas en la lista no se ofrece', filasDeVenta([codo], { factor: 1.22, tipoCambio: 1050 }, { ...reglas, clases: [] }).length, 0)

grupo('El documento para clientes, por clase y modelo')
const doc = porClase(f, [{ id: 'tubo', nombre: 'Tubo' }, { id: 'fitting', nombre: 'Fitting' }])
igual('primero las clases, al final lo no enlazado', doc.map((g) => g.clase), ['Tubo', 'Fitting', 'Otros productos'])
igual('dentro de la clase, una sección por modelo', doc[1].secciones.map((x) => x.seccion), ['Codo 90° PPR', 'Terminal PPR hembra inserto bronce'])
igual('el cliente no lee «sin clasificar»: ve la familia del proveedor', doc[2].secciones[0].seccion, 'Válvulas')

terminar()
