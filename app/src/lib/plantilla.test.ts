import { igual, grupo, terminar } from './prueba'
import { lineasMembrete, textoPie, fechaDocumento, cssPagina } from './plantilla'

const gesi = { nombre: 'GESI SpA', rut: '76.000.000-0', direccion: 'Punta Arenas, Chile', contacto: 'Nico', email: 'contacto@gesi.example', telefono: null }

grupo('Membrete')
{
  igual('el nombre, la línea legal y la de contacto salen de Empresa', lineasMembrete(gesi), ['GESI SpA', 'RUT 76.000.000-0 · Punta Arenas, Chile', 'Nico · contacto@gesi.example'])
  igual('lo que falta no deja separadores sueltos', lineasMembrete({ ...gesi, rut: null, direccion: null, contacto: null, email: null }), ['GESI SpA'])
}

grupo('Pie de página')
{
  const d = new Date(2026, 11, 27)
  igual('la fecha del documento en español', fechaDocumento(d, 'es'), '27 de diciembre de 2026')
  igual('y en inglés para el proveedor', fechaDocumento(d, 'en'), '27 December 2026')
  igual('código y fecha en cada página', textoPie('GESI-OC7', 'ORDEN DE COMPRA', d, 'es'), 'GESI-OC7 · 27 de diciembre de 2026')
  igual('sin código, el título del documento', textoPie(null, 'LISTA DE PRECIOS', d, 'es'), 'LISTA DE PRECIOS · 27 de diciembre de 2026')
  const css = cssPagina('Cotización «Galpón» · 27 de diciembre de 2026', 'es')
  igual('el pie numera las páginas', css.includes('counter(page)') && css.includes('counter(pages)'), true)
  igual('una comilla en el texto no rompe la regla CSS', cssPagina('Galpón "Natales"', 'es').includes('Galpón \\"Natales\\"'), true)
  igual('en inglés dice Page', cssPagina('x', 'en').includes('"Page "'), true)
}

terminar()
