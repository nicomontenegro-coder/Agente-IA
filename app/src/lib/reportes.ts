/**
 * La forma común de un reporte de gestión: la pregunta que responde, de dónde
 * salen sus datos, el titular con el hallazgo y la tabla. La misma forma se
 * muestra en pantalla (con filtros y exportación a Excel) y se imprime con la
 * plantilla GESI, así un reporte nunca dice una cosa en pantalla y otra en papel.
 */

export type Valor = string | number | null

export interface ColumnaReporte {
  clave: string
  titulo: string
  derecha?: boolean
}

export interface FilaReporte {
  id: string
  seccion?: string
  enlace?: string
  celdas: Record<string, { texto: string; valor: Valor; sub?: string }>
}

export interface Reporte {
  titulo: string
  /** La pregunta que responde, en una línea. */
  pregunta: string
  /** De qué datos sale y de qué período habla. */
  origen: string
  /** El hallazgo, antes de la tabla. */
  titular: string
  columnas: ColumnaReporte[]
  filas: FilaReporte[]
  /** Por qué columna se filtra en pantalla. */
  filtrarPor: string
  notas?: string[]
}

/** Una celda de texto. */
export const t = (texto: string | null | undefined, sub?: string) => ({ texto: texto ?? '—', valor: texto ?? null, ...(sub ? { sub } : {}) })
/** Una celda numérica: el texto ya formateado (o qué falta, si no hay número), el valor para ordenar. */
export const n = (valor: number | null | undefined, texto: string, sub?: string) => ({ texto, valor: valor ?? null, ...(sub ? { sub } : {}) })
