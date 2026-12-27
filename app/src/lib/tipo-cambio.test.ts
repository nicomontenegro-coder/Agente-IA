import { igual, grupo, terminar } from './prueba'
import { leerSerieMindicador, dolarVigente, origenDolar, FUENTE_MINDICADOR, decidirTipoCambio } from './tipo-cambio'

const dia = (d: number, m = 12) => new Date(2026, m - 1, d)

grupo('Leer el dólar observado de mindicador.cl')
{
  const json = { codigo: 'dolar', serie: [{ fecha: '2026-12-24T03:00:00.000Z', valor: 1017.05 }, { fecha: '2026-12-23T03:00:00.000Z', valor: 1010.87 }] }
  const s = leerSerieMindicador(json)
  igual('toma cada día con su valor', s.map((x) => x.valor), [1017.05, 1010.87])
  igual('la fecha es el día de Chile, no la hora UTC', s.map((x) => x.fecha), ['2026-12-24', '2026-12-23'])
  igual('una respuesta rara no inventa dólares', leerSerieMindicador({ error: 'x' }), [])
  igual('un valor imposible se descarta', leerSerieMindicador({ serie: [{ fecha: '2026-12-24T03:00:00.000Z', valor: 0 }, { fecha: 'mal', valor: 900 }] }), [])
}

grupo('El dólar vigente')
{
  const registros = [
    { fecha: dia(23), valor: 1010.87, fuente: FUENTE_MINDICADOR },
    { fecha: dia(24), valor: 1017.05, fuente: FUENTE_MINDICADOR }
  ]
  const hoy = dia(27)
  const v = dolarVigente(registros, hoy)!
  igual('es el último publicado hasta hoy', v.valor, 1017.05)
  igual('dice cuántos días tiene: el Banco Central no publica en feriados ni fines de semana', v.diasAtras, 3)
  igual('no hay dólar si no hay registros', dolarVigente([], hoy), null)
  igual('uno con fecha futura no se usa', dolarVigente([{ fecha: dia(30), valor: 999, fuente: 'Manual' }], hoy), null)
  igual('el origen se lee completo', origenDolar(v), 'Dólar observado del 24 dic 2026 (mindicador.cl, Banco Central de Chile)')
}

grupo('Qué dólar toma un costeo nuevo')
{
  const vigente = { fecha: dia(24), valor: 1017.05, fuente: FUENTE_MINDICADOR, diasAtras: 3 }
  igual('el del día, con su fecha y su fuente', decidirTipoCambio(vigente, { valor: 980, codigo: 'GESI-C3' }), { valor: 1017.05, fecha: dia(24), fuente: FUENTE_MINDICADOR })
  const d = decidirTipoCambio(null, { valor: 980, codigo: 'GESI-C3' })!
  igual('sin dólar del día, el del último costeo, diciendo de cuál', [d.valor, d.fuente], [980, 'Copiado del costeo GESI-C3'])
  igual('sin nada, vacío: no se inventa', decidirTipoCambio(null, null), null)
}

terminar()
