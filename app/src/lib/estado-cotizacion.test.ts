import { igual, grupo, terminar } from './prueba'
import { validarEstadoCotizacion, estadoAlEmitirOc } from './estado-cotizacion'

grupo('Estados de la cotización (Lección 2)')
{
  igual('una recibida se evalúa', validarEstadoCotizacion('RECIBIDA', 'EVALUADA', null, false), null)
  igual('una incompleta se puede completar y evaluar', validarEstadoCotizacion('INCOMPLETA', 'EVALUADA', null, false), null)
  igual('solo una evaluada puede quedar seleccionada', validarEstadoCotizacion('RECIBIDA', 'SELECCIONADA', null, false), 'Solo una cotización evaluada se puede seleccionar')
  igual('descartar siempre pide motivo', validarEstadoCotizacion('EVALUADA', 'DESCARTADA', '  ', false), 'Escribe por qué se descarta')
  igual('con motivo, se descarta', validarEstadoCotizacion('EVALUADA', 'DESCARTADA', 'Zhejiang no acepta carta de crédito en el primer embarque', false), null)
  igual('dos seleccionadas en la misma compra no', validarEstadoCotizacion('EVALUADA', 'SELECCIONADA', null, true), 'Ya hay una cotización seleccionada en esta compra: descártala primero')
  igual('volver de descartada a evaluada es una corrección con nota', validarEstadoCotizacion('DESCARTADA', 'EVALUADA', null, false), 'Volver atrás es una corrección: escribe por qué')
  igual('con nota, se corrige', validarEstadoCotizacion('DESCARTADA', 'EVALUADA', 'Se descartó por error', false), null)
  igual('un estado que no existe', validarEstadoCotizacion('RECIBIDA', 'GANADA', null, false), 'Estado desconocido')
  igual('el mismo estado no es un cambio', validarEstadoCotizacion('EVALUADA', 'EVALUADA', null, false), 'La cotización ya está en ese estado')
}

grupo('Emitir la OC selecciona la cotización')
{
  igual('emitir la OC desde una evaluada la deja seleccionada', estadoAlEmitirOc('EVALUADA'), { ok: true, estado: 'SELECCIONADA' })
  igual('también desde una recibida: emitir es la decisión', estadoAlEmitirOc('RECIBIDA'), { ok: true, estado: 'SELECCIONADA' })
  igual('desde una descartada no se emite', estadoAlEmitirOc('DESCARTADA'), { ok: false, error: 'La cotización está descartada: corrígela antes de emitir la OC' })
}

terminar()
