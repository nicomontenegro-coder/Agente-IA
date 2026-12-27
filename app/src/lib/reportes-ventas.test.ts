import { igual, grupo, terminar } from './prueba'
import { carteraOfertas, embudo, agenda, hojaMargenes, vigenciaListas, listaPorCanal } from './reportes-ventas'

const dia = (d: number, m = 1) => new Date(2027, m - 1, d)
const hoy = dia(15)

grupo('Cartera de ofertas')
{
  const base = { cliente: 'Constructora Austral', titulo: 'Tubería preaislada', fecha: dia(1), falta: null }
  const r = carteraOfertas(
    [
      { ...base, id: 'a', codigo: 'GESI-OF1', estado: 'ENVIADA', vence: dia(20), total: 11_900_000 },
      { ...base, id: 'b', codigo: 'GESI-OF2', estado: 'ENVIADA', vence: dia(10), total: 5_000_000 },
      { ...base, id: 'c', codigo: 'GESI-OF3', estado: 'BORRADOR', vence: dia(30), total: null, falta: 'Falta el dólar observado' }
    ],
    hoy
  )
  igual('el titular suma solo lo enviado y vigente, y cuenta lo vencido', r.titular, '1 oferta enviada vigente por CLP 11.900.000 con IVA; 1 venció sin respuesta')
  igual('primero lo que vence antes', r.filas.map((f) => f.id), ['b', 'a', 'c'])
  igual('cuántos días le quedan', r.filas[1].celdas.vence.sub, 'quedan 5 d')
  igual('una oferta sin precio dice qué le falta', r.filas[2].celdas.total.texto, 'Falta el dólar observado')
}

grupo('Embudo')
{
  const r = embudo([{ etapa: 'COTIZADO' }, { etapa: 'CONTACTADO' }, { etapa: 'GANADO' }, { etapa: 'PERDIDO' }])
  igual('el titular separa activos, ganados y perdidos', r.titular, '2 clientes activos, 1 ganado y 1 perdido')
  igual('todas las etapas, en el orden del embudo', r.filas.length, 8)
}

grupo('Agenda')
{
  const r = agenda(
    [
      { id: 'a', nombre: 'Club Natales', etapa: 'CONTACTADO', proximaAccion: 'Mandar ficha del cerco 3D', proximaFecha: dia(14) },
      { id: 'b', nombre: 'Constructora Austral', etapa: 'COTIZADO', proximaAccion: 'Llamar', proximaFecha: dia(17) },
      { id: 'c', nombre: 'Ferretería Sur', etapa: 'IDENTIFICADO', proximaAccion: null, proximaFecha: null },
      { id: 'd', nombre: 'Perdido', etapa: 'PERDIDO', proximaAccion: null, proximaFecha: null }
    ],
    hoy
  )
  igual('el titular separa atrasados, semana y sin paso', r.titular, '1 atrasado, 1 esta semana, 1 sin próximo paso')
  igual('un perdido sin fecha no se persigue', r.filas.map((f) => f.id), ['a', 'b', 'c'])
  igual('sin acción dice qué hacer', r.filas[2].celdas.accion.texto, 'Definir el próximo paso')
}

grupo('Hoja de márgenes')
{
  const r = hojaMargenes([
    { id: 'o1', tipo: 'Oferta', nombre: 'GESI-OF1', detalle: 'Constructora', enlace: '/ofertas/o1', costoClp: 7_500_000, precioClp: 10_000_000, margenPct: 25, minimoPct: 20 },
    { id: 'o2', tipo: 'Oferta', nombre: 'GESI-OF2', detalle: 'Club', enlace: '/ofertas/o2', costoClp: 9_000_000, precioClp: 10_000_000, margenPct: 10, minimoPct: 20 }
  ])
  igual('dice cuáles quedan bajo el mínimo', r.titular, '1 queda bajo el margen mínimo: GESI-OF2')
  igual('y las pone primero', r.filas[0].id, 'o2')
}

grupo('Vigencia de listas')
{
  const r = vigenciaListas(
    [
      { id: 'a', tipo: 'Del proveedor', nombre: 'Lvzhou dic', fecha: dia(1), vence: dia(10), enlace: '/precios' },
      { id: 'b', tipo: 'De venta', nombre: 'Preventa PPR', fecha: dia(5), vence: dia(19), enlace: '/precios' },
      { id: 'c', tipo: 'Del proveedor', nombre: 'Ikon', fecha: dia(5), vence: null, enlace: '/precios' }
    ],
    hoy
  )
  igual('vencidas y por vencer', r.titular, '1 vencida y 1 vence esta semana')
  igual('hace cuántos días venció', r.filas[0].celdas.vence.sub, 'hace 5 d')
}

grupo('Lista por canal')
{
  const r = listaPorCanal([
    { listaId: 'l', lista: 'Preventa PPR', canalId: null, canal: 'Lista', descuentoPct: 0, productos: 12, margenMinimoCanal: 40, minimoPct: 25 },
    { listaId: 'l', lista: 'Preventa PPR', canalId: 'f', canal: 'Ferreterías', descuentoPct: 25, productos: 12, margenMinimoCanal: 20, minimoPct: 25 }
  ])
  igual('avisa el canal que baja del mínimo', r.titular, '1 canal deja productos bajo el margen mínimo')
  igual('cada canal enlaza a su documento', r.filas[1].enlace, '/imprimir/lista/l?canal=f')
}

terminar()
