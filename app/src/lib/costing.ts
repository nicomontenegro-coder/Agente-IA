/**
 * Motor de costeo de importación.
 *
 * Toma una lista de ítems (cada uno con su precio, incoterm y arancel) más
 * una lista de costos, y calcula el costo unitario puesto en bodega.
 *
 * Es una función pura: no toca la base de datos ni la red. Eso la hace fácil
 * de testear y de reutilizar (por ejemplo, para comparar escenarios).
 */

import {
  CIF_STAGES,
  type Incoterm,
  type Stage,
  isIncluded,
  requiresDeduction
} from './incoterms'

// ─────────────────────────── Entradas ───────────────────────────

export interface FxRates {
  /** Moneda en la que se hace todo el cálculo. */
  base: string
  /** Cuántas unidades de `base` vale 1 unidad de cada moneda. Ej: { USD: 1, CLP: 0.00105 } con base USD. */
  rates: Record<string, number>
}

export interface CostingItem {
  id: string
  nombre: string
  cantidad: number
  precioUnitario: number
  moneda: string
  incoterm: Incoterm
  /** Arancel ad valorem como fracción. 0.06 = 6%. En Chile suele ser 0 con TLC. */
  arancel: number
  /** Peso y volumen: informativos, y base alternativa de prorrateo. */
  pesoKg?: number
  volumenCbm?: number
  /**
   * Solo para incoterms D (DAP/DPU/DDP): costos posteriores a la llegada que
   * ya vienen embebidos en el precio y hay que descontar para llegar al CIF.
   * No incluyas aquí arancel ni IVA de un DDP: esos se despejan solos.
   */
  deducciones?: Partial<Record<Stage, number>>
  /**
   * Impuestos específicos de importación además del IVA (ILA de bebidas,
   * impuesto al lujo…), como fracción. Se calculan sobre CIF + arancel, igual
   * que el IVA. Los no recuperables son costo; los recuperables, como el IVA,
   * se muestran pero no entran al costo.
   */
  impuestos?: { nombre: string; tasa: number; recuperable?: boolean }[]
  /** Moneda de las deducciones. Por defecto, la del ítem. */
  monedaDeducciones?: string
}

/**
 * El arancel único de la zona franca.
 *
 * Entrando por zona franca no se paga el arancel del producto ni el IVA de
 * importación: se paga este 0,5% y nada más.
 */
export const ARANCEL_ZONA_FRANCA = 0.005

export type Alcance = 'COMPARTIDO' | 'ITEM'
export type BaseProrrateo = 'VALOR' | 'PESO' | 'VOLUMEN' | 'CANTIDAD'

/**
 * Sobre qué se calcula un costo.
 *
 * `MONTO` es una cifra fija, que es lo habitual. Las demás son porcentajes:
 * el agente de aduana cobra un 0,5% del CIF, el seguro un 0,5% del CFR, los
 * servicios de zona franca un 0,5% del CIF. Esos costos se mueven con el
 * valor de la carga, así que escribirlos como cifra fija obliga a recalcular
 * a mano cada vez que cambia una cantidad o un precio —y en la práctica
 * significa que quedan desactualizados sin que nadie lo note.
 */
export type BaseCosto = 'MONTO' | 'FOB' | 'CFR' | 'CIF'

export interface CostLine {
  id: string
  etapa: Stage
  descripcion: string
  /** Una cifra en `moneda`, o un porcentaje si `base` no es `MONTO`. */
  monto: number
  moneda: string
  /** `MONTO` por defecto: una cifra fija, como era antes. */
  base?: BaseCosto
  /** COMPARTIDO se reparte entre todos los ítems; ITEM se carga a uno solo. */
  alcance: Alcance
  itemId?: string
}

export interface CostingInput {
  items: CostingItem[]
  costos: CostLine[]
  /** IVA de importación como fracción. Chile: 0.19. */
  iva: number
  /**
   * La carga entra por zona franca.
   *
   * Cambia los dos tributos de la importación: no se paga IVA, y el arancel
   * deja de ser el del producto —6% para los tubos, 0% con TLC— y pasa a ser
   * el 0,5% de la zona, parejo para todo. Por eso no se puede dejar que cada
   * producto siga con su tasa: daría un costo que no existe.
   */
  viaZonaFranca?: boolean
  fx: FxRates
  /** Criterio para repartir los costos compartidos. */
  baseProrrateo: BaseProrrateo
  /** Moneda en la que quieres leer el resultado. Por defecto, la base. */
  monedaVisualizacion?: string
}

