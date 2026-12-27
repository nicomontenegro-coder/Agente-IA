import 'server-only'

import { db } from './db'
import { codigo } from './codigos'
import { maestroConFaltantes } from './maestro-productos'
import { calendarioPagos, porPagarDeOrden } from './pagos'
import { seguimientoRfq, carteraCompras, comparativoLanded, actaAdjudicacion, compromisosDolares } from './reportes-compras'
import { carteraOfertas, embudo, agenda, hojaMargenes, vigenciaListas, listaPorCanal, type FilaMargen, type FilaCanal } from './reportes-ventas'
import { bitacoraReporte } from './bitacora'
import { comprasCompletas, empresa } from './compras-db'
import { ETIQUETA_ETAPA as ETAPA_COMPRA, SIGUE_ETAPA, type EtapaCompra } from './compra'
import { totalesOrden } from './documentos'
import { INCLUDE_COSTEO, INCLUDE_PRECIO_OFERTA, costoDeOferta, landedDeCosteo } from './costeo-db'
import { precioOferta, faltaParaPrecio, venceOferta } from './ofertas'
import { etapaEfectiva } from './embudo'
import { vigencia, margenConDescuento } from './lista-venta'
import { leerListaVenta } from './lista-venta-db'
import { dolarDeHoy } from './tipo-cambio-db'
import { origenDolar } from './tipo-cambio'
import type { DefAtributo } from './clases'
import type { Reporte } from './reportes'
import type { DatosHoy } from './hoy'

/**
 * El registro de reportes: cada uno con su grupo (el proceso al que
 * pertenece) y la función que lo arma. La pantalla, la versión imprimible y
 * el agente leen todos de aquí, así el mismo reporte no se calcula dos veces.
 */
export interface DefReporte {
  slug: string
  titulo: string
  grupo: string
  /** Muestra costos o márgenes: nunca se manda a un cliente. */
  interno?: boolean
  armar: (hoy: Date) => Promise<Reporte>
}

async function maestro(): Promise<Reporte> {
  const ps = await db.producto.findMany({ orderBy: { nombre: 'asc' }, include: { familia: true, clase: { include: { atributos: true } } } })
  return maestroConFaltantes(
    ps.map((p) => ({
      id: p.id,
      codigo: p.codigo,
      nombre: p.nombre,
      familia: p.familia?.nombre ?? null,
      clase: p.clase?.nombre ?? null,
      codigoHS: p.codigoHS,
      unidad: p.unidad,
      certificacionLocal: p.certificacionLocal,
      atributos: p.atributos ? JSON.parse(p.atributos) : {},
      defs: (p.clase?.atributos ?? []).map(
        (a): DefAtributo => ({ clave: a.clave, nombre: a.nombre, tipo: a.tipo, unidad: a.unidad, opciones: a.opciones, soloSi: a.soloSi, obligatorio: a.obligatorio })
      )
    }))
  )
}

const totalOc = (o: { lineas: { cantidad: number; precioUnitario: number }[]; descuentoPct: number | null }) => totalesOrden(o.lineas, o.descuentoPct).total

async function rfq(hoy: Date) {
  const cs = await comprasCompletas(hoy)
  return seguimientoRfq(
    cs.flatMap((c) =>
      c.invitaciones.map((i) => ({
        id: i.id,
        compra: codigo('compra', c.numero) ?? '',
        compraId: c.id,
        proveedor: i.proveedor.nombre,
        estado: i.estado,
        enviadaEl: i.enviadaEl,
        plazo: c.plazoRespuesta,
        recibidaEl: i.cotizacion?.recibidaEl ?? null
      }))
    ),
    hoy
  )
}

async function cartera(hoy: Date) {
  const cs = await comprasCompletas(hoy)
  return carteraCompras(
    cs.map((c) => {
      const oc = [...c.ordenes].reverse().find((o) => !o.anuladaEl) ?? null
      const etapa = c.etapaVale as EtapaCompra
      return {
        id: c.id,
        codigo: codigo('compra', c.numero) ?? '',
        titulo: c.titulo,
        etapa,
        etapaEtiqueta: ETAPA_COMPRA[etapa] ?? etapa,
        proveedor: oc?.cotizacion.invitacion.proveedor.nombre ?? null,
        oc: oc ? codigo('orden', oc.numero) : null,
        moneda: oc?.moneda ?? null,
        total: oc ? totalOc(oc) : null,
        porPagar: oc ? porPagarDeOrden({ total: totalOc(oc), anulada: false, pagos: oc.pagos }) : null,
        etd: oc?.etd ?? null,
        sigue: SIGUE_ETAPA[etapa] ?? ''
      }
    })
  )
}

