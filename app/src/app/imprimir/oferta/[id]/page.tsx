import { notFound } from 'next/navigation'

import { db } from '@/lib/db'
import { empresa } from '@/lib/compras-db'
import { codigo } from '@/lib/codigos'
import { precioOferta, netoPorMedida, venceOferta, renglones, porGrupo } from '@/lib/ofertas'
import { INCLUDE_PRECIO_OFERTA, costoDeOferta } from '@/lib/costeo-db'
import Documento from '@/componentes/documento'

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
    <Documento titulo="COTIZACIÓN" codigo={cod} fecha={o.fecha} volver={{ href: `/ofertas/${o.id}`, etiqueta: 'Volver a la oferta' }}>
        <style>{`
          .hoja h1 { font-size: 17pt; margin: 14px 0 2px; }
          .hoja h2 { font-size: 11pt; margin: 16px 0 6px; }
          .hoja .datos { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 16px; margin: 10px 0; }
          .hoja .resumen { display: grid; grid-template-columns: 1.3fr 1fr; gap: 16px; margin: 12px 0; }
          .hoja .total { background: var(--doc-tinta); color: #fff; padding: 12px 14px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .hoja .total .cifra { font-size: 20pt; font-weight: 800; }
          .hoja .total table td { border: 0; padding: 2px 0; color: #fff; }
          .hoja th { text-align: left; color: var(--doc-suave); padding: 4px; border-bottom: 1px solid var(--doc-linea-fuerte); }
          .hoja td { padding: 4px; border-bottom: 1px solid var(--doc-linea); vertical-align: top; }
          .hoja .der { white-space: nowrap; }
          .hoja .grupo td { font-weight: 700; background: #f3f4f6; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .hoja li { margin-bottom: 3px; }
          .hoja .dos { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
          .hoja .cierre { margin-top: 16px; padding: 10px 12px; border-left: 4px solid var(--doc-banda); background: #f0fdfa; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .hoja .firma { margin-top: 24px; display: flex; justify-content: space-between; color: var(--doc-suave); font-size: 9pt; }
          @media (max-width: 640px) { .hoja .datos, .hoja .resumen, .hoja .dos { grid-template-columns: 1fr; } }
        `}</style>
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
    </Documento>
  )
}
