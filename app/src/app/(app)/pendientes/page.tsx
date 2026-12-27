import Link from 'next/link'

import { Encabezado } from '@/componentes/ui'
import Copiar from '@/componentes/copiar'
import { fecha } from '@/lib/formato'
import { relojesDelDia, ETIQUETA_RELOJ, DIAS_PROXIMOS, type Pendiente } from '@/lib/relojes'
import { datosRelojes, plazosRelojes } from '@/lib/relojes-db'
import { bloquesHoy, type BloqueHoy } from '@/lib/hoy'
import { datosHoy } from '@/lib/reportes-db'

export const dynamic = 'force-dynamic'

const cuando = (p: Pendiente) =>
  p.diasAtraso === 0 ? 'Hoy' : p.diasAtraso > 0 ? `Hace ${p.diasAtraso} ${p.diasAtraso === 1 ? 'día' : 'días'}` : `En ${-p.diasAtraso} ${p.diasAtraso === -1 ? 'día' : 'días'}`

function Lista({ items }: { items: Pendiente[] }) {
  return (
    <ul className="divide-y divide-[var(--borde)]">
      {items.map((p) => (
        <li key={`${p.reloj}-${p.enlace}-${p.quien}`} className="p-4 flex flex-wrap gap-x-4 gap-y-1 items-start">
          <div className="w-24 shrink-0 text-sm">
            <div className={p.diasAtraso > 0 ? 'font-semibold text-[var(--malo)]' : 'font-semibold'}>{cuando(p)}</div>
            <div className="text-xs text-[var(--texto-tenue)]">{fecha(p.suena)}</div>
          </div>
          <div className="grow min-w-0 space-y-0.5">
            <div className="text-sm">
              <span className="font-medium">{ETIQUETA_RELOJ[p.reloj]}</span> · {p.quien}
            </div>
            <Link href={p.enlace} className="text-sm text-[var(--acento)] underline break-words">
              {p.que}
            </Link>
            <div className="text-xs text-[var(--texto-tenue)]">{p.origen}</div>
          </div>
          {p.codigo && (
            <div className="flex items-center gap-2 text-xs font-mono">
              {p.codigo} <Copiar texto={p.codigo} />
            </div>
          )}
        </li>
      ))}
    </ul>
  )
}

function Bloque({ b }: { b: BloqueHoy }) {
  return (
    <section className="panel" aria-label={b.titulo}>
      <h2 className="px-4 pt-4 font-semibold text-sm">
        {b.titulo} <span className="num text-[var(--texto-suave)]">· {b.items.length}</span>
      </h2>
      <p className="px-4 text-xs text-[var(--texto-tenue)]">{b.regla}</p>
      <ul className="divide-y divide-[var(--borde)]">
        {b.items.map((i, k) => (
          <li key={k} className="p-4 flex flex-wrap gap-x-4 gap-y-1 items-start">
            <div className="grow min-w-0 space-y-0.5">
              <Link href={i.enlace} className="text-sm text-[var(--acento)] underline break-words">
                {i.texto}
              </Link>
              <div className={`text-xs ${i.grave ? 'font-semibold text-[var(--malo)]' : 'text-[var(--texto-suave)]'}`}>{i.sub}</div>
            </div>
            {i.codigo && (
              <div className="flex items-center gap-2 text-xs font-mono">
                {i.codigo} <Copiar texto={i.codigo} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

export default async function PaginaHoy() {
  const hoy = new Date()
  const { sonaron, proximos } = relojesDelDia(await datosRelojes(), await plazosRelojes(), hoy)
  const bloques = bloquesHoy(await datosHoy(hoy), hoy)
  const graves = sonaron.length + bloques.flatMap((b) => b.items).filter((i) => i.grave).length
  const otros = bloques.flatMap((b) => b.items).filter((i) => !i.grave).length
  const titular =
    sonaron.length === 0 ? 'Nada atrasado hoy' : sonaron.length === 1 ? '1 espera ya pasó su plazo' : `${sonaron.length} esperas ya pasaron su plazo`
  return (
    <div className="space-y-5 max-w-4xl">
      <Encabezado
        titulo="Hoy"
        descripcion={
          graves + otros === 0
            ? 'Nada pide atención hoy. Lo que viene en la semana está abajo.'
            : `${graves} ${graves === 1 ? 'cosa atrasada o vencida' : 'cosas atrasadas o vencidas'}${otros ? ` y ${otros} por revisar` : ''}. Cada bloque dice qué regla lo hizo aparecer y lleva a donde se resuelve.`
        }
      />
      <section className="panel" aria-label="Sonaron">
        <h2 className="px-4 pt-4 font-semibold">{titular}</h2>
        <p className="px-4 text-xs text-[var(--texto-tenue)]">Relojes del BPMN: RFQ sin respuesta, ETD vencido, próxima acción con el cliente y oferta por vencer.</p>
        {sonaron.length === 0 ? (
          <p className="p-4 text-sm text-[var(--texto-suave)]">Ningún reloj ha sonado. Lo que viene está abajo.</p>
        ) : (
          <Lista items={sonaron} />
        )}
      </section>
      {bloques.map((b) => (
        <Bloque key={b.clave} b={b} />
      ))}
      <section className="panel" aria-label="Próximos">
        <h2 className="px-4 pt-4 font-semibold text-sm">Suenan en los próximos {DIAS_PROXIMOS} días</h2>
        {proximos.length === 0 ? <p className="p-4 text-sm text-[var(--texto-suave)]">Nada en la semana.</p> : <Lista items={proximos} />}
      </section>
      <p className="text-xs text-[var(--texto-tenue)]">
        Los plazos se editan en{' '}
        <Link href="/ajustes" className="text-[var(--acento)] underline">
          Ajustes
        </Link>
        . Avisar no cancela la espera: el caso sale de esta lista cuando llega la respuesta, se registra el embarque o cambia la fecha.
      </p>
    </div>
  )
}
