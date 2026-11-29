'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'

import { db } from '@/lib/db'
import { leerNumero } from '@/lib/numeros'
import { guardarPdf, esPdf, MAXIMO_PDF } from '@/lib/archivos'
import { leerLista } from '@/lib/leer-lista'
import { familiasDe, margenConDescuento } from '@/lib/lista-venta'
import { proponerProducto, validarAtributos, nombresRepetidos, type Sinonimo } from '@/lib/clases'
import type { EstadoForm } from './compras'

const texto = (v: FormDataEntryValue | null) => {
  const s = typeof v === 'string' ? v.trim() : ''
  return s === '' ? null : s
}
const numero = (v: FormDataEntryValue | null) => leerNumero(typeof v === 'string' ? v : null)

/** Sube la lista de precios de un proveedor y la lee completa. */
export async function subirLista(_e: EstadoForm, datos: FormData): Promise<EstadoForm> {
  const proveedorId = texto(datos.get('proveedorId'))
  if (!proveedorId) return { error: 'Selecciona el proveedor' }
  const archivo = datos.get('pdf')
  if (!(archivo instanceof File) || archivo.size === 0) return { error: 'Selecciona el PDF de la lista' }
  if (archivo.size > MAXIMO_PDF) return { error: 'El PDF supera el máximo de 30 MB' }
  const contenido = Buffer.from(await archivo.arrayBuffer())
  if (!esPdf(contenido)) return { error: 'El archivo no es un PDF válido' }

  const r = await leerLista(contenido.toString('base64'))
  if (!r.ok) return { error: r.error }
  const l = r.lectura
  if (l.items.length === 0) return { error: 'No se encontraron productos en el documento' }
  const nombre = await guardarPdf(archivo)
  const fecha = l.fecha && !Number.isNaN(Date.parse(l.fecha)) ? new Date(`${l.fecha}T12:00:00`) : new Date()
  const lista = await db.listaPrecios.create({
    data: {
      proveedorId,
      archivo: nombre,
      archivoNombre: archivo.name || 'lista.pdf',
      fecha,
      validezDias: l.validezDias,
      moneda: l.moneda ?? 'USD',
      incoterm: l.incoterm,
      lugar: l.lugar,
      notas: l.dudas.length ? l.dudas.join('\n') : null,
      items: { create: l.items.map((i, posicion) => ({ ...i, posicion })) }
    }
  })
  revalidatePath('/precios')
  redirect(`/precios/${lista.id}`)
}

/** Crea una lista de venta desde una lista del proveedor, con una fila por familia. */
export async function crearListaVenta(listaId: string): Promise<void> {
  const lista = await db.listaPrecios.findUnique({ where: { id: listaId }, include: { items: true, proveedor: true } })
  if (!lista) return
  const v = await db.listaVenta.create({
    data: {
      listaPreciosId: listaId,
      titulo: `Lista de precios ${lista.proveedor.nombre}`,
      // Lo enlazado se vende por su clase; la familia del proveedor queda para lo que no lo está.
      clases: { create: (await db.clase.findMany({ select: { id: true } })).map((c) => ({ claseId: c.id })) },
      familias: { create: familiasDe(lista.items).map((f) => ({ familia: f.familia })) }
    }
  })
  redirect(`/precios/venta/${v.id}`)
}

