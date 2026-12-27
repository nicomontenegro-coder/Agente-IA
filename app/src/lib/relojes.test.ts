import { igual, grupo, terminar } from './prueba'
import { relojesDelDia, validarPlazos, PLAZOS_CONFIRMADOS, type DatosRelojes } from './relojes'

// Hoy, para todas las pruebas: viernes 15 de enero de 2027.
const hoy = new Date(2027, 0, 15, 10, 30)
const dia = (d: number, m = 1) => new Date(2027, m - 1, d)

const vacio: DatosRelojes = { rfqs: [], ordenes: [], clientes: [], ofertas: [] }
const rfq = (o: Partial<DatosRelojes['rfqs'][number]> = {}): DatosRelojes['rfqs'][number] => ({
  compraId: 'c1',
  compraNumero: 12,
  titulo: 'Galpón Puerto Natales',
  proveedor: 'Xinghe',
  enviadaEl: dia(5),
  plazoRespuesta: null,
  respondida: false,
  declino: false,
  compraCerrada: false,
  ...o
})
const codigosDe = (p: { codigo: string }[]) => p.map((x) => x.codigo)

grupo('RFQ sin respuesta')
{
  const sinPlazo = relojesDelDia({ ...vacio, rfqs: [rfq()] }, PLAZOS_CONFIRMADOS, hoy)
  igual('sin plazo de respuesta, suena a los 7 días de enviada', sinPlazo.sonaron.length, 1)
  igual('dice cuántos días lleva atrasada', sinPlazo.sonaron[0].diasAtraso, 3)
  igual('dice de dónde sale la fecha', sinPlazo.sonaron[0].origen, 'Enviada el 05 ene 2027, sin plazo de respuesta: 7 días (Ajustes)')

  const conPlazo = relojesDelDia({ ...vacio, rfqs: [rfq({ plazoRespuesta: dia(20) })] }, PLAZOS_CONFIRMADOS, hoy)
  igual('con plazo de respuesta, manda el plazo y no los 7 días', conPlazo.sonaron.length, 0)
  igual('y se avisa como próximo', conPlazo.proximos.length, 1)

  const paciente = relojesDelDia({ ...vacio, rfqs: [rfq()] }, { ...PLAZOS_CONFIRMADOS, rfqSinPlazoDias: 14 }, hoy)
  igual('el plazo editado en Ajustes cambia cuándo suena', paciente.sonaron.length, 0)

  const contestadas = relojesDelDia(
    { ...vacio, rfqs: [rfq({ respondida: true }), rfq({ declino: true }), rfq({ enviadaEl: null }), rfq({ compraCerrada: true })] },
    PLAZOS_CONFIRMADOS,
    hoy
  )
  igual('ni la respondida, ni la que declinó, ni la no enviada, ni la de una compra cerrada suenan', contestadas.sonaron.length + contestadas.proximos.length, 0)
}

grupo('ETD de la orden de compra')
{
  const orden = { id: 'o1', numero: 7, compraId: 'c1', proveedor: 'Xinghe', etd: dia(13), anulada: false, embarcada: false }
  const r = relojesDelDia({ ...vacio, ordenes: [orden] }, PLAZOS_CONFIRMADOS, hoy)
  igual('suena el día después del ETD si no hay embarque', codigosDe(r.sonaron), ['GESI-OC7'])
  igual('el día mismo del ETD todavía no suena', relojesDelDia({ ...vacio, ordenes: [{ ...orden, etd: dia(15) }] }, PLAZOS_CONFIRMADOS, hoy).sonaron.length, 0)
  const nada = relojesDelDia({ ...vacio, ordenes: [{ ...orden, embarcada: true }, { ...orden, anulada: true }, { ...orden, etd: null }] }, PLAZOS_CONFIRMADOS, hoy)
  igual('embarcada, anulada o sin ETD no suena', nada.sonaron.length + nada.proximos.length, 0)
}

