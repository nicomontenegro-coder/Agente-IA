import { igual, grupo, terminar } from './prueba'
import { estadoPago, pagosAlEmitir, porPagarDeOrden, calendarioPagos } from './pagos'

const dia = (d: number, m = 1) => new Date(2027, m - 1, d)
const hoy = dia(15)

grupo('Estado de un pago')
{
  igual('pagado es hecho, aunque se haya pagado tarde', estadoPago({ vencimiento: dia(1), fecha: dia(5) }, hoy), 'HECHO')
  igual('sin pagar y con el vencimiento pasado está vencido', estadoPago({ vencimiento: dia(14), fecha: null }, hoy), 'VENCIDO')
  igual('vence hoy: todavía pendiente', estadoPago({ vencimiento: dia(15), fecha: null }, hoy), 'PENDIENTE')
  igual('sin vencimiento no se puede decir que esté atrasado', estadoPago({ vencimiento: null, fecha: null }, hoy), 'SIN_FECHA')
}

grupo('Los pagos que deja programados una OC')
{
  // OC de Lvzhou: US$ 1.755 FOB, T/T 30/70, ETD 20 de febrero.
  const tt = pagosAlEmitir({ fecha: dia(10), etd: dia(20, 2), formaPago: 'TT', anticipoPct: 30, total: 1755 })
  igual('T/T: anticipo y saldo', tt.map((p) => p.tipo), ['ANTICIPO', 'SALDO'])
  igual('montos por el porcentaje del anticipo', tt.map((p) => p.monto), [526.5, 1228.5])
  igual('el anticipo vence al emitir (contra la PI) y el saldo en la ETD (contra documentos)', tt.map((p) => p.vencimiento?.getTime()), [dia(10).getTime(), dia(20, 2).getTime()])
  igual('cada uno dice de dónde sale su fecha', tt[1].nota, 'Programado al emitir la OC: 70% contra documentos de embarque, a la ETD')
  const sinEtd = pagosAlEmitir({ fecha: dia(10), etd: null, formaPago: 'TT', anticipoPct: 30, total: 1755 })
  igual('sin ETD el saldo queda sin fecha, no con una inventada', sinEtd[1].vencimiento, null)
  const cc = pagosAlEmitir({ fecha: dia(10), etd: dia(20, 2), formaPago: 'CARTA_CREDITO', anticipoPct: null, total: 48459.93 })
  igual('carta de crédito: se abre por el total al emitir', cc.map((p) => [p.tipo, p.monto]), [['CARTA_CREDITO', 48459.93]])
  igual('sin anticipo escrito, 30% como dice Ajustes', pagosAlEmitir({ fecha: dia(10), etd: null, formaPago: 'TT', anticipoPct: null, total: 1000, anticipoPorDefecto: 30 }).map((p) => p.monto), [300, 700])
}

grupo('Lo que falta por pagar de una OC')
{
  const o = { total: 1755, anulada: false, pagos: [{ monto: 526.5, fecha: dia(10) }, { monto: 1228.5, fecha: null }] }
  igual('el total menos lo pagado', porPagarDeOrden(o), 1228.5)
  igual('una anulada no compromete nada', porPagarDeOrden({ ...o, anulada: true }), 0)
  igual('pagar de más no deja saldo negativo', porPagarDeOrden({ ...o, pagos: [{ monto: 2000, fecha: dia(10) }] }), 0)
}

grupo('Calendario de pagos')
{
  const c = calendarioPagos(
    [
      { id: 'a', tipo: 'SALDO', monto: 1228.5, moneda: 'USD', vencimiento: dia(20, 2), fecha: null, orden: 'GESI-OC7', proveedor: 'Lvzhou', compraId: 'c1' },
      { id: 'b', tipo: 'ANTICIPO', monto: 526.5, moneda: 'USD', vencimiento: dia(10), fecha: null, orden: 'GESI-OC7', proveedor: 'Lvzhou', compraId: 'c1' },
      { id: 'c', tipo: 'ANTICIPO', monto: 100, moneda: 'USD', vencimiento: dia(1), fecha: dia(1), orden: 'GESI-OC6', proveedor: 'Hebei', compraId: 'c2' }
    ],
    hoy
  )
  igual('solo lo que falta pagar, del más urgente al más lejano', c.filas.map((f) => f.id), ['b', 'a'])
  igual('el titular suma lo vencido', c.titular, 'USD 526,50 vencidos y USD 1.228,50 por vencer')
  igual('cada pago en la semana de su vencimiento', c.filas.map((f) => f.seccion), ['Vencidos', 'Semana del 15 feb 2027'])
}

terminar()
