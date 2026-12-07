/**
 * Prueba la migración del costeo con datos: arma la base como la tiene hoy el
 * servidor —ofertas con su costeo simple adentro—, la migra y revisa que cada
 * oferta siga dando el mismo precio, ahora desde su costeo.
 * Correr con:  npx tsx src/lib/migracion-costeo.test.ts
 */
// @ts-expect-error better-sqlite3 no trae tipos y no vale la pena una dependencia más
import Database from 'better-sqlite3'
import { readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { dirname, resolve, join } from 'node:path'

import { landedDe } from './costeo'
import { precioOferta } from './ofertas'
import { igual, grupo, terminar } from './prueba'

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const RUTA = join(tmpdir(), 'prueba-migracion-costeo.db')
rmSync(RUTA, { force: true })
const db = new Database(RUTA)

const migraciones = readdirSync(RAIZ + '/prisma/migrations').filter((d) => /^\d/.test(d)).sort()
const corte = migraciones.indexOf('20261207140000_costeo')
if (corte < 0) throw new Error('no encontré la migración')
const correr = (dir: string) => db.exec(readFileSync(`${RAIZ}/prisma/migrations/${dir}/migration.sql`, 'utf8'))

for (const d of migraciones.slice(0, corte)) correr(d)

// Datos ficticios con la forma de los reales: una oferta enviada con su
// costeo simple, un borrador sin FOB y una sin contenedores.
db.exec(`
  INSERT INTO Compra (id, numero, titulo, actualizadoEn) VALUES ('cp1', 1, 'Galpón 38 × 19 × 8 m', CURRENT_TIMESTAMP);
  INSERT INTO Proveedor (id, nombre) VALUES ('pv1', 'Proveedor de prueba');
  INSERT INTO Invitacion (id, compraId, proveedorId) VALUES ('in1', 'cp1', 'pv1');
  INSERT INTO Cotizacion (id, invitacionId, incoterm) VALUES ('co1', 'in1', 'FOB');
  INSERT INTO Cliente (id, nombre, actualizadoEn) VALUES ('cl1', 'Club de prueba', CURRENT_TIMESTAMP);
  INSERT INTO Oferta (id, numero, clienteId, cotizacionId, titulo, estado, validezDias, fobUsd, contenedores, costoPorContenedor, tipoCambio, margenPct, actualizadoEn) VALUES
    ('of1', 1, 'cl1', 'co1', 'Galpón', 'ENVIADA', 4, 48459.93, 3, 8000, 1035.9, 25, CURRENT_TIMESTAMP),
    ('of2', 2, 'cl1', NULL, 'Borrador sin FOB', 'BORRADOR', 15, NULL, 0, NULL, NULL, NULL, CURRENT_TIMESTAMP),
    ('of3', 3, 'cl1', NULL, 'Sin contenedores', 'BORRADOR', 15, 1000, 0, NULL, 950, 30, CURRENT_TIMESTAMP);
  INSERT INTO OfertaLinea (id, ofertaId, descripcion, posicion) VALUES ('l1', 'of1', 'Columnas y vigas', 0);
`)

correr(migraciones[corte])

const fila = <T,>(sql: string) => db.prepare(sql).all() as T[]
type FilaOferta = { id: string; numero: number; estado: string; costeoId: string | null; margenPct: number | null }
const ofertas = fila<FilaOferta>('SELECT id, numero, estado, costeoId, margenPct FROM Oferta ORDER BY numero')
const costeoDe = (id: string) => {
  const c = fila<{ id: string; numero: number; cotizacionId: string | null; tipoCambio: number; contenedores: number }>(`SELECT * FROM Costeo WHERE id = '${id}'`)[0]
  const items = fila<{ id: string; nombre: string; cantidad: number; unidad: string; precioUnitario: number; moneda: string; incoterm: string; arancel: number }>(`SELECT * FROM CosteoItem WHERE costeoId = '${id}'`)
  const costos = fila<{ id: string; etapa: string; descripcion: string; base: string; monto: number; moneda: string; porContenedor: number }>(`SELECT * FROM CosteoCosto WHERE costeoId = '${id}'`)
  return {
    ...c,
    viaZonaFranca: false,
    incertidumbrePrecio: 0,
    incertidumbreCostos: 0,
    items,
    costos: costos.map((x) => ({ ...x, porContenedor: x.porContenedor === 1 }))
  }
}

grupo('Nada se pierde')
igual('siguen las tres ofertas, con su número y estado', ofertas.map((o) => [o.numero, o.estado]), [[1, 'ENVIADA'], [2, 'BORRADOR'], [3, 'BORRADOR']])
igual('las líneas siguen en su oferta', fila<{ c: number }>("SELECT count(*) c FROM OfertaLinea WHERE ofertaId = 'of1'")[0].c, 1)
igual('el margen se queda en la oferta', ofertas[0].margenPct, 25)

grupo('Cada oferta con FOB queda con su costeo')
igual('la enviada y la sin contenedores tienen costeo; el borrador sin FOB, no', ofertas.map((o) => o.costeoId != null), [true, false, true])
const c1 = costeoDe(ofertas[0].costeoId!)
igual('el costeo conserva la cotización de donde salió', c1.cotizacionId, 'co1')
igual('y el dólar con que se calculó', c1.tipoCambio, 1035.9)
igual('el correlativo de costeos sigue desde el último creado', fila<{ ultimo: number }>("SELECT ultimo FROM Correlativo WHERE tipo = 'costeo'")[0].ultimo, 2)

grupo('El precio no cambia')
const l1 = landedDe(c1)!
igual('landed: FOB + 3 × 8.000', l1.usd, 72459.93)
igual('y el total al cliente sigue siendo $119.097.169', precioOferta({ landedUsd: l1.usd, tipoCambio: c1.tipoCambio, margenPct: 25 })?.total, 119097169)
const c3 = costeoDe(ofertas[2].costeoId!)
igual('sin contenedores, el landed es el FOB', landedDe(c3)?.usd, 1000)
igual('y no se inventa un costo de flete', c3.costos.length, 0)

db.close()
rmSync(RUTA, { force: true })
terminar()
