'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'

import { db } from '@/lib/db'
import { siguienteNumero } from '@/lib/compras-db'
import { codigo } from '@/lib/codigos'
import { leerNumero } from '@/lib/numeros'
import { arancelSugerido, itemsDesdeCotizacion } from '@/lib/costeo'
import { costeoCongelado } from '@/lib/costeo-db'
import { decidirTipoCambio } from '@/lib/tipo-cambio'
import { dolarDeHoy } from '@/lib/tipo-cambio-db'
import { INCOTERMS, STAGES } from '@/lib/incoterms'
import type { EstadoForm } from './compras'

const texto = (v: FormDataEntryValue | null) => {
  const s = typeof v === 'string' ? v.trim() : ''
  return s === '' ? null : s
}
const numero = (v: FormDataEntryValue | null): number | null => leerNumero(typeof v === 'string' ? v : null)
const MONEDAS = ['USD', 'CLP']
const BASES = ['MONTO', 'FOB', 'CFR', 'CIF']

function refrescar(id: string) {
  revalidatePath('/costeos')
  revalidatePath(`/costeos/${id}`)
  revalidatePath('/ofertas')
}

/**
 * Crea el costeo. Los productos y precios salen de la cotización; el dólar,
 * del día (con su fecha y su fuente); los contenedores y los costos, del
 * último costeo, para corregir en vez de escribir de nuevo (el costo que se
 * repite se elige, no se escribe).
 */
async function crear(cotizacionId: string | null, nombre: string | null): Promise<string | { error: string }> {
  const cot = cotizacionId
    ? await db.cotizacion.findUnique({
        where: { id: cotizacionId },
        include: { lineas: true, invitacion: { include: { proveedor: true, compra: { include: { lineas: { orderBy: { orden: 'asc' } } } } } } }
      })
    : null
  if (cotizacionId && !cot) return { error: 'La cotización ya no existe' }
  const anterior = await db.costeo.findFirst({ orderBy: { numero: 'desc' }, include: { costos: { orderBy: { posicion: 'asc' } } } })
  const items = cot ? itemsDesdeCotizacion(cot.invitacion.compra, cot, arancelSugerido(cot.invitacion.proveedor.pais).tasa) : []
  const gastos = cot?.gastosDocumento
    ? [{ etapa: 'TRANSPORTE_ORIGEN', descripcion: 'Gastos hasta FOB según el proveedor', base: 'MONTO', monto: cot.gastosDocumento, moneda: cot.moneda, porContenedor: false }]
    : []
  const dolar = decidirTipoCambio(await dolarDeHoy(), anterior ? { valor: anterior.tipoCambio, codigo: codigo('costeo', anterior.numero) } : null)
  const plantilla = (anterior?.costos ?? []).map(({ etapa, descripcion, base, monto, moneda, porContenedor }) => ({ etapa, descripcion, base, monto, moneda, porContenedor }))
  const c = await db.costeo.create({
    data: {
      numero: await siguienteNumero('costeo'),
      nombre: nombre ?? cot?.invitacion.compra.titulo ?? 'Costeo',
      cotizacionId: cot?.id ?? null,
      tipoCambio: dolar?.valor ?? null,
      tipoCambioFecha: dolar?.fecha ?? null,
      tipoCambioFuente: dolar?.fuente ?? null,
      contenedores: anterior?.contenedores ?? 0,
      incertidumbrePrecio: anterior?.incertidumbrePrecio ?? 0,
      incertidumbreCostos: anterior?.incertidumbreCostos ?? 0,
      items: { create: items.map((i, k) => ({ ...i, posicion: k })) },
      costos: { create: [...gastos, ...plantilla].map((x, k) => ({ ...x, posicion: k })) }
    }
  })
  return c.id
}

export async function crearCosteo(_e: EstadoForm, datos: FormData): Promise<EstadoForm> {
  const r = await crear(texto(datos.get('cotizacionId')), texto(datos.get('nombre')))
  if (typeof r !== 'string') return r
  revalidatePath('/costeos')
  redirect(`/costeos/${r}`)
}

