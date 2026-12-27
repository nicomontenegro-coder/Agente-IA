import 'server-only'

import { randomUUID } from 'node:crypto'
import Anthropic from '@anthropic-ai/sdk'
import { betaZodTool } from '@anthropic-ai/sdk/helpers/beta/zod'
import { z } from 'zod'

import { db } from './db'
import { hayLectorIa } from './leer-cotizacion'
import { codigosEn, resumirEntrada, type TipoBitacora } from './bitacora'
import { HERRAMIENTAS, TIPOS_PROPUESTA } from './agente-reglas'
import * as H from './agente-herramientas'
import { ETAPAS_CLIENTE } from './embudo'

/**
 * El agente único de la app: un chat que se abre desde cualquier pantalla.
 *
 * El modelo conversa y elige herramientas; las herramientas corren aquí,
 * contra la base. Lo que el agente puede hacer lo deciden las herramientas
 * que existen (agente-reglas.ts), no sus instrucciones: puede leer, calcular
 * y crear borradores; lo demás lo deja como propuesta para Nico.
 *
 * Cada pregunta, consulta, respuesta y propuesta queda en la bitácora.
 */

const MODELO = process.env.GESI_MODELO_IA ?? 'claude-opus-5-5'
export const CONTEXTO = 'global'

function instrucciones(pantalla: string | null, hoy: Date) {
  return `Eres el agente de GESI SpA, importadora chilena (tubería preaislada, cerco 3D, iluminación, ferretería). Hablas con Nico, el dueño. Hoy es ${hoy.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}.${pantalla ? ` Nico tiene abierta la pantalla ${pantalla}.` : ''}

Cómo respondes
- En español, breve, tono de aplicación de negocios. Markdown: negritas, listas y tablas.
- Números chilenos: punto de miles, coma decimal, pesos sin decimales. Porcentajes como 25%, no 0,25.
- Cada dato que das dice de dónde sale: el código GESI y la fecha (GESI-C1, 23 dic 2026), o «Importa: Simulación 12, 10 sep 2025». Las herramientas traen el campo «fuente»: cítalo.
- Si una herramienta dice que algo no existe, dilo así. Nunca inventes un cliente, un precio, un flete ni una fecha.
- No calcules de cabeza: precios, márgenes y landed los calculan las herramientas.

Qué puedes hacer solo
- Consultar (buscar_*, ver_*, dolar_de_hoy), calcular (calcular_precio, vista_previa_oc) y preparar borradores (borrador_oferta, borrador_rfq). Un borrador no sale de la app.

Qué necesita la aprobación de Nico
- Todo lo que va a terceros, compromete precio o plata, o cambia datos maestros: marcar una oferta como enviada, seleccionar o descartar una cotización, registrar un pago, cambiar la etapa de un cliente. Para eso usa proponer_accion y avisa que quedó esperando aprobación en «Agente». Nunca digas que lo hiciste.
- No puedes enviar correos ni mensajes a proveedores o clientes, ni emitir una OC: la OC se emite en la pantalla de la compra.

Pedidos típicos
- «Hazme una cotización para tal cliente, por esto, por tanto dinero»: es una oferta a un cliente. Busca el cliente (buscar_clientes) y el costeo de esos productos (buscar_costeos). Si te dan un monto y no sabes si es con IVA, pregunta. Crea el borrador con borrador_oferta y responde con el código, el total, el margen y el aviso si queda bajo el mínimo. Si «cotización» es pedirle precio a un proveedor, es una RFQ: borrador_rfq.
- «El flete marítimo cotizado en septiembre»: buscar_fletes con el periodo. Lista cada flete con monto, fecha y fuente; si no hay, dilo y muestra los más cercanos.`
}

/** Las últimas vueltas de la conversación global, alternando usuario y asistente como exige la API. */
async function historial() {
  const previos = await db.chatMensaje.findMany({ where: { contexto: CONTEXTO }, orderBy: { creadoEn: 'desc' }, take: 20 })
  const mensajes: { role: 'user' | 'assistant'; content: string }[] = []
  for (const m of previos.reverse()) {
    const role = m.rol === 'USUARIO' ? 'user' : 'assistant'
    const ultimo = mensajes[mensajes.length - 1]
    if (ultimo?.role === role) ultimo.content += `\n\n${m.texto}`
    else mensajes.push({ role, content: m.texto })
  }
  while (mensajes[0]?.role === 'assistant') mensajes.shift()
  return mensajes
}

