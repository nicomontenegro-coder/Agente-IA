import { igual, grupo, terminar } from './prueba'
import { HERRAMIENTAS, TIPOS_PROPUESTA, validarPropuesta, margenDePrecio, netoDeMonto, avisoMargen, rangoDeMes, fuente } from './agente-reglas'

grupo('La frontera de lo que hace solo')
{
  const escriben = Object.entries(HERRAMIENTAS).filter(([, h]) => h.nivel === 'BORRADOR' || h.nivel === 'PROPONER').map(([n]) => n)
  igual('solo los borradores y proponer escriben algo', escriben, ['borrador_oferta', 'borrador_rfq', 'proponer_accion'])
  igual('cubre los módulos del plan: M1, M2, M3, M5, M6, M7 y M9', [...new Set(Object.values(HERRAMIENTAS).map((h) => h.modulo))].filter((m) => ['M1', 'M2', 'M3', 'M5', 'M6', 'M7', 'M9'].includes(m)).sort(), ['M1', 'M2', 'M3', 'M5', 'M6', 'M7', 'M9'])
  igual('cada acción con aprobación dice por qué la pide', Object.values(TIPOS_PROPUESTA).every((t) => t.porQue.length > 0), true)
}

grupo('Validar una propuesta')
{
  igual('enviar una oferta', validarPropuesta({ tipo: 'MARCAR_OFERTA_ENVIADA', objetivo: 'GESI-OF1' }), null)
  igual('una acción que no existe', validarPropuesta({ tipo: 'EMITIR_OC', objetivo: 'GESI-CP1' }), 'No existe la acción EMITIR_OC')
  igual('descartar sin motivo no', validarPropuesta({ tipo: 'DESCARTAR_COTIZACION', objetivo: 'x' }), 'Descartar una cotización pide motivo')
  igual('un pago sin tipo no', validarPropuesta({ tipo: 'REGISTRAR_PAGO', objetivo: 'GESI-OC1', monto: 526.5 }), 'El pago es ANTICIPO, SALDO o CARTA_CREDITO')
  igual('un pago negativo no', validarPropuesta({ tipo: 'REGISTRAR_PAGO', objetivo: 'GESI-OC1', tipoPago: 'ANTICIPO', monto: -1 }), 'El monto del pago debe ser mayor que cero')
}

grupo('«Por tanto dinero»: el margen que deja un monto')
{
  // Tubería de Lvzhou: costo $9.000.000; Nico ofrece $11.900.000 con IVA = $10.000.000 neto.
  igual('el monto con IVA se pasa a neto', netoDeMonto(11_900_000, true), 10_000_000)
  igual('sin IVA queda igual', netoDeMonto(10_000_000, false), 10_000_000)
  igual('margen sobre el precio, no sobre el costo', margenDePrecio(9_000_000, 10_000_000), 10)
  igual('bajo el mínimo avisa', avisoMargen(10, 20), 'Margen 10%, bajo el mínimo de 20% (Ajustes)')
  igual('bajo el costo avisa la pérdida', avisoMargen(-12.5, 20), 'Ese precio queda bajo el costo: pierdes 12,5% del precio')
  igual('sobre el mínimo no avisa', avisoMargen(25, 20), null)
  igual('sin mínimo escrito solo avisa la pérdida', avisoMargen(5, null), null)
}

grupo('«En septiembre»')
{
  const hoy = new Date(2027, 0, 15)
  const r = rangoDeMes('el flete marítimo cotizado en septiembre', hoy)!
  igual('sin año: el último septiembre que pasó', r.etiqueta, 'septiembre de 2026')
  igual('el mes entero', [r.desde.getDate(), r.desde.getMonth(), r.hasta.getMonth()], [1, 8, 9])
  igual('con año, ese año', rangoDeMes('septiembre 2025', hoy)!.etiqueta, 'septiembre de 2025')
  igual('el mes en curso es este año', rangoDeMes('enero', hoy)!.etiqueta, 'enero de 2027')
  igual('sin mes, nada', rangoDeMes('el flete de la semana pasada', hoy), null)
}

grupo('Cómo se cita un dato')
{
  igual('código y fecha, con el formato de la app', fuente('GESI-C1', new Date(2026, 11, 23)), 'GESI-C1, 23 dic 2026')
  igual('sin código ni fecha lo dice', fuente(null, null), 'sin fuente')
}

terminar()
