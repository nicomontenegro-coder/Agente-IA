/**
 * La bitácora del agente: todo lo que hace queda escrito, con qué se le pidió,
 * qué herramientas usó, qué códigos GESI leyó, qué propuso y quién lo aprobó.
 * Es lo que permite confiar en él: si una respuesta sale rara, se ve de dónde.
 *
 * Funciones puras.
 */

import { fechaCorta } from './formato'
import { t, n, type Reporte } from './reportes'

export const TIPOS_BITACORA = ['PREGUNTA', 'HERRAMIENTA', 'RESPUESTA', 'PROPUESTA', 'APROBADA', 'DESCARTADA', 'ERROR'] as const
export type TipoBitacora = (typeof TIPOS_BITACORA)[number]

export const ETIQUETA_BITACORA: Record<TipoBitacora, string> = {
  PREGUNTA: 'Pregunta',
  HERRAMIENTA: 'Consulta',
  RESPUESTA: 'Respuesta',
  PROPUESTA: 'Propuesta',
  APROBADA: 'Aprobada',
  DESCARTADA: 'Descartada',
  ERROR: 'Error'
}

/** Los códigos GESI que aparecen en un texto: lo que el agente leyó o citó. */
export function codigosEn(texto: string): string[] {
  return [...new Set(texto.match(/GESI-[A-Z]{1,2}\d+/g) ?? [])]
}

/** Lo que se guarda de la entrada de una herramienta: corto, para leerlo, no para reconstruirlo. */
export function resumirEntrada(entrada: unknown, max = 300): string {
  const s = JSON.stringify(entrada ?? {})
  return s.length > max ? `${s.slice(0, max - 1)}…` : s
}

export interface EntradaBitacora {
  id: string
  creadoEn: Date
  turno: string
  tipo: string
  texto: string
  detalle: string | null
  pantalla: string | null
  propuestaId: string | null
}

export function bitacoraReporte(entradas: EntradaBitacora[]): Reporte {
  const turnos = new Set(entradas.map((e) => e.turno)).size
  const propuestas = entradas.filter((e) => e.tipo === 'PROPUESTA').length
  const errores = entradas.filter((e) => e.tipo === 'ERROR').length
  return {
    titulo: 'Bitácora del agente',
    pregunta: 'Qué hizo el agente, con qué datos y qué quedó propuesto o aprobado',
    origen: 'Cada pregunta, consulta, respuesta y propuesta del agente, y cada aprobación o descarte. Las últimas 500.',
    titular:
      entradas.length === 0
        ? 'El agente todavía no ha hecho nada'
        : `${turnos} ${turnos === 1 ? 'pregunta' : 'preguntas'}, ${propuestas} ${propuestas === 1 ? 'propuesta' : 'propuestas'}${errores ? `, ${errores} ${errores === 1 ? 'error' : 'errores'}` : ''}`,
    columnas: [
      { clave: 'cuando', titulo: 'Cuándo' },
      { clave: 'tipo', titulo: 'Qué' },
      { clave: 'texto', titulo: 'Detalle' },
      { clave: 'codigos', titulo: 'Datos' }
    ],
    filas: entradas.map((e) => ({
      id: e.id,
      enlace: e.propuestaId ? '/agente#propuestas' : undefined,
      celdas: {
        cuando: n(e.creadoEn.getTime(), `${fechaCorta(e.creadoEn)} ${e.creadoEn.toTimeString().slice(0, 5)}`, e.pantalla ?? undefined),
        tipo: t(ETIQUETA_BITACORA[e.tipo as TipoBitacora] ?? e.tipo),
        texto: t(e.texto.length > 240 ? `${e.texto.slice(0, 239)}…` : e.texto, e.detalle && e.tipo === 'HERRAMIENTA' ? e.detalle : undefined),
        codigos: t(codigosEn(`${e.texto} ${e.detalle ?? ''}`).join(' ') || '—')
      }
    })),
    filtrarPor: 'tipo'
  }
}