export async function anotar(turno: string, tipo: TipoBitacora, texto: string, extra: { detalle?: string | null; pantalla?: string | null; propuestaId?: string | null } = {}) {
  await db.bitacoraAgente.create({ data: { turno, tipo, texto, detalle: extra.detalle ?? null, pantalla: extra.pantalla ?? null, propuestaId: extra.propuestaId ?? null } })
}

/** Corre una herramienta y la deja en la bitácora con su entrada y los códigos que devolvió. */
function conBitacora(turno: string, pantalla: string | null, nombre: string, entrada: unknown, correr: () => Promise<string>) {
  return async (): Promise<string> => {
    try {
      const r = await correr()
      const codigos = codigosEn(r)
      await anotar(turno, 'HERRAMIENTA', `${nombre}${codigos.length ? `: leyó ${codigos.slice(0, 12).join(', ')}` : ''}`, { detalle: resumirEntrada(entrada), pantalla })
      return r
    } catch (e) {
      await anotar(turno, 'ERROR', `${nombre} falló: ${e instanceof Error ? e.message : String(e)}`, { detalle: resumirEntrada(entrada), pantalla })
      return 'La herramienta falló. Dilo y no inventes el resultado.'
    }
  }
}

async function proponer(turno: string, pantalla: string | null, d: Parameters<typeof H.prepararPropuesta>[0]) {
  const r = await H.prepararPropuesta(d)
  if ('error' in r) return `No se pudo proponer: ${r.error}`
  await anotar(turno, 'PROPUESTA', d.descripcion, { detalle: resumirEntrada(d), pantalla, propuestaId: r.propuesta.id })
  return `Propuesta creada (pide aprobación porque ${r.porQue}). Queda esperando a Nico en la pantalla Agente; no se hizo nada todavía.`
}

const opcional = <T extends z.ZodType>(t: T) => t.nullable().optional()

