'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'

import { db } from '@/lib/db'
import { TIPOS_CERTIFICADO } from '@/lib/proveedores'
import { validarProximoNumero } from '@/lib/codigos'
import { validarAtributos } from '@/lib/clases'
import { validarPlazos, type PlazosRelojes } from '@/lib/relojes'
import { actualizarDolar, diaDe } from '@/lib/tipo-cambio-db'
import { leerNumero } from '@/lib/numeros'
import { ultimoNumero } from '@/lib/compras-db'
import type { EstadoForm } from './compras'

const texto = (v: FormDataEntryValue | null) => {
  const s = typeof v === 'string' ? v.trim() : ''
  return s === '' ? null : s
}
const entero = (v: FormDataEntryValue | null) => {
  const n = Number(texto(v)?.replace(',', '.'))
  return texto(v) && Number.isFinite(n) ? Math.round(n) : null
}
const fechaDe = (v: FormDataEntryValue | null) => {
  const s = texto(v)
  return s ? new Date(`${s}T12:00:00`) : null
}

/** Las familias se eligen de la lista o se escriben nuevas separadas por coma. */
async function familiasDe(datos: FormData): Promise<string[]> {
  const elegidas = datos.getAll('familiaId').map((v) => String(v))
  const nuevas = (texto(datos.get('familiasNuevas')) ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  for (const nombre of nuevas) {
    const f = await db.familia.upsert({ where: { nombre }, create: { nombre }, update: {} })
    elegidas.push(f.id)
  }
  return [...new Set(elegidas)]
}

export async function guardarProveedor(id: string | null, _e: EstadoForm, datos: FormData): Promise<EstadoForm> {
  const nombre = texto(datos.get('nombre'))
  if (!nombre) return { error: 'Ingresa el nombre del proveedor' }
  const otro = await db.proveedor.findUnique({ where: { nombre } })
  if (otro && otro.id !== id) return { error: 'Ya existe un proveedor con ese nombre' }
  const lc = texto(datos.get('aceptaCartaCredito'))
  const data = {
    nombre,
    nombreCorto: texto(datos.get('nombreCorto'))?.slice(0, 20) ?? null,
    pais: texto(datos.get('pais')),
    contacto: texto(datos.get('contacto')),
    email: texto(datos.get('email')),
    telefono: texto(datos.get('telefono')),
    canal: texto(datos.get('canal')) ?? 'CORREO',
    aceptaCartaCredito: lc === 'SI' ? true : lc === 'NO' ? false : null,
    notas: texto(datos.get('notas'))
  }
  const familias = await familiasDe(datos)
  const p = id
    ? await db.proveedor.update({ where: { id }, data: { ...data, familias: { deleteMany: {}, create: familias.map((familiaId) => ({ familiaId })) } } })
    : await db.proveedor.create({ data: { ...data, familias: { create: familias.map((familiaId) => ({ familiaId })) } } })
  revalidatePath('/proveedores')
  if (!id) redirect(`/proveedores/${p.id}`)
  revalidatePath(`/proveedores/${p.id}`)
  return { ok: 'Proveedor guardado' }
}

export async function agregarCertificado(proveedorId: string, _e: EstadoForm, datos: FormData): Promise<EstadoForm> {
  const tipo = texto(datos.get('tipo'))
  const nombre = texto(datos.get('nombre'))
  if (!tipo || !TIPOS_CERTIFICADO.some((t) => t.valor === tipo)) return { error: 'Selecciona el tipo de certificado' }
  if (!nombre) return { error: 'Ingresa el nombre del certificado (por ejemplo, ISO 9001)' }
  await db.certificado.create({ data: { proveedorId, tipo, nombre, vigenteHasta: fechaDe(datos.get('vigenteHasta')) } })
  revalidatePath(`/proveedores/${proveedorId}`)
  return { ok: 'Certificado agregado' }
}

export async function quitarCertificado(proveedorId: string, certificadoId: string) {
  await db.certificado.deleteMany({ where: { id: certificadoId, proveedorId } })
  revalidatePath(`/proveedores/${proveedorId}`)
}

export async function guardarProducto(id: string | null, _e: EstadoForm, datos: FormData): Promise<EstadoForm> {
  const nombre = texto(datos.get('nombre'))
  if (!nombre) return { error: 'Ingresa el nombre del producto' }
  let familiaId = texto(datos.get('familiaId'))
  const familiaNueva = texto(datos.get('familiaNueva'))
  if (familiaNueva) familiaId = (await db.familia.upsert({ where: { nombre: familiaNueva }, create: { nombre: familiaNueva }, update: {} })).id
  const data = {
    nombre,
    codigo: texto(datos.get('codigo')),
    especificacion: texto(datos.get('especificacion')),
    unidad: texto(datos.get('unidad')) ?? 'u',
    codigoHS: texto(datos.get('codigoHS')),
    certificacionLocal: texto(datos.get('certificacionLocal')),
    familiaId
  }
  if (id) await db.producto.update({ where: { id }, data })
  else await db.producto.create({ data })
  revalidatePath('/productos')
  return { ok: id ? 'Producto guardado' : 'Producto agregado' }
}

export async function guardarEmpresa(_e: EstadoForm, datos: FormData): Promise<EstadoForm> {
  const data = {
    nombre: texto(datos.get('nombre')) ?? 'GESI SpA',
    rut: texto(datos.get('rut')),
    direccion: texto(datos.get('direccion')),
    contacto: texto(datos.get('contacto')),
    email: texto(datos.get('email')),
    telefono: texto(datos.get('telefono')),
    garantiaMeses: entero(datos.get('garantiaMeses')),
    anticipoPct: entero(datos.get('anticipoPct')) ?? 30,
    margenMinimoPct: leerNumero(texto(datos.get('margenMinimoPct')))
  }
  if (data.margenMinimoPct != null && !(data.margenMinimoPct >= 0 && data.margenMinimoPct < 100)) return { error: 'El margen mínimo va entre 0 y 99 (se escribe 20, no 0,2)' }
  await db.empresa.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data })
  revalidatePath('/ajustes')
  return { ok: 'Datos guardados' }
}

