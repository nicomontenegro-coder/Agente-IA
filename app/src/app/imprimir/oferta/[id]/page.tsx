import Link from 'next/link'
import { notFound } from 'next/navigation'

import { db } from '@/lib/db'
import { empresa } from '@/lib/compras-db'
import { codigo } from '@/lib/codigos'
import { precioOferta, netoPorMedida, venceOferta, renglones, porGrupo } from '@/lib/ofertas'
import { INCLUDE_PRECIO_OFERTA, costoDeOferta } from '@/lib/costeo-db'
import Imprimir from './imprimir'

export const dynamic = 'force-dynamic'

const pesos = (x: number) => `$${new Intl.NumberFormat('es-CL', { maximumFractionDigits: 0 }).format(x)}`
const cifra = (x: number, d = 2) => new Intl.NumberFormat('es-CL', { maximumFractionDigits: d }).format(x)
const dolar = (x: number) => `$${new Intl.NumberFormat('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(x)}`
const fechaDoc = (d: Date) => new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric' }).format(d)

/**
 * El documento que recibe el cliente. Muestra qué se entrega y cuánto cuesta;
 * nunca el costo, el margen, el FOB ni quién fabrica.
 */
export default async function ImprimirOferta({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const [o, e] = await Promise.all([
    db.oferta.findUnique({ where: { id }, include: { cliente: true, lineas: { orderBy: { posicion: 'asc' } }, ...INCLUDE_PRECIO_OFERTA } }),
    empresa()
  ])
  if (!o) notFound()
  const p = precioOferta(costoDeOferta(o))
  const tipoCambio = o.costeo?.tipoCambio ?? null
  const cod = codigo('oferta', o.numero)!
  const vence = venceOferta(o.fecha, o.validezDias)
  const porMedida = p ? netoPorMedida(p.neto, o.medida) : null
  const condiciones = [
    o.formaPago && `Forma de pago: ${o.formaPago}`,
    o.plazo && `Plazo: ${o.plazo}`,
    `Validez: hasta el ${fechaDoc(vence)}.`,
    tipoCambio != null &&
      (o.ajusteCambioPct != null
        ? `Tipo de cambio: precio calculado con el dólar observado del ${fechaDoc(o.fecha)} (${dolar(tipoCambio)}). Si varía más de ${cifra(o.ajusteCambioPct)}% a la fecha de pago, el precio se ajusta en la misma proporción.`
        : 'Precio fijo en pesos durante la validez de la oferta.'),
    ...renglones(o.condiciones)
  ].filter((x): x is string => !!x)
  const noIncluye = renglones(o.noIncluye)

  return (
    <>
      <div className="botones" style={{ paddingTop: 16 }}>
        <Link href={`/ofertas/${o.id}`} className="btn btn-neutro">
          Volver a la oferta
        </Link>
        <Imprimir />
      </div>
      <div className="hoja">
        <style>{`
          body { background: #e5e7eb; }
          .hoja { max-width: 210mm; margin: 16px auto; background: #fff; padding: 14mm; color: #1f2937; font-size: 10pt; }
          .hoja .cab { display: flex; justify-content: space-between; gap: 16px; border-bottom: 2px solid #1f2937; padding-bottom: 8px; }
          .hoja h1 { font-size: 17pt; margin: 14px 0 2px; }
          .hoja h2 { font-size: 11pt; margin: 16px 0 6px; }
          .hoja .suave { color: #6b7280; }
          .hoja .datos { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 16px; margin: 10px 0; }
          .hoja .resumen { display: grid; grid-template-columns: 1.3fr 1fr; gap: 16px; margin: 12px 0; }
          .hoja .total { background: #1f2937; color: #fff; padding: 12px 14px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .hoja .total .cifra { font-size: 20pt; font-weight: 800; }
          .hoja .total table td { border: 0; padding: 2px 0; color: #fff; }
          .hoja table { width: 100%; border-collapse: collapse; font-size: 9pt; }
          .hoja th { text-align: left; color: #6b7280; padding: 4px; border-bottom: 1px solid #d1d5db; }
          .hoja td { padding: 4px; border-bottom: 1px solid #e5e7eb; vertical-align: top; }
          .hoja .der { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
          .hoja .grupo td { font-weight: 700; background: #f3f4f6; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .hoja ul { margin: 0; padding-left: 16px; list-style: disc; }
          .hoja li { margin-bottom: 3px; }
          .hoja .dos { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
          .hoja .cierre { margin-top: 16px; padding: 10px 12px; border-left: 4px solid #0f766e; background: #f0fdfa; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .hoja .firma { margin-top: 24px; display: flex; justify-content: space-between; color: #6b7280; font-size: 9pt; }
          .botones { max-width: 210mm; margin: 0 auto; display: flex; gap: 8px; padding: 0 16px; }
          @media (max-width: 640px) { .hoja { padding: 16px; margin: 8px; } .hoja .datos, .hoja .resumen, .hoja .dos { grid-template-columns: 1fr; } }
          @media print { body { background: #fff; } .hoja { margin: 0; padding: 0; } .botones { display: none; } }
        `}</style>
        <div className="cab">
          <div>
            <strong style={{ fontSize: '13pt' }}>{e.nombre}</strong>
            <div className="suave">{[e.rut && `RUT ${e.rut}`, e.direccion].filter(Boolean).join(' · ')}</div>
            <div className="suave">{[e.contacto, e.email, e.telefono].filter(Boolean).join(' · ')}</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <strong>{cod}</strong>
            <div className="suave">Cotización · {fechaDoc(o.fecha)}</div>
          </div>
        </div>

        <h1>{o.titulo}</h1>
        {o.descripcion && <div className="suave">{o.descripcion}</div>}

        <div className="datos">
          <div>
            <span className="suave">Cliente: </span>
            {o.cliente.nombre}
            {o.cliente.rut ? ` · RUT ${o.cliente.rut}` : ''}
          </div>
          {o.lugarEntrega && (
            <div>
              <span className="suave">Lugar de entrega: </span>
              {o.lugarEntrega}
            </div>
          )}
          {o.cliente.contacto && (
            <div>
              <span className="suave">Atención: </span>
              {o.cliente.contacto}
            </div>
          )}
          {o.medida != null && (
            <div>
              <span className="suave">Medida: </span>
              {cifra(o.medida)} {o.unidadMedida}
            </div>
          )}
        </div>

        <div className="resumen">
          {p ? (
            <div className="total">
              <div style={{ opacity: 0.8 }}>Precio total</div>
              <div className="cifra">{pesos(p.total)}</div>
              <table>
                <tbody>
                  <tr>
                    <td>Neto</td>
                    <td className="der">{pesos(p.neto)}</td>
                  </tr>
                  <tr>
                    <td>IVA 19%</td>
                    <td className="der">{pesos(p.iva)}</td>
                  </tr>
                  <tr>
                    <td>
                      <strong>Total</strong>
                    </td>
                    <td className="der">
                      <strong>{pesos(p.total)}</strong>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          ) : (
            <div className="total">Precio por confirmar</div>
          )}
          <div>
            {renglones(o.alcance).map((x, i) => (
              <p key={i} style={{ margin: '0 0 6px' }}>
                {x}
              </p>
            ))}
            {porMedida != null && (
              <p style={{ margin: 0 }}>
                Equivale a <strong>{pesos(porMedida)}</strong> neto por {o.unidadMedida ?? 'unidad'}.
              </p>
            )}
          </div>
        </div>

        {o.lineas.length > 0 && (
          <>
            <h2>Detalle de lo que se entrega</h2>
            <table>
              <thead>
                <tr>
                  <th>Partida</th>
                  <th>Especificación</th>
                  <th className="der">Cantidad</th>
                </tr>
              </thead>
              <tbody>
                {porGrupo(o.lineas).flatMap((g, k) => [
                  ...(g.grupo
                    ? [
                        <tr key={`g${k}`} className="grupo">
                          <td colSpan={3}>{g.grupo}</td>
                        </tr>
                      ]
                    : []),
                  ...g.lineas.map((l) => (
                    <tr key={l.id}>
                      <td>{l.descripcion}</td>
                      <td>{l.especificacion}</td>
                      <td className="der">{l.cantidad != null ? `${cifra(l.cantidad)}${l.unidad ? ` ${l.unidad}` : ''}` : (l.unidad ?? '')}</td>
                    </tr>
                  ))
                ])}
              </tbody>
            </table>
          </>
        )}

        <div className={noIncluye.length ? 'dos' : ''}>
          <div>
            <h2>Condiciones</h2>
            <ul>
              {condiciones.map((c, i) => (
                <li key={i}>{c}</li>
              ))}
            </ul>
          </div>
          {noIncluye.length > 0 && (
            <div>
              <h2>No incluye</h2>
              <ul>
                {noIncluye.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {o.cierre && <div className="cierre">{o.cierre}</div>}

        <div className="firma">
          <span>{e.nombre}</span>
          <span>Cotización {cod}</span>
        </div>
      </div>
    </>
  )
}
