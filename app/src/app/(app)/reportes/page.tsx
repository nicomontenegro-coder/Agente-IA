import Link from 'next/link'

import { Encabezado } from '@/componentes/ui'
import { REPORTES } from '@/lib/reportes-db'

export const dynamic = 'force-dynamic'

export default function PaginaReportes() {
  const grupos = [...new Set(REPORTES.map((r) => r.grupo))]
  return (
    <div className="space-y-5 max-w-4xl">
      <Encabezado titulo="Reportes" descripcion="Cada reporte responde una pregunta, dice de dónde salen sus datos y se exporta a Excel o se imprime con la plantilla GESI." />
      {grupos.map((g) => (
        <section key={g} className="panel p-4 space-y-2">
          <h2 className="font-semibold text-sm">{g}</h2>
          <ul className="text-sm space-y-1">
            {REPORTES.filter((r) => r.grupo === g).map((r) => (
              <li key={r.slug}>
                <Link href={`/reportes/${r.slug}`} className="text-[var(--acento)] underline">
                  {r.titulo}
                </Link>
                {r.interno && <span className="text-xs text-[var(--texto-tenue)]"> · interno: muestra costos, no va a clientes</span>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
