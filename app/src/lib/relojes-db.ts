import { db } from './db'
import { etapasDelCamino } from './compra'
import { empresa } from './compras-db'
import type { DatosRelojes, PlazosRelojes } from './relojes'

/** Los plazos editados en Ajustes, con los nombres del cálculo. */
export async function plazosRelojes(): Promise<PlazosRelojes> {
  const e = await empresa()
  return { rfqSinPlazoDias: e.relojRfqDias, etdDias: e.relojEtdDias, proximaDias: e.relojProximaDias, ofertaDias: e.relojOfertaDias }
}

/**
 * Lo que miran los relojes, armado campo por campo. El embarque todavía no
 * tiene registro propio: se da por embarcada la compra que llegó a esa etapa.
 */
export async function datosRelojes(): Promise<DatosRelojes> {
  const desdeEmbarque = etapasDelCamino.slice(etapasDelCamino.indexOf('EMBARCADA')) as string[]
  const cerrada = (etapa: string) => etapa === 'CANCELADA' || etapa === 'CERRADA'
  const [invitaciones, ordenes, clientes, ofertas] = await Promise.all([
    db.invitacion.findMany({
      where: { enviadaEl: { not: null }, cotizacion: null, declino: false },
      include: { compra: true, proveedor: true }
    }),
    db.ordenCompra.findMany({ where: { anuladaEl: null, etd: { not: null } }, include: { compra: true, cotizacion: { include: { invitacion: { include: { proveedor: true } } } } } }),
    db.cliente.findMany({ where: { proximaFecha: { not: null } } }),
    db.oferta.findMany({ where: { estado: 'ENVIADA' }, include: { cliente: true } })
  ])
  return {
    rfqs: invitaciones.map((i) => ({
      compraId: i.compraId,
      compraNumero: i.compra.numero,
      titulo: i.compra.titulo,
      proveedor: i.proveedor.nombre,
      enviadaEl: i.enviadaEl,
      plazoRespuesta: i.compra.plazoRespuesta,
      respondida: false,
      declino: i.declino,
      compraCerrada: cerrada(i.compra.etapa)
    })),
    ordenes: ordenes.map((o) => ({
      id: o.id,
      numero: o.numero,
      compraId: o.compraId,
      proveedor: o.cotizacion.invitacion.proveedor.nombre,
      etd: o.etd,
      anulada: o.anuladaEl !== null,
      embarcada: desdeEmbarque.includes(o.compra.etapa)
    })),
    clientes: clientes.map((c) => ({ id: c.id, nombre: c.nombre, proximaAccion: c.proximaAccion, proximaFecha: c.proximaFecha, etapa: c.etapa })),
    ofertas: ofertas.map((o) => ({ id: o.id, numero: o.numero, cliente: o.cliente.nombre, titulo: o.titulo, estado: o.estado, fecha: o.fecha, validezDias: o.validezDias }))
  }
}
