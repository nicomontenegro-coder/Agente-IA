'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'

import { db } from '@/lib/db'
import { siguienteNumero } from '@/lib/compras-db'
import { codigo } from '@/lib/codigos'
import { leerNumero } from '@/lib/numeros'
import { totalCotizacion } from '@/lib/proveedores'
import { lineasDesdeDesglose, validezSugerida, precioOferta, faltaParaPrecio } from '@/lib/ofertas'
import { numero as formatoNumero } from '@/lib/formato'
import type { EstadoForm } from './compras'

const texto = (v: FormDataEntryValue | null) => {
  const s = typeof v === 'string' ? v.trim() : ''
  return s === '' ? null : s
}
const numero = (v: FormDataEntryValue | null): number | null => leerNumero(typeof v === 'string' ? v : null)

function refrescar(id: string, clienteId: string) {
  revalidatePath('/ofertas')
  revalidatePath(`/ofertas/${id}`)
  revalidatePath(`/clientes/${clienteId}`)
  revalidatePath('/clientes')
}

/**
 * Crea la oferta en borrador. Lo que ya está escrito no se vuelve a pedir: de
 * la cotización salen el FOB, las cantidades y la validez; de la última oferta,
 * el costo por contenedor, el dólar, el margen y las condiciones, para
 * corregir en vez de escribir de nuevo.
 */
export async function crearOferta(_e: EstadoForm, datos: FormData): Promise<EstadoForm> {
  const clienteId = texto(datos.get('clienteId'))
  if (!clienteId) return { error: 'Elige el cliente' }
  const cliente = await db.cliente.findUnique({ where: { id: clienteId } })
  if (!cliente) return { error: 'El cliente ya no existe' }
  const cotizacionId = texto(datos.get('cotizacionId'))
  const cot = cotizacionId
    ? await db.cotizacion.findUnique({
        where: { id: cotizacionId },
        include: { lineas: true, desglose: { orderBy: { posicion: 'asc' } }, invitacion: { include: { compra: { include: { lineas: true } } } } }
      })
    : null
  if (cotizacionId && !cot) return { error: 'La cotización ya no existe' }
  if (cot && cot.moneda !== 'USD') return { error: `La cotización está en ${cot.moneda}: la oferta calcula desde dólares` }

  const anterior = await db.oferta.findFirst({ orderBy: { numero: 'desc' } })
  const compra = cot?.invitacion.compra
  const fob = cot
    ? cot.totalDocumento ??
      totalCotizacion(compra!.lineas.map((l) => ({ compraLineaId: l.id, cantidad: l.cantidad, precioUnitario: cot.lineas.find((x) => x.compraLineaId === l.id)?.precioUnitario ?? null })))
    : null
  const lineas = cot
    ? cot.desglose.length
      ? lineasDesdeDesglose(cot.desglose)
      : compra!.lineas.map((l) => ({ grupo: null, descripcion: l.descripcion, especificacion: l.especificacion, cantidad: l.cantidad, unidad: l.unidad }))
    : []

  const o = await db.oferta.create({
    data: {
      numero: await siguienteNumero('oferta'),
      clienteId,
      cotizacionId: cot?.id ?? null,
      titulo: texto(datos.get('titulo')) ?? compra?.titulo ?? 'Oferta',
      lugarEntrega: compra?.destino ?? null,
      medida: compra?.medidaRef ?? null,
      unidadMedida: compra?.unidadRef ?? null,
      validezDias: validezSugerida(cot).dias,
      fobUsd: fob,
      contenedores: 0,
      costoPorContenedor: anterior?.costoPorContenedor ?? null,
      tipoCambio: anterior?.tipoCambio ?? null,
      margenPct: anterior?.margenPct ?? null,
      ajusteCambioPct: anterior?.ajusteCambioPct ?? null,
      formaPago: anterior?.formaPago ?? null,
      plazo: cot?.leadTimeDias ? `Fabricación en ${cot.leadTimeDias} días desde el anticipo, más tránsito e internación hasta ${compra?.destino ?? 'destino'}.` : anterior?.plazo ?? null,
      condiciones: anterior?.condiciones ?? null,
      noIncluye: anterior?.noIncluye ?? null,
      cierre: anterior?.cierre ?? null,
      lineas: { create: lineas.map((l, i) => ({ ...l, posicion: i })) }
    }
  })
  revalidatePath('/ofertas')
  redirect(`/ofertas/${o.id}`)
}

