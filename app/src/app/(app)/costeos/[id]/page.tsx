import { Fragment } from 'react'
import Link from 'next/link'
import { notFound } from 'next/navigation'

import { Encabezado, Volver, Chip } from '@/componentes/ui'
import FormAccion from '@/componentes/form-accion'
import { db } from '@/lib/db'
import { codigo } from '@/lib/codigos'
import { fecha, numero } from '@/lib/formato'
import { origenDolar } from '@/lib/tipo-cambio'
import { INCLUDE_COSTEO, datosCosteo, landedDeCosteo, costeoCongelado } from '@/lib/costeo-db'
import { faltaEnCosteo, arancelSugerido } from '@/lib/costeo'
import { STAGES, STAGE_LABEL, INCOTERMS, type Stage } from '@/lib/incoterms'
import { CATALOGO_COSTOS } from '@/lib/catalogo-costos'
import { ETIQUETA_ESTADO_OFERTA, type EstadoOferta } from '@/lib/ofertas'
import { guardarCosteo, guardarItemsCosteo, guardarCostosCosteo, nuevaVersionCosteo, borrarCosteo } from '@/app/acciones/costeos'

export const dynamic = 'force-dynamic'

const FILAS_NUEVAS = 2
/** El arancel y el IVA no se escriben: el motor los calcula sobre el CIF. */
const ETAPAS_EDITABLES = STAGES.filter((e) => e !== 'ARANCEL' && e !== 'IVA')
const BASES: Record<string, string> = { MONTO: 'Monto', FOB: '% del FOB', CFR: '% del CFR', CIF: '% del CIF' }
const SUGERENCIAS = [...new Set(Object.values(CATALOGO_COSTOS).flat())]

