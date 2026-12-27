import { igual, grupo, terminar } from './prueba'
import { bloquesHoy, type DatosHoy } from './hoy'

const dia = (d: number, m = 1) => new Date(2027, m - 1, d)
const hoy = dia(15)
const vacio: DatosHoy = { propuestas: [], pagos: [], lecturas: [], listas: [], certificados: [] }

grupo('La hoja Hoy')
{
  igual('sin nada pendiente no muestra bloques', bloquesHoy(vacio, hoy), [])
  const pago = { tipo: 'ANTICIPO', monto: 526.5, moneda: 'USD', fecha: null, orden: 'GESI-OC1', proveedor: 'Lvzhou', compraId: 'c1' }
  const b = bloquesHoy(
    {
      ...vacio,
      pagos: [
        { ...pago, id: 'a', vencimiento: dia(14) },
        { ...pago, id: 'b', tipo: 'SALDO', vencimiento: dia(20, 2) },
        { ...pago, id: 'c', vencimiento: dia(10), fecha: dia(10) }
      ]
    },
    hoy
  )
  igual('el anticipo vencido aparece; el saldo de febrero y lo pagado, no', b[0].items.map((i) => i.texto), ['Anticipo a Lvzhou: USD 526,50'])
  igual('dice hace cuánto venció', b[0].items[0].sub, 'Venció el 14 ene 2027, hace 1 día')
  igual('y lo marca grave', b[0].items[0].grave, true)
  igual('cada bloque dice la regla que lo disparó', b[0].regla.startsWith('Pagos programados vencidos'), true)
  const c = bloquesHoy(
    {
      ...vacio,
      certificados: [
        { id: '1', proveedorId: 'p', proveedor: 'Lvzhou', nombre: 'ISO 9001', vigenteHasta: dia(10, 2) },
        { id: '2', proveedorId: 'p', proveedor: 'Lvzhou', nombre: 'ISO 15874', vigenteHasta: dia(1, 6) },
        { id: '3', proveedorId: 'p', proveedor: 'Lvzhou', nombre: 'CE', vigenteHasta: null }
      ]
    },
    hoy
  )
  igual('certificados: solo el que vence dentro de 30 días', c[0].items.map((i) => i.texto), ['ISO 9001 de Lvzhou'])
  const l = bloquesHoy({ ...vacio, listas: [{ id: 'l', nombre: 'Lvzhou dic', vence: dia(14), enlace: '/precios/l' }, { id: 'm', nombre: 'Ikon', vence: dia(16), enlace: '/precios/m' }] }, hoy)
  igual('listas: solo las vencidas', l[0].items.map((i) => i.texto), ['Lvzhou dic'])
}

terminar()
