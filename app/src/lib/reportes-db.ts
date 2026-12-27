import 'server-only'

import { db } from './db'
import { maestroConFaltantes } from './maestro-productos'
import type { DefAtributo } from './clases'
import type { Reporte } from './reportes'

/**
 * El registro de reportes: cada uno con su grupo (el proceso al que
 * pertenece) y la función que lo arma. La pantalla, la versión imprimible y
 * el agente leen todos de aquí, así el mismo reporte no se calcula dos veces.
 */
export interface DefReporte {
  slug: string
  titulo: string
  grupo: string
  armar: () => Promise<Reporte>
}

async function maestro(): Promise<Reporte> {
  const ps = await db.producto.findMany({ orderBy: { nombre: 'asc' }, include: { familia: true, clase: { include: { atributos: true } } } })
  return maestroConFaltantes(
    ps.map((p) => ({
      id: p.id,
      codigo: p.codigo,
      nombre: p.nombre,
      familia: p.familia?.nombre ?? null,
      clase: p.clase?.nombre ?? null,
      codigoHS: p.codigoHS,
      unidad: p.unidad,
      certificacionLocal: p.certificacionLocal,
      atributos: p.atributos ? JSON.parse(p.atributos) : {},
      defs: (p.clase?.atributos ?? []).map(
        (a): DefAtributo => ({ clave: a.clave, nombre: a.nombre, tipo: a.tipo, unidad: a.unidad, opciones: a.opciones, soloSi: a.soloSi, obligatorio: a.obligatorio })
      )
    }))
  )
}

export const REPORTES: DefReporte[] = [{ slug: 'maestro-productos', titulo: 'Maestro de productos con faltantes', grupo: 'Productos', armar: maestro }]

export const reporte = (slug: string) => REPORTES.find((r) => r.slug === slug) ?? null