// ─────────────────────────── Salidas ───────────────────────────

export interface ItemBreakdown {
  itemId: string
  nombre: string
  cantidad: number
  incoterm: Incoterm

  /** Precio del proveedor, convertido a moneda base. */
  valorCotizado: number
  /**
   * El unitario tal como lo cotizó el proveedor, en su moneda y sin convertir.
   * Es el único número de la fila que se puede contrastar contra el PDF: sin
   * él, el total de la línea aparece sin de dónde sale (regla 2).
   */
  precioUnitario: number
  moneda: string
  /** Costos post-llegada descontados del precio (solo incoterms D). */
  deducciones: number
  /** Parte del precio que corresponde a la cadena hasta CIF. */
  valorVendedorCif: number
  /** Costos pre-CIF que pagas tú (directos + prorrateados). */
  costosPreCifComprador: number

  /** Base aduanera. Sobre esto se calculan arancel e IVA. */
  valorCif: number

  arancel: number
  tasaArancel: number
  iva: number
  /** Impuestos específicos que son costo (no se recuperan). */
  impuestosEspecificos: number
  /** Impuestos específicos recuperables: como el IVA, fuera del costo. */
  impuestosRecuperables: number
  detalleImpuestos: { nombre: string; tasa: number; monto: number; recuperable: boolean }[]
  /** Costos post-CIF que pagas tú (directos + prorrateados). */
  costosPostCifComprador: number

  /** Costo real de adquisición: el IVA se recupera, así que no cuenta. */
  costoTotalSinIva: number
  costoTotalConIva: number
  costoUnitarioSinIva: number
  costoUnitarioConIva: number

  /** Cuánto encarece el precio de lista, en veces. 1.35 = 35% más caro. */
  factorSobrecosto: number
  /** Participación de este ítem en el prorrateo de costos compartidos. */
  porcentajeProrrateo: number

  /** Detalle por etapa, en moneda base. */
  porEtapa: Partial<Record<Stage, number>>
}

export interface CostingResult {
  items: ItemBreakdown[]
  /** Cuánto costó cada línea de costo, en la moneda base. */
  porCosto: Record<string, number>
  totales: {
    valorCif: number
    arancel: number
    iva: number
    impuestosEspecificos: number
    costoTotalSinIva: number
    costoTotalConIva: number
  }
  monedaBase: string
  monedaVisualizacion: string
  /** Multiplicador para pasar de moneda base a moneda de visualización. */
  factorVisualizacion: number
  advertencias: string[]
}

// ─────────────────────────── Motor ───────────────────────────

function convertir(monto: number, desde: string, fx: FxRates): number {
  if (desde === fx.base) return monto
  const tasa = fx.rates[desde]
  if (!tasa || !Number.isFinite(tasa)) {
    throw new Error(`Falta el tipo de cambio de ${desde} a ${fx.base}`)
  }
  return monto * tasa
}

const esPreCif = (etapa: Stage) => CIF_STAGES.includes(etapa)