grupo('Próxima acción con el cliente')
{
  const cliente = { id: 'k1', nombre: 'Club Deportivo Natales', proximaAccion: 'Llamar por el galpón', proximaFecha: dia(15), etapa: 'COTIZADO' }
  const r = relojesDelDia({ ...vacio, clientes: [cliente] }, PLAZOS_CONFIRMADOS, hoy)
  igual('suena el mismo día de la próxima acción', r.sonaron.length, 1)
  igual('con la acción anotada como qué hacer', r.sonaron[0].que, 'Llamar por el galpón')
  igual('un día antes, si así se edita', relojesDelDia({ ...vacio, clientes: [{ ...cliente, proximaFecha: dia(16) }] }, { ...PLAZOS_CONFIRMADOS, proximaDias: 1 }, hoy).sonaron.length, 1)
  const cerrados = relojesDelDia({ ...vacio, clientes: [{ ...cliente, etapa: 'GANADO' }, { ...cliente, etapa: 'PERDIDO' }, { ...cliente, proximaFecha: null }] }, PLAZOS_CONFIRMADOS, hoy)
  igual('ganado, perdido o sin fecha no suena', cerrados.sonaron.length + cerrados.proximos.length, 0)
}

grupo('Oferta por vencer')
{
  // Fechada el 3 de enero con 15 días: vence el 18. El aviso es 2 días antes, el 16.
  const oferta = { id: 'f1', numero: 1, cliente: 'Club Deportivo Natales', titulo: 'Galpón de acero', estado: 'ENVIADA', fecha: dia(3), validezDias: 15 }
  const r = relojesDelDia({ ...vacio, ofertas: [oferta] }, PLAZOS_CONFIRMADOS, hoy)
  igual('dos días antes de vencer todavía no suena la víspera', r.sonaron.length, 0)
  igual('pero queda en los próximos, con el día en que suena', r.proximos.map((p) => p.suena.getDate()), [16])
  igual('con 3 días de aviso, ya suena', relojesDelDia({ ...vacio, ofertas: [oferta] }, { ...PLAZOS_CONFIRMADOS, ofertaDias: 3 }, hoy).sonaron.length, 1)
  const otras = relojesDelDia({ ...vacio, ofertas: ['BORRADOR', 'ACEPTADA', 'RECHAZADA'].map((estado) => ({ ...oferta, estado })) }, PLAZOS_CONFIRMADOS, hoy)
  igual('solo la oferta enviada espera respuesta', otras.sonaron.length + otras.proximos.length, 0)
}

grupo('El resumen del día')
{
  const r = relojesDelDia(
    {
      rfqs: [rfq()],
      ordenes: [{ id: 'o1', numero: 7, compraId: 'c1', proveedor: 'Xinghe', etd: dia(10), anulada: false, embarcada: false }],
      clientes: [{ id: 'k1', nombre: 'Club Deportivo Natales', proximaAccion: null, proximaFecha: dia(30), etapa: 'CONTACTADO' }],
      ofertas: []
    },
    PLAZOS_CONFIRMADOS,
    hoy
  )
  igual('lo más atrasado va primero', codigosDe(r.sonaron), ['GESI-OC7', 'GESI-CP12'])
  igual('lo que suena en más de 7 días no se lista todavía', r.proximos.length, 0)
}

grupo('Plazos editables')
{
  igual('los confirmados por Nico', PLAZOS_CONFIRMADOS, { rfqSinPlazoDias: 7, etdDias: 1, proximaDias: 0, ofertaDias: 2 })
  igual('un plazo vacío o negativo no se guarda', validarPlazos({ ...PLAZOS_CONFIRMADOS, etdDias: -1 }), 'Días después del ETD: un número entero entre 0 y 90')
  igual('cero sí vale: el mismo día', validarPlazos({ ...PLAZOS_CONFIRMADOS, etdDias: 0 }), null)
}

terminar()
