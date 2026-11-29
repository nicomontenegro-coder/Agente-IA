/**
 * De la lista de precios del proveedor (FOB) a la lista de venta.
 *
 *   landed estimado = FOB × factor de internación de la familia
 *   precio de venta = landed en pesos ÷ (1 − margen)
 *
 * El factor va por familia y no uno para todo: el flete se cobra por volumen,
 * y un metro de tubo lleva mucho más aire por dólar que un codo. Un factor
 * único abarata los tubos y encarece los codos.
 *
 * El margen es sobre el precio de venta, como en las ofertas de Importa: 35%
 * de margen sobre un costo de 65 da 100, no 87,75 (eso sería markup).
 *
 * Funciones puras.
 */

import { unidadDePresentacion } from './clases'
import { seccionDe } from './normas-ppr'

export interface ParametrosFamilia {
  factor: number | null
  margenPct: number | null
}

export interface PrecioVenta {
  landedUsd: number
  landedClp: number
  /** Neto, en pesos sin decimales. */
  precioClp: number
}

const redondear = (x: number, d: number) => Math.round(x * 10 ** d) / 10 ** d

export function precioVenta(fob: number | null, f: ParametrosFamilia, tipoCambio: number | null): PrecioVenta | null {
  if (fob == null || !(fob > 0)) return null
  if (f.factor == null || !(f.factor > 0)) return null
  if (f.margenPct == null || f.margenPct < 0 || f.margenPct >= 100) return null
  if (tipoCambio == null || !(tipoCambio > 0)) return null
  const landedUsd = redondear(fob * f.factor, 6)
  const landedClp = redondear(landedUsd * tipoCambio, 4)
  return { landedUsd, landedClp, precioClp: Math.round(landedClp / (1 - f.margenPct / 100)) }
}

/** Hasta cuándo vale la lista del proveedor, y cuántos días le quedan (negativo si venció). */
export function vigencia(fecha: Date, validezDias: number | null, hoy = new Date()): { vence: Date | null; vencida: boolean; dias: number | null } {
  if (validezDias == null) return { vence: null, vencida: false, dias: null }
  const vence = new Date(fecha)
  vence.setDate(vence.getDate() + validezDias)
  const dia = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
  const dias = Math.round((dia(vence) - dia(hoy)) / 86400000)
  return { vence, vencida: dias < 0, dias }
}

export function familiasDe(items: { familia: string }[]): { familia: string; productos: number }[] {
  const cuenta = new Map<string, number>()
  for (const i of items) cuenta.set(i.familia, (cuenta.get(i.familia) ?? 0) + 1)
  return [...cuenta].map(([familia, productos]) => ({ familia, productos }))
}

export interface ProductoEnlazado {
  nombre: string
  modelo: string | null
  claseId: string | null
  /** Valores de los atributos: { tipo: 'terminal', inserto: 'bronce' }. */
  atributos: Record<string, string | number>
}

export interface ItemLista {
  familia: string
  descripcion: string
  especificacion: string | null
  unidad: string
  precio: number | null
  /** PN aprobado a mano; si no hay, se calcula de la medida. */
  pn?: string | null
  /** El producto GESI enlazado: decide la clase, el modelo y el margen. */
  producto?: ProductoEnlazado | null
}

/**
 * El margen de una clase (Tubo, Fitting). La unidad de venta no va aquí: es
 * del producto (tira de 4 m, rollo de 200 m) y no cambia de una lista a otra.
 */
export interface VentaClase {
  claseId: string
  margenPct: number | null
}

/** Otro margen para los productos de una clase con un atributo dado: inserto = bronce. */
export interface ExcepcionMargen {
  claseId: string
  atributo: string
  valor: string
  margenPct: number
}

/** Para lo que no está enlazado a un producto GESI: por la familia que puso el proveedor. */
export interface VentaFamilia {
  familia: string
  margenPct: number | null
  unidadVenta: string | null
  contenido: number | null
}