/**
 * Los plazos de los relojes. Va en su propio formulario: guardar los datos de
 * la empresa no puede tocar los plazos, ni al revés.
 */
export async function guardarPlazosRelojes(_e: EstadoForm, datos: FormData): Promise<EstadoForm> {
  // Vacío queda en -1 para que la validación lo rechace en vez de guardar un cero que nadie escribió.
  const leer = (n: string) => entero(datos.get(n)) ?? -1
  const p: PlazosRelojes = { rfqSinPlazoDias: leer('rfqSinPlazoDias'), etdDias: leer('etdDias'), proximaDias: leer('proximaDias'), ofertaDias: leer('ofertaDias') }
  const error = validarPlazos(p)
  if (error) return { error }
  const data = { relojRfqDias: p.rfqSinPlazoDias, relojEtdDias: p.etdDias, relojProximaDias: p.proximaDias, relojOfertaDias: p.ofertaDias }
  await db.empresa.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data })
  revalidatePath('/ajustes')
  revalidatePath('/pendientes')
  return { ok: 'Plazos guardados' }
}

/** Trae el dólar observado de hoy, sin esperar la hora entre consultas. */
export async function traerDolar(): Promise<EstadoForm> {
  const r = await actualizarDolar(true)
  revalidatePath('/ajustes')
  if (!r.ok) return { error: r.error }
  return { ok: r.nuevos ? `${r.nuevos} días nuevos de mindicador.cl` : 'Ya estaba al día' }
}

/** Un dólar escrito a mano, para cuando mindicador.cl no responde o se usa otro (el del banco). */
export async function guardarDolarManual(_e: EstadoForm, datos: FormData): Promise<EstadoForm> {
  const valor = leerNumero(texto(datos.get('valor')))
  const dia = texto(datos.get('fecha'))
  const fuente = texto(datos.get('fuente'))
  if (!(valor != null && valor > 100 && valor < 10_000)) return { error: 'Escribe el dólar en pesos, por ejemplo 1.017,05' }
  if (!dia || !/^\d{4}-\d{2}-\d{2}$/.test(dia)) return { error: 'Elige el día' }
  if (!fuente) return { error: 'Escribe de dónde sale: «Banco de Chile, cierre del día»' }
  const fecha = diaDe(dia)
  await db.tipoCambio.upsert({ where: { moneda_fecha: { moneda: 'USD', fecha } }, create: { fecha, valor, fuente }, update: { valor, fuente } })
  revalidatePath('/ajustes')
  return { ok: 'Dólar guardado' }
}

/** Desde qué número parten las órdenes de compra (por ejemplo, 1001). */
export async function guardarNumeracion(_e: EstadoForm, datos: FormData): Promise<EstadoForm> {
  const proximo = entero(datos.get('proximoOrden'))
  const error = validarProximoNumero(proximo, await ultimoNumero('orden'))
  if (error) return { error }
  await db.correlativo.upsert({ where: { tipo: 'orden' }, create: { tipo: 'orden', ultimo: proximo! - 1 }, update: { ultimo: proximo! - 1 } })
  revalidatePath('/ajustes')
  return { ok: `La próxima OC será GESI-OC${proximo}` }
}

/**
 * La presentación de los tubos (tira o rollo, y su largo): decide la unidad
 * de venta en todas las listas. Se guarda como atributo del producto, igual
 * que el diámetro, y se valida con las reglas de la clase.
 */
export async function guardarPresentaciones(_e: EstadoForm, datos: FormData): Promise<EstadoForm> {
  const ids = datos.getAll('productoId').map(String)
  const presentaciones = datos.getAll('presentacion').map((v) => texto(v))
  const largos = datos.getAll('largo').map((v) => texto(v))
  const productos = await db.producto.findMany({ where: { id: { in: ids } }, include: { clase: { include: { atributos: true } } } })
  const cambios: { id: string; atributos: string }[] = []
  for (let k = 0; k < ids.length; k++) {
    const p = productos.find((x) => x.id === ids[k])
    if (!p) return { error: 'Uno de los productos ya no existe: recarga la página' }
    const presentacion = presentaciones[k] ?? null
    const largoTexto = largos[k] ?? null
    const largo = largoTexto == null ? null : Number(largoTexto.replace(',', '.'))
    if (presentacion && !(largo != null && largo > 0)) return { error: `${p.nombre}: indica cuántos metros trae cada ${presentacion}` }
    if (!presentacion && largo != null) return { error: `${p.nombre}: indica si viene en tira o en rollo` }
    const valores = { ...(p.atributos ? JSON.parse(p.atributos) : {}) } as Record<string, string | number | null>
    delete valores.presentacion
    delete valores.largo
    if (presentacion) Object.assign(valores, { presentacion, largo })
    const problemas = p.clase ? validarAtributos(p.clase.atributos, valores) : []
    if (problemas.length) return { error: `${p.nombre}: ${problemas.join(', ')}` }
    cambios.push({ id: p.id, atributos: JSON.stringify(valores) })
  }
  await db.$transaction(cambios.map((c) => db.producto.update({ where: { id: c.id }, data: { atributos: c.atributos } })))
  revalidatePath('/productos')
  return { ok: 'Presentaciones guardadas' }
}
