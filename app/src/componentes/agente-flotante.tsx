'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

import TextoIa from './texto-ia'
import { historialAgente, preguntar, type MensajeAgente } from '@/app/acciones/agente'

/**
 * El chat del agente, a mano en cualquier pantalla. Sabe qué pantalla está
 * abierta y se la pasa al agente como contexto. La conversación es una sola
 * para toda la app: lo que se habló en Compras sigue en Ofertas.
 */
export default function AgenteFlotante({ incrustado = false }: { incrustado?: boolean }) {
  const [abierto, setAbierto] = useState(incrustado)
  const [mensajes, setMensajes] = useState<MensajeAgente[] | null>(null)
  const [texto, setTexto] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [propuestas, setPropuestas] = useState(0)
  const [pendiente, empezar] = useTransition()
  const pantalla = usePathname()
  const fondo = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (abierto && mensajes === null) historialAgente().then(setMensajes)
  }, [abierto, mensajes])
  useEffect(() => {
    fondo.current?.scrollIntoView({ block: 'end' })
  }, [mensajes, pendiente])

  if (!incrustado && pantalla.startsWith('/agente')) return null

  function enviar(e: React.FormEvent) {
    e.preventDefault()
    const t = texto.trim()
    if (!t) return
    setError(null)
    setMensajes((m) => [...(m ?? []), { id: `u${Date.now()}`, rol: 'USUARIO', texto: t }])
    setTexto('')
    empezar(async () => {
      const r = await preguntar(t, pantalla)
      if (!r.ok) {
        setError(r.error)
        setMensajes((m) => (m ?? []).slice(0, -1))
        setTexto(t)
        return
      }
      setMensajes((m) => [...(m ?? []), { id: `a${Date.now()}`, rol: 'ASISTENTE', texto: r.respuesta }])
      setPropuestas(r.propuestas)
    })
  }

  return (
    <div className={incrustado ? '' : 'agente-flotante'}>
      {abierto ? (
        <section className={`panel agente-panel ${incrustado ? 'agente-incrustado' : ''}`} aria-label="Agente GESI">
          <header className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[var(--borde)]">
            <div>
              <h2 className="font-semibold text-sm">Agente GESI</h2>
              <p className="text-xs text-[var(--texto-tenue)]">Consulta y prepara borradores. Lo demás te lo propone.</p>
            </div>
            {!incrustado && (
            <div className="flex items-center gap-2">
              <Link href="/agente" className="text-xs text-[var(--acento)] underline">
                Abrir completo
              </Link>
              <button type="button" className="btn btn-neutro !py-1 !text-xs" onClick={() => setAbierto(false)} aria-label="Cerrar el agente">
                Cerrar
              </button>
            </div>
            )}
          </header>
          <div className="agente-mensajes">
            {mensajes === null ? (
              <p className="text-sm text-[var(--texto-tenue)]">Cargando…</p>
            ) : mensajes.length === 0 ? (
              <p className="text-sm text-[var(--texto-suave)]">
                Por ejemplo: «hazme una cotización para Constructora Austral por $11.900.000 con IVA» o «el flete marítimo cotizado en septiembre».
              </p>
            ) : (
              mensajes.map((m) => (
                <div key={m.id} className={`text-sm rounded-lg px-3 py-2 ${m.rol === 'USUARIO' ? 'bg-[var(--acento-suave)] ml-8 whitespace-pre-wrap' : 'bg-[var(--panel-alt)] mr-4'}`}>
                  {m.rol === 'USUARIO' ? m.texto : <TextoIa texto={m.texto} />}
                </div>
              ))
            )}
            {pendiente && <p className="text-sm text-[var(--texto-tenue)]">Revisando los datos…</p>}
            <div ref={fondo} />
          </div>
          {propuestas > 0 && (
            <Link href="/agente#propuestas" className="block px-4 py-2 text-sm font-medium text-[var(--alerta)] border-t border-[var(--borde)]">
              {propuestas} {propuestas === 1 ? 'propuesta espera' : 'propuestas esperan'} tu aprobación →
            </Link>
          )}
          <form onSubmit={enviar} className="p-3 border-t border-[var(--borde)] space-y-2">
            <textarea
              className="campo"
              rows={2}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) enviar(e)
              }}
              placeholder="Pregunta o pide un borrador…"
              aria-label="Consulta al agente"
              disabled={pendiente}
            />
            {error && (
              <p role="alert" className="text-sm text-[var(--malo)]">
                {error}
              </p>
            )}
            <button className="btn btn-primario w-full" disabled={pendiente || !texto.trim()}>
              {pendiente ? 'Pensando…' : 'Enviar'}
            </button>
          </form>
        </section>
      ) : (
        <button type="button" className="btn btn-primario agente-boton" onClick={() => setAbierto(true)}>
          Agente
        </button>
      )}
    </div>
  )
}
