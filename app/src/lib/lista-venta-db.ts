/**
 * La lectura de una lista de venta, en un solo lugar: la pantalla interna y
 * el documento para clientes la leen aquí, con el mismo `include` y la misma
 * conversión, para que nunca calculen precios distintos del mismo producto.
 */

import { db } from './db'
import { familiasDe, filasDeVenta, type ReglasVenta, type ProductoEnlazado } from './lista-venta'

const INCLUDE = {
  familias: true,
  clases: { include: { clase: { include: { atributos: { orderBy: { posicion: 'asc' as const } } } } } },
  excepciones: { orderBy: { posicion: 'asc' as const }, include: { clase: true } },
  canales: { orderBy: { posicion: 'asc' as const }, include: { canal: true } },
  listaPrecios: { include: { proveedor: true, items: { orderBy: { posicion: 'asc' as const }, include: { producto: true } } } }
}

/** Los atributos se guardan como JSON; uno ilegible cuenta como sin atributos, no rompe la lista. */
function atributosDe(json: string | null): Record<string, string | number> {
  if (!json) return {}
  try {
    const x = JSON.parse(json)
    return x && typeof x === 'object' ? x : {}
  } catch {
    return {}
  }
}

export async function leerListaVenta(id: string) {
  const v = await db.listaVenta.findUnique({ where: { id }, include: INCLUDE })
  if (!v) return null
  const items = v.listaPrecios.items.map((i) => {
    const producto: ProductoEnlazado | null = i.producto
      ? { nombre: i.producto.nombre, modelo: i.producto.modelo, claseId: i.producto.claseId, atributos: atributosDe(i.producto.atributos) }
      : null
    return { ...i, producto }
  })
  // En el orden del documento del proveedor: la base no garantiza ninguno.
  const orden = familiasDe(items).map((f) => f.familia)
  const familias = [...v.familias].sort((a, b) => orden.indexOf(a.familia) - orden.indexOf(b.familia))
  // Las clases, en el orden en que aparecen en el documento del proveedor (el tubo antes que los fittings).
  const primera = (claseId: string) => {
    const k = items.findIndex((i) => i.producto?.claseId === claseId)
    return k < 0 ? Infinity : k
  }
  const clases = [...v.clases].sort((a, b) => primera(a.claseId) - primera(b.claseId))
  const reglas: ReglasVenta = {
    clases: clases.map((c) => ({ claseId: c.claseId, margenPct: c.margenPct, unidadVenta: c.unidadVenta, contenido: c.contenido })),
    excepciones: v.excepciones.map((e) => ({ claseId: e.claseId, atributo: e.atributo, valor: e.valor, margenPct: e.margenPct })),
    familias
  }
  const filas = filasDeVenta(items, { factor: v.factor, tipoCambio: v.tipoCambio }, reglas)
  // La familia del proveedor solo decide lo que no está enlazado a una clase.
  const familiasSueltas = familias.filter((f) => items.some((i) => i.familia === f.familia && !i.producto?.claseId))
  return { v, items, clases, familias, familiasSueltas, reglas, filas }
}
