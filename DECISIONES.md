# Decisiones del proyecto

Lo que se decidió, cuándo y por qué. Cualquier sesión de Claude lee esto antes de trabajar.

## 2026-11-23 — App nueva, organizada por procesos

**Decisión:** construir en este repositorio una app nueva y limpia para GESI, organizada por
**procesos** (P2P, Importación, O2C) y no por tipos de datos. Se empieza por el **P2P**, y dentro
de él por la **RFQ**.

**Por qué:** Importa está organizada por cosas (proveedores, cotizaciones, costeos, ofertas) y por
herramientas (evaluar, costear). Las piezas del ciclo de compra existen, pero ningún lugar muestra
el proceso completo ni "en qué paso va esta compra y qué sigue". Eso contradice lo aprendido en la
Lección 1 (BPMN): el proceso cruza todas las piezas y tiene que estar representado.

**Cómo:**
- Cada módulo se diseña primero con las lecciones (Event Storming → BPMN → modelo → estados) y el
  diseño lo aprueba Nico antes de programar (es el núcleo).
- Se reutilizan de Importa los cálculos probados (landed cost, incoterms, aranceles) con sus pruebas.
- Importa sigue en producción hasta que la app nueva cubra lo necesario; después se migran los datos.
- El módulo de RFQ que se había pedido en la sesión de Importa se detiene, para no construirlo dos veces.

## 2026-11-23 — TypeScript

**Decisión:** la app y el agente se escriben en **TypeScript**, no en Python.

**Por qué:** es el lenguaje de Importa, así que sus cálculos y pruebas se reutilizan tal cual, y el
Claude Agent SDK existe en TypeScript. Las lecciones de programación del curso pasan a TypeScript.

## 2026-11-23 — Una sesión por repositorio

- **Esta sesión (Agente-IA):** el curso, la app nueva y el agente.
- **La sesión de Importa:** solo mantenimiento de Importa mientras siga en uso.
- Nunca trabajan dos sesiones en el mismo repositorio al mismo tiempo. Se coordinan por GitHub.

## 2026-11-23 — Mientras se construye la app nueva

- La sesión de Importa publicó un módulo de RFQ ("Pedir cotización", `/pedidos`) antes de que se
  pudiera detener. Queda en uso: sirve para emitir RFQ ahora. Sus funciones probadas se
  reutilizan en la app nueva.
- Las RFQ se generan solo en inglés y español: nunca en idiomas que Nico no domina.

## 2026-11-24 — Primera versión de la app nueva

Nico pidió implementar el diseño sin esperar más revisiones, para avanzar. Se construyó en `app/`
la primera mitad del P2P: compras con varios productos, RFQ en inglés y español a varios
proveedores, cotizaciones con filtros y comparativa, y orden de compra imprimible con el formato
GESI. La revisión guiada del modelo (paso 1 de 5) queda pendiente y se retoma con la app funcionando.

## 2026-11-26 — Migración por valor, y listas de precios en la app nueva

- **Importa no recibe funciones nuevas.** Todo lo nuevo se construye en la app nueva (compras.gesi.cl).
- **Se migra por valor, no por un orden fijo** (patrón estrangulador): primero lo que más urge al negocio.
  Tres reglas: una función vive en una sola app a la vez; lo que se mueve, se mueve completo y se apaga en
  Importa; las dependencias se resuelven con un puente explícito (por ejemplo, el factor de internación
  se ingresa a mano diciendo de qué costeo salió, hasta que el costeo se migre).
- **Lo que urge hoy: prospectar y ofertar la preventa del embarque de Lvzhou.** Se construyó la lectura de
  listas de precios de proveedores y la lista de venta (factor y margen por familia, documento para clientes).
- El costo landed estimado es un dato central que usan varios procesos (decidir compra, precio de venta,
  evaluar mercado, negociar): ver `lecciones/img/costo-estimado.png`.

## 2026-11-27 — Base de conocimiento de productos

- Se copia la **estructura** de los estándares de la industria (GS1 GPC / UNSPSC: 4 niveles; ETIM: atributos
  fijos por clase), no su contenido: **Segmento → Familia → Clase → Producto**, cada clase con su lista de atributos.
- La jerarquía, las clases, los atributos y las equivalencias (producto GESI ↔ producto de cada proveedor) son
  **datos en la base**. Solo las reglas (PN según norma, qué fitting calza con qué tubo) van a código o skills.
- **Decidido (Nico delegó: «el estándar de la industria a nuestra escala»):** se sigue UNSPSC. Segmento 40
  (Sistemas de distribución y acondicionamiento) → Familia 4017 (Tuberías y fittings) → Clases **Tubo** y
  **Fitting**. El estándar tiene una clase por tipo de fitting; a nuestra escala el **tipo es un atributo**.
  El **material** (PPR, PVC, bronce, galvanizado) y la **unión** (termofusión, cementado, rosca) también son
  atributos: sumar PVC o bronce no agrega clases. Debajo: modelo y **variantes** (SKU con precio).
- Se parte con lo que hay en la lista de Lvzhou: tubos y fittings PPR.

## 2026-11-27 — Regla: traer y adaptar

Lo que viene de Importa **se trae y se adapta**; no se copia tal cual. Antes de usarlo en la app nueva:

1. **Se homologa con las directivas de la app nueva:** modelo con PK y FK (nada de relaciones por texto
   que hay que adivinar), clave natural única donde la hay (el RUT de un cliente), plantillas y listas como
   datos editables (no escritas en el programa), tono estándar de aplicación de negocios y la jerarquía de
   productos.
