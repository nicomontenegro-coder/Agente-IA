import Link from 'next/link'
import { notFound } from 'next/navigation'

import Documento from '@/componentes/documento'
import { db } from '@/lib/db'
import { empresa } from '@/lib/compras-db'
import { codigo } from '@/lib/codigos'
import { textoRfq, type Idioma } from '@/lib/documentos'

export const dynamic = 'force-dynamic'

/**
 * La RFQ en PDF con membrete. El cuerpo es el mismo texto que se copia para
 * WhatsApp o Alibaba (`textoRfq`): un solo texto, dos formas de enviarlo.
 */
export default async function ImprimirRfq({ params, searchParams }: { params: Promise<{ inv: string }>; searchParams: Promise<{ idioma?: string }> }) {
  const { inv } = await params
  const idioma: Idioma = (await searchParams).idioma === 'es' ? 'es' : 'en'
  const [i, e] = await Promise.all([
    db.invitacion.findUnique({ where: { id: inv }, include: { proveedor: true, compra: { include: { lineas: { orderBy: { orden: 'asc' } } } } } }),
    empresa()
  ])
  if (!i) notFound()
  const c = i.compra
  const cod = codigo('compra', c.numero)
  const t = textoRfq(
    {
      codigo: cod,
      tema: c.titulo,
      incoterm: c.incoterm,
      lugar: c.lugar,
      destino: c.destino,
      plazoRespuesta: c.plazoRespuesta,
      lineas: c.lineas.map((l) => ({ descripcion: l.descripcion, especificacion: l.especificacion, cantidad: l.cantidad, unidad: l.unidad })),
      contacto: i.proveedor.contacto,
      firmante: e.contacto ?? e.nombre,
      empresa: e.nombre
    },
    idioma
  )
  return (
    <Documento
      titulo={idioma === 'en' ? 'REQUEST FOR QUOTATION' : 'SOLICITUD DE COTIZACIÓN'}
      codigo={cod}
      fecha={i.enviadaEl ?? new Date()}
      idioma={idioma}
      volver={{ href: `/compras/${c.id}/rfq/${i.id}`, etiqueta: 'Volver a la RFQ' }}
      acciones={
        <Link href={`/imprimir/rfq/${i.id}${idioma === 'en' ? '?idioma=es' : ''}`} className="btn btn-neutro">
          {idioma === 'en' ? 'Ver en español' : 'Ver en inglés'}
        </Link>
      }
      referencias={`${idioma === 'en' ? 'To' : 'Para'}: ${i.proveedor.nombre}${i.proveedor.pais ? `, ${i.proveedor.pais}` : ''}`}
    >
      <p style={{ fontWeight: 700, margin: '14px 0 8px' }}>{t.asunto}</p>
      <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.55 }}>{t.cuerpo}</div>
    </Documento>
  )
}
