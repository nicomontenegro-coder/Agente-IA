import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

/**
 * Lo que responde la IA viene en Markdown (negritas, listas, tablas). Se
 * muestra formateado; el HTML que pudiera traer no se ejecuta.
 */
export default function TextoIa({ texto }: { texto: string }) {
  return (
    <div className="texto-ia">
      <Markdown remarkPlugins={[remarkGfm]}>{texto}</Markdown>
    </div>
  )
}
