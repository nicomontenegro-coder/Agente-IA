'use client'

export default function Imprimir() {
  return (
    <button type="button" className="btn btn-primario" onClick={() => window.print()}>
      Imprimir o guardar PDF
    </button>
  )
}
