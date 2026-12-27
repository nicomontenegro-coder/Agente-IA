import Link from 'next/link'
import { notFound } from 'next/navigation'

import { Encabezado, Volver, Chip } from '@/componentes/ui'
import FormAccion from '@/componentes/form-accion'
import { Camino, EstadoInv } from '@/componentes/etapas'
import { compraCompleta } from '@/lib/compras-db'
import { db } from '@/lib/db'
import { codigo } from '@/lib/codigos'
import { ETIQUETA_ETAPA, ETAPAS_COMPRA, SIGUE_ETAPA } from '@/lib/compra'
import { totalesOrden } from '@/lib/documentos'
import { nombresCortos } from '@/lib/proveedores'
import { numero, fecha, conUnidad, fechaInput } from '@/lib/formato'
import { estadoPago } from '@/lib/pagos'
import { ETIQUETA_COTIZACION, ESTADOS_COTIZACION, type EstadoCotizacion } from '@/lib/estado-cotizacion'
import { invitarProveedor, marcarDeclino, registrarPago, cambiarEtapa, guardarMedida, subirCotizacion, anularOrden, cambiarVencimiento, cambiarEstadoCotizacion } from '@/app/acciones/compras'
import { hayLectorIa } from '@/lib/leer-cotizacion'
import { costearCotizacion } from '@/app/acciones/costeos'

export const dynamic = 'force-dynamic'

const TIPO_PAGO: Record<string, string> = { CARTA_CREDITO: 'Carta de crédito abierta', ANTICIPO: 'Anticipo', SALDO: 'Saldo' }