export default async function PaginaCosteo({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const c = await db.costeo.findUnique({
    where: { id },
    include: {
      ...INCLUDE_COSTEO,
      ofertas: { orderBy: { numero: 'desc' }, include: { cliente: true } },
      cotizacion: { include: { invitacion: { include: { compra: true, proveedor: true } } } }
    }
  })
  if (!c) notFound()
  const l = landedDeCosteo(c)
  const falta = faltaEnCosteo(datosCosteo(c))
  const fijo = costeoCongelado(c.ofertas)
  const cod = codigo('costeo', c.numero)!
  const r = l?.resultado
  const tc = c.tipoCambio ?? 0
  const cotizado = r ? r.items.reduce((a, i) => a + i.valorCotizado, 0) : 0
  const sugerido = c.cotizacion ? arancelSugerido(c.cotizacion.invitacion.proveedor.pais) : null

  // Por etapa: lo que pagas tú en cada tramo del viaje, sumando todos los productos.
  const porEtapa = r
    ? STAGES.map((e) => ({ etapa: e, usd: r.items.reduce((a, i) => a + (e === 'MERCADERIA' ? 0 : (i.porEtapa[e] ?? 0)), 0) })).filter((x) => x.usd > 0 && x.etapa !== 'IVA')
    : []

  const fila = (etiqueta: string, valor: string, sub?: string, fuerte?: boolean) => (
    <div className={`flex justify-between gap-3 py-1.5 border-b border-[var(--borde)] last:border-0 ${fuerte ? 'font-semibold' : ''}`}>
      <div>
        {etiqueta}
        {sub && <div className="text-xs text-[var(--texto-tenue)] font-normal">{sub}</div>}
      </div>
      <div className="num text-right whitespace-nowrap">{valor}</div>
    </div>
  )
  const campo = (name: string, etiqueta: string, valor: string | number | null, ayuda?: string, num = true) => (
    <label className="text-sm space-y-1">
      <span className="font-medium">{etiqueta}</span>
      <input name={name} className={`campo ${num ? 'num text-right' : ''}`} inputMode={num ? 'decimal' : undefined} defaultValue={valor ?? ''} />
      {ayuda && <span className="block text-xs text-[var(--texto-tenue)]">{ayuda}</span>}
    </label>
  )

  return (
    <div className="space-y-5">
      <Volver href="/costeos">Costeos</Volver>
      <Encabezado
        titulo={c.nombre}
        codigo={<Chip tono="acento">{cod}</Chip>}
        descripcion={[
          fecha(c.fecha),
          c.cotizacion && `cotización de ${c.cotizacion.invitacion.proveedor.nombre} en ${codigo('compra', c.cotizacion.invitacion.compra.numero)}`,
          fijo ? 'fijo: sostiene una oferta enviada' : null
        ]
          .filter(Boolean)
          .join(' · ')}
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] items-start">
        <div className="space-y-5">
          <section className="panel p-4 space-y-2" aria-label="El landed">
            <h2 className="font-semibold text-sm">Landed estimado</h2>
            {!l || !r ? (
              <p className="text-sm text-[var(--alerta)]">{falta}.</p>
            ) : (
              <>
                <div className="text-xs text-[var(--texto-tenue)]">Puesto en destino, sin IVA (el IVA de importación se recupera)</div>
                <div className="text-2xl font-bold num">US$ {numero(l.usd, 2)}</div>
                <div className="text-sm num">
                  ${numero(l.clp, 0)} <span className="text-xs text-[var(--texto-tenue)]">al dólar {numero(tc, 2)}</span>
                </div>
                {l.altoUsd - l.bajoUsd > 0.005 && (
                  <div className="text-xs text-[var(--texto-suave)]">
                    Rango: US$ {numero(l.bajoUsd, 0)} a {numero(l.altoUsd, 0)} (precio ±{numero(c.incertidumbrePrecio * 100, 0)}%, costos ±{numero(c.incertidumbreCostos * 100, 0)}%)
                  </div>
                )}
                <div className="pt-2 text-sm">
                  {fila('Precio del proveedor', numero(cotizado, 2), 'cantidad × precio, en dólares')}
                  {porEtapa.map((e) => (
                    <Fragment key={e.etapa}>{fila(STAGE_LABEL[e.etapa as Stage], numero(e.usd, 2), e.etapa === 'ARANCEL' ? 'sobre el CIF' : undefined)}</Fragment>
                  ))}
                  {fila('Valor CIF', numero(r.totales.valorCif, 2), 'base de aduana para arancel e IVA')}
                  {fila('Landed sin IVA', numero(l.usd, 2), cotizado > 0 ? `${numero(l.usd / cotizado, 2)} veces el precio del proveedor` : undefined, true)}
                  {fila('IVA de importación', numero(r.totales.iva, 2), 'se paga al internar y se recupera como crédito fiscal')}
                </div>
              </>
            )}
            {r && r.advertencias.length > 0 && (
              <ul className="text-sm text-[var(--alerta)] list-disc pl-5 space-y-1 pt-2">
                {r.advertencias.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            )}
          </section>

          {r && r.items.length > 1 && (
            <section className="panel scroll-x" aria-label="Por producto">
              <table className="tabla">
                <thead>
                  <tr>
                    <th>Producto</th>
                    <th className="text-right">Cotizado</th>
                    <th className="text-right">Landed</th>
                    <th className="text-right">Unitario</th>
                  </tr>
                </thead>
                <tbody>
                  {r.items.map((i) => (
                    <tr key={i.itemId}>
                      <td>{i.nombre}</td>
                      <td className="text-right num">{numero(i.valorCotizado, 2)}</td>
                      <td className="text-right num">{numero(i.costoTotalSinIva, 2)}</td>
                      <td className="text-right num">{numero(i.costoUnitarioSinIva, 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          <section className="panel p-4 space-y-2" aria-label="Ofertas">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold text-sm">Ofertas que salen de este costeo</h2>
              {l && (
                <Link href={`/ofertas?costeo=${c.id}`} className="btn btn-primario !py-1 !text-xs">
                  Ofertar al cliente
                </Link>
              )}
            </div>
            {c.ofertas.length === 0 ? (
              <p className="text-sm text-[var(--texto-suave)]">Ninguna todavía.</p>
            ) : (
              <ul className="text-sm space-y-1">
                {c.ofertas.map((o) => (
                  <li key={o.id}>
                    <Link href={`/ofertas/${o.id}`} className="text-[var(--acento)] hover:underline num">
                      {codigo('oferta', o.numero)}
                    </Link>{' '}
                    · {o.cliente.nombre} · {ETIQUETA_ESTADO_OFERTA[o.estado as EstadoOferta] ?? o.estado}
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap gap-3 pt-1">
              <form action={nuevaVersionCosteo.bind(null, c.id)}>
                <button className="btn btn-neutro !py-1 !text-xs">Nueva versión</button>
              </form>
              {c.ofertas.length === 0 && (
                <form action={borrarCosteo.bind(null, c.id)}>
                  <button className="text-xs text-[var(--texto-suave)] underline">Borrar costeo</button>
                </form>
              )}
            </div>
          </section>
        </div>

        <div className="space-y-5">
          {fijo && (
            <p className="panel p-4 text-sm text-[var(--texto-suave)]">
              Este costeo sostiene una oferta que el cliente ya recibió, así que quedó fijo. Para cambiar un costo o el dólar, haz una nueva versión y cámbiale el costeo a un borrador de oferta.
            </p>
          )}
          <fieldset disabled={fijo} className="space-y-5 min-w-0">
            <FormAccion accion={guardarCosteo.bind(null, c.id)} etiqueta="Guardar" clase="panel p-4 grid gap-3 sm:grid-cols-2">
              <h2 className="font-semibold text-sm sm:col-span-2">Supuestos</h2>
              <label className="text-sm space-y-1 sm:col-span-2">
                <span className="font-medium">Nombre</span>
                <input name="nombre" className="campo" defaultValue={c.nombre} />
              </label>
              {campo(
                'tipoCambio',
                'Dólar observado',
                c.tipoCambio != null ? numero(c.tipoCambio, 2) : null,
                c.tipoCambio != null && c.tipoCambioFecha && c.tipoCambioFuente
                  ? `${origenDolar({ fecha: c.tipoCambioFecha, fuente: c.tipoCambioFuente })}. Queda congelado en el costeo`
                  : 'Pesos por dólar, el del día: queda congelado en el costeo'
              )}
              {campo('contenedores', 'Contenedores', c.contenedores, 'Multiplica los costos marcados «por contenedor»')}
              {campo('incertidumbrePrecio', 'Rango del precio (± %)', numero(c.incertidumbrePrecio * 100, 0), 'Si la cotización no está firme. 0: un solo número')}
              {campo('incertidumbreCostos', 'Rango de los costos (± %)', numero(c.incertidumbreCostos * 100, 0), 'Si el flete o la aduana son de referencia')}
              <label className="text-sm space-y-1">
                <span className="font-medium">Entra por</span>
                <select name="viaZonaFranca" className="campo" defaultValue={c.viaZonaFranca ? 'si' : 'no'}>
                  <option value="no">Aduana normal: arancel del producto e IVA</option>
                  <option value="si">Zona franca: 0,5% parejo, sin IVA</option>
                </select>
              </label>
              {campo('notas', 'Notas', c.notas, undefined, false)}
            </FormAccion>

            <section className="panel p-4 space-y-3" aria-label="Productos">
              <div>
                <h2 className="font-semibold text-sm">Productos</h2>
                <p className="text-xs text-[var(--texto-tenue)]">
                  Precio copiado de la cotización: si después se corrige, el costeo sigue diciendo lo que se calculó. Arancel en %, se escribe 6 y no 0,06.
                  {sugerido ? ` Sugerido por el origen del proveedor: ${sugerido.origen}.` : ''}
                </p>
              </div>
              <FormAccion accion={guardarItemsCosteo.bind(null, c.id)} etiqueta="Guardar productos" clase="space-y-3">
                <div className="scroll-x">
                  <table className="tabla">
                    <thead>
                      <tr>
                        <th>Producto</th>
                        <th className="text-right">Cantidad</th>
                        <th>Unidad</th>
                        <th className="text-right">Precio unit.</th>
                        <th>Moneda</th>
                        <th>Incoterm</th>
                        <th className="text-right">Arancel %</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...c.items, ...Array.from({ length: FILAS_NUEVAS }, () => null)].map((i, k) => (
                        <tr key={i?.id ?? `nuevo-${k}`}>
                          <td>
                            <input name="nombre" className="campo min-w-48" defaultValue={i?.nombre ?? ''} aria-label="Producto" />
                          </td>
                          <td>
                            <input name="cantidad" className="campo num text-right w-24" inputMode="decimal" defaultValue={i ? numero(i.cantidad, i.cantidad % 1 ? 3 : 0) : ''} aria-label="Cantidad" />
                          </td>
                          <td>
                            <input name="unidad" className="campo w-24" defaultValue={i?.unidad ?? ''} aria-label="Unidad" />
                          </td>
                          <td>
                            <input name="precioUnitario" className="campo num text-right w-32" inputMode="decimal" defaultValue={i ? numero(i.precioUnitario, 2) : ''} aria-label="Precio unitario" />
                          </td>
                          <td>
                            <select name="moneda" className="campo min-w-20" defaultValue={i?.moneda ?? 'USD'} aria-label="Moneda">
                              <option value="USD">USD</option>
                              <option value="CLP">CLP</option>
                            </select>
                          </td>
                          <td>
                            <select name="incoterm" className="campo min-w-20" defaultValue={i?.incoterm ?? c.items[0]?.incoterm ?? 'FOB'} aria-label="Incoterm">
                              {INCOTERMS.map((x) => (
                                <option key={x} value={x}>
                                  {x}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td>
                            <input name="arancel" className="campo num text-right w-20" inputMode="decimal" defaultValue={i ? numero(i.arancel * 100, (i.arancel * 100) % 1 ? 1 : 0) : sugerido ? numero(sugerido.tasa * 100, 0) : '6'} aria-label="Arancel %" />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </FormAccion>
            </section>

            <section className="panel p-4 space-y-3" aria-label="Costos">
              <div>
                <h2 className="font-semibold text-sm">Costos de la importación</h2>
                <p className="text-xs text-[var(--texto-tenue)]">
                  Lo que pagas tú según el incoterm, en la etapa del viaje donde ocurre. Un % se calcula sobre el FOB, CFR o CIF de la carga. «Por contenedor» se multiplica por {c.contenedores}. El arancel y el IVA no se escriben: los calcula el costeo.
                </p>
              </div>
              <datalist id="sugerencias-costos">
                {SUGERENCIAS.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
              <FormAccion accion={guardarCostosCosteo.bind(null, c.id)} etiqueta="Guardar costos" clase="space-y-3">
                <div className="scroll-x">
                  <table className="tabla">
                    <thead>
                      <tr>
                        <th>Etapa</th>
                        <th>Costo</th>
                        <th>Es</th>
                        <th className="text-right">Monto</th>
                        <th>Moneda</th>
                        <th>Cuenta</th>
                        <th className="text-right">= US$</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...c.costos, ...Array.from({ length: FILAS_NUEVAS }, () => null)].map((x, k) => (
                        <tr key={x?.id ?? `nuevo-${k}`}>
                          <td>
                            <select name="etapa" className="campo min-w-52" defaultValue={x?.etapa ?? 'FLETE'} aria-label="Etapa">
                              {ETAPAS_EDITABLES.map((e) => (
                                <option key={e} value={e}>
                                  {STAGE_LABEL[e]}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td>
                            <input name="descripcion" list="sugerencias-costos" className="campo min-w-48" defaultValue={x?.descripcion ?? ''} aria-label="Costo" />
                          </td>
                          <td>
                            <select name="base" className="campo min-w-28" defaultValue={x?.base ?? 'MONTO'} aria-label="Monto o porcentaje">
                              {Object.entries(BASES).map(([v, t]) => (
                                <option key={v} value={v}>
                                  {t}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td>
                            <input name="monto" className="campo num text-right w-28" inputMode="decimal" defaultValue={x ? numero(x.monto, x.monto % 1 ? 2 : 0) : ''} aria-label="Monto" />
                          </td>
                          <td>
                            <select name="moneda" className="campo min-w-20" defaultValue={x?.moneda ?? 'USD'} aria-label="Moneda">
                              <option value="USD">USD</option>
                              <option value="CLP">CLP</option>
                            </select>
                          </td>
                          <td>
                            <select name="porContenedor" className="campo min-w-36" defaultValue={x?.porContenedor ? 'si' : 'no'} aria-label="Por contenedor">
                              <option value="no">Total</option>
                              <option value="si">Por contenedor</option>
                            </select>
                          </td>
                          <td className="text-right num text-sm">{x && r?.porCosto[x.id] != null ? numero(r.porCosto[x.id], 2) : ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </FormAccion>
            </section>
          </fieldset>
        </div>
      </div>
    </div>
  )
}