async function comparativo(hoy: Date) {
  const cs = await comprasCompletas(hoy)
  const costeos = await db.costeo.findMany({ where: { cotizacionId: { not: null } }, orderBy: { numero: 'desc' }, include: INCLUDE_COSTEO })
  return comparativoLanded(
    cs.flatMap((c) =>
      c.invitaciones
        .filter((i) => i.cotizacion)
        .map((i) => {
          // El costeo más reciente de la cotización: el que se usaría hoy.
          const k = costeos.find((x) => x.cotizacionId === i.cotizacion!.id) ?? null
          const l = k ? landedDeCosteo(k) : null
          return {
            id: i.cotizacion!.id,
            compra: codigo('compra', c.numero) ?? '',
            compraId: c.id,
            proveedor: i.proveedor.nombre,
            estado: i.cotizacion!.estado,
            incoterm: `${i.cotizacion!.incoterm} ${i.cotizacion!.lugar ?? ''}`.trim(),
            totalCotizado: i.total,
            monedaCotizada: i.cotizacion!.moneda,
            costeo: k ? codigo('costeo', k.numero) : null,
            costeoFecha: k?.fecha ?? null,
            landedUsd: l?.usd ?? null,
            landedClp: l ? Math.round(l.clp) : null
          }
        })
    )
  )
}

async function acta(hoy: Date) {
  const cs = (await comprasCompletas(hoy)).filter((c) => c.invitaciones.some((i) => i.cotizacion))
  // Un acta por compra; el reporte las junta, una sección por compra.
  const partes = cs.map((c) => {
    const oc = c.ordenes.find((o) => !o.anuladaEl)
    return {
      c,
      r: actaAdjudicacion(
        { codigo: codigo('compra', c.numero) ?? '', titulo: c.titulo, oc: oc ? codigo('orden', oc.numero) : null },
        c.invitaciones
          .filter((i) => i.cotizacion)
          .map((i) => ({
            id: i.cotizacion!.id,
            proveedor: i.proveedor.nombre,
            estado: i.cotizacion!.estado,
            motivo: i.cotizacion!.motivoEstado,
            estadoEn: i.cotizacion!.estadoEn,
            total: i.total,
            moneda: i.cotizacion!.moneda,
            incoterm: i.cotizacion!.incoterm,
            filtros: i.evaluacion.eliminado ? `Eliminado: ${i.evaluacion.motivos.join(', ')}` : i.evaluacion.pendientes.length ? 'Pendiente' : 'Pasa'
          }))
      )
    }
  })
  const base = partes[0]?.r ?? actaAdjudicacion({ codigo: '', titulo: '', oc: null }, [])
  return {
    ...base,
    titulo: 'Actas de adjudicación',
    pregunta: 'A quién se le compró cada cosa, contra quién y por qué',
    titular: partes.length === 0 ? 'No hay compras con cotizaciones' : partes.map((p) => `${codigo('compra', p.c.numero)}: ${p.r.titular.charAt(0).toLowerCase()}${p.r.titular.slice(1)}`).join(' · '),
    filas: partes.flatMap((p) => p.r.filas.map((f) => ({ ...f, seccion: `${codigo('compra', p.c.numero)} · ${p.c.titulo}`, enlace: `/compras/${p.c.id}` }))),
    notas: partes.flatMap((p) => p.r.notas ?? [])
  }
}

async function pagos(hoy: Date) {
  const ps = await db.pago.findMany({ where: { orden: { anuladaEl: null } }, include: { orden: { include: { cotizacion: { include: { invitacion: { include: { proveedor: true } } } } } } } })
  return calendarioPagos(
    ps.map((p) => ({
      id: p.id,
      tipo: p.tipo,
      monto: p.monto,
      moneda: p.orden.moneda,
      vencimiento: p.vencimiento,
      fecha: p.fecha,
      orden: codigo('orden', p.orden.numero) ?? '',
      proveedor: p.orden.cotizacion.invitacion.proveedor.nombre,
      compraId: p.orden.compraId
    })),
    hoy
  )
}

async function compromisos() {
  const [os, dolar] = await Promise.all([
    db.ordenCompra.findMany({ where: { anuladaEl: null }, include: { lineas: true, pagos: true, cotizacion: { include: { invitacion: { include: { proveedor: true } } } } } }),
    dolarDeHoy()
  ])
  return compromisosDolares(
    os.map((o) => ({
      id: o.id,
      oc: codigo('orden', o.numero) ?? '',
      compraId: o.compraId,
      proveedor: o.cotizacion.invitacion.proveedor.nombre,
      moneda: o.moneda,
      porPagar: porPagarDeOrden({ total: totalOc(o), anulada: false, pagos: o.pagos }),
      proximoVencimiento: o.pagos.filter((p) => !p.fecha && p.vencimiento).sort((a, b) => a.vencimiento!.getTime() - b.vencimiento!.getTime())[0]?.vencimiento ?? null
    })),
    dolar ? { valor: dolar.valor, origen: origenDolar(dolar) } : null
  )
}

