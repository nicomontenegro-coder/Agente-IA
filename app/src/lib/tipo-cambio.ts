/**
 * El dólar del día. Todo cálculo que usa un tipo de cambio dice de qué día es
 * y de dónde salió: un costeo hecho con el dólar de hace tres semanas no se
 * puede defender frente al banco ni frente al cliente.
 *
 * La fuente es el dólar observado del Banco Central, que publica mindicador.cl
 * cada día hábil. También se puede escribir a mano (Ajustes), con su fuente.
 *
 * Funciones puras; la descarga vive en tipo-cambio-db.ts.
 */

import { fecha as fechaCorta } from './formato'

export const FUENTE_MINDICADOR = 'mindicador.cl, Banco Central de Chile'
export const URL_MINDICADOR = 'https://mindicador.cl/api/dolar'

export interface RegistroDolar {
  fecha: Date
  valor: number
  fuente: string
}

const DIA = 86_400_000
const inicioDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())

/**
 * La serie que devuelve mindicador.cl. Sus fechas vienen a las 03:00 UTC, que
 * es la medianoche de Chile: el día que vale es el de Chile, no el de UTC.
 */
export function leerSerieMindicador(json: unknown): { fecha: string; valor: number }[] {
  const serie = (json as { serie?: unknown })?.serie
  if (!Array.isArray(serie)) return []
  const fuera: { fecha: string; valor: number }[] = []
  for (const x of serie) {
    const f = new Date((x as { fecha?: string })?.fecha ?? '')
    const v = (x as { valor?: number })?.valor
    if (Number.isNaN(f.getTime()) || typeof v !== 'number' || !(v > 100) || v > 10_000) continue
    const chile = new Date(f.getTime() - 3 * 3_600_000)
    fuera.push({ fecha: chile.toISOString().slice(0, 10), valor: v })
  }
  return fuera
}

/** El último dólar publicado hasta hoy, y cuántos días tiene. */
export function dolarVigente(registros: RegistroDolar[], hoy: Date): (RegistroDolar & { diasAtras: number }) | null {
  const h = inicioDia(hoy).getTime()
  const validos = registros.filter((r) => inicioDia(r.fecha).getTime() <= h).sort((a, b) => b.fecha.getTime() - a.fecha.getTime())
  const r = validos[0]
  if (!r) return null
  return { ...r, diasAtras: Math.round((h - inicioDia(r.fecha).getTime()) / DIA) }
}

export function origenDolar(r: { fecha: Date; fuente: string }): string {
  return `Dólar observado del ${fechaCorta(r.fecha)} (${r.fuente})`
}

/**
 * El dólar con que parte un costeo nuevo: el del día; si no hay, el del
 * último costeo, diciendo cuál. Queda congelado en el costeo.
 */
export function decidirTipoCambio(
  vigente: RegistroDolar | null,
  ultimoCosteo: { valor: number | null; codigo: string | null } | null
): RegistroDolar | null {
  if (vigente) return { valor: vigente.valor, fecha: vigente.fecha, fuente: vigente.fuente }
  if (ultimoCosteo?.valor) return { valor: ultimoCosteo.valor, fecha: new Date(), fuente: `Copiado del costeo ${ultimoCosteo.codigo ?? 'anterior'}` }
  return null
}
