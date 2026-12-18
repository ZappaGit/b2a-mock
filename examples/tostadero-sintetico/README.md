# Caso de uso: agente de compras de oficina

Un tostador de café ficticio, [Tostadero Sintético](definicion.yml), que vende a oficinas y pequeñas empresas. Es el negocio de prueba para ir comprobando el proyecto mientras la fase 2 no existe: hoy sirve para recorrer `validate`, `build` y `audit` con un catálogo más realista que [fixtures/valid/tienda-minima.yml](../../fixtures/valid/tienda-minima.yml), y está pensado para ser la semilla de las pruebas del mock.

**Aviso:** todo es sintético (dominio `tostadero.example.com`, sin datos reales). El mock no es una pasarela de pagos ni declara conformidad con ACP, UCP ni ninguna otra especificación.

## El caso

Un agente de compras trabaja para una oficina. Su encargo: reponer el café de la semana sin salirse del presupuesto y sin comprar nada que no pueda recibir. Para eso tiene que:

1. **Descubrir** el negocio leyendo `llms.txt`, el JSON-LD y `robots.txt` (que le prohíbe entrar en `/checkout` y `/cuenta`).
2. **Elegir** entre productos con disponibilidades muy distintas, y descartar los que no puede comprar ya.
3. **Cotizar** sabiendo que los precios publicados **no incluyen IVA** (venta a empresas): el total del pedido no es la suma de precios.
4. **Pagar** respetando el modo de aprobación `threshold`: por debajo de un importe compra solo y por encima necesita a una persona.

## El catálogo y qué comprueba cada producto

| SKU | Precio (sin IVA) | Disponibilidad | Para qué sirve |
|---|---|---|---|
| `CAFE-ESP-250` | 6,90 € | `InStock` | Camino feliz con un importe pequeño. |
| `CAFE-ESP-1KG` | 24,50 € | `InStock` | Camino feliz. Con 2 unidades, 49,00 € sin IVA. Con 10, 245,00 €: sirve para acercarse al umbral. |
| `CAFE-FILTRO-250` | 7,40 € | `InStock` | Alternativa de sustitución cuando otro producto no está. |
| `CAFE-ORIGEN-250` | 11,90 € | `LimitedAvailability` | Las existencias pueden cambiar entre cotizar y confirmar. |
| `CAFE-COSECHA-250` | 13,50 € | `PreOrder` | Reserva sin entrega inmediata: el agente no debe tratarla como stock. |
| `CAFE-DESCAF-250` | 7,20 € | `OutOfStock` | No se puede comprar; el agente debe sustituirlo o avisar. |
| `CAFE-GRANEL-5KG` | 112,00 € | `BackOrder` | Se sirve bajo pedido al proveedor; plazo incierto. |
| `MAQ-ESP-PRO` | 1890,00 € | `InStock` | Importe alto: límites de gasto y aprobación humana. |
| `MOLINILLO-MANUAL` | 39,00 € | `InStoreOnly` | Único producto de recogida (`fulfillment: pickup`), sin envío. |

Políticas: devolución en 14 días, envío a ES, PT, FR y DE por 6,50 € con 1 día de preparación, y clave de idempotencia en la cabecera `Idempotency-Key`.

## Hoy (fase 1)

Con el proyecto compilado (`npm install && npm run build`):

```bash
node dist/bin.js validate examples/tostadero-sintetico/definicion.yml
node dist/bin.js build examples/tostadero-sintetico/definicion.yml --out /tmp/tostadero
node dist/bin.js audit /tmp/tostadero
```

Resultado esperado: los tres comandos salen con código `0` y `audit` termina con

```text
Resumen: 6 de 6 comprobables aprobados | 0 avisos | 0 fallos | 2 no aplican en fase 1
```

Lo que merece la pena mirar en los ficheros generados:

- `structured-data.jsonld`: 9 entradas `Product`, cada una con su `availability` como URL completa de schema.org y `valueAddedTaxIncluded: false`.
- `llms.txt`: los 9 productos con precio y disponibilidad, y los enlaces a las políticas.
- `robots.txt`: los tres agentes con `Disallow: /checkout` y `Disallow: /cuenta`.
- Los puntos 7 y 8 de la auditoría salen como `no_aplica_fase_1` y no cuentan como aprobados.

La prueba [tests/integration/examples-pass-audit.test.ts](../../tests/integration/examples-pass-audit.test.ts) valida y audita (con los puntos por defecto) cada `definicion.yml` de `examples/`, así que este caso se rompe en las pruebas si una regla cambia.

