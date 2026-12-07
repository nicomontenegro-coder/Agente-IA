/**
 * Las dudas de una lectura, convertidas en preguntas con respuesta.
 *
 * Una duda escrita («plazo 30-45 días») obliga a la persona a interpretarla y
 * corregir el campo a mano. Una pregunta con opciones se responde con un clic
 * y la respuesta llena el campo. Solo se pregunta lo que mueve un número o una
 * decisión; lo demás queda como nota.
 *
 * Funciones puras: reciben la lectura y devuelven otra.
 */

/** Los campos que una respuesta puede llenar. */
export const CAMPOS_PREGUNTABLES = ['leadTimeDias', 'validezDias', 'gastosHastaFob', 'total', 'subtotal', 'aceptaCartaCredito'] as const
export type CampoPreguntable = (typeof CAMPOS_PREGUNTABLES)[number]

export interface Pregunta {
  campo: CampoPreguntable
  pregunta: string
  opciones: { etiqueta: string; valor: string }[]
}

/** Lo que de una lectura toca responder una pregunta. */
export interface Respondible {
  leadTimeDias: number | null
  validezDias: number | null
  gastosHastaFob: number | null
  total: number | null
  subtotal: number | null
  aceptaCartaCredito: boolean | null
  preciosPorLinea: { lineaId: string; precioUnitario: number | null; montoTotal?: number | null; unidad?: string | null; cita: string }[]
  preguntas: Pregunta[]
  dudas: string[]
  /** Lo que la persona decidió, para que quede escrito de dónde sale cada número. */
  respuestas?: string[]
}

type Resultado<T> = { ok: true; lectura: T } | { ok: false; error: string }

const fmt = (x: number) => new Intl.NumberFormat('es-CL', { maximumFractionDigits: 6 }).format(x)
/** Número en formato chileno o internacional: «1.400», «0,311», «45». */
function numeroDe(s: string): number | null {
  const t = s.trim().replace(/\s/g, '')
  if (!/^-?[\d.,]+$/.test(t)) return null
  const normal = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t
  const n = Number(normal)
  return Number.isFinite(n) ? n : null
}

export function aplicarRespuesta<T extends Respondible>(lectura: T, indice: number, valor: string): Resultado<T> {
  const p = lectura.preguntas[indice]
  if (!p) return { ok: false, error: 'La pregunta ya fue respondida' }
  if (!CAMPOS_PREGUNTABLES.includes(p.campo)) return { ok: false, error: 'Esa pregunta no se puede aplicar' }
  let nuevo: number | boolean
  if (p.campo === 'aceptaCartaCredito') {
    const v = valor.trim().toUpperCase()
    if (v !== 'SI' && v !== 'NO') return { ok: false, error: 'Responde sí o no' }
    nuevo = v === 'SI'
  } else {
    const n = numeroDe(valor)
    if (n == null || n < 0) return { ok: false, error: 'Ingresa un número' }
    nuevo = n
  }
  const etiqueta = p.opciones.find((o) => o.valor === valor)?.etiqueta ?? valor.trim()
  return {
    ok: true,
    lectura: {
      ...lectura,
      [p.campo]: nuevo,
      preguntas: lectura.preguntas.filter((_, k) => k !== indice),
      respuestas: [...(lectura.respuestas ?? []), `${p.pregunta} → ${etiqueta}`]
    }
  }
}

/**
 * El documento cobra por metro y GESI pide por unidad: con cuántos metros
 * tiene cada unidad, el precio se pasa a la unidad pedida.
 */
export function convertirUnidad<T extends Respondible>(lectura: T, lineaId: string, factor: number | null, unidadPedida: string): Resultado<T> {
  const i = lectura.preciosPorLinea.findIndex((p) => p.lineaId === lineaId)
  const p = lectura.preciosPorLinea[i]
  if (!p || p.precioUnitario == null) return { ok: false, error: 'Esa línea no tiene precio unitario que convertir' }
  const unidadDoc = p.unidad ?? 'unidad del documento'
  if (factor == null || !(factor > 0)) return { ok: false, error: `Ingresa cuántos ${unidadDoc} tiene cada ${unidadPedida}` }
  const nuevo = Math.round(p.precioUnitario * factor * 1e6) / 1e6
  const precios = lectura.preciosPorLinea.map((x, k) => (k === i ? { ...x, precioUnitario: nuevo, unidad: unidadPedida } : x))
  return {
    ok: true,
    lectura: {
      ...lectura,
      preciosPorLinea: precios,
      respuestas: [...(lectura.respuestas ?? []), `Precio convertido: ${fmt(p.precioUnitario)} por ${unidadDoc} × ${fmt(factor)} ${unidadDoc} por ${unidadPedida} = ${fmt(nuevo)} por ${unidadPedida}`]
    }
  }
}