async function ofertasLeidas() {
  return db.oferta.findMany({ orderBy: { numero: 'desc' }, include: { ...INCLUDE_PRECIO_OFERTA, cliente: true } })
}

async function carteraOf(hoy: Date) {
  const os = await ofertasLeidas()
  return carteraOfertas(
    os.map((o) => {
      const c = costoDeOferta(o)
      return {
        id: o.id,
        codigo: codigo('oferta', o.numero) ?? '',
        cliente: o.cliente.nombre,
        titulo: o.titulo,
        estado: o.estado,
        fecha: o.fecha,
        vence: venceOferta(o.fecha, o.validezDias),
        total: precioOferta(c)?.total ?? null,
        falta: faltaParaPrecio(c)
      }
    }),
    hoy
  )
}

async function clientesConEtapa() {
  const cs = await db.cliente.findMany({ include: { ofertas: true } })
  return cs.map((c) => ({ ...c, etapa: etapaEfectiva(c.etapa, c.ofertas).etapa as string }))
}

async function margenes() {
  const [os, e, listas] = await Promise.all([ofertasLeidas(), empresa(), db.listaVenta.findMany({ select: { id: true } })])
  const filas: FilaMargen[] = os.map((o) => {
    const p = precioOferta(costoDeOferta(o))
    return {
      id: o.id,
      tipo: 'Oferta',
      nombre: codigo('oferta', o.numero) ?? '',
      detalle: o.cliente.nombre,
      enlace: `/ofertas/${o.id}`,
      costoClp: p?.costoClp ?? null,
      precioClp: p?.neto ?? null,
      margenPct: o.margenPct,
      minimoPct: e.margenMinimoPct
    }
  })
  for (const { id } of listas) {
    const l = await leerListaVenta(id)
    if (!l) continue
    // Una fila por sección (modelo o familia): el margen es el mismo para todos sus productos.
    const secciones = new Map<string, typeof l.filas>()
    for (const f of l.filas) secciones.set(f.seccion, [...(secciones.get(f.seccion) ?? []), f])
    for (const [seccion, fs] of secciones) {
      filas.push({
        id: `${id}-${seccion}`,
        tipo: 'Lista',
        nombre: `${l.v.titulo} · ${seccion}`,
        detalle: `${fs.length} productos · ${fs[0].origen}`,
        enlace: `/precios/venta/${id}`,
        costoClp: null,
        precioClp: null,
        margenPct: Math.min(...fs.map((f) => f.margenPct)),
        minimoPct: l.v.margenMinimoPct
      })
    }
  }
  return hojaMargenes(filas)
}

async function vigencias(hoy: Date) {
  const [proveedor, venta] = await Promise.all([db.listaPrecios.findMany({ include: { proveedor: true } }), db.listaVenta.findMany()])
  return vigenciaListas(
    [
      ...proveedor.map((l) => ({ id: l.id, tipo: 'Del proveedor' as const, nombre: `${l.proveedor.nombre} · ${l.archivoNombre}`, fecha: l.fecha, vence: vigencia(l.fecha, l.validezDias, hoy).vence, enlace: `/precios/${l.id}` })),
      ...venta.map((l) => ({ id: l.id, tipo: 'De venta' as const, nombre: l.titulo, fecha: l.actualizadoEn, vence: vigencia(l.actualizadoEn, l.validezDias, hoy).vence, enlace: `/precios/venta/${l.id}` }))
    ],
    hoy
  )
}

async function porCanal() {
  const listas = await db.listaVenta.findMany({ select: { id: true } })
  const filas: FilaCanal[] = []
  for (const { id } of listas) {
    const l = await leerListaVenta(id)
    if (!l) continue
    const margenes = l.filas.map((f) => f.margenPct)
    const piso = margenes.length ? Math.min(...margenes) : null
    filas.push({ listaId: id, lista: l.v.titulo, canalId: null, canal: 'Precio de lista', descuentoPct: 0, productos: l.filas.length, margenMinimoCanal: piso, minimoPct: l.v.margenMinimoPct })
    for (const c of l.v.canales) {
      filas.push({
        listaId: id,
        lista: l.v.titulo,
        canalId: c.id,
        canal: c.canal.nombre,
        descuentoPct: c.descuentoPct,
        productos: l.filas.length,
        margenMinimoCanal: piso != null ? margenConDescuento(piso, c.descuentoPct) : null,
        minimoPct: l.v.margenMinimoPct
      })
    }
  }
  return listaPorCanal(filas)
}

