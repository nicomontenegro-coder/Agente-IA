/**
 * Los costos que aparecen una y otra vez en una importación, por etapa.
 *
 * No es una lista cerrada: son sugerencias para no escribir "Agente de
 * aduana" de doce formas distintas y poder comparar costeos entre sí. A
 * esto se le suman los que ya usaste en tus tarifas y costeos anteriores.
 */
export const CATALOGO_COSTOS: Record<string, string[]> = {
  MERCADERIA: ['Ajuste de precio del proveedor', 'Muestras', 'Moldes o herramentales'],
  TRANSPORTE_ORIGEN: ['Transporte fábrica a puerto', 'Transporte interno en origen'],
  DESPACHO_EXPO: ['Despacho aduanero de exportación', 'Certificado de origen', 'Inspección previa al embarque'],
  THC_ORIGEN: ['Gastos portuarios en origen (THC)', 'Consolidación en origen', 'Emisión de BL'],
  FLETE: [
    'Flete marítimo 20′',
    'Flete marítimo 40′',
    'Flete aéreo',
    'Flete LCL (por m³)',
    'Recargo de temporada alta',
    'Recargo por combustible (BAF)'
  ],
  SEGURO: ['Seguro de transporte internacional'],
  ARANCEL: ['Arancel ad valorem'],
  IVA: ['IVA de importación'],
  THC_DESTINO: ['Gastos portuarios en destino (THC)', 'Desconsolidación', 'Gate out'],
  AGENTE_ADUANA: ['Honorarios del agente de aduana', 'Aforo físico', 'Emisión de la DIN'],
  ALMACENAJE: ['Almacenaje en puerto', 'Sobreestadía del contenedor (demurrage)', 'Uso de contenedor (detention)'],
  TRANSPORTE_DESTINO: ['Transporte de puerto a bodega', 'Descarga en bodega', 'Transporte a la región'],
  IMPUESTO_ESPECIFICO: ['Impuesto específico'],
  OTRO: ['Inspección de calidad', 'Certificación o homologación', 'Courier de documentos', 'Comisión bancaria']
}

/** Las sugerencias de una etapa, sin repetir, con lo tuyo primero. */
export function sugerenciasDe(etapa: string, usadas: string[] = []): string[] {
  const vistas = new Set<string>()
  return [...usadas, ...(CATALOGO_COSTOS[etapa] ?? [])].filter((x) => {
    const clave = x.trim().toLowerCase()
    if (!clave || vistas.has(clave)) return false
    vistas.add(clave)
    return true
  })
}
