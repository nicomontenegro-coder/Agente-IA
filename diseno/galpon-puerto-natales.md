# Galpón 38 × 19 × 8 m — Puerto Natales

Recinto deportivo cerrado de entrenamiento (≤ 50 personas), terreno rural a
~2 km de la costa. Diciembre 2026: el cliente aún no tiene presupuesto; GESI lo
acompaña para ser quien le venda el galpón cuando compre.

## Cargas de diseño (revisión preliminar, la confirma el calculista)

| Parámetro | Valor | Fuente |
|---|---|---|
| Viento básico | 55 m/s, ráfaga de 3 s | NCh 432:2010, Tabla 6 (franja 50°–56° S). Natales no tiene estación en la Tabla 5 |
| Exposición | C | 2 km de la costa > 200 m que exige la D |
| Importancia | 1,0 (categoría II) | Menos de 300 personas |
| Presión q_h | ≈ 1,55 kN/m² | K_z 0,98, K_d 0,85 |
| Equivalente chino (GB 50009) | w0 ≈ 0,94 kN/m² | 55 / 1,42 = 38,7 m/s medio 10 min |
| Nieve | 1,5 kN/m² pedido; la norma daría ~0,25 | NCh 431:2010, certeza media |
| Sismo | Zona 2 | NCh 433 |

Pendiente: verificar si rige la NCh 432:2025 (se informó oficializada en
agosto de 2026, no verificado).

## Acero: estimación contra lo cotizado

`herramientas/predimensionar_galpon.py`, ±20 %:

| Escenario | Estimado | Cotizado |
|---|---|---|
| 55 m/s ráfaga 3 s (correcto) | ~33 t | Ridge ≈ 39,8 t · Lanying 40,2 t |
| 55 m/s como medio 10 min (doble) | ~56 t | |
| 50 m/s ráfaga 3 s | ~31 t | Xinghe 36,6 t |
| Nieve 0,5 en vez de 1,5 | ~33 t (igual) | |

Lectura: los tres interpretaron bien el viento; cotizan ~20 % sobre la
estimación, dentro del margen de error. En Natales manda el viento, no la
nieve: bajar la nieve no ahorra acero.