/** Guarda los parámetros de la lista de venta: tipo de cambio, condiciones, factor y margen por familia. */
export async function guardarListaVenta(ventaId: string, _e: EstadoForm, datos: FormData): Promise<EstadoForm> {
  const titulo = texto(datos.get('titulo'))
  if (!titulo) return { error: 'Ingresa el título de la lista' }
  const tipoCambio = numero(datos.get('tipoCambio'))
  if (tipoCambio != null && tipoCambio <= 0) return { error: 'El tipo de cambio debe ser mayor que cero' }
  const factor = numero(datos.get('factor'))
  const factorOrigen = texto(datos.get('factorOrigen'))
  if (factor != null && factor < 1) return { error: 'El factor no puede ser menor que 1: el costo puesto en bodega nunca es menor que el FOB' }
  if (factor != null && !factorOrigen) return { error: 'Indica de dónde sale el factor' }
  const margenMinimoPct = numero(datos.get('margenMinimo'))
  if (margenMinimoPct != null && (margenMinimoPct < 0 || margenMinimoPct >= 100)) return { error: 'El margen mínimo debe estar entre 0 y 99%' }
  const leerFila = (nombre: string, margen: FormDataEntryValue | null, unidad: FormDataEntryValue | null, contenido: FormDataEntryValue | null) => ({
    nombre,
    margenPct: numero(margen),
    unidadVenta: texto(unidad),
    contenido: numero(contenido)
  })
  const revisarFila = (f: { nombre: string; margenPct: number | null; unidadVenta: string | null; contenido: number | null }): string | null => {
    if (f.margenPct != null && (f.margenPct < 0 || f.margenPct >= 100)) return `${f.nombre}: el margen debe estar entre 0 y 99%`
    if (f.unidadVenta && !(f.contenido && f.contenido > 0)) return `${f.nombre}: indica cuánto trae cada ${f.unidadVenta}`
    if (!f.unidadVenta && f.contenido != null) return `${f.nombre}: indica la unidad de venta (por ejemplo, tira de 4 m)`
    if (f.margenPct != null && margenMinimoPct != null && f.margenPct < margenMinimoPct) {
      return `${f.nombre}: el margen de lista (${f.margenPct}%) es menor que el margen mínimo (${margenMinimoPct}%): no quedaría espacio para descuentos`
    }
    return null
  }

  // Clases: el margen y la unidad de venta de lo enlazado a un producto GESI.
  const clasesDb = await db.clase.findMany({ include: { atributos: true } })
  const claseIds = datos.getAll('claseId')
  const cMargen = datos.getAll('claseMargen')
  const cUnidad = datos.getAll('claseUnidad')
  const cContenido = datos.getAll('claseContenido')
  const clases: { claseId: string; margenPct: number | null; unidadVenta: string | null; contenido: number | null }[] = []
  for (let k = 0; k < claseIds.length; k++) {
    const clase = clasesDb.find((c) => c.id === String(claseIds[k]))
    if (!clase) return { error: 'Una de las clases ya no existe: recarga la página' }
    const f = leerFila(clase.nombre, cMargen[k] ?? null, cUnidad[k] ?? null, cContenido[k] ?? null)
    const error = revisarFila(f)
    if (error) return { error }
    clases.push({ claseId: clase.id, margenPct: f.margenPct, unidadVenta: f.unidadVenta, contenido: f.contenido })
  }

  // Excepciones: otro margen para un atributo de la clase (inserto = bronce).
  // Cada excepción elige «clase|atributo» en una sola lista: un atributo no existe fuera de su clase.
  const eAtributoClase = datos.getAll('excAtributo').map((x) => String(x).split('|'))
  const eClase = eAtributoClase.map((x) => x[0] ?? '')
  const eAtributo = eAtributoClase.map((x) => x[1] ?? '')
  const eValor = datos.getAll('excValor')
  const eMargen = datos.getAll('excMargen')
  const excepciones: { claseId: string; atributo: string; valor: string; margenPct: number; posicion: number }[] = []
  for (let k = 0; k < eClase.length; k++) {
    const claseId = texto(eClase[k] ?? null)
    const atributo = texto(eAtributo[k] ?? null)
    const valor = texto(eValor[k] ?? null)
    const margenPct = numero(eMargen[k] ?? null)
    if (!claseId && !atributo && !valor && margenPct == null) continue
    const clase = clasesDb.find((c) => c.id === claseId)
    if (!clase) return { error: `Excepción ${k + 1}: selecciona la clase` }
    const def = clase.atributos.find((a) => a.clave === atributo)
    if (!def) return { error: `Excepción ${k + 1}: selecciona un atributo de ${clase.nombre}` }
    if (!valor) return { error: `Excepción ${k + 1}: ingresa el valor de ${def.nombre.toLowerCase()}` }
    const opciones = def.tipo === 'OPCION' && def.opciones ? def.opciones.split(',').map((o) => o.trim()) : null
    if (opciones && !opciones.includes(valor)) return { error: `Excepción ${k + 1}: ${def.nombre.toLowerCase()} puede ser ${opciones.join(', ')}` }
    if (margenPct == null) return { error: `Excepción ${k + 1}: ingresa el margen` }
    const nombre = `${clase.nombre} con ${def.nombre.toLowerCase()} ${valor}`
    const error = revisarFila({ nombre, margenPct, unidadVenta: null, contenido: null })
    if (error) return { error }
    if (excepciones.some((e) => e.claseId === claseId && e.atributo === atributo && e.valor === valor)) return { error: `${nombre} está dos veces` }
    excepciones.push({ claseId: clase.id, atributo: def.clave, valor, margenPct, posicion: excepciones.length })
  }

  // Familias del proveedor: solo para lo que no está enlazado a una clase.
  const familias = datos.getAll('familia')
  const margenes = datos.getAll('margen')
  const unidades = datos.getAll('unidadVenta')
  const contenidos = datos.getAll('contenido')
  const filas = familias.map((f, k) => ({ familia: String(f), ...leerFila(String(f), margenes[k] ?? null, unidades[k] ?? null, contenidos[k] ?? null) }))
  for (const f of filas) {
    const error = revisarFila(f)
    if (error) return { error }
  }
  // Todos los márgenes que puede tener un producto de la lista, para probar cada canal contra todos.
  const margenesDeLista = [
    ...clases.filter((c) => c.margenPct != null).map((c) => ({ nombre: clasesDb.find((x) => x.id === c.claseId)!.nombre, margenPct: c.margenPct! })),
    ...excepciones.map((e) => ({ nombre: `${clasesDb.find((x) => x.id === e.claseId)!.nombre} con ${e.atributo} ${e.valor}`, margenPct: e.margenPct })),
    ...filas.filter((f) => f.margenPct != null).map((f) => ({ nombre: f.familia, margenPct: f.margenPct! }))
  ]
  const canalIds = datos.getAll('canalId')
  const descuentos = datos.getAll('canalDescuento')
  const todos = await db.canalVenta.findMany()
  const canales: { canalId: string; descuentoPct: number; posicion: number }[] = []
  for (let k = 0; k < canalIds.length; k++) {
    const canalId = texto(canalIds[k] ?? null)
    const descuentoPct = numero(descuentos[k] ?? null)
    if (!canalId && descuentoPct == null) continue
    const canal = todos.find((c) => c.id === canalId)
    if (!canal) return { error: 'Selecciona el canal' }
    if (canales.some((c) => c.canalId === canal.id)) return { error: `El canal ${canal.nombre} está dos veces` }
    const nombre = canal.nombre
    if (descuentoPct == null || descuentoPct < 0 || descuentoPct >= 100) return { error: `Canal ${nombre}: el descuento debe estar entre 0 y 99%` }
    // El descuento de un canal no puede cruzar el margen mínimo en ningún producto.
    for (const f of margenesDeLista) {
      if (margenMinimoPct == null) continue
      const queda = margenConDescuento(f.margenPct, descuentoPct)
      if (queda < margenMinimoPct) {
        return { error: `Canal ${nombre}: con ${descuentoPct}% de descuento, ${f.nombre} queda con ${queda.toLocaleString('es-CL')}% de margen, bajo el mínimo de ${margenMinimoPct}%` }
      }
    }
    canales.push({ canalId: canal.id, descuentoPct, posicion: canales.length })
  }
  await db.$transaction([
    db.listaVentaCanal.deleteMany({ where: { listaVentaId: ventaId } }),
    ...canales.map((c) => db.listaVentaCanal.create({ data: { ...c, listaVentaId: ventaId } })),
    db.listaVenta.update({
      where: { id: ventaId },
      data: {
        titulo,
        tipoCambio,
        factor,
        factorOrigen,
        margenMinimoPct,
        entrega: texto(datos.get('entrega')),
        condiciones: texto(datos.get('condiciones')),
        validezDias: (() => { const d = numero(datos.get('validezDias')); return d == null ? null : Math.round(d) })()
      }
    }),
    ...clases.map((c) =>
      db.listaVentaClase.upsert({
        where: { listaVentaId_claseId: { listaVentaId: ventaId, claseId: c.claseId } },
        create: { ...c, listaVentaId: ventaId },
        update: { margenPct: c.margenPct, unidadVenta: c.unidadVenta, contenido: c.contenido }
      })
    ),
    db.listaVentaExcepcion.deleteMany({ where: { listaVentaId: ventaId } }),
    ...excepciones.map((e) => db.listaVentaExcepcion.create({ data: { ...e, listaVentaId: ventaId } })),
    ...filas.map((f) =>
      db.listaVentaFamilia.update({
        where: { listaVentaId_familia: { listaVentaId: ventaId, familia: f.familia } },
        data: { margenPct: f.margenPct, unidadVenta: f.unidadVenta, contenido: f.contenido }
      })
    )
  ])
  revalidatePath(`/precios/venta/${ventaId}`)
  return { ok: 'Lista guardada' }
}

