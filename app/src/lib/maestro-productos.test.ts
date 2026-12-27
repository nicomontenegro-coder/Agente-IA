import { igual, grupo, terminar } from './prueba'
import { faltantesProducto, maestroConFaltantes, type ProductoMaestro } from './maestro-productos'

const defsTubo = [
  { clave: 'material', nombre: 'Material', tipo: 'OPCION', unidad: null, opciones: 'PPR,PE-RT', soloSi: null, obligatorio: true },
  { clave: 'dn', nombre: 'Diámetro', tipo: 'NUMERO', unidad: 'mm', opciones: null, soloSi: null, obligatorio: true },
  { clave: 'presentacion', nombre: 'Presentación', tipo: 'OPCION', unidad: null, opciones: 'tira,rollo', soloSi: null, obligatorio: false }
]
const completo: ProductoMaestro = {
  id: 'p1',
  codigo: 'PPR-20',
  nombre: 'Tubo PPR preaislado 20',
  familia: 'Tuberías y fittings',
  clase: 'Tubo',
  codigoHS: '3917.22',
  unidad: 'm',
  certificacionLocal: null,
  atributos: { material: 'PPR', dn: 20 },
  defs: defsTubo
}

grupo('Qué le falta a un producto')
{
  igual('el tubo de Lvzhou con todo no tiene faltantes', faltantesProducto(completo), [])
  igual('sin código HS el agente de aduana no puede clasificarlo', faltantesProducto({ ...completo, codigoHS: null }), ['Código HS'])
  igual('un atributo obligatorio de su clase', faltantesProducto({ ...completo, atributos: { material: 'PPR' } }), ['Falta «Diámetro»'])
  igual('un opcional vacío no es faltante', faltantesProducto({ ...completo, atributos: { material: 'PPR', dn: 20, presentacion: null } }), [])
  igual('sin clase no se sabe qué atributos exigir: se dice eso solo', faltantesProducto({ ...completo, clase: null, defs: [], atributos: {} }), ['Clase'])
  igual('sin familia ni unidad', faltantesProducto({ ...completo, familia: null, unidad: '' }), ['Familia', 'Unidad'])
}

grupo('El maestro')
{
  const r = maestroConFaltantes([completo, { ...completo, id: 'p2', nombre: 'Codo 90°', codigoHS: null, clase: null, defs: [], atributos: {} }])
  igual('el titular cuenta los que tienen faltantes', r.titular, '1 de 2 productos tiene datos faltantes')
  igual('los con faltantes van primero', r.filas.map((f) => f.id), ['p2', 'p1'])
  igual('cada fila dice qué falta', r.filas[0].celdas.falta.texto, 'Clase, Código HS')
  igual('y lleva a Productos para completarlo', r.filas[0].enlace, '/productos')
  igual('vacío, también lo dice', maestroConFaltantes([]).titular, 'No hay productos todavía')
}

terminar()
