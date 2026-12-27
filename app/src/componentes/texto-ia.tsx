import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

/**
 * Lo que responde la IA viene en Markdown (negritas, listas, tablas). Se
 * muestra formateado; el HTML que pudiera traer no se ejecuta.
 */
export default function TextoIa({ texto }: { texto: string }) {
  return (
    <div className="texto-ia">
      <Markdown
        remarkPlugins={[remarkGfm]}
        components={{
          // Una tabla ancha (fletes con su fuente) se desliza en vez de cortarse.
          table: ({ children }) => (
            <div className="overflow-x-auto">
              <table>{children}</table>
            </div>
          )
        }}
      >
        {texto}
      </Markdown>
    </div>
  )
}
