import Link from 'next/link'
import { notFound } from 'next/navigation'

import { Encabezado, Volver, Chip } from '@/componentes/ui'
import FormAccion from '@/componentes/form-accion'
import { db } from '@/lib/db'
import { codigo } from '@/lib/codigos'
import { fecha, numero } from '@/lib/formato'
import { precioOferta, faltaParaPrecio, netoPorMedida, venceOferta, ETIQUETA_ESTADO_OFERTA, type EstadoOferta } from '@/lib/ofertas'
import { guardarOferta, guardarLineasOferta, cambiarEstadoOferta, nuevaVersionOferta, borrarOferta, cambiarCosteoOferta } from '@/app/acciones/ofertas'
import { INCLUDE_PRECIO_OFERTA, costoDeOferta, landedDeCosteo } from '@/lib/costeo-db'

export const dynamic = 'force-dynamic'

/** Filas vacías al final de la tabla, para agregar líneas sin otro botón. */
const FILAS_NUEVAS = 3

export default async function PaginaOferta({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const o = await db.oferta.findUnique({
    where: { id },
    include: { cliente: true, lineas: { orderBy: { posicion: 'asc' } }, ...INCLUDE_PRECIO_OFERTA }
  })
  if (!o) notFound()
  const costeos = o.estado === 'BORRADOR' ? await db.costeo.findMany({ orderBy: { numero: 'desc' }, select: { id: true, numero: true, nombre: true } }) : []
  const costo = costoDeOferta(o)
  const p = precioOferta(costo)
  const falta = faltaParaPrecio(costo)
  const landed = o.costeo ? landedDeCosteo(o.costeo) : null
  const borrador = o.estado === 'BORRADOR'
  const cod = codigo('oferta', o.numero)!
  const vence = venceOferta(o.fecha, o.validezDias)
  const porMedida = p ? netoPorMedida(p.neto, o.medida) : null
  const codCosteo = o.costeo ? codigo('costeo', o.costeo.numero) : null

  const campo = (name: string, etiqueta: string, valor: string | number | null | undefined, extra?: { ayuda?: string; num?: boolean; ancho?: boolean; placeholder?: string }) => (
    <label className={`text-sm space-y-1 ${extra?.ancho ? 'sm:col-span-2' : ''}`}>
      <span className="font-medium">{etiqueta}</span>
      <input name={name} className={`campo ${extra?.num ? 'num text-right' : ''}`} inputMode={extra?.num ? 'decimal' : undefined} defaultValue={valor ?? ''} placeholder={extra?.placeholder} />
      {extra?.ayuda && <span className="block text-xs text-[var(--texto-tenue)]">{extra.ayuda}</span>}
    </label>
  )
  const area = (name: string, etiqueta: string, valor: string | null, ayuda: string) => (
    <label className="text-sm space-y-1 sm:col-span-2">
      <span className="font-medium">{etiqueta}</span>
      <textarea name={name} className="campo" rows={4} defaultValue={valor ?? ''} />
      <span className="block text-xs text-[var(--texto-tenue)]">{ayuda}</span>
    </label>
  )
  const fila = (etiqueta: string, valor: string, sub?: string, fuerte?: boolean) => (
    <div className={`flex justify-between gap-3 py-1.5 border-b border-[var(--borde)] last:border-0 ${fuerte ? 'font-semibold' : ''}`}>
      <div>
        {etiqueta}
        {sub && <div className="text-xs text-[var(--texto-tenue)] font-normal">{sub}</div>}
      </div>
      <div className="num text-right whitespace-nowrap">{valor}</div>
    </div>
  )

  return (
    <div className="space-y-5">
      <Volver href="/ofertas">Ofertas</Volver>
      <Encabezado
        titulo={o.titulo}
        codigo={<Chip tono="acento">{cod}</Chip>}
        descripcion={`Para ${o.cliente.nombre} · ${fecha(o.fecha)} · vale hasta el ${fecha(vence)}`}
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] items-start">
        <div className="space-y-5">
          <section className="panel p-4 space-y-2" aria-label="El precio">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold text-sm">El precio</h2>
              <Chip tono={o.estado === 'ACEPTADA' ? 'ok' : o.estado === 'RECHAZADA' ? 'malo' : o.estado === 'ENVIADA' ? 'acento' : 'neutro'}>{ETIQUETA_ESTADO_OFERTA[o.estado as EstadoOferta] ?? o.estado}</Chip>
            </div>
            {!p ? (
              <p className="text-sm text-[var(--alerta)]">
                {falta}.{' '}
                {o.costeo && (
                  <Link href={`/costeos/${o.costeo.id}`} className="underline">
                    Abrir {codCosteo}
                  </Link>
                )}
              </p>
            ) : (
              <>
                <div className="text-xs text-[var(--texto-tenue)]">Landed estimado, puesto en {o.lugarEntrega ?? 'destino'}</div>
                <div className="text-2xl font-bold num">US$ {numero(p.landedUsd, 2)}</div>
                <div className="text-xs text-[var(--texto-tenue)]">
                  Del costeo{' '}
                  <Link href={`/costeos/${o.costeo!.id}`} className="text-[var(--acento)] hover:underline">
                    {codCosteo} · {o.costeo!.nombre}
                  </Link>
                  , sin IVA
                  {landed && landed.altoUsd - landed.bajoUsd > 0.005 ? ` · rango US$ ${numero(landed.bajoUsd, 0)} a ${numero(landed.altoUsd, 0)}` : ''}
                </div>
                <div className="pt-2 text-sm">
                  {fila('Costo en pesos', `$${numero(p.costoClp, 0)}`, `landed × dólar ${numero(costo.tipoCambio!, 2)} del costeo`)}
                  {fila('Margen GESI', `$${numero(p.margenClp, 0)}`, `${numero(o.margenPct!, 0)}% del precio de venta · interno, no va al cliente`)}
                  {fila('Precio neto', `$${numero(p.neto, 0)}`, 'costo ÷ (1 − margen)', true)}
                  {fila('IVA 19%', `$${numero(p.iva, 0)}`)}
                  {fila('Total al cliente', `$${numero(p.total, 0)}`, undefined, true)}
                  {porMedida != null && fila(`Neto por ${o.unidadMedida ?? 'unidad'}`, `$${numero(porMedida, 0)}`, `neto ÷ ${numero(o.medida!, o.medida! % 1 ? 2 : 0)} ${o.unidadMedida ?? ''}`)}
                </div>
              </>
            )}
          </section>

          <section className="panel p-4 space-y-3" aria-label="Estado de la oferta">
            <div className="flex flex-wrap gap-2">
              <Link href={`/imprimir/oferta/${o.id}`} className="btn btn-primario">
                Documento para el cliente
              </Link>
              <Link href={`/clientes/${o.clienteId}`} className="btn btn-neutro">
                Ficha del cliente
              </Link>
            </div>
            {borrador && (
              <>
                <FormAccion accion={cambiarEstadoOferta.bind(null, o.id, 'ENVIADA')} etiqueta="Marcar como enviada" clase="space-y-1">
                  <p className="text-xs text-[var(--texto-tenue)]">Al enviarla se congela —precio, condiciones y su costeo— y el cliente pasa a Cotizado.</p>
                </FormAccion>
                <form action={borrarOferta.bind(null, o.id)}>
                  <button className="text-xs text-[var(--texto-suave)] underline">Borrar borrador</button>
                </form>
              </>
            )}
            {o.estado === 'ENVIADA' && (
              <div className="grid gap-3 sm:grid-cols-2">
                <FormAccion accion={cambiarEstadoOferta.bind(null, o.id, 'ACEPTADA')} etiqueta="Aceptada" clase="space-y-2">
                  <input name="nota" className="campo" placeholder="Orden de compra, condiciones…" aria-label="Nota de la aceptación" />
                </FormAccion>
                <FormAccion accion={cambiarEstadoOferta.bind(null, o.id, 'RECHAZADA')} etiqueta="Rechazada" clase="space-y-2">
                  <input name="nota" className="campo" placeholder="Motivo: precio, plazo, otro proveedor…" aria-label="Motivo del rechazo" />
                </FormAccion>
              </div>
            )}
            {!borrador && (
              <div className="text-sm space-y-1">
                {o.enviadaEl && <p className="text-[var(--texto-suave)]">Enviada el {fecha(o.enviadaEl)}{o.nota ? ` · ${o.nota}` : ''}.</p>}
                <p className="text-xs text-[var(--texto-tenue)]">Lo enviado no se edita. Para cambiar precio o condiciones, se hace una nueva versión con otro número.</p>
                <form action={nuevaVersionOferta.bind(null, o.id)}>
                  <button className="btn btn-neutro">Nueva versión</button>
                </form>
              </div>
            )}
          </section>
        </div>

        <div className="space-y-5">
          {borrador ? (
            <>
              <FormAccion accion={cambiarCosteoOferta.bind(null, o.id)} etiqueta="Usar este costeo" clase="panel p-4 flex flex-wrap gap-2 items-end">
                <label className="text-sm space-y-1 grow min-w-60">
                  <span className="font-medium">Costeo</span>
                  <select name="costeoId" className="campo" defaultValue={o.costeoId ?? ''}>
                    <option value="" disabled>
                      Elegir…
                    </option>
                    {costeos.map((c) => (
                      <option key={c.id} value={c.id}>
                        {codigo('costeo', c.numero)} · {c.nombre}
                      </option>
                    ))}
                  </select>
                </label>
              </FormAccion>

              <FormAccion accion={guardarOferta.bind(null, o.id)} etiqueta="Guardar oferta" clase="space-y-4">
                <section className="panel p-4 grid gap-3 sm:grid-cols-2" aria-label="Margen">
                  <div className="sm:col-span-2">
                    <h2 className="font-semibold text-sm">Margen · interno</h2>
                    <p className="text-xs text-[var(--texto-tenue)]">El landed y el dólar vienen del costeo. Nada de esto aparece en el documento del cliente.</p>
                  </div>
                  {campo('margenPct', 'Margen sobre el precio de venta (%)', o.margenPct, { num: true, ayuda: 'Se escribe 25, no 0,25' })}
                  {campo('ajusteCambioPct', 'Ajuste si el dólar varía más de (%)', o.ajusteCambioPct, { num: true, ayuda: 'Vacío: precio fijo en pesos' })}
                </section>

                <section className="panel p-4 grid gap-3 sm:grid-cols-2" aria-label="Lo que ve el cliente">
                  <h2 className="font-semibold text-sm sm:col-span-2">Lo que ve el cliente</h2>
                  {campo('titulo', 'Título', o.titulo, { ancho: true })}
                  {campo('descripcion', 'Bajada', o.descripcion, { ancho: true, placeholder: 'Estructura completa de 38 × 19 × 8 m, con puertas y ventanas' })}
                  {campo('lugarEntrega', 'Lugar de entrega', o.lugarEntrega)}
                  {campo('validezDias', 'Validez (días)', o.validezDias, { num: true, ayuda: `Vale hasta el ${fecha(vence)}` })}
                  {campo('medida', 'Medida para el precio por unidad', o.medida, { num: true, placeholder: '722' })}
                  {campo('unidadMedida', 'Unidad', o.unidadMedida, { placeholder: 'm²' })}
                  {area('alcance', 'Qué incluye', o.alcance, 'Un párrafo por línea. Va junto al precio.')}
                  {campo('formaPago', 'Forma de pago', o.formaPago, { ancho: true, placeholder: '50% al confirmar el pedido y 50% antes del embarque' })}
                  {campo('plazo', 'Plazo', o.plazo, { ancho: true })}
                  {area('condiciones', 'Otras condiciones', o.condiciones, 'Una por línea. La validez y el tipo de cambio se escriben solos.')}
                  {area('noIncluye', 'No incluye', o.noIncluye, 'Una por línea.')}
                  {area('cierre', 'Cierre', o.cierre, 'Párrafo final, destacado.')}
                </section>
              </FormAccion>

              <section className="panel p-4 space-y-3" aria-label="Lo que se entrega">
                <div>
                  <h2 className="font-semibold text-sm">Lo que se entrega</h2>
                  <p className="text-xs text-[var(--texto-tenue)]">
                    Sin precio por línea: el cliente compra el conjunto. El grupo es el título bajo el que se juntan. Una fila sin descripción se borra; si la cantidad es un texto («Todos los necesarios»), va en la unidad.
                  </p>
                </div>
                <FormAccion accion={guardarLineasOferta.bind(null, o.id)} etiqueta="Guardar líneas" clase="space-y-3">
                  <div className="scroll-x">
                    <table className="tabla">
                      <thead>
                        <tr>
                          <th>Grupo</th>
                          <th>Partida</th>
                          <th>Especificación</th>
                          <th className="text-right">Cantidad</th>
                          <th>Unidad</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...o.lineas, ...Array.from({ length: FILAS_NUEVAS }, () => null)].map((l, i) => (
                          <tr key={l?.id ?? `nueva-${i}`}>
                            <td>
                              <input name="grupo" className="campo min-w-32" defaultValue={l?.grupo ?? ''} aria-label="Grupo" />
                            </td>
                            <td>
                              <input name="descripcion" className="campo min-w-40" defaultValue={l?.descripcion ?? ''} aria-label="Partida" />
                            </td>
                            <td>
                              <input name="especificacion" className="campo min-w-56" defaultValue={l?.especificacion ?? ''} aria-label="Especificación" />
                            </td>
                            <td>
                              <input name="cantidad" className="campo num text-right w-24" inputMode="decimal" defaultValue={l?.cantidad != null ? numero(l.cantidad, l.cantidad % 1 ? 2 : 0) : ''} aria-label="Cantidad" />
                            </td>
                            <td>
                              <input name="unidad" className="campo w-24" defaultValue={l?.unidad ?? ''} aria-label="Unidad" />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </FormAccion>
              </section>
            </>
          ) : (
            <section className="panel p-4 space-y-2 text-sm" aria-label="Lo que se ofreció">
              <h2 className="font-semibold">Lo que se ofreció</h2>
              <p className="text-[var(--texto-suave)]">
                Congelada junto con su costeo {codCosteo}: dólar {costo.tipoCambio != null ? numero(costo.tipoCambio, 2) : '—'}, margen {o.margenPct ?? '—'}%, {o.lineas.length} líneas. El detalle está en el documento para el cliente.
              </p>
            </section>
          )}
        </div>
      </div>
    </div>
  )
}
