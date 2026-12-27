import Link from 'next/link'

import { Encabezado, Chip } from '@/componentes/ui'
import AgenteFlotante from '@/componentes/agente-flotante'
import { db } from '@/lib/db'
import { fecha } from '@/lib/formato'
import { hayLectorIa } from '@/lib/leer-cotizacion'
import { TIPOS_PROPUESTA, HERRAMIENTAS, type TipoPropuesta } from '@/lib/agente-reglas'
import { CONTEXTO } from '@/lib/agente'
import { aprobarPropuestaAgente, descartarPropuestaAgente } from '@/app/acciones/agente'

export const dynamic = 'force-dynamic'

const NIVEL = { LEER: 'Consulta', CALCULAR: 'Calcula', BORRADOR: 'Borrador', PROPONER: 'Propone' } as const

export default async function PaginaAgente() {
  const [pendientes, resueltas, deListas] = await Promise.all([
    db.propuesta.findMany({ where: { contexto: CONTEXTO, estado: 'PENDIENTE' }, orderBy: { creadoEn: 'asc' } }),
    db.propuesta.findMany({ where: { contexto: CONTEXTO, estado: { not: 'PENDIENTE' } }, orderBy: { resueltaEn: 'desc' }, take: 10 }),
    db.propuesta.findMany({ where: { contexto: { startsWith: 'lista:' }, estado: 'PENDIENTE' } })
  ])
  return (
    <div className="space-y-5">
      <Encabezado titulo="Agente" descripcion="Un solo agente para toda la app. Consulta, calcula y prepara borradores solo; lo que va a terceros, compromete precio o plata, o cambia datos maestros, te lo propone aquí." />
      <div className="grid gap-5 lg:grid-cols-[1fr_380px] items-start">
        <div className="space-y-5 min-w-0">
          <section id="propuestas" className="panel" aria-label="Propuestas">
            <h2 className="px-4 pt-4 font-semibold">
              {pendientes.length + deListas.length === 0
                ? 'No hay propuestas esperando'
                : `${pendientes.length + deListas.length} ${pendientes.length + deListas.length === 1 ? 'propuesta espera' : 'propuestas esperan'} tu aprobación`}
            </h2>
            <p className="px-4 text-xs text-[var(--texto-tenue)]">Aprobar corre la misma acción que la pantalla, con sus validaciones. Si falla, la propuesta queda aquí con el motivo.</p>
            <ul className="divide-y divide-[var(--borde)]">
              {pendientes.map((p) => {
                const t = TIPOS_PROPUESTA[p.tipo as TipoPropuesta]
                return (
                  <li key={p.id} className="p-4 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Chip tono="neutro">{t?.etiqueta ?? p.tipo}</Chip>
                      <span className="text-xs text-[var(--texto-tenue)]">{fecha(p.creadoEn)}</span>
                    </div>
                    <p className="text-sm font-medium">{p.descripcion}</p>
                    {t && <p className="text-xs text-[var(--texto-suave)]">Pide aprobación porque {t.porQue}.</p>}
                    {p.resultado && <p className="text-xs text-[var(--malo)]">{p.resultado}</p>}
                    <div className="flex gap-2">
                      <form action={aprobarPropuestaAgente.bind(null, p.id)}>
                        <button className="btn btn-primario">Aprobar</button>
                      </form>
                      <form action={descartarPropuestaAgente.bind(null, p.id)}>
                        <button className="btn btn-neutro">Descartar</button>
                      </form>
                    </div>
                  </li>
                )
              })}
              {deListas.map((p) => (
                <li key={p.id} className="p-4 text-sm">
                  <Chip tono="neutro">Cambio a una lista de precios</Chip> {p.descripcion} ·{' '}
                  <Link href={`/precios/${p.contexto.slice('lista:'.length)}`} className="text-[var(--acento)] underline">
                    revisar en la lista
                  </Link>
                </li>
              ))}
            </ul>
          </section>
          {resueltas.length > 0 && (
            <section className="panel" aria-label="Resueltas">
              <h2 className="px-4 pt-4 font-semibold text-sm">Últimas resueltas</h2>
              <ul className="divide-y divide-[var(--borde)]">
                {resueltas.map((p) => (
                  <li key={p.id} className="p-4 text-sm flex flex-wrap gap-2 items-center">
                    <Chip tono={p.estado === 'APLICADA' ? 'ok' : 'neutro'}>{p.estado === 'APLICADA' ? 'Aprobada' : 'Descartada'}</Chip>
                    <span>{p.descripcion}</span>
                    {p.resultado && <span className="text-xs text-[var(--texto-tenue)]">{p.resultado}</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section className="panel p-4 space-y-2" aria-label="Qué puede hacer">
            <h2 className="font-semibold text-sm">Qué puede hacer</h2>
            <ul className="text-sm grid sm:grid-cols-2 gap-x-6 gap-y-1">
              {Object.entries(HERRAMIENTAS).map(([n, h]) => (
                <li key={n}>
                  <span className="text-xs text-[var(--texto-tenue)]">
                    {NIVEL[h.nivel]} · {h.modulo}
                  </span>{' '}
                  {h.descripcion}
                </li>
              ))}
            </ul>
            <p className="text-xs text-[var(--texto-tenue)]">
              Todo lo que hace queda en la{' '}
              <Link href="/reportes/bitacora-agente" className="text-[var(--acento)] underline">
                bitácora del agente
              </Link>
              .
            </p>
          </section>
        </div>
        {/* En el teléfono la conversación va primero: es a lo que se viene. */}
        <div className="order-first lg:order-none lg:sticky lg:top-20">
          {hayLectorIa() ? <AgenteFlotante incrustado /> : <p className="panel p-4 text-sm text-[var(--texto-suave)]">El agente no está disponible en este servidor: falta la clave de la IA.</p>}
        </div>
      </div>
    </div>
  )
}
