/**
 * Trae el historial de Importa a esta app: costeos, fletes (cotizados en
 * costeos, por tarifa de ruta y pagados en operaciones), precios de
 * proveedor, ofertas y los clientes que no estén ya.
 *
 *   npx tsx scripts/migrar-importa.ts /ruta/a/importa.db          (muestra qué traería)
 *   npx tsx scripts/migrar-importa.ts /ruta/a/importa.db --aplicar (lo escribe)
 *
 * Se corre en el servidor, contra la base de producción, después de su
 * respaldo diario. Lee Importa sin modificarla (la abre en solo lectura) y se
 * puede correr dos veces: lo que ya se trajo se reconoce por su referencia.
 */
// @ts-expect-error better-sqlite3 no trae tipos y no vale la pena una dependencia más
import Database from 'better-sqlite3'
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3'

import { PrismaClient } from '@prisma/client'
import { resolverUrlDb } from '../src/lib/db-url'
import { ETAPAS_CLIENTE } from '../src/lib/embudo'
import { desdeSimulaciones, desdeTarifas, desdeGastos, desdePrecios, desdeOfertas, clientesNuevos } from '../src/lib/historial-importa'

const [ruta, bandera] = process.argv.slice(2)
if (!ruta) {
  console.error('Uso: npx tsx scripts/migrar-importa.ts /ruta/a/importa.db [--aplicar]')
  process.exit(1)
}
const aplicar = bandera === '--aplicar'

const imp = new Database(ruta, { readonly: true, fileMustExist: true })
const tabla = (t: string) => !!imp.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t)
const todas = <T,>(sql: string): T[] => imp.prepare(sql).all() as T[]

const sims = tabla('Simulacion')
  ? todas<Parameters<typeof desdeSimulaciones>[0][number]>(`
      SELECT s.id, s.numero, s.nombre, s.fecha, s.contenedor, s.cantidadContenedores, s.estado,
             p.nombre AS proveedor, r.nombre AS ruta
      FROM Simulacion s LEFT JOIN Proveedor p ON p.id = s.proveedorId LEFT JOIN TarifaRuta r ON r.id = s.rutaId`)
  : []
const costos = tabla('SimulacionCosto') ? todas<Parameters<typeof desdeSimulaciones>[1][number]>('SELECT id, simulacionId, etapa, descripcion, base, monto, moneda FROM SimulacionCosto') : []
const tarifas = tabla('TarifaLinea')
  ? todas<Parameters<typeof desdeTarifas>[0][number]>(`
      SELECT l.id, l.rutaId, r.nombre AS ruta, r.origen, r.destino, r.modalidad, r.contenedor, r.actualizadaEn, l.etapa, l.descripcion, l.monto, l.moneda
      FROM TarifaLinea l JOIN TarifaRuta r ON r.id = l.rutaId`)
  : []
const gastos = tabla('OperacionGasto')
  ? todas<Parameters<typeof desdeGastos>[0][number]>(`
      SELECT g.id, COALESCE(o.numero || ' · ' || o.nombre, o.nombre) AS operacion, g.etapa, g.descripcion, g.monto, g.moneda, g.fecha, g.factura
      FROM OperacionGasto g JOIN Operacion o ON o.id = g.operacionId`)
  : []
const precios = tabla('Cotizacion')
  ? todas<Parameters<typeof desdePrecios>[0][number]>(`
      SELECT c.id, pr.nombre AS producto, pv.nombre AS proveedor, c.precioUnitario, c.moneda, c.unidad, c.incoterm, c.lugar, c.fecha, c.validaHasta
      FROM Cotizacion c JOIN Producto pr ON pr.id = c.productoId JOIN Proveedor pv ON pv.id = c.proveedorId`)
  : []
const ofertas = tabla('Oferta')
  ? todas<Parameters<typeof desdeOfertas>[0][number]>(`
      SELECT o.id, o.numero, cl.nombre AS cliente, o.fecha, o.estado, o.moneda,
             (SELECT SUM(i.cantidad * i.precioUnitario) FROM OfertaItem i WHERE i.ofertaId = o.id) AS total
      FROM Oferta o JOIN Cliente cl ON cl.id = o.clienteId`)
  : []
const clientes = tabla('Cliente') ? todas<Parameters<typeof clientesNuevos>[0][number]>('SELECT nombre, rut, contacto, email, telefono, notas, etapa, proximaAccion, proximaFecha FROM Cliente') : []

const filas = [...desdeSimulaciones(sims, costos), ...desdeTarifas(tarifas), ...desdeGastos(gastos), ...desdePrecios(precios), ...desdeOfertas(ofertas)]

async function main() {
  const db = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: resolverUrlDb() }) })
  try {
    const ya = new Set((await db.historico.findMany({ where: { origen: 'IMPORTA' }, select: { referencia: true } })).map((h) => h.referencia))
    const nuevas = filas.filter((f) => !ya.has(f.referencia))
    const cuenta = (tipo: string) => nuevas.filter((f) => f.tipo === tipo).length
    const nuevosClientes = clientesNuevos(clientes, await db.cliente.findMany({ select: { nombre: true, rut: true } }), ETAPAS_CLIENTE)
    console.log(`Importa: ${sims.length} simulaciones, ${tarifas.length} líneas de tarifa, ${gastos.length} gastos, ${precios.length} precios, ${ofertas.length} ofertas, ${clientes.length} clientes.`)
    console.log(`Por traer: ${cuenta('COSTEO')} costeos, ${cuenta('FLETE')} fletes, ${cuenta('PRECIO_PROVEEDOR')} precios, ${cuenta('OFERTA')} ofertas y ${nuevosClientes.length} clientes nuevos (${filas.length - nuevas.length} filas ya traídas).`)
    if (!aplicar) {
      console.log('Nada escrito. Para traerlo: agrega --aplicar.')
      return
    }
    await db.$transaction([...nuevas.map((f) => db.historico.create({ data: f })), ...nuevosClientes.map((c) => db.cliente.create({ data: c }))])
    console.log('✓ Historial traído.')
  } finally {
    await db.$disconnect()
    imp.close()
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