2. **Entra al BPMN:** el módulo traído se ubica en su proceso (P2P, Vender, Importación) para que se vea
   cómo conversa con los demás. Clientes quedó en `lecciones/img/bpmn-vender.png`.
3. **Se trae completo, con sus datos, y se apaga en Importa** (regla de migración por valor).
4. **Comentarios que prometen algo que el código no hace se corrigen o se borran.**

Origen: Clientes se trajo con el tipo como texto (no conversaba con los canales de la lista de venta), los
tipos escritos en el programa, el nombre como clave en vez del RUT, y un comentario que prometía un historial
de gestiones que no existía.

## 2026-11-28 — Cliente y sucursales

- **Quién compra se separa de dónde se entrega** (en SAP: solicitante y destinatario). El **cliente** (RUT,
  canal, embudo, gestiones, cotizaciones) tiene **sucursales** (ciudad, dirección, contacto y teléfono del local).
- **La compra la decide la empresa:** un solo embudo por cliente. Una gestión puede decir en qué local fue.
- Mismo RUT = mismo cliente con sus sucursales; RUT distinto (franquicia) = otro cliente. Al fusionar o importar,
  una ciudad nueva se agrega como sucursal: no hay que elegir entre ciudades. Ver `lecciones/img/cliente-sucursales.png`.

## 2026-11-29 — La lista de venta se rige por la clase

- **El margen y la unidad de venta van por clase** (Tubo: 65%, tira de 4 m; Fitting: 65%, por unidad), con
  **excepciones por atributo** (Fitting con inserto de bronce: 55%). Las clases y sus atributos son datos de la
  base de productos, así que sirven igual para la lista de Lvzhou y para la del próximo proveedor.
- **La familia del proveedor queda solo para lo no enlazado.** Se muestra en «Sin clasificar», con el enlace a
  «Revisar y enlazar»: enlazar es lo que hace que un producto se venda por su clase.
- **Documento para clientes:** clase › modelo › medida, y al final «Otros productos». El PN lleva su norma.
- Las listas ya creadas se pasaron solas: Tubería PPR → Tubo, Fittings PPR → Fitting, y si los metálicos tenían
  otro margen, quedó como excepción de inserto de bronce y de acero inoxidable.

## 2026-11-29 — La unidad de venta es del producto

- **Cómo viene un tubo (tira o rollo, y cuántos metros) es un dato del producto**, como en SAP las unidades
  alternativas del maestro de materiales. No cambia de una lista a otra, así que salió de la lista de venta: ahí
  queda solo el margen por clase. Se corrige en Productos › «Presentación de los tubos».
- **PPR: tira de 4 m. PE-RT de piso radiante: rollo** de 200 m en 16 mm, 100 m en 20 mm y 50 m el preaislado.
  Lvzhou no lo informa en su lista; son los formatos más comunes del mercado chileno (Sodimac, Cosmoplas,
  distribuidores de losa radiante) y de los catálogos europeos de tubo preaislado. Confirmar con el packing list.
- **El PE-RT se reconoce como Tubo** (material PE-RT, unión por compresión) y no lleva PN de la DIN 8077, que es de PPR.

## 2026-12-27 — Fases 0 y 1: un solo agente, reportes y pagos programados

Construido en la demo (rama `claude/charming-turing-m97tzp`) para que Nico lo revise. Diseño y dibujos en
[diseno/agente.md](diseno/agente.md).

- **Un solo agente para toda la app**, con un chat en cada pantalla. Consulta, calcula y prepara borradores
  sin pedir permiso. Lo que va a terceros, compromete precio o plata, o cambia datos maestros, lo deja como
  propuesta; aprobarla corre la misma acción de la pantalla. Todo queda en la bitácora.
- **Plantilla de impresión común** con el membrete de GESI para OC, oferta, lista, RFQ y reportes.
- **Dólar del día** desde mindicador.cl (Banco Central), con fecha y fuente; cada costeo guarda de dónde salió
  su dólar.
- **Catorce reportes** con titular, origen, Excel e impresión, y la pantalla **Hoy**, donde cada bloque dice
  qué regla lo hizo aparecer.

Por revisar con Nico (se tomaron para poder avanzar; se cambian sin rehacer nada):

- **Pagos programados:** en T/T, anticipo al día de la OC y saldo a la ETD; con carta de crédito, el total al
  día de la OC. Aparecen en Hoy 7 días antes.
- **Margen mínimo de una oferta: 20%** en la demo, en Ajustes. Bajo eso avisan el agente y la hoja de
  márgenes. En producción está vacío hasta que Nico lo escriba: vacío no avisa.
- **Qué pide aprobación:** marcar una oferta enviada, elegir o descartar una cotización, registrar un pago y
  cambiar la etapa de un cliente. **Emitir la OC no está entre las propuestas**: se hace en la pantalla de la
  compra, porque es el compromiso más grande con un proveedor.
- **El historial de Importa** se trae con `scripts/migrar-importa.ts`, que hay que correr en el servidor (la
  base de Importa está allá). Hasta entonces el agente solo ve los fletes de los costeos de la app.
- **Las evaluaciones del agente** corren en modo de prueba sin clave. Con el modelo real hay que correrlas en
  el servidor (`GESI_EVAL_REAL=1 npm run evals:agente`), y cuestan.
