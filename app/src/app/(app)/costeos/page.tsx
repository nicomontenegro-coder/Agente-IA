import { Encabezado } from '@/componentes/ui'
import FormAccion from '@/componentes/form-accion'
import TablaInteractiva from '@/componentes/tabla-interactiva'
import { db } from '@/lib/db'
import { codigo } from '@/lib/codigos'
import { fecha, numero } from '@/lib/formato'
import { INCLUDE_COSTEO, landedDeCosteo, costeoCongelado } from '@/lib/costeo-db'
import { crearCosteo } from '@/app/acciones/costeos'

export const dynamic = 'force-dynamic'

export default async function PaginaCosteos() {
  const [costeos, cotizaciones] = await Promise.all([
    db.costeo.findMany({
      orderBy: { numero: 'desc' },
      include: { ...INCLUDE_COSTEO, ofertas: { select: { estado: true } }, cotizacion: { include: { invitacion: { include: { compra: true, proveedor: true } } } } }
    }),
    db.cotizacion.findMany({ orderBy: { recibidaEl: 'desc' }, include: { invitacion: { include: { compra: true, proveedor: true } } } })
  ])
  return (
    <div className="space-y-5">
      <Encabezado titulo="Costeos" descripcion="El landed estimado de una cotización: precio del proveedor más flete, seguro, aduana, arancel y transporte hasta destino." />

      <section className="panel p-4 space-y-3" aria-label="Nuevo costeo">
        <h2 className="font-semibold text-sm">Nuevo costeo</h2>
        <FormAccion accion={crearCosteo} etiqueta="Crear costeo" clase="grid gap-3 sm:grid-cols-2 items-end">
          <label className="text-sm space-y-1">
            <span className="font-medium">Desde la cotización</span>
            <select name="cotizacionId" className="campo" defaultValue="">
              <option value="">Sin cotización: escribo los productos</option>
              {cotizaciones.map((c) => (
                <option key={c.id} value={c.id}>
                  {codigo('compra', c.invitacion.compra.numero)} · {c.invitacion.compra.titulo} · {c.invitacion.proveedor.nombreCorto ?? c.invitacion.proveedor.nombre}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm space-y-1">
            <span className="font-medium">Nombre</span>
            <input name="nombre" className="campo" placeholder="Galpón Puerto Natales · Xinghe" />
          </label>
          <p className="text-xs text-[var(--texto-tenue)] sm:col-span-2">De la cotización salen los productos y precios; del último costeo, el dólar, los contenedores y los costos, para corregir en vez de escribir de nuevo.</p>
        </FormAccion>
      </section>

      <section className="panel">
        {costeos.length === 0 ? (
          <p className="p-4 text-sm text-[var(--texto-suave)]">Sin costeos todavía. También se crean desde la compra, con «Costear» en cada cotización.</p>
        ) : (
          <TablaInteractiva
            filtrarPor="estado"
            etiquetaFiltro="Estado"
            archivo="Costeos"
            columnas={[
              { clave: 'codigo', titulo: 'Costeo' },
              { clave: 'nombre', titulo: 'Qué' },
              { clave: 'origen', titulo: 'Cotización' },
              { clave: 'landed', titulo: 'Landed US$', derecha: true },
              { clave: 'clp', titulo: 'Landed en pesos', derecha: true },
              { clave: 'estado', titulo: 'Estado' }
            ]}
            filas={costeos.map((c) => {
              const l = landedDeCosteo(c)
              const estado = costeoCongelado(c.ofertas) ? 'Fijo: oferta enviada' : 'Editable'
              return {
                id: c.id,
                celdas: {
                  codigo: { texto: codigo('costeo', c.numero)!, valor: c.numero, sub: fecha(c.fecha) },
                  nombre: { texto: c.nombre, valor: c.nombre },
                  origen: {
                    texto: c.cotizacion ? `${codigo('compra', c.cotizacion.invitacion.compra.numero)} · ${c.cotizacion.invitacion.proveedor.nombreCorto ?? c.cotizacion.invitacion.proveedor.nombre}` : '—',
                    valor: c.cotizacion?.invitacion.proveedor.nombre ?? null
                  },
                  landed: { texto: l ? numero(l.usd, 2) : 'incompleto', valor: l?.usd ?? null },
                  clp: { texto: l ? `$${numero(l.clp, 0)}` : '—', valor: l?.clp ?? null },
                  estado: { texto: estado, valor: estado }
                },
                enlace: `/costeos/${c.id}`
              }
            })}
          />
        )}
      </section>
    </div>
  )
}
