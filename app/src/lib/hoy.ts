/**
 * La hoja «Hoy»: lo que pide atención, junto. Cada bloque dice qué regla lo
 * hizo aparecer y lleva a donde se resuelve; un bloque vacío no se muestra,
 * para que la hoja diga algo solo cuando hay algo que hacer.
 *
 * Los relojes del BPMN tienen su propia lista (relojes.ts); aquí van los
 * demás avisos del día.
 *
 * Funciones puras.
 */

import { fecha, moneda } from './formato'
import { estadoPago, ETIQUETA_PAGO } from './pagos'

const DIA = 86_400_000
const soloDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
const diasHasta = (hoy: Date, d: Date) => Math.round((soloDia(d) - soloDia(hoy)) / DIA)

export interface ItemHoy {
  texto: string
  sub: string
  enlace: string
  codigo?: string
  grave: boolean
}

export interface BloqueHoy {
  clave: string
  titulo: string
  /** Por qué aparece: la regla que lo disparó. */
  regla: string
  items: ItemHoy[]
}

export interface DatosHoy {
  propuestas: { id: string; descripcion: string; creadoEn: Date }[]
  pagos: { id: string; tipo: string; monto: number | null; moneda: string; vencimiento: Date | null; fecha: Date | null; orden: string; proveedor: string; compraId: string }[]
  lecturas: { id: string; compraId: string | null; archivoNombre: string; creadoEn: Date; error: string | null }[]
  listas: { id: string; nombre: string; vence: Date | null; enlace: string }[]
  certificados: { id: string; proveedorId: string; proveedor: string; nombre: string; vigenteHasta: Date | null }[]
}

/** Días hacia adelante para pagos y certificados. */
export const DIAS_PAGOS = 7
export const DIAS_CERTIFICADOS = 30

export function bloquesHoy(d: DatosHoy, hoy: Date): BloqueHoy[] {
  const bloques: BloqueHoy[] = [
    {
      clave: 'propuestas',
      titulo: 'Propuestas del agente por aprobar',
      regla: 'El agente no envía nada a terceros, no compromete precio ni plata y no cambia datos maestros sin tu aprobación.',
      items: d.propuestas.map((p) => ({ texto: p.descripcion, sub: `Propuesta el ${fecha(p.creadoEn)}`, enlace: '/agente#propuestas', grave: false }))
    },
    {
      clave: 'pagos',
      titulo: 'Pagos a proveedores',
      regla: `Pagos programados vencidos o que vencen en los próximos ${DIAS_PAGOS} días (anticipo contra PI, saldo a la ETD).`,
      items: d.pagos
        .filter((p) => !p.fecha && p.vencimiento && diasHasta(hoy, p.vencimiento) <= DIAS_PAGOS)
        .sort((a, b) => a.vencimiento!.getTime() - b.vencimiento!.getTime())
        .map((p) => {
          const vencido = estadoPago(p, hoy) === 'VENCIDO'
          const dd = diasHasta(hoy, p.vencimiento!)
          return {
            texto: `${ETIQUETA_PAGO[p.tipo] ?? p.tipo} a ${p.proveedor}${p.monto != null ? `: ${moneda(p.monto, p.moneda)}` : ''}`,
            sub: vencido ? `Venció el ${fecha(p.vencimiento!)}, hace ${-dd} ${dd === -1 ? 'día' : 'días'}` : dd === 0 ? 'Vence hoy' : `Vence el ${fecha(p.vencimiento!)}`,
            enlace: `/compras/${p.compraId}`,
            codigo: p.orden,
            grave: vencido
          }
        })
    },
    {
      clave: 'lecturas',
      titulo: 'Cotizaciones leídas sin revisar',
      regla: 'Lo que lee la IA de un PDF no cuenta hasta que lo revisas y eliges el proveedor.',
      items: d.lecturas.map((l) => ({
        texto: l.archivoNombre,
        sub: l.error ? `No se pudo leer: ${l.error}` : `Subido el ${fecha(l.creadoEn)}`,
        enlace: l.compraId ? `/compras/${l.compraId}/lectura/${l.id}` : '/compras',
        grave: false
      }))
    },
    {
      clave: 'listas',
      titulo: 'Listas vencidas',
      regla: 'Una lista vencida cotiza un precio que la fábrica, o tú, ya no sostiene.',
      items: d.listas
        .filter((l) => l.vence && diasHasta(hoy, l.vence) < 0)
        .map((l) => ({ texto: l.nombre, sub: `Venció el ${fecha(l.vence!)}`, enlace: l.enlace, grave: true }))
    },
    {
      clave: 'certificados',
      titulo: 'Certificados de proveedores por vencer',
      regla: `Un certificado vencido deja de sumar en la evaluación del proveedor. Se avisa ${DIAS_CERTIFICADOS} días antes.`,
      items: d.certificados
        .filter((c) => c.vigenteHasta && diasHasta(hoy, c.vigenteHasta) <= DIAS_CERTIFICADOS)
        .sort((a, b) => a.vigenteHasta!.getTime() - b.vigenteHasta!.getTime())
        .map((c) => {
          const dd = diasHasta(hoy, c.vigenteHasta!)
          return {
            texto: `${c.nombre} de ${c.proveedor}`,
            sub: dd < 0 ? `Venció el ${fecha(c.vigenteHasta!)}` : `Vence el ${fecha(c.vigenteHasta!)}`,
            enlace: `/proveedores/${c.proveedorId}`,
            grave: dd < 0
          }
        })
    }
  ]
  return bloques.filter((b) => b.items.length > 0)
}
