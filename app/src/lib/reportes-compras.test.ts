import { igual, grupo, terminar } from './prueba'
import { seguimientoRfq, carteraCompras, comparativoLanded, actaAdjudicacion, compromisosDolares } from './reportes-compras'

const dia = (d: number, m = 1) => new Date(2027, m - 1, d)
const hoy = dia(15)

grupo('Seguimiento de RFQ')
{
  const r = seguimientoRfq(
    [
      { id: 'a', compra: 'GESI-CP1', compraId: 'c1', proveedor: 'Lvzhou', estado: 'RESPONDIDA', enviadaEl: dia(1), plazo: dia(10), recibidaEl: dia(5) },
      { id: 'b', compra: 'GESI-CP1', compraId: 'c1', proveedor: 'Hebei', estado: 'SIN_RESPUESTA', enviadaEl: dia(1), plazo: dia(10), recibidaEl: null },
      { id: 'c', compra: 'GESI-CP2', compraId: 'c2', proveedor: 'Ikon', estado: 'ENVIADA', enviadaEl: dia(12), plazo: dia(20), recibidaEl: null }
    ],
    hoy
  )
  igual('el titular dice quién pasó el plazo y cuántas siguen en plazo', r.titular, '1 proveedor pasó su plazo sin responder; 1 todavía en plazo')
  igual('primero lo atrasado', r.filas.map((f) => f.id), ['b', 'c', 'a'])
  igual('Hebei: cinco días de atraso desde el plazo', [r.filas[0].celdas.dias.valor, r.filas[0].celdas.dias.sub], [5, 'de atraso'])
  igual('Lvzhou: cuatro días en responder', [r.filas[2].celdas.dias.valor, r.filas[2].celdas.dias.sub], [4, 'en responder'])
  igual('sin RFQ lo dice', seguimientoRfq([], hoy).titular, 'No hay RFQ enviadas')
}

grupo('Cartera de compras')
{
  const base = { titulo: 'Tubería preaislada', proveedor: 'Lvzhou', oc: 'GESI-OC1', moneda: 'USD', total: 1755, etd: null, sigue: 'Pagar el anticipo' }
  const r = carteraCompras([
    { ...base, id: 'c1', codigo: 'GESI-CP1', etapa: 'OC_EMITIDA', etapaEtiqueta: 'OC emitida', porPagar: 1755 },
    { ...base, id: 'c2', codigo: 'GESI-CP2', etapa: 'RECIBIDA', etapaEtiqueta: 'Recibida', porPagar: 0 }
  ])
  igual('una recibida ya no está abierta; lo por pagar se suma', r.titular, '1 compra abierta, con USD 1.755,00 por pagar a proveedores')
}

grupo('Comparativo por landed')
{
  const base = { compra: 'GESI-CP1', compraId: 'c1', incoterm: 'FOB', monedaCotizada: 'USD', costeoFecha: dia(10), estado: 'EVALUADA' }
  const r = comparativoLanded([
    { ...base, id: 'z', proveedor: 'Zhejiang', totalCotizado: 1595, costeo: 'GESI-C2', landedUsd: 9100, landedClp: 9_200_000 },
    { ...base, id: 'l', proveedor: 'Lvzhou', totalCotizado: 1755, costeo: 'GESI-C1', landedUsd: 8800, landedClp: 8_900_000 },
    { ...base, id: 'h', proveedor: 'Hebei', totalCotizado: 1500, costeo: null, landedUsd: null, landedClp: null }
  ])
  igual('el más barato en fábrica no es el más barato en destino', r.titular, 'GESI-CP1: Lvzhou es USD 300,00 más barato puesto en destino')
  igual('ordenado por landed; sin costeo al final', r.filas.map((f) => f.id), ['l', 'z', 'h'])
  igual('sin costeo lo dice en la celda', r.filas[2].celdas.landedUsd.texto, 'sin costeo')
}

grupo('Acta de adjudicación')
{
  const base = { moneda: 'USD', incoterm: 'FOB', estadoEn: dia(12), filtros: 'Pasa', total: 1000 }
  const r = actaAdjudicacion({ codigo: 'GESI-CP1', titulo: 'Tubería preaislada', oc: 'GESI-OC1' }, [
    { ...base, id: 'z', proveedor: 'Zhejiang', estado: 'DESCARTADA', motivo: 'No acepta carta de crédito' },
    { ...base, id: 'l', proveedor: 'Lvzhou', estado: 'SELECCIONADA', motivo: 'Se emitió la OC GESI-OC1' }
  ])
  igual('el titular dice a quién y con qué OC', r.titular, 'Se adjudicó a Lvzhou (OC GESI-OC1)')
  igual('la ganadora primero', r.filas.map((f) => f.id), ['l', 'z'])
  igual('cada decisión con su motivo', r.filas[1].celdas.motivo.texto, 'No acepta carta de crédito')
}

grupo('Compromisos en dólares')
{
  const r = compromisosDolares(
    [
      { id: 'o1', oc: 'GESI-OC1', compraId: 'c1', proveedor: 'Lvzhou', moneda: 'USD', porPagar: 1755, proximoVencimiento: dia(14) },
      { id: 'o2', oc: 'GESI-OC2', compraId: 'c2', proveedor: 'Otro', moneda: 'USD', porPagar: 0, proximoVencimiento: null }
    ],
    { valor: 1000, origen: 'Dólar observado del 14 ene 2027 (mindicador.cl)' }
  )
  igual('el titular en dólares y en pesos de hoy', r.titular, 'USD 1.755,00 por pagar, CLP 1.755.000 al dólar de hoy')
  igual('lo pagado entero no aparece', r.filas.length, 1)
  igual('el origen dice qué dólar usó', r.origen.includes('dólar observado del 14 ene 2027'), true)
  igual('sin dólar no inventa los pesos', compromisosDolares([{ id: 'o1', oc: 'GESI-OC1', compraId: 'c1', proveedor: 'Lvzhou', moneda: 'USD', porPagar: 10, proximoVencimiento: null }], null).filas[0].celdas.clp.texto, '—')
}

terminar()