const soloBorrador = async (id: string) => {
  const o = await db.oferta.findUnique({ where: { id } })
  if (!o) return { error: 'La oferta ya no existe' } as const
  if (o.estado !== 'BORRADOR') return { error: `La oferta ${codigo('oferta', o.numero)} ya se envió y quedó congelada. Haz una nueva versión para cambiarla` } as const
  return { o } as const
}

/** El encabezado, el costeo y las condiciones. */
export async function guardarOferta(id: string, _e: EstadoForm, datos: FormData): Promise<EstadoForm> {
  const r = await soloBorrador(id)
  if ('error' in r) return { error: r.error }
  const titulo = texto(datos.get('titulo'))
  if (!titulo) return { error: 'Escribe el título' }
  const validezDias = numero(datos.get('validezDias'))
  if (validezDias == null || !Number.isInteger(validezDias) || validezDias < 1) return { error: 'La validez va en días enteros, desde 1' }
  const contenedores = numero(datos.get('contenedores')) ?? 0
  if (!Number.isInteger(contenedores) || contenedores < 0) return { error: 'Los contenedores van en número entero' }
  const margenPct = numero(datos.get('margenPct'))
  if (margenPct != null && (margenPct < 0 || margenPct >= 100)) return { error: 'El margen va entre 0 y 99 (se escribe 25, no 0,25)' }
  await db.oferta.update({
    where: { id },
    data: {
      titulo,
      descripcion: texto(datos.get('descripcion')),
      lugarEntrega: texto(datos.get('lugarEntrega')),
      medida: numero(datos.get('medida')),
      unidadMedida: texto(datos.get('unidadMedida')),
      alcance: texto(datos.get('alcance')),
      validezDias,
      fobUsd: numero(datos.get('fobUsd')),
      contenedores,
      costoPorContenedor: numero(datos.get('costoPorContenedor')),
      tipoCambio: numero(datos.get('tipoCambio')),
      margenPct,
      ajusteCambioPct: numero(datos.get('ajusteCambioPct')),
      formaPago: texto(datos.get('formaPago')),
      plazo: texto(datos.get('plazo')),
      condiciones: texto(datos.get('condiciones')),
      noIncluye: texto(datos.get('noIncluye')),
      cierre: texto(datos.get('cierre'))
    }
  })
  refrescar(id, r.o.clienteId)
  return { ok: 'Guardado' }
}

/**
 * Las líneas: cada fila trae los cinco campos aunque estén vacíos, así getAll
 * devuelve listas del mismo largo. Una fila sin descripción se borra.
 */
export async function guardarLineasOferta(id: string, _e: EstadoForm, datos: FormData): Promise<EstadoForm> {
  const r = await soloBorrador(id)
  if ('error' in r) return { error: r.error }
  const col = (k: string) => datos.getAll(k).map((v) => (typeof v === 'string' ? v : ''))
  const [grupo, descripcion, especificacion, cantidad, unidad] = ['grupo', 'descripcion', 'especificacion', 'cantidad', 'unidad'].map(col)
  if (new Set([grupo, descripcion, especificacion, cantidad, unidad].map((x) => x.length)).size > 1) return { error: 'Las filas llegaron incompletas: recarga la página' }
  const filas = descripcion
    .map((d, i) => ({ grupo: texto(grupo[i]), descripcion: d.trim(), especificacion: texto(especificacion[i]), cantidad: numero(cantidad[i]), unidad: texto(unidad[i]) }))
    .filter((f) => f.descripcion !== '')
  const malas = cantidad.filter((c, i) => descripcion[i].trim() !== '' && c.trim() !== '' && leerNumero(c) == null)
  if (malas.length) return { error: `Cantidad que no es número: ${malas.join(', ')}. Si es un texto como «Todos los necesarios», escríbelo en la unidad` }
  await db.$transaction([
    db.ofertaLinea.deleteMany({ where: { ofertaId: id } }),
    db.ofertaLinea.createMany({ data: filas.map((f, i) => ({ ...f, ofertaId: id, posicion: i })) })
  ])
  refrescar(id, r.o.clienteId)
  return { ok: `${filas.length} líneas guardadas` }
}

