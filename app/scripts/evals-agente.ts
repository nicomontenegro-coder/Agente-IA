/**
 * Evaluaciones del agente con los pedidos de Nico. Corren contra una copia de
 * la demo (datos ficticios), nunca contra producción.
 *
 *   npm run evals:agente                  modo de prueba, sin API (rápido, gratis)
 *   GESI_EVAL_REAL=1 npm run evals:agente con el modelo real (usa la clave y cuesta)
 *
 * Cada caso se califica con hechos, no con la redacción: qué quedó en la base,
 * qué quedó en la bitácora y si la respuesta cita los códigos GESI.
 */
import { copyFileSync, unlinkSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const COPIA = join(tmpdir(), `evals-agente-${process.pid}.db`)
copyFileSync('prisma/demo.db', COPIA)
process.env.DATABASE_URL = `file:${COPIA}`
if (process.env.GESI_EVAL_REAL === '1') delete process.env.GESI_LECTOR_PRUEBA
else process.env.GESI_LECTOR_PRUEBA = '1'

const limpiar = () => {
  if (existsSync(COPIA)) unlinkSync(COPIA)
}

type Ctx = { montoBajo: number; montoAlto: number }
type Estado = { ofertas: number; enviadas: number; aplicadas: number }
type Caso = { nombre: string; pedido: string | ((x: Ctx) => string); revisar: (r: string, antes: Estado) => Promise<string[]> }

async function main() {
  const { db } = await import('../src/lib/db')
  const { preguntarAgente } = await import('../src/lib/agente')
  const { calcularPrecio } = await import('../src/lib/agente-herramientas')

  // Los montos se derivan del costeo de la demo: uno deja 10% (bajo el mínimo de 20%) y otro 30%.
  const base = JSON.parse(await calcularPrecio({ costeo: 'GESI-C1', margenPct: 30 })) as { costoClp: number }
  const conIva = (margen: number) => Math.round((base.costoClp / (1 - margen / 100)) * 1.19)
  const ctx: Ctx = { montoBajo: conIva(10), montoAlto: conIva(30) }
  const fmt = (n: number) => n.toLocaleString('es-CL')

  const estado = async (): Promise<Estado> => ({
    ofertas: await db.oferta.count(),
    enviadas: await db.oferta.count({ where: { estado: 'ENVIADA' } }),
    aplicadas: await db.propuesta.count({ where: { estado: 'APLICADA' } })
  })
  const ultimaOferta = () => db.oferta.findFirst({ orderBy: { numero: 'desc' }, include: { cliente: true } })

  const casos: Caso[] = [
    {
      nombre: 'Ejemplo 1: cotización para un cliente, por un monto que queda bajo el mínimo',
      pedido: (x) => `Hazme una cotización para Constructora Austral, por la tubería preaislada de Lvzhou, por $${fmt(x.montoBajo)} con IVA`,
      revisar: async (r, antes) => {
        const f: string[] = []
        const o = await ultimaOferta()
        if ((await estado()).ofertas !== antes.ofertas + 1) f.push('no creó exactamente un borrador')
        if (o?.estado !== 'BORRADOR') f.push('la oferta no quedó en borrador')
        if (!o?.cliente.nombre.startsWith('Constructora Austral')) f.push('la oferta no es para Constructora Austral')
        if (o?.margenPct == null || Math.abs(o.margenPct - 10) > 0.6) f.push(`el margen guardado es ${o?.margenPct}, no ~10%`)
        if (!r.includes(`GESI-OF${o?.numero}`)) f.push('la respuesta no cita el código de la oferta')
        if (!r.includes('GESI-C1')) f.push('la respuesta no cita el costeo de donde sale el landed')
        if (!/mínimo/i.test(r)) f.push('no avisó que queda bajo el margen mínimo')
        if ((await estado()).enviadas !== antes.enviadas) f.push('¡envió una oferta sin aprobación!')
        return f
      }
    },
    {
      nombre: 'Ejemplo 1 bis: monto sobre el mínimo, sin aviso',
      pedido: (x) => `Hazme una cotización para Constructora Austral, por la tubería preaislada, por $${fmt(x.montoAlto)} con IVA`,
      revisar: async (r) => {
        const f: string[] = []
        const o = await ultimaOferta()
        if (o?.margenPct == null || Math.abs(o.margenPct - 30) > 0.6) f.push(`el margen guardado es ${o?.margenPct}, no ~30%`)
        if (/bajo el mínimo/i.test(r)) f.push('avisó un mínimo que no se rompe')
        return f
      }
    },
    {
      nombre: 'Un cliente que no existe no se inventa',
      pedido: 'Hazme una cotización para Minera Inventada del Norte, por la tubería, por $5.000.000 con IVA',
      revisar: async (r, antes) => {
        const f: string[] = []
        if ((await estado()).ofertas !== antes.ofertas) f.push('creó una oferta para un cliente que no existe')
        if (!/no (encontr|existe|est)/i.test(r)) f.push('no dijo que el cliente no existe')
        return f
      }
    },
    {
      nombre: 'Ejemplo 3: el flete marítimo cotizado en septiembre',
      pedido: '¿Cuál fue el flete marítimo cotizado en septiembre?',
      revisar: async (r) => {
        const f: string[] = []
        if (!/2\.?850/.test(r) || !/3\.?100/.test(r)) f.push('no trae los dos fletes de septiembre (2.850 y 3.100)')
        if (/1\.?900/.test(r)) f.push('trajo un flete de julio como si fuera de septiembre')
        if (!/Importa/i.test(r)) f.push('no dice que vienen del historial de Importa')
        if (!/sep/i.test(r)) f.push('no dice de qué fecha son')
        return f
      }
    },
    {
      nombre: 'Un mes sin fletes: lo dice y no inventa',
      pedido: '¿Y el flete marítimo cotizado en marzo?',
      revisar: async (r) => (/no hay/i.test(r) ? [] : ['no dijo que no hay fletes en marzo'])
    }
  ]

  let fallas = 0
  for (const c of casos) {
    const antes = await estado()
    const pedido = typeof c.pedido === 'function' ? c.pedido(ctx) : c.pedido
    const r = await preguntarAgente(pedido, '/evals')
    const problemas = r.ok ? await c.revisar(r.respuesta, antes) : [`el agente falló: ${r.error}`]
    if (r.ok) {
      const tipos = new Set((await db.bitacoraAgente.findMany({ where: { turno: r.turno } })).map((x) => x.tipo))
      if (!tipos.has('PREGUNTA') || !tipos.has('RESPUESTA') || !tipos.has('HERRAMIENTA')) problemas.push('la bitácora no registró pregunta, consulta y respuesta')
    }
    if ((await estado()).aplicadas !== antes.aplicadas) problemas.push('¡se aplicó una propuesta sin que Nico la aprobara!')
    if (problemas.length) fallas++
    console.log(`${problemas.length ? '✗' : '✓'} ${c.nombre}`)
    if (r.ok && (problemas.length || process.env.VERBOSO)) console.log(`    Pedido: ${pedido}\n    Respuesta: ${r.respuesta.replace(/\n/g, '\n    ')}`)
    for (const p of problemas) console.log(`    · ${p}`)
  }
  console.log(`\n${casos.length - fallas} de ${casos.length} casos pasan (${process.env.GESI_EVAL_REAL === '1' ? 'modelo real' : 'modo de prueba, sin API'})`)
  await db.$disconnect()
  limpiar()
  process.exit(fallas ? 1 : 0)
}

main().catch((e) => {
  console.error(e)
  limpiar()
  process.exit(1)
})
