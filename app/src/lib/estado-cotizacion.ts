/**
 * La máquina de estados de la cotización (Lección 2):
 *
 *   Recibida → Incompleta → Evaluada → Seleccionada
 *        (cualquiera) → Descartada, siempre con motivo
 *
 * Solo una cotización evaluada se selecciona, y una sola por compra. Emitir
 * la OC es la decisión: deja la cotización seleccionada sin pedirlo dos veces.
 * El motivo de cada estado es lo que lee el acta de adjudicación.
 *
 * Funciones puras.
 */

export const ESTADOS_COTIZACION = ['RECIBIDA', 'INCOMPLETA', 'EVALUADA', 'SELECCIONADA', 'DESCARTADA'] as const
export type EstadoCotizacion = (typeof ESTADOS_COTIZACION)[number]

export const ETIQUETA_COTIZACION: Record<EstadoCotizacion, string> = {
  RECIBIDA: 'Recibida',
  INCOMPLETA: 'Incompleta',
  EVALUADA: 'Evaluada',
  SELECCIONADA: 'Seleccionada',
  DESCARTADA: 'Descartada'
}

const ORDEN: Record<EstadoCotizacion, number> = { RECIBIDA: 0, INCOMPLETA: 1, EVALUADA: 2, SELECCIONADA: 3, DESCARTADA: 4 }
const esEstado = (e: string): e is EstadoCotizacion => (ESTADOS_COTIZACION as readonly string[]).includes(e)

export function validarEstadoCotizacion(de: string, a: string, motivo: string | null, hayOtraSeleccionada: boolean): string | null {
  if (!esEstado(de) || !esEstado(a)) return 'Estado desconocido'
  if (de === a) return 'La cotización ya está en ese estado'
  const nota = motivo?.trim()
  if (a === 'DESCARTADA') return nota ? null : 'Escribe por qué se descarta'
  if (a === 'SELECCIONADA') {
    if (de !== 'EVALUADA') return 'Solo una cotización evaluada se puede seleccionar'
    if (hayOtraSeleccionada) return 'Ya hay una cotización seleccionada en esta compra: descártala primero'
    return null
  }
  // Hacia atrás (también salir de Descartada) es una corrección.
  if (ORDEN[a] < ORDEN[de]) return nota ? null : 'Volver atrás es una corrección: escribe por qué'
  return null
}

export function estadoAlEmitirOc(actual: string): { ok: true; estado: EstadoCotizacion } | { ok: false; error: string } {
  if (actual === 'DESCARTADA') return { ok: false, error: 'La cotización está descartada: corrígela antes de emitir la OC' }
  return { ok: true, estado: 'SELECCIONADA' }
}