export interface ReglasVenta {
  clases: VentaClase[]
  excepciones: ExcepcionMargen[]
  familias: VentaFamilia[]
}

const normal = (x: string | number) => String(x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

/** El margen y la unidad de venta de un ítem, y de dónde salen. */
export function parametrosDe(i: ItemLista, reglas: ReglasVenta): { margenPct: number | null; unidadVenta: string | null; contenido: number | null; origen: string } | null {
  const p = i.producto
  if (p?.claseId) {
    const c = reglas.clases.find((x) => x.claseId === p.claseId)
    if (!c) return null
    const e = reglas.excepciones.find((x) => x.claseId === p.claseId && p.atributos[x.atributo] != null && normal(p.atributos[x.atributo]) === normal(x.valor))
    const u = presentacionDe(i)
    return { margenPct: e ? e.margenPct : c.margenPct, unidadVenta: u?.unidadVenta ?? null, contenido: u?.contenido ?? null, origen: e ? `excepción: ${e.atributo} = ${e.valor}` : 'clase' }
  }
  const f = reglas.familias.find((x) => x.familia === i.familia)
  return f ? { margenPct: f.margenPct, unidadVenta: f.unidadVenta, contenido: f.contenido, origen: 'familia del proveedor' } : null
}

const POR_METRO = /^(m|mt|mts|ml|metro|metros|meter|meters|metre|metres)\.?$/i

/**
 * Cómo se vende un ítem enlazado según la presentación de su producto (tira
 * de 4 m, rollo de 200 m). La presentación está en metros: solo vale si el
 * proveedor también cotiza por metro.
 */
export function presentacionDe(i: ItemLista): { unidadVenta: string; contenido: number } | null {
  if (!i.producto?.claseId || !POR_METRO.test(i.unidad.trim())) return null
  return unidadDePresentacion(i.producto.atributos)
}

/**
 * Las filas de una lista de venta: la pantalla interna y el documento para
 * clientes llaman a esta misma función, para que nunca digan dos precios
 * distintos del mismo producto.
 *
 * El factor y el tipo de cambio son uno para toda la lista. Lo enlazado a un
 * producto GESI toma el margen de su clase (con excepciones por atributo) y
 * la unidad de venta de su presentación, y se agrupa por modelo; lo que no está enlazado, según la familia del proveedor,
 * marcado «sin clasificar». El tubo se cotiza por metro y se vende por tira:
 * el costo de la tira es el del metro por 4, y el margen va encima.
 */
export function filasDeVenta<T extends ItemLista>(
  items: T[],
  general: { factor: number | null; tipoCambio: number | null },
  reglas: ReglasVenta
): (T & PrecioVenta & { unidadVenta: string; fobVenta: number; seccion: string; grupo: string; nombreVenta: string; medidaVenta: string; margenPct: number; origen: string })[] {
  return items.flatMap((i) => {
    const r = parametrosDe(i, reglas)
    if (!r || i.precio == null) return []
    const porUnidad = r.unidadVenta && r.contenido && r.contenido > 0
    const fobVenta = porUnidad ? redondear(i.precio * r.contenido!, 6) : i.precio
    const p = precioVenta(fobVenta, { factor: general.factor, margenPct: r.margenPct }, general.tipoCambio)
    if (!p) return []
    const prod = i.producto
    const enlazado = !!prod?.claseId
    // Enlazado: la sección es el modelo y la medida es lo que el nombre agrega al modelo («Codo 90° PPR» › «20»).
    // El PN va al final del nombre del tubo («Tubo PPR desnudo 20×2,8 PN16»), así que se quitan las palabras del modelo, no un prefijo.
    const delModelo = new Set((prod?.modelo ?? '').split(/\s+/))
    const medida = enlazado && prod!.modelo ? prod!.nombre.split(/\s+/).filter((w) => !delModelo.has(w)).join(' ') : (i.especificacion ?? '')
    return [
      {
        ...i,
        ...p,
        fobVenta,
        unidadVenta: porUnidad ? r.unidadVenta! : i.unidad,
        seccion: enlazado ? (prod!.modelo ?? prod!.nombre) : `Sin clasificar · ${seccionDe(i.familia, i.especificacion, i.pn ?? null)}`,
        // Lo que lee el cliente: el modelo, o la familia del proveedor sin la marca interna.
        grupo: enlazado ? (prod!.modelo ?? prod!.nombre) : seccionDe(i.familia, i.especificacion, i.pn ?? null),
        nombreVenta: enlazado ? prod!.nombre : i.descripcion,
        medidaVenta: medida,
        margenPct: r.margenPct!,
        origen: r.origen
      }
    ]
  })
}

/**
 * El piso de una negociación: el precio con el margen mínimo, y cuánto se
 * puede descontar del precio de lista sin bajar de él. Los márgenes son sobre
 * el precio, así que no se restan: con 65% de lista y 35% mínimo, el descuento
 * máximo es 46,2%, no 30%.
 */
export function pisoDeVenta(landedClp: number, precioLista: number, margenMinimoPct: number | null): { precioMinimo: number; descuentoMaxPct: number } | null {
  if (margenMinimoPct == null || margenMinimoPct < 0 || margenMinimoPct >= 100 || !(precioLista > 0)) return null
  const precioMinimo = Math.ceil(landedClp / (1 - margenMinimoPct / 100))
  if (precioMinimo > precioLista) return { precioMinimo, descuentoMaxPct: 0 }
  return { precioMinimo, descuentoMaxPct: Math.floor((1 - precioMinimo / precioLista) * 1000) / 10 }
}

/** El margen que queda sobre el costo después de un descuento a un canal: no es la resta. */
export function margenConDescuento(margenListaPct: number, descuentoPct: number): number {
  return Math.round((1 - (1 - margenListaPct / 100) / (1 - descuentoPct / 100)) * 1000) / 10
}

/** El precio de un canal (ferreterías, instaladores): el de lista con su descuento, en pesos. */
export function precioCanal(precioLista: number, descuentoPct: number): number {
  return Math.round(precioLista * (1 - descuentoPct / 100))
}

/** Las filas agrupadas por sección, en el orden en que aparecen. */
export function porSeccion<F extends { seccion: string }>(filas: F[]): { seccion: string; filas: F[] }[] {
  const grupos = new Map<string, F[]>()
  for (const f of filas) grupos.set(f.seccion, [...(grupos.get(f.seccion) ?? []), f])
  return [...grupos].map(([seccion, filas]) => ({ seccion, filas }))
}

/**
 * El documento para clientes ordenado como la base de productos: primero cada
 * clase (Tubo, Fitting) con sus modelos, y al final lo que no está enlazado,
 * por la familia que puso el proveedor. El cliente no ve «sin clasificar».
 */
export function porClase<F extends { grupo: string; producto?: ProductoEnlazado | null }>(
  filas: F[],
  clases: { id: string; nombre: string }[]
): { clase: string; enlazada: boolean; secciones: { seccion: string; filas: F[] }[] }[] {
  const conClase = (id: string | null) => filas.filter((f) => (f.producto?.claseId ?? null) === id)
  const grupos = clases.map((c) => ({ clase: c.nombre, enlazada: true, filas: conClase(c.id) }))
  const otros = filas.filter((f) => !f.producto?.claseId || !clases.some((c) => c.id === f.producto!.claseId))
  grupos.push({ clase: 'Otros productos', enlazada: false, filas: otros })
  return grupos
    .filter((g) => g.filas.length > 0)
    .map((g) => ({ clase: g.clase, enlazada: g.enlazada, secciones: porSeccion(g.filas.map((f) => ({ ...f, seccion: f.grupo }))) as { seccion: string; filas: F[] }[] }))
}