/**
 * Crea los productos GESI que propone la lista y enlaza cada ítem del
 * proveedor con el suyo. Si el producto ya existe (mismo nombre), solo se
 * enlaza: el mismo tubo de dos proveedores apunta al mismo producto GESI, y
 * así se pueden comparar. Lo que no se reconoce queda sin enlazar.
 */
export async function crearProductosDesdeLista(listaId: string): Promise<void> {
  const items = await db.listaPreciosItem.findMany({ where: { listaId, productoId: null } })
  const clases = await db.clase.findMany({ include: { atributos: true, familia: true, sinonimos: true } })
  const sinonimos: Sinonimo[] = clases.flatMap((c) => c.sinonimos)
  const propuestas = items.map((i) => proponerProducto(i, sinonimos))
  // Dos ítems de la lista en el mismo producto es un error de reconocimiento: no se enlaza ninguno.
  const repetidos = nombresRepetidos(propuestas)
  for (const [k, i] of items.entries()) {
    const p = propuestas[k]
    if (!p || repetidos.has(p.nombre)) continue
    const clase = clases.find((c) => c.nombre === p.clase)
    if (!clase || validarAtributos(clase.atributos, p.atributos).length) continue
    const existente = await db.producto.findFirst({ where: { nombre: p.nombre } })
    const producto =
      existente ??
      (await db.producto.create({
        data: {
          nombre: p.nombre,
          unidad: p.clase === 'Tubo' ? 'm' : 'u',
          familiaId: clase.familiaId,
          claseId: clase.id,
          modelo: p.modelo,
          atributos: JSON.stringify(p.atributos)
        }
      }))
    await db.listaPreciosItem.update({ where: { id: i.id }, data: { productoId: producto.id } })
  }
  revalidatePath(`/precios/${listaId}`)
  revalidatePath('/productos')
  redirect(`/precios/${listaId}`)
}

