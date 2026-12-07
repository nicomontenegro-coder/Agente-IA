import Link from 'next/link'

import { Encabezado } from '@/componentes/ui'
import FormAccion from '@/componentes/form-accion'
import TablaInteractiva from '@/componentes/tabla-interactiva'
import { db } from '@/lib/db'
import { codigo } from '@/lib/codigos'
import { fecha, numero } from '@/lib/formato'
import { precioOferta, venceOferta, ETIQUETA_ESTADO_OFERTA, type EstadoOferta } from '@/lib/ofertas'
import { crearOferta } from '@/app/acciones/ofertas'
import { INCLUDE_COSTEO, INCLUDE_PRECIO_OFERTA, landedDeCosteo, costoDeOferta } from '@/lib/costeo-db'

export const dynamic = 'force-dynamic'

export default async function PaginaOfertas({ searchParams }: { searchParams: Promise<{ costeo?: string; cliente?: string }> }) {
  const { costeo, cliente } = await searchParams
  const [ofertas, clientes, costeos] = await Promise.all([
    db.oferta.findMany({ orderBy: { numero: 'desc' }, include: { cliente: true, ...INCLUDE_PRECIO_OFERTA } }),
    db.cliente.findMany({ orderBy: { nombre: 'asc' }, select: { id: true, nombre: true } }),
    db.costeo.findMany({ orderBy: { numero: 'desc' }, include: INCLUDE_COSTEO })
  ])
  const hoy = new Date()
  return (
    <div className="space-y-5">
      <Encabezado titulo="Ofertas" descripcion="Lo que se le cotiza al cliente, en pesos. Nace del costeo y se imprime sin costos ni proveedor." />

      <section className="panel p-4 space-y-3" aria-label="Nueva oferta">
        <h2 className="font-semibold text-sm">Nueva oferta</h2>
        {costeos.length === 0 ? (
          <p className="text-sm text-[var(--texto-suave)]">
            Primero haz el costeo en{' '}
            <Link href="/costeos" className="text-[var(--acento)] underline">
              Costeos
            </Link>
            : de ahí sale el landed.
          </p>
        ) : clientes.length === 0 ? (
          <p className="text-sm text-[var(--texto-suave)]">
            Primero agrega el cliente en{' '}
            <Link href="/clientes/nuevo" className="text-[var(--acento)] underline">
              Clientes
            </Link>
            .
          </p>
        ) : (
          <FormAccion accion={crearOferta} etiqueta="Crear borrador" clase="grid gap-3 sm:grid-cols-3 items-end">
            <label className="text-sm space-y-1">
              <span className="font-medium">Cliente</span>
              <select name="clienteId" className="campo" defaultValue={cliente ?? ''} required>
                <option value="" disabled>
                  Elegir…
                </option>
                {clientes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm space-y-1">
              <span className="font-medium">Desde el costeo</span>
              <select name="costeoId" className="campo" defaultValue={costeo ?? ''} required>
                <option value="" disabled>
                  Elegir…
                </option>
                {costeos.map((c) => {
                  const l = landedDeCosteo(c)
                  return (
                    <option key={c.id} value={c.id}>
                      {codigo('costeo', c.numero)} · {c.nombre} · {l ? `landed US$ ${numero(l.usd, 0)}` : 'incompleto'}
                    </option>
                  )
                })}
              </select>
            </label>
            <label className="text-sm space-y-1">
              <span className="font-medium">Título para el cliente</span>
              <input name="titulo" className="campo" placeholder="Galpón de acero para recinto deportivo" />
            </label>
            <p className="text-xs text-[var(--texto-tenue)] sm:col-span-3">Del costeo salen el landed y el dólar; de su cotización, lo que se entrega y la validez; de tu última oferta, el margen y las condiciones. Todo se corrige en el borrador.</p>
          </FormAccion>
        )}
      </section>

      <section className="panel">
        {ofertas.length === 0 ? (
          <p className="p-4 text-sm text-[var(--texto-suave)]">Sin ofertas todavía.</p>
        ) : (
          <TablaInteractiva
            filtrarPor="estado"
            etiquetaFiltro="Estado"
            archivo="Ofertas"
            columnas={[
              { clave: 'codigo', titulo: 'Oferta' },
              { clave: 'cliente', titulo: 'Cliente' },
              { clave: 'titulo', titulo: 'Qué' },
              { clave: 'total', titulo: 'Total con IVA', derecha: true },
              { clave: 'estado', titulo: 'Estado' },
              { clave: 'vence', titulo: 'Vale hasta' }
            ]}
            filas={ofertas.map((o) => {
              const p = precioOferta(costoDeOferta(o))
              const vence = venceOferta(o.fecha, o.validezDias)
              const vencida = o.estado === 'ENVIADA' && vence < hoy
              const estado = ETIQUETA_ESTADO_OFERTA[o.estado as EstadoOferta] ?? o.estado
              return {
                id: o.id,
                celdas: {
                  codigo: { texto: codigo('oferta', o.numero)!, valor: o.numero, sub: fecha(o.fecha) },
                  cliente: { texto: o.cliente.nombre, valor: o.cliente.nombre },
                  titulo: { texto: o.titulo, valor: o.titulo },
                  total: { texto: p ? `$${numero(p.total, 0)}` : 'sin precio', valor: p?.total ?? null },
                  estado: { texto: estado, valor: estado, sub: vencida ? 'vencida' : undefined },
                  vence: { texto: fecha(vence), valor: vence.toISOString() }
                },
                enlace: `/ofertas/${o.id}`
              }
            })}
          />
        )}
      </section>
    </div>
  )
}