export function calcularCosteo(input: CostingInput): CostingResult {
  const { items, costos, iva: ivaDeclarado, fx, baseProrrateo, viaZonaFranca } = input
  // Por zona franca no hay IVA de importación que pagar.
  const iva = viaZonaFranca ? 0 : ivaDeclarado
  const advertencias: string[] = []

  if (items.length === 0) {
    throw new Error('La simulación necesita al menos un ítem')
  }

  // ── Paso 1: llevar cada precio a moneda base y despejar su Valor CIF ──
  // Un DAP/DPU/DDP trae costos de destino dentro del precio. Aduana no los
  // grava, así que hay que sacarlos antes de calcular arancel e IVA.
  const preliminar = items.map((item) => {
    const valorCotizado = convertir(
      item.cantidad * item.precioUnitario,
      item.moneda,
      fx
    )

    let deducciones = 0
    if (requiresDeduction(item.incoterm)) {
      const monedaDed = item.monedaDeducciones ?? item.moneda
      for (const [etapa, monto] of Object.entries(item.deducciones ?? {})) {
        // Arancel e IVA de un DDP no se deducen a mano: se despejan abajo.
        if (etapa === 'ARANCEL' || etapa === 'IVA') continue
        deducciones += convertir(monto ?? 0, monedaDed, fx)
      }
      if (deducciones === 0) {
        advertencias.push(
          `"${item.nombre}" es ${item.incoterm}: el precio incluye costos de destino. ` +
            `Sin deducciones, el Valor CIF queda sobreestimado y pagarás arancel e IVA de más.`
        )
      }
    }

    let valorVendedorCif: number
    if (isIncluded(item.incoterm, 'IVA') || isIncluded(item.incoterm, 'ARANCEL')) {
      // DDP: el precio incluye arancel e IVA. Se despejan algebraicamente.
      //   P - D = CIF · (1 + arancel) · (1 + iva)
      const divisor = (1 + item.arancel) * (1 + iva)
      valorVendedorCif = (valorCotizado - deducciones) / divisor
    } else {
      valorVendedorCif = valorCotizado - deducciones
    }

    if (valorVendedorCif <= 0) {
      throw new Error(
        `Las deducciones de "${item.nombre}" superan su precio. Revisa los montos.`
      )
    }

    return { item, valorCotizado, deducciones, valorVendedorCif }
  })

  // ── Paso 2: peso de cada ítem para repartir los costos compartidos ──
  const pesoDe = (p: (typeof preliminar)[number]): number => {
    switch (baseProrrateo) {
      case 'VALOR':
        return p.valorVendedorCif
      case 'PESO':
        return (p.item.pesoKg ?? 0) * p.item.cantidad
      case 'VOLUMEN':
        return (p.item.volumenCbm ?? 0) * p.item.cantidad
      case 'CANTIDAD':
        return p.item.cantidad
    }
  }

  const pesos = preliminar.map(pesoDe)
  const sumaPesos = pesos.reduce((a, b) => a + b, 0)

  let porcentajes: number[]
  if (sumaPesos > 0) {
    porcentajes = pesos.map((p) => p / sumaPesos)
  } else {
    // Sin datos para prorratear (ej: elegiste peso pero no lo cargaste):
    // repartir en partes iguales es mejor que dividir por cero.
    advertencias.push(
      `No hay datos de ${baseProrrateo.toLowerCase()} en los ítems. ` +
        `Los costos compartidos se repartieron en partes iguales.`
    )
    porcentajes = preliminar.map(() => 1 / preliminar.length)
  }

  // ── Paso 3: repartir los costos entre los ítems, etapa por etapa ──
  const porEtapaPorItem: Partial<Record<Stage, number>>[] = preliminar.map(
    () => ({})
  )
  // Cuánto terminó costando cada línea de costo. Un porcentaje se escribe
  // como «0,5» y hay que poder decir a cuántos dólares equivale; y tres
  // costos de la misma etapa, sumados, dejan de poder mostrarse uno por uno.
  const porCosto: Record<string, number> = {}

  const sumar = (idx: number, etapa: Stage, monto: number, costoId?: string) => {
    porEtapaPorItem[idx][etapa] = (porEtapaPorItem[idx][etapa] ?? 0) + monto
    if (costoId) porCosto[costoId] = (porCosto[costoId] ?? 0) + monto
  }

  /** A qué ítem va un costo de alcance ITEM, o -1 si apunta a uno que no está. */
  const indiceDe = (costo: CostLine) => {
    const idx = preliminar.findIndex((p) => p.item.id === costo.itemId)
    if (idx === -1) {
      advertencias.push(
        `El costo "${costo.descripcion}" apunta a un ítem que no está en la simulación y se ignoró.`
      )
    }
    return idx
  }

  const esPorcentaje = (c: CostLine) => c.base != null && c.base !== 'MONTO'

  // Primero los montos fijos. Las bases de los porcentajes se calculan sobre
  // esto, no sobre el resultado de otros porcentajes: así el número es
  // predecible y se puede explicar —«0,5% del CIF de la factura»— en vez de
  // depender del orden en que se escribieron los costos.
  for (const costo of costos) {
    if (esPorcentaje(costo)) continue
    const monto = convertir(costo.monto, costo.moneda, fx)
    if (monto === 0) continue

    if (costo.alcance === 'ITEM') {
      const idx = indiceDe(costo)
      if (idx === -1) continue
      sumar(idx, costo.etapa, monto, costo.id)
    } else {
      preliminar.forEach((_, idx) => sumar(idx, costo.etapa, monto * porcentajes[idx], costo.id))
    }
  }

  // Las tres bases de cada ítem, con los fijos ya repartidos.
  //
  // El CIF se conoce entero. El CFR es el CIF menos el seguro que paga el
  // comprador, y el FOB es el CFR menos el flete. Esa resta solo vale si el
  // precio del proveedor no trae ya el flete o el seguro adentro: si el
  // incoterm los incluye, no hay forma de saber cuánto de su precio es cada
  // cosa, y se avisa en vez de inventar la separación.
  const basesDe = (idx: number): Record<Exclude<BaseCosto, 'MONTO'>, number> => {
    const etapas = porEtapaPorItem[idx]
    const p = preliminar[idx]
    const preCif = (Object.entries(etapas) as [Stage, number][])
      .filter(([etapa]) => esPreCif(etapa))
      .reduce((a, [, monto]) => a + monto, 0)
    const cif = p.valorVendedorCif + preCif
    const cfr = cif - (etapas.SEGURO ?? 0)
    const fob = cfr - (etapas.FLETE ?? 0)
    return { CIF: cif, CFR: cfr, FOB: fob }
  }

  // Y ahora los porcentajes, cada uno sobre su base.
  for (const costo of costos) {
    if (!esPorcentaje(costo)) continue
    const base = costo.base as Exclude<BaseCosto, 'MONTO'>
    if (costo.monto === 0) continue

    const aplicar = (idx: number, parte: number) => {
      const p = preliminar[idx]
      // Un porcentaje sobre una base que el propio costo compone sería
      // circular: un seguro que es un % del CFR está bien, pero uno que es
      // un % del CIF se estaría cobrando sobre sí mismo.
      if (esPreCif(costo.etapa) && (base === 'CIF' || (base === 'CFR' && costo.etapa === 'FLETE'))) {
        advertencias.push(
          `"${costo.descripcion}" es un ${costo.monto}% del ${base}, pero está en una etapa que forma parte del ${base}. ` +
            `Se calcula sobre el ${base} sin incluirse a sí mismo.`
        )
      }
      if (
        (base === 'CFR' || base === 'FOB') &&
        isIncluded(p.item.incoterm, 'FLETE')
      ) {
        advertencias.push(
          `"${p.item.nombre}" es ${p.item.incoterm}: su precio ya trae el flete, así que no se sabe cuánto de él es ` +
            `${base}. El ${base} que usa "${costo.descripcion}" lo da por igual al CIF y queda sobrestimado.`
        )
      }
      const valor = basesDe(idx)[base] * (costo.monto / 100)
      sumar(idx, costo.etapa, valor * parte, costo.id)
    }

    if (costo.alcance === 'ITEM') {
      const idx = indiceDe(costo)
      if (idx === -1) continue
      aplicar(idx, 1)
    } else {
      // Un porcentaje compartido se calcula sobre la base de cada ítem, que
      // ya es su parte: repartirlo otra vez por el prorrateo lo dividiría dos
      // veces. Cada ítem paga el porcentaje de lo suyo.
      preliminar.forEach((_, idx) => aplicar(idx, 1))
    }
  }

  // ── Paso 3b: avisar si a un incoterm le faltan costos que sí debe pagar ──
  // Sin esto, un EXW parece más barato que un FOB solo porque nadie cargó
  // los gastos de origen. Es el error que hace elegir al proveedor equivocado.
  const etapasConCosto = new Set<Stage>()
  for (const c of costos) {
    if (c.monto !== 0) etapasConCosto.add(c.etapa)
  }

  // El seguro queda fuera: es opcional de verdad, y avisar por cada FOB sin
  // seguro sería ruido que termina haciendo ignorar todas las advertencias.
  const INEVITABLES: Stage[] = [
    'TRANSPORTE_ORIGEN',
    'DESPACHO_EXPO',
    'THC_ORIGEN',
    'FLETE'
  ]

  for (const p of preliminar) {
    const faltantes = INEVITABLES.filter(
      (etapa) =>
        !isIncluded(p.item.incoterm, etapa) && !etapasConCosto.has(etapa)
    )
    if (faltantes.length > 0) {
      const lista = faltantes
        .map((e) => e.toLowerCase().replace(/_/g, ' '))
        .join(', ')
      advertencias.push(
        `"${p.item.nombre}" es ${p.item.incoterm}, así que tú pagas ${lista}, ` +
          `pero no hay ningún costo cargado para eso. Su costo está subestimado ` +
          `y todavía no es comparable con un incoterm que sí los incluye.`
      )
    }
  }

  // ── Paso 4: armar el costo final de cada ítem ──
  const desglose: ItemBreakdown[] = preliminar.map((p, idx) => {
    const etapas = porEtapaPorItem[idx]

    let costosPreCif = 0
    let costosPostCif = 0
    for (const [etapa, monto] of Object.entries(etapas) as [Stage, number][]) {
      // Un costo de una etapa que el vendedor ya cubre es doble contabilidad.
      if (isIncluded(p.item.incoterm, etapa)) {
        advertencias.push(
          `"${p.item.nombre}" es ${p.item.incoterm}, que ya incluye ` +
            `${etapa.toLowerCase().replace(/_/g, ' ')}. Ese costo se está contando dos veces.`
        )
      }
      if (esPreCif(etapa)) costosPreCif += monto
      else if (etapa !== 'ARANCEL' && etapa !== 'IVA') costosPostCif += monto
    }

    const valorCif = p.valorVendedorCif + costosPreCif
    // Por zona franca el arancel del producto no corre: es el 0,5% de la
    // zona, parejo. Se guarda la tasa usada, no la del producto, para que la
    // pantalla pueda decir de dónde salió el número.
    const tasaArancel = viaZonaFranca ? ARANCEL_ZONA_FRANCA : p.item.arancel
    const arancel = valorCif * tasaArancel
    const montoIva = (valorCif + arancel) * iva

    const detalleImpuestos = (p.item.impuestos ?? []).map((imp) => ({
      nombre: imp.nombre,
      tasa: imp.tasa,
      monto: (valorCif + arancel) * imp.tasa,
      recuperable: imp.recuperable ?? false
    }))
    const impuestosEspecificos = detalleImpuestos
      .filter((d) => !d.recuperable)
      .reduce((a, d) => a + d.monto, 0)
    const impuestosRecuperables = detalleImpuestos
      .filter((d) => d.recuperable)
      .reduce((a, d) => a + d.monto, 0)

    const costoTotalSinIva = valorCif + arancel + impuestosEspecificos + costosPostCif
    const costoTotalConIva = costoTotalSinIva + montoIva + impuestosRecuperables

    etapas.ARANCEL = arancel
    etapas.IVA = montoIva

    return {
      itemId: p.item.id,
      nombre: p.item.nombre,
      cantidad: p.item.cantidad,
      incoterm: p.item.incoterm,
      valorCotizado: p.valorCotizado,
      precioUnitario: p.item.precioUnitario,
      moneda: p.item.moneda,
      deducciones: p.deducciones,
      valorVendedorCif: p.valorVendedorCif,
      costosPreCifComprador: costosPreCif,
      valorCif,
      arancel,
      tasaArancel,
      iva: montoIva,
      impuestosEspecificos,
      impuestosRecuperables,
      detalleImpuestos,
      costosPostCifComprador: costosPostCif,
      costoTotalSinIva,
      costoTotalConIva,
      costoUnitarioSinIva: costoTotalSinIva / p.item.cantidad,
      costoUnitarioConIva: costoTotalConIva / p.item.cantidad,
      factorSobrecosto: p.valorCotizado > 0 ? costoTotalSinIva / p.valorCotizado : 0,
      porcentajeProrrateo: porcentajes[idx],
      porEtapa: etapas
    }
  })

  const monedaVis = input.monedaVisualizacion ?? fx.base
  const tasaVis = monedaVis === fx.base ? 1 : fx.rates[monedaVis]
  if (!tasaVis || !Number.isFinite(tasaVis)) {
    throw new Error(`Falta el tipo de cambio de ${monedaVis}`)
  }

  return {
    items: desglose,
    porCosto,
    totales: {
      valorCif: desglose.reduce((a, i) => a + i.valorCif, 0),
      arancel: desglose.reduce((a, i) => a + i.arancel, 0),
      iva: desglose.reduce((a, i) => a + i.iva, 0),
      impuestosEspecificos: desglose.reduce((a, i) => a + i.impuestosEspecificos, 0),
      costoTotalSinIva: desglose.reduce((a, i) => a + i.costoTotalSinIva, 0),
      costoTotalConIva: desglose.reduce((a, i) => a + i.costoTotalConIva, 0)
    },
    monedaBase: fx.base,
    monedaVisualizacion: monedaVis,
    // rates[X] dice cuánta base vale 1 X, así que para ir de base a X se invierte.
    factorVisualizacion: 1 / tasaVis,
    advertencias: [...new Set(advertencias)]
  }
}