/**
 * Enviada: se congela y el cliente pasa a Cotizado. Aceptada o rechazada:
 * queda en su historial. Cada cambio se anota como gestión del cliente.
 */
export async function cambiarEstadoOferta(id: string, estado: string, _e: EstadoForm, datos: FormData): Promise<EstadoForm> {
  const o = await db.oferta.findUnique({ where: { id }, include: { lineas: true } })
  if (!o) return { error: 'La oferta ya no existe' }
  const nota = texto(datos.get('nota'))
  const cod = codigo('oferta', o.numero)
  if (estado === 'ENVIADA') {
    if (o.estado !== 'BORRADOR') return { error: 'Ya estaba enviada' }
    const falta = faltaParaPrecio(o)
    if (falta) return { error: `${falta}: sin eso la oferta no tiene precio` }
    if (o.lineas.length === 0) return { error: 'Agrega al menos una línea: el cliente tiene que saber qué compra' }
  } else if (estado === 'ACEPTADA' || estado === 'RECHAZADA') {
    if (o.estado !== 'ENVIADA') return { error: 'Solo se responde una oferta enviada' }
    if (estado === 'RECHAZADA' && !nota) return { error: 'Escribe el motivo: sirve para la próxima oferta' }
  } else return { error: 'Estado desconocido' }

  const p = precioOferta(o)
  const texto_ =
    estado === 'ENVIADA'
      ? `Oferta ${cod} enviada: ${o.titulo}, $${formatoNumero(p!.total, 0)} con IVA`
      : estado === 'ACEPTADA'
        ? `Oferta ${cod} aceptada${nota ? `: ${nota}` : ''}`
        : `Oferta ${cod} rechazada: ${nota}`
  await db.$transaction([
    db.oferta.update({ where: { id }, data: { estado, ...(estado === 'ENVIADA' ? { enviadaEl: new Date() } : { nota }) } }),
    db.gestion.create({ data: { clienteId: o.clienteId, medio: 'NOTA', texto: texto_ } })
  ])
  refrescar(id, o.clienteId)
  return { ok: `Marcada como ${estado.toLowerCase()}` }
}

/** Una oferta enviada no se edita: se copia en un borrador nuevo, con número nuevo. */
export async function nuevaVersionOferta(id: string): Promise<void> {
  const o = await db.oferta.findUnique({ where: { id }, include: { lineas: { orderBy: { posicion: 'asc' } } } })
  if (!o) return
  // Campo por campo: la versión nueva copia el contenido, no el número, el estado ni la fecha.
  const nueva = await db.oferta.create({
    data: {
      numero: await siguienteNumero('oferta'),
      clienteId: o.clienteId,
      cotizacionId: o.cotizacionId,
      titulo: o.titulo,
      descripcion: o.descripcion,
      lugarEntrega: o.lugarEntrega,
      medida: o.medida,
      unidadMedida: o.unidadMedida,
      alcance: o.alcance,
      validezDias: o.validezDias,
      fobUsd: o.fobUsd,
      contenedores: o.contenedores,
      costoPorContenedor: o.costoPorContenedor,
      tipoCambio: o.tipoCambio,
      margenPct: o.margenPct,
      ajusteCambioPct: o.ajusteCambioPct,
      formaPago: o.formaPago,
      plazo: o.plazo,
      condiciones: o.condiciones,
      noIncluye: o.noIncluye,
      cierre: o.cierre,
      lineas: { create: o.lineas.map(({ grupo, descripcion, especificacion, cantidad, unidad, posicion }) => ({ grupo, descripcion, especificacion, cantidad, unidad, posicion })) }
    }
  })
  revalidatePath('/ofertas')
  redirect(`/ofertas/${nueva.id}`)
}

/** Un borrador se puede borrar: el cliente nunca lo vio. */
export async function borrarOferta(id: string): Promise<void> {
  const o = await db.oferta.findUnique({ where: { id } })
  if (!o || o.estado !== 'BORRADOR') return
  await db.oferta.delete({ where: { id } })
  revalidatePath('/ofertas')
  revalidatePath(`/clientes/${o.clienteId}`)
  redirect('/ofertas')
}