async function bitacora() {
  const b = await db.bitacoraAgente.findMany({ orderBy: { creadoEn: 'desc' }, take: 500 })
  return bitacoraReporte(b)
}

export const REPORTES: DefReporte[] = [
  { slug: 'seguimiento-rfq', titulo: 'Seguimiento de RFQ', grupo: 'Comprar', armar: rfq },
  { slug: 'comparativo-landed', titulo: 'Comparativo por costo puesto en destino', grupo: 'Comprar', interno: true, armar: comparativo },
  { slug: 'acta-adjudicacion', titulo: 'Actas de adjudicación', grupo: 'Comprar', interno: true, armar: acta },
  { slug: 'cartera-compras', titulo: 'Cartera de compras', grupo: 'Comprar', armar: cartera },
  { slug: 'calendario-pagos', titulo: 'Calendario de pagos a proveedores', grupo: 'Pagar', interno: true, armar: pagos },
  { slug: 'compromisos-dolares', titulo: 'Compromisos en dólares', grupo: 'Pagar', interno: true, armar: compromisos },
  { slug: 'cartera-ofertas', titulo: 'Cartera de ofertas', grupo: 'Vender', armar: carteraOf },
  { slug: 'embudo', titulo: 'Embudo de clientes', grupo: 'Vender', armar: async () => embudo(await clientesConEtapa()) },
  { slug: 'agenda', titulo: 'Agenda comercial', grupo: 'Vender', armar: async (hoy) => agenda(await clientesConEtapa(), hoy) },
  { slug: 'hoja-margenes', titulo: 'Hoja de márgenes (interna)', grupo: 'Vender', interno: true, armar: margenes },
  { slug: 'lista-por-canal', titulo: 'Lista de precios por canal', grupo: 'Vender', armar: porCanal },
  { slug: 'vigencia-listas', titulo: 'Vigencia de listas', grupo: 'Vender', armar: vigencias },
  { slug: 'maestro-productos', titulo: 'Maestro de productos con faltantes', grupo: 'Productos', armar: maestro },
  { slug: 'bitacora-agente', titulo: 'Bitácora del agente', grupo: 'Agente', armar: bitacora }
]

export const reporte = (slug: string) => REPORTES.find((r) => r.slug === slug) ?? null

/** Lo que lee la hoja «Hoy», además de los relojes. */
export async function datosHoy(hoy: Date): Promise<DatosHoy> {
  const [propuestas, ps, lecturas, lp, lv, certificados] = await Promise.all([
    db.propuesta.findMany({ where: { estado: 'PENDIENTE' }, orderBy: { creadoEn: 'asc' } }),
    db.pago.findMany({ where: { fecha: null, orden: { anuladaEl: null } }, include: { orden: { include: { cotizacion: { include: { invitacion: { include: { proveedor: true } } } } } } } }),
    db.lecturaPendiente.findMany({ orderBy: { creadoEn: 'asc' } }),
    db.listaPrecios.findMany({ include: { proveedor: true } }),
    db.listaVenta.findMany(),
    db.certificado.findMany({ where: { vigenteHasta: { not: null } }, include: { proveedor: true } })
  ])
  return {
    propuestas: propuestas.map((p) => ({ id: p.id, descripcion: p.descripcion, creadoEn: p.creadoEn })),
    pagos: ps.map((p) => ({
      id: p.id,
      tipo: p.tipo,
      monto: p.monto,
      moneda: p.orden.moneda,
      vencimiento: p.vencimiento,
      fecha: p.fecha,
      orden: codigo('orden', p.orden.numero) ?? '',
      proveedor: p.orden.cotizacion.invitacion.proveedor.nombre,
      compraId: p.orden.compraId
    })),
    lecturas: lecturas.map((l) => ({ id: l.id, compraId: l.compraId, archivoNombre: l.archivoNombre, creadoEn: l.creadoEn, error: l.error })),
    listas: [
      ...lp.map((l) => ({ id: l.id, nombre: `Lista de ${l.proveedor.nombre} · ${l.archivoNombre}`, vence: vigencia(l.fecha, l.validezDias, hoy).vence, enlace: `/precios/${l.id}` })),
      ...lv.map((l) => ({ id: l.id, nombre: `Lista de venta · ${l.titulo}`, vence: vigencia(l.actualizadoEn, l.validezDias, hoy).vence, enlace: `/precios/venta/${l.id}` }))
    ],
    certificados: certificados.map((c) => ({ id: c.id, proveedorId: c.proveedorId, proveedor: c.proveedor.nombre, nombre: c.nombre, vigenteHasta: c.vigenteHasta }))
  }
}
