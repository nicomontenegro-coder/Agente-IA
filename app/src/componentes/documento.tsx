import Link from 'next/link'
import type { ReactNode } from 'react'

import { empresa } from '@/lib/compras-db'
import { lineasMembrete, textoPie, cssPagina, fechaDocumento, type IdiomaDoc } from '@/lib/plantilla'
import BotonImprimir from './boton-imprimir'

/**
 * La plantilla de impresión GESI. Todo documento (RFQ, OC, oferta, lista de
 * venta, reportes) se arma dentro de ella: el membrete sale de Empresa y el
 * pie de cada página impresa lleva el código, la fecha y el número de página.
 * Cada documento pone su contenido y sus estilos propios; lo común vive aquí
 * y en `.hoja` de globals.css.
 */
export default async function Documento({
  titulo,
  codigo,
  fecha,
  idioma = 'es',
  volver,
  acciones,
  estampa,
  referencias,
  children
}: {
  titulo: string
  codigo: string | null
  fecha: Date
  idioma?: IdiomaDoc
  volver: { href: string; etiqueta: string }
  /** Botones propios del documento (idioma, canal). */
  acciones?: ReactNode
  /** Un sello sobre el título: ANULADA, BORRADOR. */
  estampa?: ReactNode
  /** Líneas bajo el código: la compra de origen, la cotización del proveedor. */
  referencias?: ReactNode
  children: ReactNode
}) {
  const e = await empresa()
  const [nombre, ...resto] = lineasMembrete(e)
  return (
    <div className="documento-fondo">
      <style>{cssPagina(textoPie(codigo, titulo, fecha, idioma), idioma)}</style>
      <div className="botones">
        <Link href={volver.href} className="btn btn-neutro">
          {volver.etiqueta}
        </Link>
        {acciones}
        <BotonImprimir />
      </div>
      <div className="hoja">
        <div className="membrete">
          <div>
            <div className="empresa">{nombre}</div>
            {resto.map((l) => (
              <div key={l} className="suave">
                {l}
              </div>
            ))}
          </div>
          <div className="doc-cab">
            <div className="doc-titulo">{titulo}</div>
            {estampa}
            <div>
              {codigo && <strong>{codigo} · </strong>}
              {fechaDocumento(fecha, idioma)}
            </div>
            {referencias && <div className="suave">{referencias}</div>}
          </div>
        </div>
        {children}
      </div>
    </div>
  )
}