/**
 * Deshace el enlace de un ítem con su producto GESI. Si el producto queda sin
 * ítems de proveedor ni líneas de compra, se borra: lo creó la app al enlazar
 * y no lo usa nadie.
 */
export async function desenlazarItem(listaId: string, itemId: string): Promise<void> {
  const item = await db.listaPreciosItem.findFirst({ where: { id: itemId, listaId } })
  if (!item?.productoId) return
  await db.listaPreciosItem.update({ where: { id: item.id }, data: { productoId: null } })
  const producto = await db.producto.findUnique({ where: { id: item.productoId }, include: { _count: { select: { ofertas: true, lineas: true } } } })
  if (producto && producto.claseId && producto._count.ofertas === 0 && producto._count.lineas === 0) await db.producto.delete({ where: { id: producto.id } })
  revalidatePath(`/precios/${listaId}/productos`)
  revalidatePath(`/precios/${listaId}`)
  revalidatePath('/productos')
}

/** Agrega un sinónimo de tipo de fitting. Las palabras se separan con «|». */
export async function agregarSinonimo(_e: EstadoForm, datos: FormData): Promise<EstadoForm> {
  const valor = texto(datos.get('valor')) ?? ''
  const patron = texto(datos.get('patron'))
  if (!patron) return { error: 'Ingresa cómo lo escribe el proveedor' }
  try {
    new RegExp(patron, 'i')
  } catch {
    return { error: 'El texto tiene un símbolo que no se puede usar: escribe palabras separadas por «|»' }
  }
  const clase = await db.clase.findFirst({ where: { nombre: 'Fitting' } })
  if (!clase) return { error: 'No existe la clase Fitting' }
  const prioridad = numero(datos.get('prioridad')) ?? 25
  await db.claseSinonimo.create({ data: { claseId: clase.id, valor, patron, prioridad: Math.round(prioridad) } })
  revalidatePath('/ajustes')
  return { ok: 'Sinónimo agregado' }
}

export async function quitarSinonimo(id: string): Promise<void> {
  await db.claseSinonimo.delete({ where: { id } })
  revalidatePath('/ajustes')
}
