/**
 * El maestro de productos con sus faltantes: un producto sin clase o sin
 * código HS no se vende por su margen ni se desaduana bien. Lo que exige cada
 * clase es dato (ClaseAtributo.obligatorio): agregar un atributo obligatorio
 * hace aparecer el faltante sin programar.
 *
 * Funciones puras.
 */

import { validarAtributos, type Atributos, type DefAtributo } from './clases'
import { t, type Reporte } from './reportes'

export interface ProductoMaestro {
  id: string
  codigo: string | null
  nombre: string
  familia: string | null
  clase: string | null
  codigoHS: string | null
  unidad: string | null
  certificacionLocal: string | null
  atributos: Atributos
  defs: DefAtributo[]
}

export function faltantesProducto(p: ProductoMaestro): string[] {
  const f: string[] = []
  if (!p.familia) f.push('Familia')
  if (!p.clase) f.push('Clase')
  if (!p.codigoHS?.trim()) f.push('Código HS')
  if (!p.unidad?.trim()) f.push('Unidad')
  // Solo lo que falta: lo que sobra o está mal escrito es otro problema y se corrige en la ficha.
  if (p.clase) f.push(...validarAtributos(p.defs, p.atributos).filter((x) => x.startsWith('Falta')))
  return f
}

export function maestroConFaltantes(productos: ProductoMaestro[]): Reporte {
  const filas = productos
    .map((p) => ({ p, falta: faltantesProducto(p) }))
    .sort((a, b) => b.falta.length - a.falta.length || a.p.nombre.localeCompare(b.p.nombre))
    .map(({ p, falta }) => ({
      id: p.id,
      enlace: '/productos',
      celdas: {
        codigo: t(p.codigo),
        nombre: t(p.nombre),
        familia: t(p.familia),
        clase: t(p.clase),
        hs: t(p.codigoHS),
        estado: t(falta.length ? 'Con faltantes' : 'Completo'),
        falta: t(falta.length ? falta.join(', ') : '—')
      }
    }))
  const con = filas.filter((f) => f.celdas.estado.texto === 'Con faltantes').length
  return {
    titulo: 'Maestro de productos con faltantes',
    pregunta: 'Qué productos no tienen clase, código HS, unidad o un atributo obligatorio de su clase',
    origen: 'Productos, con los atributos obligatorios de cada clase. Al día de hoy.',
    titular:
      productos.length === 0
        ? 'No hay productos todavía'
        : con === 0
          ? `Los ${productos.length} productos están completos`
          : `${con} de ${productos.length} productos ${con === 1 ? 'tiene' : 'tienen'} datos faltantes`,
    columnas: [
      { clave: 'codigo', titulo: 'Código' },
      { clave: 'nombre', titulo: 'Producto' },
      { clave: 'familia', titulo: 'Familia' },
      { clave: 'clase', titulo: 'Clase' },
      { clave: 'hs', titulo: 'Código HS' },
      { clave: 'estado', titulo: 'Estado' },
      { clave: 'falta', titulo: 'Qué falta' }
    ],
    filas,
    filtrarPor: 'estado'
  }
}
