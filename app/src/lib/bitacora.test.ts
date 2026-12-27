import { igual, grupo, terminar } from './prueba'
import { codigosEn, resumirEntrada, bitacoraReporte } from './bitacora'

grupo('Lo que el agente leyó')
{
  igual('saca los códigos GESI de un texto, sin repetir', codigosEn('El flete de GESI-C1 (GESI-C1) y la oferta GESI-OF12'), ['GESI-C1', 'GESI-OF12'])
  igual('sin códigos, nada', codigosEn('No hay fletes cotizados en septiembre'), [])
  igual('la entrada se guarda corta', resumirEntrada({ texto: 'x'.repeat(500) }, 20).length, 20)
}

grupo('El reporte')
{
  const e = (id: string, turno: string, tipo: string, texto: string) => ({ id, creadoEn: new Date(2027, 0, 15, 10, 30), turno, tipo, texto, detalle: null, pantalla: '/compras', propuestaId: null })
  const r = bitacoraReporte([e('1', 'a', 'PREGUNTA', 'Hazme una oferta'), e('2', 'a', 'PROPUESTA', 'Marcar GESI-OF1 enviada'), e('3', 'b', 'PREGUNTA', 'Flete de septiembre')])
  igual('cuenta preguntas y propuestas', r.titular, '2 preguntas, 1 propuesta')
  igual('cada fila dice qué datos tocó', r.filas[1].celdas.codigos.texto, 'GESI-OF1')
  igual('vacía lo dice', bitacoraReporte([]).titular, 'El agente todavía no ha hecho nada')
}

terminar()
