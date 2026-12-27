/**
 * Prueba con datos la migración de la Fase 1: arma la base como la tiene hoy
 * el servidor —una compra con OC emitida y pagos, otra con la OC anulada, una
 * propuesta del asistente de Precios—, la migra y revisa que nada se pierda y
 * que los estados deducidos digan de dónde salieron.
 * Correr con:  npx tsx src/lib/migracion-agente.test.ts
 */
// @ts-expect-error better-sqlite3 no trae tipos y no vale la pena una dependencia más
import Database from 'better-sqlite3'
import { readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { dirname, resolve, join } from 'node:path'

import { igual, grupo, terminar } from './prueba'

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const RUTA = join(tmpdir(), 'prueba-migracion-agente.db')
rmSync(RUTA, { force: true })
const db = new Database(RUTA)

const migraciones = readdirSync(RAIZ + '/prisma/migrations').filter((d) => /^\d/.test(d)).sort()
const corte = migraciones.indexOf('20261227140000_agente_fase1')
if (corte < 0) throw new Error('no encontré la migración')
const correr = (dir: string) => db.exec(readFileSync(`${RAIZ}/prisma/migrations/${dir}/migration.sql`, 'utf8'))
for (const d of migraciones.slice(0, corte)) correr(d)

// Ficticio: Lvzhou con OC emitida y anticipo pagado; Hebei con la OC anulada; Zhejiang sin OC.
db.exec(`
  INSERT INTO Compra (id, numero, titulo, actualizadoEn) VALUES ('cp1', 1, 'Tubería preaislada', CURRENT_TIMESTAMP);
  INSERT INTO Proveedor (id, nombre) VALUES ('pv1', 'Lvzhou'), ('pv2', 'Hebei'), ('pv3', 'Zhejiang');
  INSERT INTO Invitacion (id, compraId, proveedorId) VALUES ('in1', 'cp1', 'pv1'), ('in2', 'cp1', 'pv2'), ('in3', 'cp1', 'pv3');
  INSERT INTO Cotizacion (id, invitacionId, incoterm, notas) VALUES ('co1', 'in1', 'FOB', 'Precio firme'), ('co2', 'in2', 'FOB', NULL), ('co3', 'in3', 'CIF', NULL);
  INSERT INTO OrdenCompra (id, numero, compraId, cotizacionId, fecha, moneda, incoterm, formaPago, anticipoPct) VALUES
    ('oc1', 7, 'cp1', 'co1', '2027-01-10 12:00:00', 'USD', 'FOB', 'TT', 30);
  INSERT INTO OrdenCompra (id, numero, compraId, cotizacionId, fecha, moneda, incoterm, formaPago, anuladaEl, motivoAnulacion) VALUES
    ('oc2', 6, 'cp1', 'co2', '2027-01-05 12:00:00', 'USD', 'FOB', 'TT', '2027-01-06 12:00:00', 'Error de cantidad');
  INSERT INTO Pago (id, ordenId, tipo, monto, fecha) VALUES ('pg1', 'oc1', 'ANTICIPO', 526.5, '2027-01-11 12:00:00');
  INSERT INTO Propuesta (id, contexto, descripcion, cambios, estado) VALUES ('pr1', 'lista:1', 'Corregir precio', '[{"itemId":"x","campo":"precio","valor":1,"antes":2}]', 'PENDIENTE');
  INSERT INTO ChatMensaje (id, contexto, rol, texto) VALUES ('m1', 'lista:1', 'user', '¿Qué precio tiene el codo?');
`)

correr(migraciones[corte])
const fila = <T,>(sql: string) => db.prepare(sql).all() as T[]

grupo('Nada se pierde')
igual('las tres cotizaciones siguen, con sus notas', fila<{ id: string; notas: string | null }>('SELECT id, notas FROM Cotizacion ORDER BY id').map((c) => [c.id, c.notas]), [['co1', 'Precio firme'], ['co2', null], ['co3', null]])
igual('el pago sigue con su monto y su fecha', fila<{ monto: number; fecha: string }>('SELECT monto, fecha FROM Pago')[0], { monto: 526.5, fecha: '2027-01-11 12:00:00' })
const pr = fila<{ tipo: string; cambios: string; estado: string }>('SELECT tipo, cambios, estado FROM Propuesta')[0]
igual('la propuesta del asistente de Precios queda como cambio a una lista', [pr.tipo, pr.estado], ['LISTA_ITEMS', 'PENDIENTE'])
igual('con sus cambios intactos', JSON.parse(pr.cambios)[0].antes, 2)
igual('la conversación sigue', fila<{ c: number }>('SELECT count(*) c FROM ChatMensaje')[0].c, 1)

grupo('Los estados deducidos dicen de dónde salen')
const est = fila<{ id: string; estado: string; motivoEstado: string | null; estadoEn: string | null }>('SELECT id, estado, motivoEstado, estadoEn FROM Cotizacion ORDER BY id')
igual('la de la OC vigente queda seleccionada', est[0].estado, 'SELECCIONADA')
igual('con el código de la OC como motivo', est[0].motivoEstado, 'Se emitió la OC GESI-OC7')
igual('y la fecha de la OC', est[0].estadoEn, '2027-01-10 12:00:00')
igual('la de la OC anulada no: vuelve a recibida', [est[1].estado, est[1].motivoEstado], ['RECIBIDA', null])
igual('la que no tuvo OC, recibida', est[2].estado, 'RECIBIDA')
igual('el pago hecho venció el día que se pagó', fila<{ vencimiento: string }>('SELECT vencimiento FROM Pago')[0].vencimiento, '2027-01-11 12:00:00')

db.close()
rmSync(RUTA, { force: true })
terminar()