/** Desde la compra: un clic y queda el costeo de esa cotización. */
export async function costearCotizacion(cotizacionId: string): Promise<void> {
  const r = await crear(cotizacionId, null)
  if (typeof r !== 'string') return
  revalidatePath('/costeos')
  redirect(`/costeos/${r}`)
}

const editable = async (id: string) => {
  const c = await db.costeo.findUnique({ where: { id }, include: { ofertas: { select: { estado: true } } } })
  if (!c) return { error: 'El costeo ya no existe' } as const
  if (costeoCongelado(c.ofertas)) return { error: `${codigo('costeo', c.numero)} ya sostiene una oferta enviada y quedó fijo. Haz una nueva versión para cambiarlo` } as const
  return { c } as const
}

/** Los porcentajes se escriben como 10 y se guardan como 0,1. */
const fraccion = (v: FormDataEntryValue | null) => {
  const n = numero(v)
  return n == null ? 0 : n / 100
}

export async function guardarCosteo(id: string, _e: EstadoForm, datos: FormData): Promise<EstadoForm> {
  const r = await editable(id)
  if ('error' in r) return { error: r.error }
  const nombre = texto(datos.get('nombre'))
  if (!nombre) return { error: 'Escribe el nombre' }
  const tipoCambio = numero(datos.get('tipoCambio'))
  if (tipoCambio != null && !(tipoCambio > 0)) return { error: 'El dólar debe ser mayor que cero' }
  const contenedores = numero(datos.get('contenedores')) ?? 0
  if (!Number.isInteger(contenedores) || contenedores < 0) return { error: 'Los contenedores van en número entero' }
  const incertidumbrePrecio = fraccion(datos.get('incertidumbrePrecio'))
  const incertidumbreCostos = fraccion(datos.get('incertidumbreCostos'))
  if ([incertidumbrePrecio, incertidumbreCostos].some((x) => x < 0 || x >= 1)) return { error: 'El rango va entre 0 y 99% (se escribe 10, no 0,1)' }
  // Si el dólar cambió a mano, su origen pasa a ser «escrito a mano» hoy.
  const cambioDolar = tipoCambio !== r.c.tipoCambio
  await db.costeo.update({
    where: { id },
    data: {
      nombre,
      tipoCambio,
      ...(cambioDolar ? { tipoCambioFecha: tipoCambio != null ? new Date() : null, tipoCambioFuente: tipoCambio != null ? 'Escrito a mano' : null } : {}),
      contenedores,
      viaZonaFranca: datos.get('viaZonaFranca') === 'si',
      incertidumbrePrecio,
      incertidumbreCostos,
      notas: texto(datos.get('notas'))
    }
  })
  refrescar(id)
  return { ok: 'Guardado' }
}

/** Las filas: cada una trae todos sus campos, así getAll devuelve listas del mismo largo. */
function columnas(datos: FormData, campos: string[]): string[][] | null {
  const cols = campos.map((k) => datos.getAll(k).map((v) => (typeof v === 'string' ? v : '')))
  return new Set(cols.map((c) => c.length)).size > 1 ? null : cols
}

export async function guardarItemsCosteo(id: string, _e: EstadoForm, datos: FormData): Promise<EstadoForm> {
  const r = await editable(id)
  if ('error' in r) return { error: r.error }
  const cols = columnas(datos, ['nombre', 'cantidad', 'unidad', 'precioUnitario', 'moneda', 'incoterm', 'arancel'])
  if (!cols) return { error: 'Las filas llegaron incompletas: recarga la página' }
  const [nombre, cantidad, unidad, precio, moneda, incoterm, arancel] = cols
  const filas = []
  for (let k = 0; k < nombre.length; k++) {
    const n = nombre[k].trim()
    if (!n) continue
    const cant = leerNumero(cantidad[k])
    const pu = leerNumero(precio[k])
    if (cant == null || !(cant > 0)) return { error: `«${n}»: falta la cantidad` }
    if (pu == null || !(pu > 0)) return { error: `«${n}»: falta el precio unitario` }
    if (!MONEDAS.includes(moneda[k])) return { error: `«${n}»: la moneda va en dólares o pesos` }
    if (!(INCOTERMS as readonly string[]).includes(incoterm[k])) return { error: `«${n}»: elige el incoterm` }
    const ar = leerNumero(arancel[k]) ?? 0
    if (ar < 0 || ar >= 100) return { error: `«${n}»: el arancel va entre 0 y 99 (se escribe 6, no 0,06)` }
    filas.push({ nombre: n, cantidad: cant, unidad: texto(unidad[k]), precioUnitario: pu, moneda: moneda[k], incoterm: incoterm[k], arancel: ar / 100, posicion: filas.length })
  }
  await db.$transaction([db.costeoItem.deleteMany({ where: { costeoId: id } }), db.costeoItem.createMany({ data: filas.map((f) => ({ ...f, costeoId: id })) })])
  refrescar(id)
  return { ok: `${filas.length} productos guardados` }
}

