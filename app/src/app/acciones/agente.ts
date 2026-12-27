'use server'

import { revalidatePath } from 'next/cache'

import { db } from '@/lib/db'
import { preguntarAgente, anotar, CONTEXTO } from '@/lib/agente'
import { validarCambio, ETIQUETA_ETAPA, type EtapaCliente } from '@/lib/embudo'
import { cambiarEstadoOferta } from './ofertas'
import { cambiarEstadoCotizacion, registrarPago } from './compras'

export interface MensajeAgente {
  id: string
  rol: 'USUARIO' | 'ASISTENTE'
  texto: string
}

/** Lo último de la conversación global, para abrir el chat donde quedó. */
export async function historialAgente(): Promise<MensajeAgente[]> {
  const ms = await db.chatMensaje.findMany({ where: { contexto: CONTEXTO }, orderBy: { creadoEn: 'desc' }, take: 30 })
  return ms.reverse().map((m) => ({ id: m.id, rol: m.rol === 'USUARIO' ? 'USUARIO' : 'ASISTENTE', texto: m.texto }))
}

export async function preguntar(texto: string, pantalla: string | null): Promise<{ ok: true; respuesta: string; propuestas: number } | { ok: false; error: string }> {
  const t = texto.trim()
  if (!t) return { ok: false, error: 'Escribe tu consulta' }
  if (t.length > 4000) return { ok: false, error: 'La consulta es demasiado larga' }
  const r = await preguntarAgente(t, pantalla)
  if (!r.ok) return r
  // Se guardan juntos y después de responder: si se guardara antes, el
  // historial que lee el agente traería la pregunta dos veces.
  await db.chatMensaje.create({ data: { contexto: CONTEXTO, rol: 'USUARIO', texto: t, pantalla } })
  await db.chatMensaje.create({ data: { contexto: CONTEXTO, rol: 'ASISTENTE', texto: r.respuesta, pantalla } })
  const propuestas = await db.propuesta.count({ where: { contexto: CONTEXTO, estado: 'PENDIENTE' } })
  revalidatePath('/agente')
  revalidatePath('/pendientes')
  return { ok: true, respuesta: r.respuesta, propuestas }
}

const fd = (x: Record<string, string | number | null | undefined>) => {
  const f = new FormData()
  for (const [k, v] of Object.entries(x)) if (v != null && v !== '') f.set(k, String(v))
  return f
}

/**
 * Aplicar una propuesta es Nico apretando el botón: corre la misma acción
 * que la pantalla correspondiente, con sus mismas validaciones. Si falla, la
 * propuesta queda pendiente con el motivo, para corregir y volver a aprobar.
 */
async function aplicar(tipo: string, d: Record<string, string | number | null>): Promise<{ ok?: string; error?: string }> {
  const vacio = {}
  switch (tipo) {
    case 'MARCAR_OFERTA_ENVIADA':
      return cambiarEstadoOferta(String(d.ofertaId), 'ENVIADA', vacio, fd({}))
    case 'SELECCIONAR_COTIZACION':
      return cambiarEstadoCotizacion(String(d.compraId), String(d.cotizacionId), vacio, fd({ estado: 'SELECCIONADA', motivo: d.motivo }))
    case 'DESCARTAR_COTIZACION':
      return cambiarEstadoCotizacion(String(d.compraId), String(d.cotizacionId), vacio, fd({ estado: 'DESCARTADA', motivo: d.motivo }))
    case 'REGISTRAR_PAGO':
      return registrarPago(String(d.compraId), String(d.ordenId), vacio, fd({ tipo: d.tipoPago, monto: d.monto != null ? String(d.monto).replace('.', ',') : null, fecha: d.fecha, nota: 'Registrado al aprobar una propuesta del agente' }))
    case 'CAMBIAR_ETAPA_CLIENTE': {
      const c = await db.cliente.findUnique({ where: { id: String(d.clienteId) } })
      if (!c) return { error: 'El cliente ya no existe' }
      const a = String(d.etapa)
      const error = validarCambio(c.etapa, a, d.motivo ? String(d.motivo) : null)
      if (error) return { error }
      const de = ETIQUETA_ETAPA[c.etapa as EtapaCliente] ?? c.etapa
      await db.$transaction([
        db.cliente.update({ where: { id: c.id }, data: { etapa: a } }),
        db.gestion.create({ data: { clienteId: c.id, medio: 'NOTA', texto: `Etapa: ${de} → ${ETIQUETA_ETAPA[a as EtapaCliente]}${d.motivo ? `. ${d.motivo}` : ''}`, etapaDe: c.etapa, etapaA: a } })
      ])
      revalidatePath(`/clientes/${c.id}`)
      return { ok: 'Etapa cambiada' }
    }
    default:
      return { error: `La acción ${tipo} no se aplica desde aquí` }
  }
}

export async function aprobarPropuestaAgente(id: string): Promise<void> {
  const p = await db.propuesta.findUnique({ where: { id } })
  if (!p || p.contexto !== CONTEXTO || p.estado !== 'PENDIENTE') return
  const r = await aplicar(p.tipo, JSON.parse(p.cambios))
  const turno = (await db.bitacoraAgente.findFirst({ where: { propuestaId: id } }))?.turno ?? id
  if (r.error) {
    await db.propuesta.update({ where: { id }, data: { resultado: `No se aplicó: ${r.error}` } })
    await anotar(turno, 'ERROR', `Al aprobar «${p.descripcion}»: ${r.error}`, { propuestaId: id })
  } else {
    await db.propuesta.update({ where: { id }, data: { estado: 'APLICADA', resueltaEn: new Date(), resultado: r.ok ?? 'Aplicada' } })
    await anotar(turno, 'APROBADA', `Nico aprobó: ${p.descripcion}. ${r.ok ?? ''}`.trim(), { propuestaId: id })
  }
  revalidatePath('/agente')
  revalidatePath('/pendientes')
}

export async function descartarPropuestaAgente(id: string): Promise<void> {
  const p = await db.propuesta.findUnique({ where: { id } })
  if (!p || p.contexto !== CONTEXTO || p.estado !== 'PENDIENTE') return
  await db.propuesta.update({ where: { id }, data: { estado: 'DESCARTADA', resueltaEn: new Date() } })
  const turno = (await db.bitacoraAgente.findFirst({ where: { propuestaId: id } }))?.turno ?? id
  await anotar(turno, 'DESCARTADA', `Nico descartó: ${p.descripcion}`, { propuestaId: id })
  revalidatePath('/agente')
  revalidatePath('/pendientes')
}
