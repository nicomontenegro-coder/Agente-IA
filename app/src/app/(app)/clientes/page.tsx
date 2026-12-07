import Link from 'next/link'

import { Encabezado } from '@/componentes/ui'
import TablaInteractiva from '@/componentes/tabla-interactiva'
import { db } from '@/lib/db'
import { fecha } from '@/lib/formato'
import { ETIQUETA_ETAPA, etapaEfectiva } from '@/lib/embudo'

export const dynamic = 'force-dynamic'

export default async function PaginaClientes({ searchParams }: { searchParams: Promise<{ importados?: string; actualizados?: string }> }) {
  const { importados, actualizados } = await searchParams
  const clientes = await db.cliente.findMany({
    orderBy: { nombre: 'asc' },
    include: { canal: true, sucursales: { orderBy: { creadoEn: 'asc' } }, ofertas: { select: { numero: true, estado: true, fecha: true, validezDias: true } } }
  })
  return (
    <div className="space-y-5">
      <Encabezado titulo="Clientes" descripcion="Clientes y prospectos, su canal de venta y en qué etapa están." />
      <div className="flex flex-wrap gap-2">
        <Link href="/clientes/nuevo" className="btn btn-primario">
          Nuevo cliente
        </Link>
        <Link href="/clientes/importar" className="btn btn-neutro">
          Importar desde una tabla
        </Link>
      </div>
      {importados != null && (
        <p role="status" className="text-sm text-[var(--ok)]">
          Importación lista: {importados} {importados === '1' ? 'cliente nuevo' : 'clientes nuevos'}, {actualizados ?? 0} {actualizados === '1' ? 'actualizado' : 'actualizados'}.
        </p>
      )}
      <section className="panel">
        {clientes.length === 0 ? (
          <p className="p-4 text-sm text-[var(--texto-suave)]">Sin clientes todavía. Impórtalos desde una tabla o agrégalos uno por uno.</p>
        ) : (
          <TablaInteractiva
            filtrarPor="canal"
            etiquetaFiltro="Canal"
            archivo="Clientes"
            columnas={[
              { clave: 'cliente', titulo: 'Cliente' },
              { clave: 'canal', titulo: 'Canal' },
              { clave: 'ciudad', titulo: 'Sucursales' },
              { clave: 'etapa', titulo: 'Etapa' },
              { clave: 'proxima', titulo: 'Próxima acción' }
            ]}
            filas={clientes.map((c) => ({
              id: c.id,
              celdas: {
                cliente: { texto: c.nombre, valor: c.nombre, sub: [c.rut, c.contacto].filter(Boolean).join(' · ') || undefined },
                canal: { texto: c.canal?.nombre ?? '—', valor: c.canal?.nombre ?? 'Sin canal' },
                ciudad: { texto: c.sucursales.map((x) => x.ciudad).join(', ') || '—', valor: c.sucursales[0]?.ciudad ?? null },
                etapa: (() => {
                  // La etapa que dicen las ofertas, no solo la guardada: enviar una oferta lo deja en Cotizado.
                  const e = etapaEfectiva(c.etapa, c.ofertas)
                  return { texto: ETIQUETA_ETAPA[e.etapa], valor: e.etapa, sub: e.origen ?? undefined }
                })(),
                proxima: { texto: c.proximaAccion ?? '—', valor: c.proximaFecha ? c.proximaFecha.toISOString() : null, sub: c.proximaFecha ? fecha(c.proximaFecha) : undefined }
              },
              enlace: `/clientes/${c.id}`
            }))}
          />
        )}
      </section>
    </div>
  )
}