function herramientas(turno: string, pantalla: string | null) {
  const h = <S extends z.ZodObject>(name: keyof typeof HERRAMIENTAS, inputSchema: S, run: (i: z.infer<S>) => Promise<string>) =>
    betaZodTool({ name, description: HERRAMIENTAS[name].descripcion, inputSchema, run: (i) => conBitacora(turno, pantalla, name, i, () => run(i))() })
  return [
    h('buscar_productos', z.object({ texto: opcional(z.string()).describe('Nombre, código o familia; vacío = todos') }), (i) => H.buscarProductos(i.texto ?? undefined)),
    h('buscar_proveedores', z.object({ texto: opcional(z.string()).describe('Nombre, país o familia') }), (i) => H.buscarProveedores(i.texto ?? undefined)),
    h('ver_compras', z.object({ compra: opcional(z.string()).describe('Código GESI-CP… o parte del título; vacío = todas') }), (i) => H.verCompras(i.compra ?? undefined)),
    h('buscar_costeos', z.object({ texto: opcional(z.string()).describe('Código GESI-C…, nombre o proveedor') }), (i) => H.buscarCosteos(i.texto ?? undefined)),
    h(
      'buscar_fletes',
      z.object({ periodo: opcional(z.string()).describe('Mes en palabras, con o sin año: «septiembre», «agosto 2025»'), texto: opcional(z.string()).describe('Ruta, puerto o contenedor') }),
      (i) => H.buscarFletes(i.periodo ?? undefined, i.texto ?? undefined)
    ),
    h('buscar_clientes', z.object({ texto: opcional(z.string()).describe('Nombre, RUT o contacto') }), (i) => H.buscarClientes(i.texto ?? undefined)),
    h('ver_ofertas', z.object({ texto: opcional(z.string()).describe('Código GESI-OF…, cliente o título') }), (i) => H.verOfertas(i.texto ?? undefined)),
    h('ver_reporte', z.object({ reporte: z.enum(H.SLUGS_REPORTES) }), (i) => H.verReporte(i.reporte)),
    h('dolar_de_hoy', z.object({}), () => H.dolar()),
    h(
      'calcular_precio',
      z.object({
        costeo: z.string().describe('Código GESI-C…'),
        margenPct: opcional(z.number()).describe('Margen sobre el precio en %, ej. 25'),
        monto: opcional(z.number()).describe('Monto en pesos que Nico quiere cobrar'),
        conIva: opcional(z.boolean()).describe('Si el monto incluye IVA')
      }),
      (i) => H.calcularPrecio(i)
    ),
    h(
      'vista_previa_oc',
      z.object({ compra: z.string(), proveedor: z.string(), formaPago: z.enum(['TT', 'CARTA_CREDITO']), anticipoPct: opcional(z.number()), etd: opcional(z.string()).describe('AAAA-MM-DD') }),
      (i) => H.vistaPreviaOc(i)
    ),
    h(
      'borrador_oferta',
      z.object({
        cliente: z.string().describe('Nombre o id del cliente'),
        costeo: z.string().describe('Código GESI-C… de donde sale el landed'),
        titulo: opcional(z.string()),
        margenPct: opcional(z.number()),
        monto: opcional(z.number()).describe('Monto en pesos, si Nico dio uno'),
        conIva: opcional(z.boolean())
      }),
      (i) => H.borradorOferta(i)
    ),
    h('borrador_rfq', z.object({ compra: z.string().describe('GESI-CP…'), proveedor: z.string(), idioma: opcional(z.enum(['en', 'es'])) }), (i) => H.borradorRfq({ ...i, idioma: i.idioma ?? undefined })),
    h(
      'proponer_accion',
      z.object({
        tipo: z.enum(Object.keys(TIPOS_PROPUESTA) as [keyof typeof TIPOS_PROPUESTA, ...(keyof typeof TIPOS_PROPUESTA)[]]),
        objetivo: z.string().describe('GESI-OF… para ofertas, GESI-OC… para pagos, id de la cotización, nombre o id del cliente'),
        descripcion: z.string().describe('Qué se hará, en una línea, para que Nico decida'),
        motivo: opcional(z.string()),
        etapa: opcional(z.enum(ETAPAS_CLIENTE)),
        tipoPago: opcional(z.enum(['ANTICIPO', 'SALDO', 'CARTA_CREDITO'])),
        monto: opcional(z.number()),
        fecha: opcional(z.string()).describe('AAAA-MM-DD')
      }),
      (i) => proponer(turno, pantalla, i)
    )
  ]
}

export type RespuestaAgente = { ok: true; respuesta: string; turno: string } | { ok: false; error: string }

export async function preguntarAgente(texto: string, pantalla: string | null): Promise<RespuestaAgente> {
  if (!hayLectorIa()) return { ok: false, error: 'El agente no está disponible en este servidor' }
  const turno = randomUUID()
  const previos = await historial()
  await anotar(turno, 'PREGUNTA', texto, { pantalla })
  if (process.env.GESI_LECTOR_PRUEBA === '1') {
    const respuesta = await respuestaDePrueba(turno, pantalla, texto)
    await anotar(turno, 'RESPUESTA', respuesta, { pantalla })
    return { ok: true, respuesta, turno }
  }
  try {
    const client = new Anthropic()
    const final = await client.beta.messages.toolRunner({
      model: MODELO,
      max_tokens: 16000,
      thinking: { type: 'adaptive' },
      system: instrucciones(pantalla, new Date()),
      tools: herramientas(turno, pantalla),
      max_iterations: 15,
      messages: [...previos, { role: 'user', content: texto }]
    })
    if (final.stop_reason === 'refusal') {
      await anotar(turno, 'ERROR', 'El modelo no quiso responder', { pantalla })
      return { ok: false, error: 'El agente no puede responder esa consulta.' }
    }
    const respuesta = final.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n').trim() || 'Listo.'
    await anotar(turno, 'RESPUESTA', respuesta, { pantalla })
    return { ok: true, respuesta, turno }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    console.error('Agente falló:', msg)
    await anotar(turno, 'ERROR', msg.slice(0, 500), { pantalla })
    if (e instanceof Anthropic.RateLimitError) return { ok: false, error: 'Demasiadas consultas seguidas o se acabó el saldo. Reintenta en un momento.' }
    if (e instanceof Anthropic.APIError) return { ok: false, error: `El servicio respondió con un error (${e.status}). Reintenta en un rato.` }
    return { ok: false, error: 'No se pudo responder. Reintenta en un rato.' }
  }
}