/** Una fila del desglose con cantidad y precio pero sin monto: el documento no la sumó, o la olvidó. */
export interface ItemSinMonto {
  indice: number
  descripcion: string
  cantidad: number
  precioUnitario: number
  /** Lo que sumaría: cantidad × precio. */
  monto: number
}

interface FilaDesglose {
  descripcion: string
  unidad: string | null
  cantidad: number | null
  precioUnitario: number | null
  monto: number | null
}

const centavos = (x: number) => Math.round(x * 100) / 100
const plata = (x: number) => new Intl.NumberFormat('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 6 }).format(x)
/** El precio unitario impreso viene redondeado a centavos: medio centavo por unidad es redondeo. */
const porRedondeo = (a: number, b: number, cantidad: number) => Math.abs(a - b) <= Math.abs(cantidad) * 0.005 + 0.01

export function itemsSinMonto(desglose: FilaDesglose[]): ItemSinMonto[] {
  return desglose.flatMap((d, indice) =>
    d.monto == null && d.cantidad != null && d.precioUnitario != null
      ? [{ indice, descripcion: d.descripcion, cantidad: d.cantidad, precioUnitario: d.precioUnitario, monto: centavos(d.cantidad * d.precioUnitario) }]
      : []
  )
}

/**
 * Un ítem que el documento lista sin monto (el «wall panel» de Lanying: 937 m²
 * a 4,20 y la columna Amount vacía) se resuelve con una sola respuesta, y la
 * respuesta deja todo cuadrado: el monto del ítem, el subtotal, el total y el
 * precio del galpón. Pedir que se corrijan cuatro campos a mano es pedir el
 * mismo dato cuatro veces.
 *
 * - Incluir: el ítem suma su cantidad × precio. Si el total ya lo incluía
 *   (alguien lo corrigió antes), no se suma dos veces.
 * - Dejar fuera: el ítem sale del desglose y queda escrito que el documento
 *   no lo cobra, para preguntárselo al proveedor.
 */
export function resolverItemSinMonto<T extends Respondible & { desglose: FilaDesglose[] }>(
  lectura: T,
  indice: number,
  incluir: boolean,
  cantidades: Record<string, number>
): Resultado<T> {
  const item = itemsSinMonto(lectura.desglose).find((x) => x.indice === indice)
  if (!item) return { ok: false, error: 'Ese ítem ya tiene monto o ya fue resuelto' }
  const cita = `${item.descripcion}: ${fmt(item.cantidad)} × ${plata(item.precioUnitario)} = ${plata(item.monto)}`
  if (!incluir) {
    return {
      ok: true,
      lectura: {
        ...lectura,
        desglose: lectura.desglose.filter((_, k) => k !== indice),
        respuestas: [...(lectura.respuestas ?? []), `${cita} no está cobrado en el documento: queda fuera del total (confirmar con el proveedor)`]
      }
    }
  }
  const subtotal = lectura.subtotal == null ? null : centavos(lectura.subtotal + item.monto)
  const esperado = subtotal == null ? null : centavos(subtotal + (lectura.gastosHastaFob ?? 0))
  const anterior = lectura.total
  // Si el total ya cuadra con el ítem incluido, alguien ya lo sumó.
  const total = anterior == null ? null : esperado != null && Math.abs(anterior - esperado) <= 0.02 ? anterior : centavos(anterior + item.monto)
  const totalSinItem = total == null ? null : centavos(total - item.monto)
  // Un precio que cubría el documento completo (el galpón por m²) pasa a cubrir el nuevo total.
  const precios = lectura.preciosPorLinea.map((p) => {
    const cantidad = cantidades[p.lineaId]
    if (lectura.preciosPorLinea.length !== 1 || total == null || totalSinItem == null || cantidad == null) return p
    const cubria = p.montoTotal != null ? p.montoTotal : p.precioUnitario != null ? p.precioUnitario * cantidad : null
    if (cubria == null || !porRedondeo(cubria, totalSinItem, p.montoTotal != null ? 0 : cantidad)) return p
    return { ...p, precioUnitario: null, montoTotal: total }
  })
  const cambios = [
    subtotal != null && lectura.subtotal != null && `subtotal ${plata(lectura.subtotal)} → ${plata(subtotal)}`,
    total != null && anterior != null && total !== anterior && `total ${plata(anterior)} → ${plata(total)}`
  ].filter(Boolean)
  return {
    ok: true,
    lectura: {
      ...lectura,
      desglose: lectura.desglose.map((d, k) => (k === indice ? { ...d, monto: item.monto } : d)),
      subtotal,
      total,
      preciosPorLinea: precios,
      respuestas: [...(lectura.respuestas ?? []), `${cita} no estaba sumado en el documento: se incluye${cambios.length ? ` (${cambios.join(', ')})` : ''}`]
    }
  }
}
