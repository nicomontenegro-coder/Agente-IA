/**
 * La plantilla de impresión GESI: lo que comparten todos los documentos.
 * Membrete con los datos de Empresa, código GESI, fecha y número de página.
 * Cambiar el RUT o la dirección en Ajustes cambia todos los documentos sin
 * tocar el programa.
 *
 * Funciones puras; el componente `Documento` las pinta.
 */

export type IdiomaDoc = 'es' | 'en'

export interface DatosEmpresa {
  nombre: string
  rut: string | null
  direccion: string | null
  contacto: string | null
  email: string | null
  telefono: string | null
}

const unir = (partes: (string | null | undefined | false)[]) => partes.filter(Boolean).join(' · ')

/** Nombre, línea legal y línea de contacto; las vacías no se imprimen. */
export function lineasMembrete(e: DatosEmpresa): string[] {
  return [e.nombre, unir([e.rut && `RUT ${e.rut}`, e.direccion]), unir([e.contacto, e.email, e.telefono])].filter((l) => l !== '')
}

export function fechaDocumento(d: Date, idioma: IdiomaDoc): string {
  return new Intl.DateTimeFormat(idioma === 'en' ? 'en-GB' : 'es-CL', { day: 'numeric', month: 'long', year: 'numeric' }).format(d)
}

/** Lo que va al pie de cada página: el código, o el título si el documento no tiene código. */
export function textoPie(codigo: string | null, titulo: string, fecha: Date, idioma: IdiomaDoc): string {
  return `${codigo ?? titulo} · ${fechaDocumento(fecha, idioma)}`
}

/** La regla @page: márgenes de hoja A4 y el pie con «Página n de m» en cada hoja impresa. */
export function cssPagina(pie: string, idioma: IdiomaDoc): string {
  const texto = pie.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  const pagina = idioma === 'en' ? '"Page " counter(page) " of " counter(pages)' : '"Página " counter(page) " de " counter(pages)'
  const estilo = 'font-size: 8pt; color: #6b7280; font-family: system-ui, sans-serif;'
  return `@page { size: A4; margin: 14mm 14mm 16mm; @bottom-left { content: "${texto}"; ${estilo} } @bottom-right { content: ${pagina}; ${estilo} } }`
}
