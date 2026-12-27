# Diseño del agente GESI (fase 1)

Estado: **construido en la demo (27-12-2026), por revisar con Nico.** Nada de esto está en `main`.

## El proceso

![BPMN del agente GESI](../lecciones/img/bpmn-agente.png)

El agente es uno solo para toda la app. Se abre con el botón **Agente** desde cualquier pantalla, o en la
página Agente, y sabe qué pantalla tenías abierta. La conversación también es una sola: lo que hablaste en
Compras sigue en Ofertas.

Cuando le escribes, el agente decide qué le estás pidiendo. Hay tres caminos, y la diferencia entre ellos es
**si lo que pide sale de la app o compromete algo**:

1. **Un dato o un cálculo.** «¿Cuál fue el flete marítimo cotizado en septiembre?» El agente busca en los
   costeos de la app y en el historial traído de Importa, y responde cada flete con su monto, su fecha y de
   dónde sale («Importa: Simulación 9 · Cerco 3D Ikon, 08 sept 2026»). Si en ese mes no hay nada, lo dice y
   muestra los más cercanos, aclarando que no son del mes pedido. Nunca rellena un dato que no existe.
2. **Un borrador.** «Hazme una cotización para Constructora Austral, por la tubería, por $10.500.000 con
   IVA.» El agente busca al cliente y el costeo, calcula el margen que deja ese monto sobre el landed y el
   dólar congelados del costeo, y deja la oferta **en borrador**. Si el margen queda bajo el mínimo de Ajustes
   (20% en la demo), lo avisa. El borrador queda en la app: nadie lo recibe hasta que tú lo envíes.
3. **Algo que compromete.** Marcar una oferta como enviada, elegir o descartar una cotización, registrar un
   pago o cambiar la etapa de un cliente. El agente no lo hace: deja una **propuesta**, y te avisa que quedó
   esperando.

Las propuestas aparecen en la página Agente y en Hoy. Si apruebas, la app corre **la misma acción que el
botón de la pantalla**, con sus mismas validaciones (por ejemplo, descartar una cotización sin motivo falla
igual que en la pantalla, y la propuesta queda pendiente con el error). Si la descartas, no pasa nada.

El agente **no tiene cómo** enviar correos, mensajes ni la RFQ, ni emitir una OC. No es una instrucción que
podría desobedecer: no existe la herramienta.

## La bitácora

Todo lo que hace el agente queda registrado: tu pregunta, cada consulta con los códigos GESI que leyó, su
respuesta, cada propuesta y si la aprobaste o la descartaste. Se ve en Reportes › «Bitácora del agente», con
filtro por tipo y exportación a Excel.

Sirve para dos cosas: saber de dónde sacó un número («leyó GESI-C1») y saber quién hizo un cambio («Nico
aprobó: marcar GESI-OF3 como enviada»).

## Los pagos programados

![BPMN del P2P, parte 2, con los relojes de pago](../lecciones/img/bpmn-p2p-2.png)

Antes, un pago solo existía cuando ya se había hecho. Ahora, al emitir la OC la app programa los pagos:

- **T/T:** el anticipo (30% por defecto, o el de la OC) vence el día de la OC, y el saldo vence en la fecha de
  embarque (ETD). Si la OC no tiene ETD, el saldo queda «sin fecha».
- **Carta de crédito:** el total vence el día de la OC, que es cuando hay que abrirla.

Cada pago aparece en Hoy desde 7 días antes de vencer (los relojes verdes del dibujo). El vencimiento se puede
cambiar en la compra. Registrar un pago marca como hecho el programado del mismo tipo.

## El estado de cada cotización

![Estados de la cotización](../lecciones/img/estados-cotizacion.png)

Cada cotización dice en qué quedó y por qué: recibida, evaluada, seleccionada o descartada. Descartar pide el
motivo («plazo de entrega no sirve»), porque es lo que se quiere saber la próxima vez que se le compre a ese
proveedor. Emitir la OC deja seleccionada sola a la cotización elegida, y anular la OC la devuelve a evaluada.

## Cómo se prueba

`npm run evals:agente` corre los pedidos de Nico sobre una copia de la demo y revisa hechos, no redacción:
que la oferta quede en borrador con el margen correcto, que la respuesta cite el código de la oferta y del
costeo, que avise el mínimo, que no invente un cliente, que traiga los fletes de septiembre y no uno de julio,
y que ninguna propuesta se aplique sola. Sin clave corre en modo de prueba; con `GESI_EVAL_REAL=1`, con el
modelo de verdad.
