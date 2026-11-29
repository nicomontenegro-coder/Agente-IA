import Link from 'next/link'
import { notFound } from 'next/navigation'

import { Encabezado, Volver } from '@/componentes/ui'
import FormAccion from '@/componentes/form-accion'
import TablaInteractiva from '@/componentes/tabla-interactiva'
import { db } from '@/lib/db'
import { fecha, numero } from '@/lib/formato'
import { vigencia, pisoDeVenta, precioCanal, margenConDescuento } from '@/lib/lista-venta'
import { leerListaVenta } from '@/lib/lista-venta-db'
import { guardarListaVenta } from '@/app/acciones/precios'

export const dynamic = 'force-dynamic'

const fmt = (x: number | null | undefined) => (x == null ? '' : String(x).replace('.', ','))

/** La lista de venta por dentro: parámetros, costos y márgenes. El cliente ve solo el documento impreso. */
export default async function PaginaListaVenta({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const leida = await leerListaVenta(id)
  if (!leida) notFound()
  const { v, items, familiasSueltas: familias, filas } = leida
  const l = v.listaPrecios
  const [todosLosCanales, todasLasClases] = await Promise.all([
    db.canalVenta.findMany({ orderBy: [{ posicion: 'asc' }, { nombre: 'asc' }] }),
    db.clase.findMany({ include: { atributos: { orderBy: { posicion: 'asc' } } } })
  ])
  // Todas las clases de la base, en el orden de la lista y luego las que no tiene: una clase nueva aparece sin migrar nada.
  const clases = [
    ...leida.clases.map((c) => ({ ...c.clase, venta: c as { margenPct: number | null; unidadVenta: string | null; contenido: number | null } | null })),
    ...todasLasClases.filter((c) => !leida.clases.some((x) => x.claseId === c.id)).map((c) => ({ ...c, venta: null }))
  ]
  const enlazados = (claseId: string) => items.filter((i) => i.producto?.claseId === claseId)
  // Los atributos que pueden distinguir un margen: los de opciones (inserto, tipo, material).
  const atributosExc = clases.flatMap((c) => c.atributos.filter((a) => a.tipo === 'OPCION').map((a) => ({ clase: c, a })))
  const sinEnlazar = items.filter((i) => !i.producto?.claseId).length
  const margenes = [
    ...clases.filter((c) => c.venta?.margenPct != null).map((c) => ({ nombre: c.nombre, margenPct: c.venta!.margenPct! })),
    ...v.excepciones.map((e) => ({ nombre: `${e.clase.nombre} ${e.atributo} ${e.valor}`, margenPct: e.margenPct })),
    ...familias.filter((f) => f.margenPct != null).map((f) => ({ nombre: f.familia, margenPct: f.margenPct! }))
  ]
  const vig = vigencia(l.fecha, l.validezDias)
  const faltaTc = v.tipoCambio == null

  return (
    <div className="space-y-5">
      <Volver href={`/precios/${l.id}`}>Lista de {l.proveedor.nombre}</Volver>
      <Encabezado titulo={v.titulo} descripcion={`Desde la lista de ${l.proveedor.nombre} del ${fecha(l.fecha)} · ${l.incoterm ?? ''} ${l.lugar ?? ''} · ${l.moneda}`} />
      {vig.vencida && <p className="text-sm text-[var(--alerta)]">La lista del proveedor venció el {fecha(vig.vence!)}: confirma sus precios antes de ofrecer.</p>}

      <FormAccion accion={guardarListaVenta.bind(null, v.id)} etiqueta="Guardar" clase="space-y-4">
        <section className="panel p-5 grid gap-3 sm:grid-cols-2">
          <label className="text-sm space-y-1 sm:col-span-2">
            <span className="font-medium">Título</span>
            <input name="titulo" className="campo" defaultValue={v.titulo} placeholder="Preventa tubería PPR — llegada marzo 2027" />
          </label>
          <label className="text-sm space-y-1">
            <span className="font-medium">Tipo de cambio (CLP por USD)</span>
            <input name="tipoCambio" className="campo num" inputMode="decimal" defaultValue={fmt(v.tipoCambio)} placeholder="950" />
          </label>
          <label className="text-sm space-y-1">
            <span className="font-medium">Factor de internación</span>
            <input name="factor" className="campo num" inputMode="decimal" defaultValue={fmt(v.factor)} placeholder="1,45" />
            <span className="block text-xs text-[var(--texto-tenue)]">Costo puesto en bodega ÷ FOB, de un costeo real.</span>
          </label>
          <label className="text-sm space-y-1">
            <span className="font-medium">De dónde sale el factor</span>
            <input name="factorOrigen" className="campo" defaultValue={v.factorOrigen ?? ''} placeholder="Costeo embarque octubre (Excel)" />
          </label>
          <label className="text-sm space-y-1">
            <span className="font-medium">Margen mínimo %</span>
            <input name="margenMinimo" className="campo num" inputMode="decimal" defaultValue={fmt(v.margenMinimoPct)} placeholder="35" />
            <span className="block text-xs text-[var(--texto-tenue)]">El piso al negociar: fija el precio mínimo y el descuento máximo de cada producto.</span>
          </label>
          <label className="text-sm space-y-1">
            <span className="font-medium">Validez de la lista de venta (días)</span>
            <input name="validezDias" className="campo num" inputMode="numeric" defaultValue={v.validezDias ?? ''} />
          </label>
          <label className="text-sm space-y-1">
            <span className="font-medium">Entrega</span>
            <input name="entrega" className="campo" defaultValue={v.entrega ?? ''} placeholder="Llegada estimada a bodega en Santiago: marzo 2027" />
          </label>
          <label className="text-sm space-y-1">
            <span className="font-medium">Condiciones</span>
            <input name="condiciones" className="campo" defaultValue={v.condiciones ?? ''} placeholder="Reserva con 30% de anticipo, saldo contra entrega" />
          </label>
        </section>

        <section className="panel scroll-x">
          <h2 className="font-semibold text-sm px-4 pt-3 pb-1">Margen y unidad de venta por clase</h2>
          <p className="px-4 pb-2 text-xs text-[var(--texto-tenue)]">
            Para los productos enlazados a la base de productos. Margen sobre el precio de venta (65 da 65%). Si la clase no se vende en la unidad del proveedor, indica la unidad de venta y cuánto trae: tira de 4 m = 4 m. Sin margen, la clase no se ofrece.
          </p>
          <table className="tabla">
            <thead>
              <tr>
                <th>Clase</th>
                <th className="text-right">Margen %</th>
                <th>Se vende por</th>
                <th className="text-right">Trae</th>
              </tr>
            </thead>
            <tbody>
              {clases.map((c) => {
                const suyos = enlazados(c.id)
                const unidad = suyos[0]?.unidad ?? ''
                return (
                  <tr key={c.id}>
                    <td>
                      {c.nombre}
                      <input type="hidden" name="claseId" value={c.id} />
                      <div className="text-xs text-[var(--texto-tenue)]">{suyos.length > 0 ? `${suyos.length} productos enlazados · proveedor cotiza por ${unidad}` : 'sin productos enlazados en esta lista'}</div>
                    </td>
                    <td className="text-right">
                      <input name="claseMargen" className="campo num w-20 ml-auto" inputMode="decimal" defaultValue={fmt(c.venta?.margenPct)} placeholder="65" aria-label={`Margen de ${c.nombre}`} />
                    </td>
                    <td>
                      <input name="claseUnidad" className="campo w-36" defaultValue={c.venta?.unidadVenta ?? ''} placeholder={unidad} aria-label={`Unidad de venta de ${c.nombre}`} />
                    </td>
                    <td className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <input name="claseContenido" className="campo num w-20" inputMode="decimal" defaultValue={fmt(c.venta?.contenido)} aria-label={`Cuánto trae cada unidad de venta de ${c.nombre}`} />
                        <span className="text-sm text-[var(--texto-suave)]">{unidad}</span>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <h3 className="font-semibold text-sm px-4 pt-4 pb-1">Excepciones de margen</h3>
          <p className="px-4 pb-2 text-xs text-[var(--texto-tenue)]">Otro margen para los productos de una clase con un atributo: los fittings con inserto de bronce, por ejemplo. Ganan sobre el margen de la clase.</p>
          <table className="tabla">
            <thead>
              <tr>
                <th>Clase y atributo</th>
                <th>Valor</th>
                <th className="text-right">Margen %</th>
              </tr>
            </thead>
            <tbody>
              {[...v.excepciones, null, null].map((e, k) => (
                <tr key={e?.id ?? `nueva-${k}`}>
                  <td>
                    <select
                      name="excAtributo"
                      className="campo"
                      defaultValue={e ? `${e.claseId}|${e.atributo}` : ''}
                      aria-label={`Atributo de la excepción ${k + 1}`}
                    >
                      <option value="">—</option>
                      {atributosExc.map(({ clase, a }) => (
                        <option key={`${clase.id}|${a.clave}`} value={`${clase.id}|${a.clave}`}>
                          {clase.nombre} · {a.nombre}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input name="excValor" className="campo" list="valores-excepcion" defaultValue={e?.valor ?? ''} placeholder={k === 0 ? 'bronce' : ''} aria-label={`Valor de la excepción ${k + 1}`} />
                  </td>
                  <td className="text-right">
                    <input name="excMargen" className="campo num w-20 ml-auto" inputMode="decimal" defaultValue={fmt(e?.margenPct)} placeholder={k === 0 ? '55' : ''} aria-label={`Margen de la excepción ${k + 1}`} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <datalist id="valores-excepcion">
            {[...new Set(atributosExc.flatMap(({ a }) => (a.opciones ?? '').split(',').map((o) => o.trim()).filter(Boolean)))].map((o) => (
              <option key={o} value={o} />
            ))}
          </datalist>
        </section>

        {familias.length > 0 && (
          <section className="panel scroll-x">
            <h2 className="font-semibold text-sm px-4 pt-3 pb-1">Sin clasificar: por familia del proveedor</h2>
            <p className="px-4 pb-2 text-xs text-[var(--texto-tenue)]">
              {sinEnlazar} productos de la lista no están enlazados a la base de productos: se venden según la familia que les puso el proveedor.{' '}
              <Link href={`/precios/${l.id}/productos`} className="text-[var(--acento)] underline">
                Revisar y enlazar
              </Link>
            </p>
            <table className="tabla">
              <thead>
                <tr>
                  <th>Familia del proveedor</th>
                  <th className="text-right">Margen %</th>
                  <th>Se vende por</th>
                  <th className="text-right">Trae</th>
                </tr>
              </thead>
              <tbody>
                {familias.map((f) => {
                  const sueltos = items.filter((i) => i.familia === f.familia && !i.producto?.claseId)
                  const unidad = sueltos[0]?.unidad ?? ''
                  return (
                    <tr key={f.id}>
                      <td>
                        {f.familia}
                        <input type="hidden" name="familia" value={f.familia} />
                        <div className="text-xs text-[var(--texto-tenue)]">{sueltos.length} sin enlazar · proveedor cotiza por {unidad}</div>
                      </td>
                      <td className="text-right">
                        <input name="margen" className="campo num w-20 ml-auto" inputMode="decimal" defaultValue={fmt(f.margenPct)} placeholder="35" aria-label={`Margen de ${f.familia}`} />
                      </td>
                      <td>
                        <input name="unidadVenta" className="campo w-36" defaultValue={f.unidadVenta ?? ''} placeholder={unidad} aria-label={`Unidad de venta de ${f.familia}`} />
                      </td>
                      <td className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <input name="contenido" className="campo num w-20" inputMode="decimal" defaultValue={fmt(f.contenido)} aria-label={`Cuánto trae cada unidad de venta de ${f.familia}`} />
                          <span className="text-sm text-[var(--texto-suave)]">{unidad}</span>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </section>
        )}
        <section className="panel scroll-x">
          <h2 className="font-semibold text-sm px-4 pt-3 pb-1">Canales de venta</h2>
          <p className="px-4 pb-2 text-xs text-[var(--texto-tenue)]">Descuento sobre el precio de lista para cada canal. No puede dejar el margen bajo el mínimo en ningún producto. Los canales se agregan en Ajustes.</p>
          <table className="tabla">
            <thead>
              <tr>
                <th>Canal</th>
                <th className="text-right">Descuento %</th>
              </tr>
            </thead>
            <tbody>
              {[...v.canales, null, null].map((c, k) => (
                <tr key={c?.id ?? `nuevo-${k}`}>
                  <td>
                    <select name="canalId" className="campo" defaultValue={c?.canalId ?? ''} aria-label={`Canal ${k + 1}`}>
                      <option value="">—</option>
                      {todosLosCanales.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.nombre}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="text-right">
                    <input name="canalDescuento" className="campo num w-24 ml-auto" inputMode="decimal" defaultValue={fmt(c?.descuentoPct)} placeholder={k === 0 ? '30' : '15'} aria-label={`Descuento del canal ${k + 1}`} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </FormAccion>

      <section className="panel scroll-x">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[var(--borde)]">
          <div>
            <h2 className="font-semibold text-sm">Precios calculados · {filas.length} de {l.items.length} productos</h2>
            <p className="text-xs text-[var(--texto-tenue)]">Uso interno: costos, márgenes, precio mínimo y descuento máximo no aparecen en el documento para clientes.</p>
          </div>
          {filas.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <Link href={`/imprimir/lista/${v.id}`} className="btn btn-primario">
                Documento para clientes
              </Link>
              {v.canales.map((c) => (
                <Link key={c.id} href={`/imprimir/lista/${v.id}?canal=${c.id}`} className="btn btn-neutro">
                  {c.canal.nombre}
                </Link>
              ))}
            </div>
          )}
        </div>
        {faltaTc || v.factor == null ? (
          <p className="px-4 py-3 text-sm text-[var(--texto-suave)]">Ingresa el tipo de cambio, el factor de internación y su origen.</p>
        ) : filas.length === 0 ? (
          <p className="px-4 py-3 text-sm text-[var(--texto-suave)]">Ingresa el margen de al menos una clase o familia.</p>
        ) : (
          <>
          <TablaInteractiva
            filtrarPor="seccion"
            etiquetaFiltro="Sección"
            archivo={`Lista de venta ${v.titulo}`}
            columnas={[
              { clave: 'producto', titulo: 'Producto' },
              { clave: 'medida', titulo: 'Medida' },
              { clave: 'vende', titulo: 'Vende por' },
              { clave: 'fob', titulo: `FOB ${l.moneda}`, derecha: true },
              { clave: 'landed', titulo: 'Landed CLP', derecha: true },
              { clave: 'lista', titulo: 'Precio lista', derecha: true, destacada: true },
              ...v.canales.map((c) => ({ clave: `canal-${c.id}`, titulo: `${c.canal.nombre} −${numero(c.descuentoPct, c.descuentoPct % 1 ? 1 : 0)}%`, derecha: true })),
              ...(v.margenMinimoPct != null
                ? [
                    { clave: 'minimo', titulo: 'Precio mínimo', derecha: true },
                    { clave: 'desc', titulo: 'Desc. máx.', derecha: true }
                  ]
                : []),
              { clave: 'margen', titulo: 'Margen', derecha: true },
              { clave: 'origen', titulo: 'Margen según' }
            ]}
            filas={filas.map((f, k) => {
              const piso = v.margenMinimoPct != null ? pisoDeVenta(f.landedClp, f.precioClp, v.margenMinimoPct) : null
              return {
                id: String(k),
                seccion: f.seccion,
                celdas: {
                  producto: { texto: f.nombreVenta, valor: f.nombreVenta },
                  medida: { texto: f.medidaVenta || '—', valor: f.medidaVenta },
                  margen: { texto: `${numero(f.margenPct, f.margenPct % 1 ? 1 : 0)}%`, valor: f.margenPct },
                  origen: { texto: f.origen, valor: f.origen },
                  vende: { texto: f.unidadVenta, valor: f.unidadVenta },
                  fob: { texto: numero(f.fobVenta, 3), valor: f.fobVenta },
                  landed: { texto: numero(f.landedClp, 0), valor: f.landedClp },
                  lista: { texto: numero(f.precioClp, 0), valor: f.precioClp },
                  ...Object.fromEntries(v.canales.map((c) => [`canal-${c.id}`, { texto: numero(precioCanal(f.precioClp, c.descuentoPct), 0), valor: precioCanal(f.precioClp, c.descuentoPct) }])),
                  ...(piso
                    ? {
                        minimo: { texto: numero(piso.precioMinimo, 0), valor: piso.precioMinimo },
                        desc: { texto: `${numero(piso.descuentoMaxPct, 1)}%`, valor: piso.descuentoMaxPct }
                      }
                    : {})
                }
              }
            })}
          />
          {v.canales.length > 0 && (
            <p className="px-4 py-2 text-xs text-[var(--texto-tenue)]">
              Margen que deja cada canal:{' '}
              {margenes.map((f) => `${f.nombre} ${v.canales.map((c) => `${c.canal.nombre} ${margenConDescuento(f.margenPct, c.descuentoPct).toLocaleString('es-CL')}%`).join(', ')}`).join(' · ')}
            </p>
          )}
          </>
        )}
      </section>
    </div>
  )
}
