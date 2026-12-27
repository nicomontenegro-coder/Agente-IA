import { notFound } from 'next/navigation'

import { porClase, precioCanal } from '@/lib/lista-venta'
import { leerListaVenta } from '@/lib/lista-venta-db'
import Documento from '@/componentes/documento'
import Canales from './botones'

export const dynamic = 'force-dynamic'

const fechaDoc = (d: Date) => new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric' }).format(d)
const pesos = (x: number) => new Intl.NumberFormat('es-CL', { maximumFractionDigits: 0 }).format(x)
/** La unidad como la lee un cliente: «por metro», no «m». */
const UNIDAD: Record<string, string> = { m: 'metro', mt: 'metro', meter: 'metro', pieza: 'unidad', pc: 'unidad', pcs: 'unidad', piece: 'unidad', u: 'unidad', kg: 'kg' }

/**
 * La lista de precios para clientes. Solo producto, medida, unidad y precio:
 * nunca el costo, el factor ni el margen.
 */
export default async function ImprimirLista({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ canal?: string }> }) {
  const { id } = await params
  const { canal: canalId } = await searchParams
  const leida = await leerListaVenta(id)
  if (!leida) notFound()
  const { v, filas } = leida
  // Cada canal recibe su lista con su precio; el descuento no se muestra:
  // para la ferretería, ese es su precio.
  const canal = v.canales.find((c) => c.id === canalId) ?? null
  const precio = (p: number) => (canal ? precioCanal(p, canal.descuentoPct) : p)
  const grupos = porClase(filas, leida.clases.map((c) => ({ id: c.claseId, nombre: c.clase.nombre })))
  const conPn = filas.some((f) => /PN\d+/.test(f.grupo))
  const vence = v.validezDias != null ? new Date(v.actualizadoEn.getTime() + v.validezDias * 86400000) : null

  return (
    <Documento
      titulo="LISTA DE PRECIOS"
      codigo={null}
      fecha={v.actualizadoEn}
      volver={{ href: `/precios/venta/${v.id}`, etiqueta: 'Volver a la lista' }}
      acciones={<Canales id={v.id} canales={v.canales.map((c) => ({ id: c.id, nombre: c.canal.nombre }))} actual={canal?.id ?? null} />}
    >
        <style>{`
          .hoja h2 { font-size: 11pt; color: #fff; background: var(--doc-banda); padding: 4px 8px; border-radius: 4px; margin: 16px 0 6px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .hoja h3 { font-size: 10pt; color: var(--doc-banda); margin: 10px 0 4px; }
          .hoja table { font-size: 9.5pt; }
          .hoja .pie { margin-top: 14px; font-size: 9pt; color: #4b5563; }
          @media print { h2, h3 { break-after: avoid; } }
        `}</style>
        <p style={{ fontSize: '12pt', fontWeight: 600, margin: '14px 0 4px' }}>{v.titulo}</p>
        {(v.entrega || v.condiciones || vence) && (
          <table style={{ marginBottom: 6 }}>
            <tbody>
              {v.entrega && (
                <tr>
                  <th style={{ width: '25%' }}>Entrega</th>
                  <td>{v.entrega}</td>
                </tr>
              )}
              {v.condiciones && (
                <tr>
                  <th>Condiciones</th>
                  <td>{v.condiciones}</td>
                </tr>
              )}
              {vence && (
                <tr>
                  <th>Válida hasta</th>
                  <td>{fechaDoc(vence)}</td>
                </tr>
              )}
            </tbody>
          </table>
        )}
        {grupos.map((g) => (
          <div key={g.clase}>
            <h2>{g.clase}</h2>
            {g.secciones.map((x) => (
              <div key={x.seccion}>
                <h3>{x.seccion}</h3>
                <table className="tabla-doc">
                  <thead>
                    <tr>
                      {/* Lo enlazado ya dice el producto en el modelo; lo demás lo nombra en cada fila. */}
                      {!g.enlazada && <th>Producto</th>}
                      <th>Medida</th>
                      <th>Unidad</th>
                      <th className="der">Precio neto CLP</th>
                    </tr>
                  </thead>
                  <tbody>
                    {x.filas.map((f, k) => (
                      <tr key={k}>
                        {!g.enlazada && <td>{f.nombreVenta}</td>}
                        <td>{f.medidaVenta || '—'}</td>
                        <td>{UNIDAD[f.unidadVenta.toLowerCase()] ?? f.unidadVenta}</td>
                        <td className="der">${pesos(precio(f.precioClp))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        ))}
        <p className="pie">Precios netos en pesos chilenos, más IVA. Sujetos a disponibilidad de stock del embarque.{conPn ? ' Presión nominal (PN) según DIN 8077.' : ''}</p>
    </Documento>
  )
}
