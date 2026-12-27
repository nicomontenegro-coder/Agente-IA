import { notFound } from 'next/navigation'

import Documento from '@/componentes/documento'
import { reporte } from '@/lib/reportes-db'

export const dynamic = 'force-dynamic'

/** Todo reporte de gestión impreso con la plantilla GESI: titular, origen y tabla. */
export default async function ImprimirReporte({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const def = reporte(slug)
  if (!def) notFound()
  const r = await def.armar(new Date())
  const secciones = [...new Set(r.filas.map((f) => f.seccion ?? ''))]
  return (
    <Documento
      titulo={r.titulo.toUpperCase()}
      codigo={null}
      fecha={new Date()}
      volver={{ href: `/reportes/${slug}`, etiqueta: 'Volver al reporte' }}
      estampa={def.interno ? <div className="suave" style={{ fontSize: '8.5pt', fontWeight: 700 }}>USO INTERNO · NO ENVIAR A CLIENTES</div> : undefined}
    >
      <p style={{ fontSize: '12pt', fontWeight: 700, margin: '12px 0 2px' }}>{r.titular}</p>
      <p className="suave" style={{ margin: '0 0 2px' }}>
        {r.pregunta}
      </p>
      <p className="suave" style={{ fontSize: '8.5pt', margin: '0 0 8px' }}>
        {r.origen}
      </p>
      {secciones.map((s) => (
        <div key={s}>
          {s && <div className="banda">{s}</div>}
          <table className="tabla-doc">
            <thead>
              <tr>
                {r.columnas.map((c) => (
                  <th key={c.clave} className={c.derecha ? 'der' : undefined}>
                    {c.titulo}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {r.filas
                .filter((f) => (f.seccion ?? '') === s)
                .map((f) => (
                  <tr key={f.id}>
                    {r.columnas.map((c) => (
                      <td key={c.clave} className={c.derecha ? 'der' : undefined}>
                        {f.celdas[c.clave]?.texto ?? ''}
                        {f.celdas[c.clave]?.sub && <div className="suave">{f.celdas[c.clave]!.sub}</div>}
                      </td>
                    ))}
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      ))}
      {r.notas?.map((x) => (
        <p key={x} className="suave" style={{ fontSize: '8.5pt' }}>
          {x}
        </p>
      ))}
    </Documento>
  )
}