/**
 * Sin API (GESI_LECTOR_PRUEBA=1): entiende los dos pedidos de ejemplo de Nico
 * y los resuelve con las mismas herramientas, para probar la pantalla, la
 * bitácora y las propuestas sin gastar ni depender del modelo.
 */
async function respuestaDePrueba(turno: string, pantalla: string | null, texto: string) {
  const correr = (nombre: string, entrada: unknown, f: () => Promise<string>) => conBitacora(turno, pantalla, nombre, entrada, f)()
  if (/flete/i.test(texto)) {
    const r = JSON.parse(await correr('buscar_fletes', { periodo: texto }, () => H.buscarFletes(texto))) as {
      periodo: string
      fletes: { fecha: string; descripcion: string; monto: number; moneda: string; fuente: string }[]
      nota?: string
      masCercanos?: { fecha: string; descripcion: string; monto: number; moneda: string; fuente: string }[]
    }
    const fila = (f: { descripcion: string; monto: number; moneda: string; fuente: string }) => `| ${f.descripcion} | ${f.moneda} ${f.monto.toLocaleString('es-CL')} | ${f.fuente} |`
    if (r.fletes.length) return [`**Fletes de ${r.periodo}** (modo de prueba):`, '', '| Flete | Monto | Fuente |', '|---|---|---|', ...r.fletes.map(fila)].join('\n')
    return [`${r.nota}`, ...(r.masCercanos?.length ? ['', 'Los más cercanos:', '', '| Flete | Monto | Fuente |', '|---|---|---|', ...r.masCercanos.map(fila)] : [])].join('\n')
  }
  const enviar = texto.match(/marca(?:r)?\s+(?:la\s+oferta\s+)?(GESI-OF\d+)\s+como\s+enviada/i)
  if (enviar) {
    const d = { tipo: 'MARCAR_OFERTA_ENVIADA', objetivo: enviar[1].toUpperCase(), descripcion: `Marcar ${enviar[1].toUpperCase()} como enviada al cliente` }
    return correr('proponer_accion', d, () => proponer(turno, pantalla, d))
  }
  const m = texto.match(/(?:cotizaci[oó]n|oferta)\s+para\s+(.+?)(?:,|\s+por\s)/i)
  if (m) {
    const monto = texto.match(/\$\s?([\d.]+)/)
    const conIva = /con iva/i.test(texto) ? true : /sin iva|neto/i.test(texto) ? false : null
    const clientes = JSON.parse(await correr('buscar_clientes', { texto: m[1] }, () => H.buscarClientes(m[1]))) as { nombre: string }[] | { resultado: [] }
    if (!Array.isArray(clientes)) return `No encontré a «${m[1]}» entre los clientes. Créalo en Clientes y vuelve a pedírmelo.`
    const costeos = JSON.parse(await correr('buscar_costeos', {}, () => H.buscarCosteos())) as { codigo: string }[]
    if (!costeos.length) return 'No hay costeos: sin landed no puedo armar el precio.'
    if (monto && conIva == null) return `¿Los $${monto[1]} son con o sin IVA?`
    const entrada = { cliente: clientes[0].nombre, costeo: costeos[0].codigo, monto: monto ? Number(monto[1].replace(/\./g, '')) : null, conIva }
    const r = await correr('borrador_oferta', entrada, () => H.borradorOferta(entrada))
    if (!r.startsWith('{')) return r
    const o = JSON.parse(r) as { codigo: string; totalConIva: number; margenPct: number; aviso: string | null; fuente: string; enlace: string }
    return `Dejé el borrador **${o.codigo}** para ${clientes[0].nombre}: $${o.totalConIva.toLocaleString('es-CL')} con IVA, margen ${o.margenPct.toLocaleString('es-CL')}% (landed de ${o.fuente}).${o.aviso ? `\n\n⚠ ${o.aviso}.` : ''}\n\nNo se envió: para enviarla, apruébalo. [Abrir el borrador](${o.enlace})`
  }
  return 'Modo de prueba: entiendo «hazme una cotización para <cliente>, por $<monto> con IVA», «el flete marítimo cotizado en <mes>» y «marca GESI-OF<n> como enviada».'
}