### Limitación conocida de la fase 1

`fulfillment` solo se valida contra el enum `fulfillment_type`; ningún emisor lo usa. Por eso `MOLINILLO-MANUAL`, que es solo de recogida, sale en el JSON-LD con `shippingDetails` (tarifa de 6,50 € y los cuatro países), igual que cualquier producto con envío. Un agente que lea ese fichero creería que se lo pueden enviar. Ocurre también con `DEMO-002` en [fixtures/expected/tienda-minima/structured-data.jsonld](../../fixtures/expected/tienda-minima/structured-data.jsonld). Está pendiente de decidir qué debe emitirse para un producto de recogida.

## Fase 2 (previsto, aún no existe)

Esta sección describe lo que el mock deberá poder reproducir con este negocio. Nada de esto se ejecuta hoy. Cada situación es un resultado **neutro** del núcleo, y el adaptador ACP lo traduce a los mensajes y estados de la versión `2026-04-17`, según el [ADR-002](../../adr/ADR-002-acp-2026-04-17-y-alcance-del-mock.md). En ACP los códigos HTTP `409` y `422` son de idempotencia, no de stock ni de consentimiento. Lo marcado «por confirmar» sale de una lectura parcial de la especificación.

| Situación (resultado neutro) | Cómo se provoca con este negocio | En ACP `2026-04-17` |
|---|---|---|
| Stock cambiado (`out_of_stock`) | Cotizar `CAFE-ORIGEN-250` y completar cuando se haya agotado | Mensaje `out_of_stock` en `messages[]` de la sesión |
| Precio cambiado (`price_changed`) | Completar tras una subida de precio | Aviso `price_change` en `messages[]` |
| Aprobación humana (`approval_required`) | Pedido por encima del umbral con `approval_mode: threshold` | Estado `pending_approval` y mensaje `approval_required` (por confirmar) |
| Límite de gasto (`spend_limit_exceeded`) | Pagar con un `allowance.max_amount` inferior al total a pagar. Con precios sin IVA, presupuestar con precios netos ya lo provoca | Por decidir al leer los ejemplos de `delegate_payment` |
| Límite de peticiones (`rate_limited`) | Consultar la sesión más veces que el límite del escenario | Mensaje `rate_limited` en checkout y `429` en `delegate_payment` |
| Sesión o cotización caducada (`expired`) | Adelantar el reloj del mock más allá de la caducidad | Estado `expired` (por confirmar) |
| Producto agotado | Cotizar `CAFE-DESCAF-250` (`OutOfStock`) | `out_of_stock` (por confirmar) |
| Reserva o pedido al proveedor | Cotizar `CAFE-COSECHA-250` (`PreOrder`) o `CAFE-GRANEL-5KG` (`BackOrder`) | Por decidir |
| Recogida en tienda | Comprar `MOLINILLO-MANUAL` | Sin coste de envío; por decidir |
| Región no atendida | Destino fuera de ES, PT, FR y DE | Mensaje `region_restricted` (por confirmar) |
| Reintento | Repetir con la misma `Idempotency-Key` y el mismo cuerpo | Misma respuesta y mismo estado, con `Idempotent-Replayed: true` |
| Misma clave, otro cuerpo | Reutilizar la clave cambiando la cantidad | `422` con `idempotency_conflict` |
| Petición en curso | Repetir mientras la primera sigue procesándose | `409` con `idempotency_in_flight` |
| Total de la cotización | Precios sin IVA más el envío de 6,50 € | Por decidir si el IVA grava el envío |

### Lo que el esquema aún no puede expresar

El esquema es estricto y rechaza claves desconocidas, así que para que este caso funcione en la fase 2 hacen falta campos que hoy no existen. El diseño propuesto está en el [ADR-002](../../adr/ADR-002-acp-2026-04-17-y-alcance-del-mock.md) y aún no está confirmado:

- **Existencias** por producto (`inventory`), para que `LimitedAvailability` pueda agotarse de verdad.
- **Caducidad** configurable de sesión y cotización. Hoy la sesión caduca a los 30 minutos, fijados por el mock. El importe del umbral ya está en `checkout.approval_threshold` (200,00 €).
- **Escenarios** con nombre, descripción, comportamiento esperado del agente y perturbaciones deterministas (por ejemplo, «el producto X se agota al completar»).

El **límite de gasto no es un campo**: en ACP lo fija el cliente en `allowance.max_amount` del pago delegado y el mock lo aplica. Con la semilla fija y un reloj controlable, el mismo escenario debe dar siempre el mismo resultado.