export default async function PaginaCompra({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const c = await compraCompleta(id)
  const hoy = new Date()
  if (!c) notFound()

  // Para invitar: primero los proveedores que trabajan las familias de estos productos.
  const familias = new Set(c.lineas.map((l) => l.producto?.familiaId).filter((x): x is string => !!x))
  const proveedores = await db.proveedor.findMany({ orderBy: { nombre: 'asc' }, include: { familias: { include: { familia: true } } } })
  const invitados = new Set(c.invitaciones.map((i) => i.proveedorId))
  const disponibles = proveedores
    .filter((p) => !invitados.has(p.id))
    .map((p) => ({ ...p, afin: p.familias.some((f) => familias.has(f.familiaId)) }))
    .sort((a, b) => Number(b.afin) - Number(a.afin))
  const respondidas = c.invitaciones.filter((i) => i.cotizacion)
  const corto = nombresCortos(c.invitaciones.map((i) => i.proveedor))

  return (
    <div className="space-y-5">
      <Volver href="/compras">Compras</Volver>
      <Encabezado
        titulo={c.titulo}
        codigo={<Chip tono="acento">{codigo('compra', c.numero)}</Chip>}
        descripcion={[`${c.incoterm}${c.lugar ? ` ${c.lugar}` : ''}`, c.destino && `destino ${c.destino}`, c.plazoRespuesta && `responder antes del ${fecha(c.plazoRespuesta)}`].filter(Boolean).join(' · ')}
      />

      <section className="panel p-4 space-y-3">
        <Camino etapa={c.etapaVale} />
        {c.origenEtapa && <p className="text-xs text-[var(--texto-suave)]">{c.origenEtapa}: la etapa se marcó sola.</p>}
        <p className="text-sm border-t border-[var(--borde)] pt-3">
          <span className="text-[var(--texto-suave)]">Qué sigue: </span>
          <strong>{SIGUE_ETAPA[c.etapaVale]}</strong>
        </p>
        <details className="text-sm">
          <summary className="cursor-pointer text-[var(--acento)]">Cambiar la etapa a mano</summary>
          <FormAccion accion={cambiarEtapa.bind(null, c.id)} etiqueta="Cambiar etapa" clase="mt-3 grid gap-3 sm:grid-cols-[14rem_1fr] items-end">
            <label className="space-y-1">
              <span className="font-medium">Etapa</span>
              <select name="etapa" className="campo" defaultValue={c.etapaVale}>
                {ETAPAS_COMPRA.map((e) => (
                  <option key={e} value={e}>
                    {ETIQUETA_ETAPA[e]}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-medium">Nota</span>
              <input name="nota" className="campo" placeholder="Requerida para cancelar o retroceder" />
            </label>
          </FormAccion>
        </details>
      </section>

      <section className="panel scroll-x">
        <h2 className="font-semibold text-sm px-4 pt-3 pb-2">Productos que se piden</h2>
        <table className="tabla">
          <thead>
            <tr>
              <th>#</th>
              <th>Descripción</th>
              <th>Especificación</th>
              <th className="text-right">Cantidad</th>
            </tr>
          </thead>
          <tbody>
            {c.lineas.map((l, i) => (
              <tr key={l.id}>
                <td className="num">{i + 1}</td>
                <td>{l.descripcion}</td>
                <td className="text-sm">{l.especificacion ?? '—'}</td>
                <td className="text-right num">{conUnidad(l.cantidad, l.unidad, l.cantidad % 1 ? 2 : 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="panel p-4 space-y-2">
        <h2 className="font-semibold text-sm">Registrar cotización recibida</h2>
        <FormAccion accion={subirCotizacion.bind(null, c.id)} etiqueta={hayLectorIa() ? 'Leer cotización' : 'Subir cotización'} clase="flex flex-wrap items-end gap-3">
          <label className="text-sm space-y-1">
            <span className="sr-only">PDF de la cotización</span>
            <input name="pdf" type="file" accept="application/pdf" className="campo" required aria-label="PDF de la cotización" />
          </label>
        </FormAccion>
        <p className="text-xs text-[var(--texto-tenue)]">
          {hayLectorIa()
            ? 'Sube el PDF para identificar al proveedor y completar la cotización automáticamente.'
            : 'Sube el PDF y asigna el proveedor.'}
        </p>
      </section>

      <section className="panel">
        <div className="px-4 py-3 border-b border-[var(--borde)]">
          <h2 className="font-semibold text-sm">Proveedores invitados</h2>
          <p className="text-xs text-[var(--texto-tenue)] mt-0.5">Una RFQ por proveedor. El estado se actualiza automáticamente.</p>
        </div>
        {c.invitaciones.length === 0 ? (
          <p className="text-sm text-[var(--texto-tenue)] px-4 py-5">Sin proveedores invitados.</p>
        ) : (
          <div className="scroll-x">
            <table className="tabla">
              <thead>
                <tr>
                  <th>Proveedor</th>
                  <th>RFQ</th>
                  <th>Certificados</th>
                  <th>Filtros</th>
                  <th className="text-right">Total cotizado</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {c.invitaciones.map((i) => (
                  <tr key={i.id}>
                    <td>
                      <Link href={`/proveedores/${i.proveedorId}`} className="font-medium hover:text-[var(--acento)]">
                        {i.proveedor.nombre}
                      </Link>
                      <div className="text-xs text-[var(--texto-tenue)]">{[i.proveedor.pais, i.proveedor.canal.toLowerCase()].filter(Boolean).join(' · ')}</div>
                    </td>
                    <td>
                      <EstadoInv estado={i.estado} />
                    </td>
                    <td className="text-sm num">{i.evaluacion.puntaje} de 3 tipos</td>
                    <td className="text-sm">
                      {i.evaluacion.eliminado ? (
                        <span className="text-[var(--malo)] font-medium">Eliminado: {i.evaluacion.motivos.join('; ')}</span>
                      ) : i.evaluacion.pendientes.length ? (
                        <span className="text-[var(--alerta)]">{i.evaluacion.pendientes.join('; ')}</span>
                      ) : (
                        <span className="text-[var(--ok)]">Pasa</span>
                      )}
                    </td>
                    <td className="text-right num">
                      {i.cotizacion ? (i.total != null ? `${i.cotizacion.moneda} ${numero(i.total)}` : 'precios incompletos') : '—'}
                    </td>
                    <td>
                      <div className="flex gap-2 justify-end flex-wrap">
                        <Link href={`/compras/${c.id}/rfq/${i.id}`} className="btn btn-neutro !py-1 !text-xs">
                          {i.enviadaEl ? 'Ver RFQ' : 'Enviar RFQ'}
                        </Link>
                        <Link href={`/compras/${c.id}/cotizacion/${i.id}`} className="btn btn-neutro !py-1 !text-xs">
                          {i.cotizacion ? 'Editar cotización' : 'Registrar cotización'}
                        </Link>
                        {i.cotizacion && (
                          <form action={costearCotizacion.bind(null, i.cotizacion.id)}>
                            <button className="btn btn-neutro !py-1 !text-xs">Costear</button>
                          </form>
                        )}
                        {!i.cotizacion && !i.declino && i.enviadaEl && (
                          <form action={marcarDeclino.bind(null, c.id, i.id)}>
                            <button className="btn btn-neutro !py-1 !text-xs">Declinó</button>
                          </form>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="px-4 py-3 border-t border-[var(--borde)]">
          {disponibles.length === 0 ? (
            <p className="text-sm text-[var(--texto-tenue)]">
              No quedan proveedores por invitar.{' '}
              <Link href="/proveedores/nuevo" className="text-[var(--acento)] hover:underline">
                Agrega uno
              </Link>
              .
            </p>
          ) : (
            <FormAccion accion={invitarProveedor.bind(null, c.id)} etiqueta="Invitar" clase="flex gap-2 items-end flex-wrap" limpiar>
              <label className="text-sm space-y-1 flex-1 min-w-60">
                <span className="font-medium">Invitar a un proveedor</span>
                <select name="proveedorId" className="campo" defaultValue="">
                  <option value="" disabled>
                    Elegir…
                  </option>
                  {disponibles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre}
                      {p.afin ? ' · trabaja esta familia' : ''}
                    </option>
                  ))}
                </select>
              </label>
            </FormAccion>
          )}
        </div>
      </section>

      {respondidas.length > 0 && (
        <section className="panel scroll-x">
          <div className="px-4 py-3 border-b border-[var(--borde)]">
            <h2 className="font-semibold text-sm">Comparativa de cotizaciones</h2>
            {c.avisoComparacion && <p className="text-sm text-[var(--alerta)] mt-1">{c.avisoComparacion}</p>}
          </div>
          <table className="tabla">
            <thead>
              <tr>
                <th>Producto</th>
                {respondidas.map((i) => (
                  <th key={i.id} className="text-right" title={i.proveedor.nombre}>
                    {corto.get(i.proveedor.id)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {c.lineas.map((l) => {
                const precios = respondidas.map((i) => i.lineasCotizadas.find((x) => x.compraLineaId === l.id)?.precioUnitario ?? null)
                const minimo = Math.min(...precios.filter((p): p is number => p != null))
                return (
                  <tr key={l.id}>
                    <td>
                      {l.descripcion}
                      <div className="text-xs text-[var(--texto-tenue)]">precio por {l.unidad}</div>
                    </td>
                    {precios.map((p, k) => (
                      <td key={k} className={`text-right num ${p === minimo && respondidas.length > 1 ? 'font-semibold text-[var(--ok)]' : ''}`}>
                        {p != null ? numero(p, 2) : 'falta'}
                      </td>
                    ))}
                  </tr>
                )
              })}
              <tr>
                <td className="font-semibold">Total</td>
                {respondidas.map((i) => (
                  <td key={i.id} className="text-right num font-semibold">
                    {i.total != null ? `${i.cotizacion!.moneda} ${numero(i.total)}` : '—'}
                  </td>
                ))}
              </tr>
              {c.medidaRef != null && (
                <tr>
                  <td className="text-sm">
                    Por {c.unidadRef}
                    <div className="text-xs text-[var(--texto-tenue)]">total ÷ {numero(c.medidaRef, c.medidaRef % 1 ? 2 : 0)} {c.unidadRef}</div>
                  </td>
                  {respondidas.map((i) => (
                    <td key={i.id} className="text-right num">
                      {i.porMedida != null ? numero(i.porMedida, 2) : '—'}
                    </td>
                  ))}
                </tr>
              )}
              {respondidas.some((i) => i.toneladas != null) && (
                <>
                  <tr>
                    <td className="text-sm">
                      Acero
                      <div className="text-xs text-[var(--texto-tenue)]">toneladas de su desglose, sin pintura</div>
                    </td>
                    {respondidas.map((i) => (
                      <td key={i.id} className="text-right num">
                        {i.toneladas != null ? `${numero(i.toneladas, 2)} t` : '—'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="text-sm">
                      Por tonelada
                      <div className="text-xs text-[var(--texto-tenue)]">total ÷ toneladas (incluye planchas, pernos y gastos)</div>
                    </td>
                    {respondidas.map((i) => (
                      <td key={i.id} className="text-right num">
                        {i.porTonelada != null ? numero(i.porTonelada, 0) : '—'}
                      </td>
                    ))}
                  </tr>
                </>
              )}
              <tr>
                <td className="text-sm">Documento</td>
                {respondidas.map((i) => (
                  <td key={i.id} className="text-right text-sm">
                    {i.cotizacion!.archivo ? (
                      <a href={`/documentos/${i.cotizacion!.archivo}`} target="_blank" rel="noreferrer" className="text-[var(--acento)] underline">
                        PDF ↗
                      </a>
                    ) : (
                      <span className="text-[var(--texto-tenue)]">sin PDF</span>
                    )}
                    {i.cotizacion!.desglose.length > 0 && (
                      <Link href={`/compras/${c.id}/cotizacion/${i.id}`} className="block text-xs text-[var(--texto-tenue)] underline">
                        desglose: {i.cotizacion!.desglose.length} ítems
                      </Link>
                    )}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="text-sm">Incoterm y lugar</td>
                {respondidas.map((i) => (
                  <td key={i.id} className="text-right text-sm">
                    {i.cotizacion!.incoterm} {i.cotizacion!.lugar ?? ''}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="text-sm">Plazo de producción · validez</td>
                {respondidas.map((i) => (
                  <td key={i.id} className="text-right text-sm num">
                    {i.cotizacion!.leadTimeDias != null ? `${i.cotizacion!.leadTimeDias} días` : '—'} · {i.cotizacion!.validezDias != null ? `${i.cotizacion!.validezDias} días` : '—'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="text-sm">Filtros</td>
                {respondidas.map((i) => (
                  <td key={i.id} className={`text-right text-sm ${i.evaluacion.eliminado ? 'text-[var(--malo)]' : ''}`}>
                    {i.evaluacion.eliminado ? 'Eliminado' : i.evaluacion.pendientes.length ? 'Pendiente' : 'Pasa'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="text-sm">
                  Estado
                  <div className="text-xs text-[var(--texto-tenue)]">Recibida → Evaluada → Seleccionada; descartar pide motivo</div>
                </td>
                {respondidas.map((i) => {
                  const q = i.cotizacion!
                  const est = q.estado as EstadoCotizacion
                  return (
                    <td key={i.id} className="text-right text-sm align-top">
                      <Chip tono={est === 'SELECCIONADA' ? 'ok' : est === 'DESCARTADA' ? 'malo' : 'neutro'}>{ETIQUETA_COTIZACION[est] ?? q.estado}</Chip>
                      {q.motivoEstado && <div className="text-xs text-[var(--texto-suave)] pt-1">{q.motivoEstado}</div>}
                      <details className="text-left pt-1">
                        <summary className="cursor-pointer text-xs text-[var(--texto-suave)] text-right">Cambiar estado</summary>
                        <FormAccion accion={cambiarEstadoCotizacion.bind(null, c.id, q.id)} etiqueta="Cambiar" clase="space-y-2 pt-1">
                          <select name="estado" className="campo" defaultValue="">
                            <option value="" disabled>
                              Elegir…
                            </option>
                            {ESTADOS_COTIZACION.filter((e) => e !== est).map((e) => (
                              <option key={e} value={e}>
                                {ETIQUETA_COTIZACION[e]}
                              </option>
                            ))}
                          </select>
                          <input name="motivo" className="campo" placeholder="Motivo (obligatorio al descartar)" />
                        </FormAccion>
                      </details>
                    </td>
                  )
                })}
              </tr>
              <tr>
                <td></td>
                {respondidas.map((i) => (
                  <td key={i.id} className="text-right">
                    {i.evaluacion.eliminado ? (
                      <span className="text-xs text-[var(--texto-tenue)]">No se le emite OC</span>
                    ) : (
                      <Link href={`/compras/${c.id}/orden/${i.cotizacion!.id}`} className="btn btn-primario !py-1 !text-xs">
                        Emitir OC
                      </Link>
                    )}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
          <FormAccion accion={guardarMedida.bind(null, c.id)} etiqueta="Guardar medida" clase="flex flex-wrap items-end gap-3 px-4 py-3 border-t border-[var(--borde)]">
            <label className="text-sm space-y-1">
              <span className="font-medium">Medida para comparar</span>
              <input name="medidaRef" className="campo num w-28" inputMode="decimal" defaultValue={c.medidaRef != null ? String(c.medidaRef).replace('.', ',') : ''} placeholder="722" />
            </label>
            <label className="text-sm space-y-1">
              <span className="font-medium">Unidad</span>
              <input name="unidadRef" className="campo w-20" defaultValue={c.unidadRef ?? ''} placeholder="m²" />
            </label>
            <p className="text-xs text-[var(--texto-tenue)] basis-full">Permite comparar ofertas con distinto desglose mediante el precio por unidad (por ejemplo, US$/m²).</p>
          </FormAccion>
        </section>
      )}

      {c.ordenes.length > 0 && (
        <section className="panel">
          <h2 className="font-semibold text-sm px-4 pt-3 pb-2 border-b border-[var(--borde)]">Órdenes de compra</h2>
          {c.ordenes.map((o) => {
            const t = totalesOrden(o.lineas, o.descuentoPct)
            return (
              <div key={o.id} className="px-4 py-3 border-b border-[var(--borde)] last:border-0 space-y-2">
                <div className="flex items-center gap-3 flex-wrap">
                  <strong className="num">{codigo('orden', o.numero)}</strong>
                  <span className="text-sm">{o.cotizacion.invitacion.proveedor.nombre}</span>
                  <span className="text-sm num">
                    {o.moneda} {numero(t.total)}
                  </span>
                  <span className="text-sm text-[var(--texto-suave)]">{o.formaPago === 'CARTA_CREDITO' ? 'Carta de crédito' : `T/T ${o.anticipoPct ?? 30}/${100 - (o.anticipoPct ?? 30)}`}</span>
                  <Link href={`/imprimir/oc/${o.id}`} className="text-sm text-[var(--acento)] hover:underline">
                    Ver en inglés
                  </Link>
                  <Link href={`/imprimir/oc/${o.id}?idioma=es`} className="text-sm text-[var(--acento)] hover:underline">
                    Ver en español
                  </Link>
                  {o.anuladaEl && <Chip tono="malo">Anulada</Chip>}
                </div>
                {o.anuladaEl && (
                  <p className="text-sm text-[var(--texto-suave)]">
                    Anulada el {fecha(o.anuladaEl)}: {o.motivoAnulacion}
                  </p>
                )}
                {o.pagos.length > 0 && (
                  <ul className="text-sm space-y-1">
                    {o.pagos.map((p) => {
                      const est = estadoPago(p, hoy)
                      return (
                        <li key={p.id} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <Chip tono={est === 'HECHO' ? 'ok' : est === 'VENCIDO' ? 'malo' : 'neutro'}>
                            {est === 'HECHO' ? `Pagado el ${fecha(p.fecha!)}` : est === 'VENCIDO' ? 'Vencido' : est === 'SIN_FECHA' ? 'Sin vencimiento' : 'Por pagar'}
                          </Chip>
                          <span>{TIPO_PAGO[p.tipo] ?? p.tipo}</span>
                          {p.monto != null && <span className="num">{o.moneda} {numero(p.monto)}</span>}
                          {p.vencimiento && <span className="text-[var(--texto-suave)]">vence el {fecha(p.vencimiento)}</span>}
                          {p.nota && <span className="text-xs text-[var(--texto-tenue)]">{p.nota}</span>}
                          {!p.fecha && !o.anuladaEl && (
                            <details className="w-full">
                              <summary className="cursor-pointer text-xs text-[var(--texto-suave)]">Cambiar vencimiento</summary>
                              <FormAccion accion={cambiarVencimiento.bind(null, c.id, p.id)} etiqueta="Cambiar" clase="flex gap-2 items-end flex-wrap pt-1">
                                <input name="vencimiento" type="date" className="campo" defaultValue={p.vencimiento ? fechaInput(p.vencimiento) : ''} required />
                              </FormAccion>
                            </details>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                )}
                {!o.anuladaEl && (
                <>
                <FormAccion accion={registrarPago.bind(null, c.id, o.id)} etiqueta="Registrar pago" clase="flex gap-2 items-end flex-wrap" limpiar>
                  <label className="text-sm space-y-1">
                    <span className="font-medium">Pago</span>
                    <select name="tipo" className="campo" defaultValue={o.formaPago === 'CARTA_CREDITO' ? 'CARTA_CREDITO' : 'ANTICIPO'}>
                      <option value="CARTA_CREDITO">Carta de crédito abierta</option>
                      <option value="ANTICIPO">Anticipo</option>
                      <option value="SALDO">Saldo</option>
                    </select>
                  </label>
                  <label className="text-sm space-y-1">
                    <span className="font-medium">Monto</span>
                    <input name="monto" className="campo num w-32" inputMode="decimal" />
                  </label>
                  <label className="text-sm space-y-1">
                    <span className="font-medium">Fecha</span>
                    <input name="fecha" type="date" className="campo" />
                  </label>
                  <span className="basis-full text-xs text-[var(--texto-tenue)]">Si el pago estaba programado, se marca ese como pagado. Sin monto, queda el programado; sin fecha, hoy.</span>
                </FormAccion>
                {o.pagos.every((p) => !p.fecha) && (
                  <details className="text-sm">
                    <summary className="cursor-pointer text-[var(--texto-suave)]">Anular orden</summary>
                    <FormAccion accion={anularOrden.bind(null, c.id, o.id)} etiqueta="Anular orden" clase="flex gap-2 items-end flex-wrap pt-2">
                      <label className="text-sm space-y-1 grow">
                        <span className="font-medium">Motivo</span>
                        <input name="motivo" className="campo" placeholder="Emitida por error, cambio de proveedor…" required />
                      </label>
                    </FormAccion>
                    <p className="text-xs text-[var(--texto-tenue)] pt-1">La orden conserva su número y queda marcada como anulada. Se puede emitir una nueva.</p>
                  </details>
                )}
                </>
                )}
              </div>
            )
          })}
        </section>
      )}
    </div>
  )
}
