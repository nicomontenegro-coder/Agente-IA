import Link from 'next/link'
import { notFound } from 'next/navigation'

import { Encabezado, Volver } from '@/componentes/ui'
import TablaInteractiva from '@/componentes/tabla-interactiva'
import { reporte } from '@/lib/reportes-db'

export const dynamic = 'force-dynamic'

export default async function PaginaReporte({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const def = reporte(slug)
  if (!def) notFound()
  const r = await def.armar(new Date())
  const filtro = r.columnas.find((c) => c.clave === r.filtrarPor)
  return (
    <div className="space-y-4">
      <Volver href="/reportes">Reportes</Volver>
      <Encabezado titulo={r.titulo} descripcion={r.pregunta} />
      <section className="panel p-4 space-y-1">
        <h2 className="font-semibold">{r.titular}</h2>
        <p className="text-xs text-[var(--texto-tenue)]">{r.origen}</p>
        {r.notas?.map((x) => (
          <p key={x} className="text-xs text-[var(--texto-suave)]">
            {x}
          </p>
        ))}
        <div className="pt-2">
          <Link href={`/imprimir/reporte/${slug}`} className="btn btn-neutro !py-1 !text-xs">
            Versión para imprimir
          </Link>
        </div>
      </section>
      <section className="panel">
        {r.filas.length === 0 ? (
          <p className="p-4 text-sm text-[var(--texto-suave)]">Sin filas.</p>
        ) : (
          <TablaInteractiva columnas={r.columnas} filas={r.filas} filtrarPor={r.filtrarPor} etiquetaFiltro={filtro?.titulo ?? 'Grupo'} archivo={r.titulo} />
        )}
      </section>
    </div>
  )
}
