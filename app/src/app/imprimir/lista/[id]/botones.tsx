import Link from 'next/link'

/** Cada canal recibe su lista con su precio: un botón por canal. */
export default function Canales({ id, canales, actual }: { id: string; canales: { id: string; nombre: string }[]; actual: string | null }) {
  if (canales.length === 0) return null
  return (
    <>
      <Link href={`/imprimir/lista/${id}`} className={`btn ${actual ? 'btn-neutro' : 'btn-primario'}`}>
        Precio lista
      </Link>
      {canales.map((c) => (
        <Link key={c.id} href={`/imprimir/lista/${id}?canal=${c.id}`} className={`btn ${actual === c.id ? 'btn-primario' : 'btn-neutro'}`}>
          {c.nombre}
        </Link>
      ))}
    </>
  )
}
