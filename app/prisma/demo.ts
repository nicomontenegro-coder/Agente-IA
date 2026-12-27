/**
 * Datos de demostración, todos ficticios: una compra de tubería preaislada
 * con tres proveedores invitados que muestran los tres casos (respondió y
 * pasa, respondió pero queda eliminado, no respondió).
 *
 *   npm run demo:crear
 */
import { PrismaClient } from '@prisma/client'
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3'

import { resolverUrlDb } from '../src/lib/db-url'

const db = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: resolverUrlDb() }) })
const FICTICIO = 'Dato ficticio de demostración.'
const hace = (dias: number) => new Date(Date.now() - dias * 86_400_000)

async function main() {
  await db.empresa.create({
    data: { id: 1, nombre: 'GESI SpA', rut: '76.000.000-0', direccion: 'Santiago, Chile', contacto: 'Nico Montenegro', email: 'contacto@gesi.example', garantiaMeses: 12, anticipoPct: 30, margenMinimoPct: 20 }
  })
  const ppr = await db.familia.create({ data: { nombre: 'Tubería PPR' } })
  const fittings = await db.familia.create({ data: { nombre: 'Fittings' } })
  const cerco = await db.familia.create({ data: { nombre: 'Cerco 3D' } })

  const tubo = await db.producto.create({
    data: { codigo: 'PPR-20', nombre: 'Pre-insulated PPR pipe', especificacion: 'PPR 20×3.4, ISO 15874', unidad: 'm', familiaId: ppr.id }
  })
  const codo = await db.producto.create({ data: { codigo: 'PPR-C20', nombre: 'Insulated elbow 90°', especificacion: 'DN 20', unidad: 'pcs', familiaId: fittings.id } })
  await db.producto.create({ data: { codigo: 'C3D-200', nombre: '3D welded fence panel', especificacion: '2.0 × 2.5 m, 4 mm wire', unidad: 'pcs', familiaId: cerco.id } })

  const lvzhou = await db.proveedor.create({
    data: {
      nombre: 'Lvzhou Pipes',
      pais: 'China',
      contacto: 'Jun',
      canal: 'WHATSAPP',
      aceptaCartaCredito: true,
      notas: FICTICIO,
      familias: { create: [{ familiaId: ppr.id }, { familiaId: fittings.id }] },
      certificados: { create: [{ tipo: 'CALIDAD', nombre: 'ISO 9001' }, { tipo: 'CUMPLIMIENTO', nombre: 'ISO 15874' }] }
    }
  })
  const zhejiang = await db.proveedor.create({
    data: {
      nombre: 'Zhejiang Thermal',
      pais: 'China',
      canal: 'ALIBABA',
      notas: FICTICIO,
      familias: { create: [{ familiaId: ppr.id }] },
      certificados: { create: [{ tipo: 'CALIDAD', nombre: 'ISO 9001' }] }
    }
  })
  const hebei = await db.proveedor.create({
    data: { nombre: 'Hebei Pipes', pais: 'China', canal: 'CORREO', email: 'sales@hebei.example', notas: FICTICIO, familias: { create: [{ familiaId: ppr.id }] } }
  })
  await db.proveedor.create({
    data: {
      nombre: 'Ikon',
      pais: 'Turquía',
      canal: 'CORREO',
      aceptaCartaCredito: true,
      notas: FICTICIO,
      familias: { create: [{ familiaId: cerco.id }] },
      certificados: { create: [{ tipo: 'CALIDAD', nombre: 'ISO 9001' }, { tipo: 'GESTION', nombre: 'ISO 14001' }, { tipo: 'CUMPLIMIENTO', nombre: 'CE' }] }
    }
  })

  const compra = await db.compra.create({
    data: {
      numero: 1,
      titulo: 'Pre-insulated PPR pipe for Magallanes',
      incoterm: 'FOB',
      lugar: 'Ningbo',
      destino: 'Punta Arenas, Chile',
      plazoRespuesta: hace(2),
      etapa: 'BUSCANDO',
      lineas: {
        create: [
          { productoId: tubo.id, descripcion: tubo.nombre, especificacion: tubo.especificacion, cantidad: 2000, unidad: 'm', orden: 0 },
          { productoId: codo.id, descripcion: codo.nombre, especificacion: codo.especificacion, cantidad: 500, unidad: 'pcs', orden: 1 }
        ]
      }
    },
    include: { lineas: { orderBy: { orden: 'asc' } } }
  })
  const [lTubo, lCodo] = compra.lineas

  const invLv = await db.invitacion.create({ data: { compraId: compra.id, proveedorId: lvzhou.id, enviadaEl: hace(9) } })
  const cotLv = await db.cotizacion.create({
    data: {
      invitacionId: invLv.id,
      estado: 'SELECCIONADA',
      motivoEstado: 'Se emitió la OC GESI-OC1',
      estadoEn: hace(3),
      recibidaEl: hace(5),
      referencia: 'LZ-2611-08',
      incoterm: 'FOB',
      lugar: 'Ningbo',
      leadTimeDias: 30,
      validezDias: 30,
      moq: '1 container 40\'',
      aceptaCartaCredito: true,
      notas: `3 % de descuento sobre 50.000. ${FICTICIO}`,
      lineas: { create: [{ compraLineaId: lTubo.id, precioUnitario: 0.79 }, { compraLineaId: lCodo.id, precioUnitario: 0.35 }] }
    }
  })
  const invZh = await db.invitacion.create({ data: { compraId: compra.id, proveedorId: zhejiang.id, enviadaEl: hace(9) } })
  await db.cotizacion.create({
    data: {
      invitacionId: invZh.id,
      recibidaEl: hace(4),
      incoterm: 'FOB',
      lugar: 'Ningbo',
      leadTimeDias: 25,
      validezDias: 15,
      aceptaCartaCredito: false,
      estado: 'DESCARTADA',
      motivoEstado: 'No acepta carta de crédito y pide 100 % anticipado',
      estadoEn: hace(3),
      notas: `Solo T/T 100 % anticipado. ${FICTICIO}`,
      lineas: { create: [{ compraLineaId: lTubo.id, precioUnitario: 0.72 }, { compraLineaId: lCodo.id, precioUnitario: 0.31 }] }
    }
  })
  await db.proveedor.update({ where: { id: zhejiang.id }, data: { aceptaCartaCredito: false } })
  await db.invitacion.create({ data: { compraId: compra.id, proveedorId: hebei.id, enviadaEl: hace(9) } })
  await db.correlativo.create({ data: { tipo: 'compra', ultimo: 1 } })

  // La OC a Lvzhou: T/T 30/70. El anticipo venció ayer sin pagarse; el saldo vence a la ETD.
  const etd = new Date(Date.now() + 25 * 86_400_000)
  await db.ordenCompra.create({
    data: {
      numero: 1,
      compraId: compra.id,
      cotizacionId: cotLv.id,
      fecha: hace(3),
      moneda: 'USD',
      incoterm: 'FOB',
      lugar: 'Ningbo',
      destino: compra.destino,
      etd,
      formaPago: 'TT',
      anticipoPct: 30,
      garantiaMeses: 12,
      lineas: {
        create: [
          { compraLineaId: lTubo.id, codigo: tubo.codigo, descripcion: tubo.nombre, especificacion: tubo.especificacion, cantidad: 2000, unidad: 'm', precioUnitario: 0.79, posicion: 0 },
          { compraLineaId: lCodo.id, codigo: codo.codigo, descripcion: codo.nombre, especificacion: codo.especificacion, cantidad: 500, unidad: 'pcs', precioUnitario: 0.35, posicion: 1 }
        ]
      },
      pagos: {
        create: [
          { tipo: 'ANTICIPO', monto: 526.5, vencimiento: hace(1), nota: 'Programado al emitir la OC: 30% contra la proforma (PI)' },
          { tipo: 'SALDO', monto: 1228.5, vencimiento: etd, nota: 'Programado al emitir la OC: 70% contra documentos de embarque, a la ETD' }
        ]
      }
    }
  })
  await db.correlativo.create({ data: { tipo: 'orden', ultimo: 1 } })

  // El costeo de esa cotización, con el flete marítimo cotizado y su fecha.
  const costeo = await db.costeo.create({
    data: {
      numero: 1,
      nombre: 'Tubería preaislada Lvzhou, Punta Arenas',
      cotizacionId: cotLv.id,
      fecha: hace(4),
      tipoCambio: 1010.87,
      tipoCambioFecha: hace(4),
      tipoCambioFuente: 'mindicador.cl, Banco Central de Chile',
      contenedores: 1,
      notas: FICTICIO,
      items: {
        create: [
          { nombre: tubo.nombre, cantidad: 2000, unidad: 'm', precioUnitario: 0.79, arancel: 0.06, posicion: 0 },
          { nombre: codo.nombre, cantidad: 500, unidad: 'pcs', precioUnitario: 0.35, arancel: 0.06, posicion: 1 }
        ]
      },
      costos: {
        create: [
          { etapa: 'FLETE', descripcion: 'Flete marítimo Ningbo–San Antonio, 40\' (cotizado por el forwarder)', monto: 3200, porContenedor: true, posicion: 0 },
          { etapa: 'SEGURO', descripcion: 'Seguro de transporte', base: 'CFR', monto: 0.5, posicion: 1 },
          { etapa: 'AGENTE_ADUANA', descripcion: 'Agente de aduana', monto: 450, posicion: 2 },
          { etapa: 'TRANSPORTE_DESTINO', descripcion: 'Camión San Antonio–Punta Arenas', monto: 2100, porContenedor: true, posicion: 3 }
        ]
      }
    }
  })
  await db.correlativo.create({ data: { tipo: 'costeo', ultimo: 1 } })

  // Un cliente con su próxima acción y una oferta enviada desde ese costeo.
  const constructora = await db.cliente.create({
    data: {
      nombre: 'Constructora Austral (ficticia)',
      contacto: 'Encargado de compras',
      etapa: 'COTIZADO',
      proximaAccion: 'Llamar para saber si la oferta entra en su presupuesto',
      proximaFecha: hace(-2),
      notas: FICTICIO,
      gestiones: { create: [{ medio: 'CORREO', texto: 'Se envió la oferta GESI-OF1', fecha: hace(2), etapaDe: 'REUNION', etapaA: 'COTIZADO' }] }
    }
  })
  await db.cliente.create({
    data: { nombre: 'Club Deportivo Natales (ficticio)', etapa: 'CONTACTADO', proximaAccion: 'Mandar ficha del cerco 3D', proximaFecha: hace(1), notas: FICTICIO }
  })
  await db.oferta.create({
    data: {
      numero: 1,
      clienteId: constructora.id,
      costeoId: costeo.id,
      titulo: 'Tubería preaislada PPR DN 20 para calefacción distrital',
      lugarEntrega: 'Punta Arenas',
      estado: 'ENVIADA',
      fecha: hace(2),
      enviadaEl: hace(2),
      validezDias: 15,
      margenPct: 25,
      formaPago: '50 % con la orden, 50 % contra entrega',
      plazo: '60 días desde la orden',
      lineas: {
        create: [
          { descripcion: 'Tubería preaislada PPR DN 20', cantidad: 2000, unidad: 'm', posicion: 0 },
          { descripcion: 'Codo 90° preaislado DN 20', cantidad: 500, unidad: 'u', posicion: 1 }
        ]
      }
    }
  })
  await db.correlativo.create({ data: { tipo: 'oferta', ultimo: 1 } })

  // Historial ficticio como el que se trae de Importa: fletes de septiembre de 2026.
  await db.historico.createMany({
    data: [
      { origen: 'IMPORTA', referencia: 'demo:sim-9', tipo: 'COSTEO', fecha: new Date('2026-09-08T12:00:00Z'), titulo: 'Simulación 9 · Cerco 3D Ikon', descripcion: 'APROBADA', detalle: JSON.stringify({ ruta: 'Tianjin–San Antonio', contenedor: '40HC' }) },
      { origen: 'IMPORTA', referencia: 'demo:flete-1', tipo: 'FLETE', fecha: new Date('2026-09-08T12:00:00Z'), titulo: 'Simulación 9 · Cerco 3D Ikon', descripcion: 'Flete marítimo Tianjin–San Antonio', monto: 2850, moneda: 'USD', detalle: JSON.stringify({ fuente: 'Cotizado en un costeo de Importa', ruta: 'Tianjin–San Antonio', contenedor: '40HC' }) },
      { origen: 'IMPORTA', referencia: 'demo:flete-2', tipo: 'FLETE', fecha: new Date('2026-09-22T12:00:00Z'), titulo: 'Tarifa China–Chile (Ningbo–San Antonio)', descripcion: 'Ocean freight 40HC', monto: 3100, moneda: 'USD', detalle: JSON.stringify({ fuente: 'Tarifa por ruta de Importa', contenedor: '40HC' }) },
      { origen: 'IMPORTA', referencia: 'demo:flete-3', tipo: 'FLETE', fecha: new Date('2026-07-15T12:00:00Z'), titulo: 'Operación 2 · Lámparas GW3', descripcion: 'Flete pagado', monto: 1900, moneda: 'USD', detalle: JSON.stringify({ fuente: 'Pagado en una operación de Importa', contenedor: '20GP' }) }
    ]
  })

  console.log('✓ Demo: 4 proveedores, 3 productos, 1 compra con 3 invitaciones, la OC a Lvzhou con su anticipo vencido, 1 costeo, 2 clientes y 1 oferta enviada')
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => db.$disconnect())