export async function guardarCostosCosteo(id: string, _e: EstadoForm, datos: FormData): Promise<EstadoForm> {
  const r = await editable(id)
  if ('error' in r) return { error: r.error }
  const cols = columnas(datos, ['etapa', 'descripcion', 'base', 'monto', 'moneda', 'porContenedor'])
  if (!cols) return { error: 'Las filas llegaron incompletas: recarga la página' }
  const [etapa, descripcion, base, monto, moneda, porContenedor] = cols
  const filas = []
  for (let k = 0; k < descripcion.length; k++) {
    const d = descripcion[k].trim()
    if (!d) continue
    const m = leerNumero(monto[k])
    if (m == null) return { error: `«${d}»: falta el monto` }
    if (!(STAGES as readonly string[]).includes(etapa[k])) return { error: `«${d}»: elige la etapa` }
    if (!BASES.includes(base[k])) return { error: `«${d}»: elige si es un monto o un %` }
    if (!MONEDAS.includes(moneda[k])) return { error: `«${d}»: la moneda va en dólares o pesos` }
    filas.push({ etapa: etapa[k], descripcion: d, base: base[k], monto: m, moneda: moneda[k], porContenedor: porContenedor[k] === 'si', posicion: filas.length })
  }
  await db.$transaction([db.costeoCosto.deleteMany({ where: { costeoId: id } }), db.costeoCosto.createMany({ data: filas.map((f) => ({ ...f, costeoId: id })) })])
  refrescar(id)
  return { ok: `${filas.length} costos guardados` }
}

/** Un costeo fijo se copia en uno nuevo, con número nuevo, para cotizar de nuevo. */
export async function nuevaVersionCosteo(id: string): Promise<void> {
  const c = await db.costeo.findUnique({ where: { id }, include: { items: { orderBy: { posicion: 'asc' } }, costos: { orderBy: { posicion: 'asc' } } } })
  if (!c) return
  const nuevo = await db.costeo.create({
    data: {
      numero: await siguienteNumero('costeo'),
      nombre: c.nombre,
      cotizacionId: c.cotizacionId,
      tipoCambio: c.tipoCambio,
      tipoCambioFecha: c.tipoCambioFecha,
      tipoCambioFuente: c.tipoCambioFuente,
      contenedores: c.contenedores,
      viaZonaFranca: c.viaZonaFranca,
      incertidumbrePrecio: c.incertidumbrePrecio,
      incertidumbreCostos: c.incertidumbreCostos,
      notas: c.notas,
      items: { create: c.items.map(({ nombre, cantidad, unidad, precioUnitario, moneda, incoterm, arancel, posicion }) => ({ nombre, cantidad, unidad, precioUnitario, moneda, incoterm, arancel, posicion })) },
      costos: { create: c.costos.map(({ etapa, descripcion, base, monto, moneda, porContenedor, posicion }) => ({ etapa, descripcion, base, monto, moneda, porContenedor, posicion })) }
    }
  })
  revalidatePath('/costeos')
  redirect(`/costeos/${nuevo.id}`)
}

/** Se borra solo si ninguna oferta sale de él. */
export async function borrarCosteo(id: string): Promise<void> {
  const c = await db.costeo.findUnique({ where: { id }, include: { _count: { select: { ofertas: true } } } })
  if (!c || c._count.ofertas > 0) return
  await db.costeo.delete({ where: { id } })
  revalidatePath('/costeos')
  redirect('/costeos')
}
