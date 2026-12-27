import 'server-only'

import { db } from './db'
import { siguienteNumero, empresa } from './compras-db'
import { lineasDesdeDesglose, validezSugerida } from './ofertas'
import { textoRfq, type Idioma } from './documentos'
import { codigo } from './codigos'

/**
 * Una oferta nueva en borrador, desde un costeo. La pantalla y el agente la
 * crean aquí: si cada uno armara la suya, dos ofertas del mismo costeo
 * saldrían con líneas o condiciones distintas.
 */
export async function crearOfertaBorrador(d: { clienteId: string; costeoId: string; titulo?: string | null; margenPct?: number | null }) {
  const costeo = await db.costeo.findUnique({
    where: { id: d.costeoId },
    include: { items: { orderBy: { posicion: 'asc' } }, cotizacion: { include: { desglose: { orderBy: { posicion: 'asc' } }, invitacion: { include: { compra: true } } } } }
  })
  if (!costeo) return { ok: false as const, error: 'El costeo ya no existe' }
  const anterior = await db.oferta.findFirst({ orderBy: { numero: 'desc' } })
  const cot = costeo.cotizacion
  const compra = cot?.invitacion.compra
  // Lo que se entrega: el desglose del proveedor si lo hay; si no, los productos del costeo.
  const lineas = cot?.desglose.length
    ? lineasDesdeDesglose(cot.desglose)
    : costeo.items.map((i) => ({ grupo: null, descripcion: i.nombre, especificacion: null, cantidad: i.cantidad, unidad: i.unidad }))
  const o = await db.oferta.create({
    data: {
      numero: await siguienteNumero('oferta'),
      clienteId: d.clienteId,
      costeoId: costeo.id,
      titulo: d.titulo || costeo.nombre,
      lugarEntrega: compra?.destino ?? null,
      medida: compra?.medidaRef ?? null,
      unidadMedida: compra?.unidadRef ?? null,
      validezDias: validezSugerida(cot ?? null).dias,
      margenPct: d.margenPct ?? anterior?.margenPct ?? null,
      ajusteCambioPct: anterior?.ajusteCambioPct ?? null,
      formaPago: anterior?.formaPago ?? null,
      plazo: cot?.leadTimeDias ? `Fabricación en ${cot.leadTimeDias} días desde el anticipo, más tránsito e internación hasta ${compra?.destino ?? 'destino'}.` : anterior?.plazo ?? null,
      condiciones: anterior?.condiciones ?? null,
      noIncluye: anterior?.noIncluye ?? null,
      cierre: anterior?.cierre ?? null,
      lineas: { create: lineas.map((l, i) => ({ ...l, posicion: i })) }
    }
  })
  return { ok: true as const, oferta: o }
}

/** El texto de la RFQ de una invitación: el mismo que se copia, se imprime y arma el agente. */
export async function rfqDeInvitacion(invitacionId: string, idioma: Idioma) {
  const [i, e] = await Promise.all([
    db.invitacion.findUnique({ where: { id: invitacionId }, include: { proveedor: true, compra: { include: { lineas: { orderBy: { orden: 'asc' } } } } } }),
    empresa()
  ])
  if (!i) return null
  const c = i.compra
  const cod = codigo('compra', c.numero)
  const t = textoRfq(
    {
      codigo: cod,
      tema: c.titulo,
      incoterm: c.incoterm,
      lugar: c.lugar,
      destino: c.destino,
      plazoRespuesta: c.plazoRespuesta,
      lineas: c.lineas.map((l) => ({ descripcion: l.descripcion, especificacion: l.especificacion, cantidad: l.cantidad, unidad: l.unidad })),
      contacto: i.proveedor.contacto,
      firmante: e.contacto ?? e.nombre,
      empresa: e.nombre
    },
    idioma
  )
  return { invitacion: i, compra: c, codigo: cod, ...t }
}
