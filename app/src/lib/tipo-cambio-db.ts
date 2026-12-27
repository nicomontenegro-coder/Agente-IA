import 'server-only'

import { db } from './db'
import { leerSerieMindicador, dolarVigente, FUENTE_MINDICADOR, URL_MINDICADOR, type RegistroDolar } from './tipo-cambio'

/** El día a mediodía: así la fecha no cambia de día por la zona horaria del servidor. */
export const diaDe = (iso: string) => new Date(`${iso}T12:00:00`)

/** Una consulta por hora como máximo: mindicador publica una vez al día hábil. */
let ultimoIntento = 0

/**
 * Trae los últimos dólares observados de mindicador.cl y los guarda. Si no
 * responde, no pasa nada: queda el último guardado, que dice su fecha.
 */
export async function actualizarDolar(forzar = false): Promise<{ ok: true; nuevos: number } | { ok: false; error: string }> {
  if (!forzar && Date.now() - ultimoIntento < 3_600_000) return { ok: true, nuevos: 0 }
  ultimoIntento = Date.now()
  try {
    const r = await fetch(URL_MINDICADOR, { signal: AbortSignal.timeout(8000), cache: 'no-store' })
    if (!r.ok) return { ok: false, error: `mindicador.cl respondió ${r.status}` }
    const serie = leerSerieMindicador(await r.json()).slice(0, 10)
    let nuevos = 0
    for (const x of serie) {
      const fecha = diaDe(x.fecha)
      const ya = await db.tipoCambio.findUnique({ where: { moneda_fecha: { moneda: 'USD', fecha } } })
      if (ya) continue
      await db.tipoCambio.create({ data: { fecha, valor: x.valor, fuente: FUENTE_MINDICADOR } })
      nuevos++
    }
    return { ok: true, nuevos }
  } catch (e) {
    return { ok: false, error: `No se pudo consultar mindicador.cl (${e instanceof Error ? e.message : 'sin respuesta'})` }
  }
}

/** El dólar vigente hoy, desde lo guardado; si lo guardado no es de hoy, intenta traer el nuevo. */
export async function dolarDeHoy(): Promise<(RegistroDolar & { diasAtras: number }) | null> {
  const leer = async () => dolarVigente(await db.tipoCambio.findMany({ where: { moneda: 'USD' }, orderBy: { fecha: 'desc' }, take: 10 }), new Date())
  const v = await leer()
  if (v && v.diasAtras === 0) return v
  const r = await actualizarDolar()
  return r.ok && r.nuevos > 0 ? leer() : v
}
