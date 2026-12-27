import { igual, grupo, terminar } from './prueba'
import { fechaSqlite, esFlete, desdeSimulaciones, desdeTarifas, desdeGastos, desdePrecios, clientesNuevos } from './historial-importa'
import { ETAPAS_CLIENTE } from './embudo'

grupo('Fechas de la base de Importa')
{
  igual('milisegundos', fechaSqlite(1757000000000)?.toISOString(), '2025-09-04T15:33:20.000Z')
  igual('milisegundos como texto', fechaSqlite('1757000000000')?.toISOString(), '2025-09-04T15:33:20.000Z')
  igual('texto sin zona es UTC', fechaSqlite('2025-09-04 15:33:20')?.toISOString(), '2025-09-04T15:33:20.000Z')
  igual('ISO con zona', fechaSqlite('2025-09-04T12:00:00-03:00')?.toISOString(), '2025-09-04T15:00:00.000Z')
  igual('vacío no inventa fecha', fechaSqlite(null), null)
}

grupo('Qué es flete')
{
  igual('por etapa', esFlete('FLETE', 'Ocean'), true)
  igual('por descripción, en español o inglés', [esFlete('OTRO', 'Flete marítimo'), esFlete(null, 'Ocean freight 40HC')], [true, true])
  igual('el seguro no', esFlete('SEGURO', 'Seguro de transporte'), false)
}

grupo('Simulaciones de Importa')
{
  const filas = desdeSimulaciones(
    [{ id: 's1', numero: 12, nombre: 'Tubería Lvzhou', fecha: '2025-09-10 12:00:00', contenedor: '40HC', cantidadContenedores: 1, proveedor: 'Lvzhou (ficticio)', ruta: 'Ningbo–San Antonio', estado: 'APROBADA' }],
    [
      { id: 'c1', simulacionId: 's1', etapa: 'FLETE', descripcion: 'Flete marítimo', base: 'MONTO', monto: 3200, moneda: 'USD' },
      { id: 'c2', simulacionId: 's1', etapa: 'SEGURO', descripcion: 'Seguro', base: 'CFR', monto: 0.5, moneda: 'PCT' }
    ]
  )
  igual('un costeo y un flete', filas.map((f) => f.tipo), ['COSTEO', 'FLETE'])
  igual('el flete con la fecha de la simulación', filas[1].fecha.toISOString().slice(0, 10), '2025-09-10')
  igual('y citable: de qué simulación salió', filas[1].titulo, 'Simulación 12 · Tubería Lvzhou')
  igual('con su monto', [filas[1].monto, filas[1].moneda], [3200, 'USD'])
  igual('la referencia evita traerlo dos veces', filas[1].referencia, 'SimulacionCosto:c1')
}

grupo('Tarifas y gastos reales')
{
  const t = desdeTarifas([
    { id: 'l1', rutaId: 'r', ruta: 'China–Chile', origen: 'Ningbo', destino: 'San Antonio', modalidad: 'MARITIMO', contenedor: '40HC', actualizadaEn: '2025-08-01 00:00:00', etapa: 'FLETE', descripcion: 'Ocean freight', monto: 2900, moneda: 'USD' },
    { id: 'l2', rutaId: 'r', ruta: 'China–Chile', origen: 'Ningbo', destino: 'San Antonio', modalidad: 'MARITIMO', contenedor: '40HC', actualizadaEn: '2025-08-01 00:00:00', etapa: 'THC_DESTINO', descripcion: 'THC', monto: 300, moneda: 'USD' }
  ])
  igual('de las tarifas, solo el flete', t.map((f) => f.descripcion), ['Ocean freight'])
  igual('citado por su ruta', t[0].titulo, 'Tarifa China–Chile (Ningbo–San Antonio)')
  const g = desdeGastos([{ id: 'g1', operacion: 'OP-3', etapa: 'FLETE', descripcion: 'Flete', monto: 3400, moneda: 'USD', fecha: '2025-09-20 00:00:00', factura: 'F-881' }])
  igual('el flete pagado dice que es real', JSON.parse(g[0].detalle!).fuente, 'Pagado en una operación de Importa')
  const p = desdePrecios([{ id: 'q1', producto: 'Codo 90°', proveedor: 'Lvzhou', precioUnitario: 0.35, moneda: 'USD', unidad: 'pcs', incoterm: 'FOB', lugar: 'Ningbo', fecha: '2025-09-01 00:00:00', validaHasta: null }])
  igual('un precio de proveedor con su incoterm', p[0].descripcion, 'FOB Ningbo, por pcs')
}

grupo('Clientes de Importa')
{
  const nuevos = clientesNuevos(
    [
      { nombre: 'Constructora Austral', rut: '76.111.111-1', contacto: null, email: null, telefono: null, notas: null, etapa: 'COTIZADO', proximaAccion: null, proximaFecha: null },
      { nombre: 'Club Natales', rut: null, contacto: null, email: null, telefono: null, notas: 'Ficticio', etapa: 'RARA', proximaAccion: 'Llamar', proximaFecha: '2027-01-20 00:00:00' },
      { nombre: 'Ferretería Sur', rut: '77.222.222-2', contacto: null, email: null, telefono: null, notas: null, etapa: null, proximaAccion: null, proximaFecha: null },
      { nombre: 'Club  Natales', rut: null, contacto: null, email: null, telefono: null, notas: null, etapa: null, proximaAccion: null, proximaFecha: null }
    ],
    [{ nombre: 'CONSTRUCTORA AUSTRAL', rut: null }, { nombre: 'Otra', rut: '77222222-2' }],
    ETAPAS_CLIENTE
  )
  igual('el que ya está por nombre o por RUT no se trae; el repetido tampoco', nuevos.map((c) => c.nombre), ['Club Natales'])
  igual('una etapa que no existe queda en Identificado', nuevos[0].etapa, 'IDENTIFICADO')
  igual('y dice de dónde vino', nuevos[0].notas, 'Ficticio\nTraído de Importa.')
}

terminar()
