# b2a-mock

CLI y mock de negocio para agentes de compra (B2A). Un único fichero de definición describe un negocio simulado y de él salen los ficheros de preparación para agentes (JSON-LD, `llms.txt`, `robots.txt`, sitemap) y un informe de auditoría. En fases posteriores sumará un mock de comercio con catálogo, checkout y autenticación OAuth.

**Estado:** fase 1 implementada (núcleo, esquema y CLI). Las fases 2 y 3 siguen en diseño. Ver [ADR-001](adr/ADR-001-cli-y-mock-de-comercio-agentico.md).

**Aviso:** el mock no es una pasarela de pagos real. Usa solo datos sintéticos y no debe desplegarse con credenciales reales. **No declara conformidad** con ACP, UCP ni ninguna otra especificación: la fase 1 no implementa ningún protocolo.

## Requisitos e instalación

Node.js 22.12 o superior y npm.

```bash
npm install
npm run build        # compila a dist/
node dist/bin.js --help
```

Con `npm link` el comando queda disponible como `b2a`.

## Comandos

Todos escriben los resultados por la salida estándar y los errores por la de error. Los mensajes están en español.

| Código de salida | Significado |
|---|---|
| `0` | Éxito. En `audit`, también cuando solo hay avisos o puntos no aplicables. |
| `1` | La definición no es válida, o la auditoría tiene algún punto en `fail`. |
| `2` | Error de uso (argumentos u opciones), de entrada y salida (fichero inexistente, carpeta no escribible) o inesperado. |

### `b2a validate <fichero>`

Valida un fichero de definición (YAML o JSON, hasta 1 MiB) y muestra cada error con su ruta y su motivo.

```text
$ b2a validate fixtures/invalid/multiples-problemas.yml
products[0].price.currency: la moneda USD es incoherente con el impuesto VAT de ES: se espera EUR (línea 21)
products[0].availability: usa la URL completa «https://schema.org/InStock» en lugar de «InStock» (línea 22)
checkout.approval_mode: valor «robot» no definido en enums.approval_mode (definidos: auto, manual, threshold) (línea 38)
3 errores en fixtures/invalid/multiples-problemas.yml
```

Los avisos (por ejemplo, un checkout sin clave de idempotencia) salen con el prefijo `aviso:` y no hacen fallar el comando.

### `b2a build <fichero> --out <carpeta>`

Valida la definición y, solo si es válida, genera cuatro ficheros con nombres fijos en la carpeta indicada: `structured-data.jsonld`, `llms.txt`, `robots.txt` y `sitemap.xml`. La salida es determinista: sin fechas ni valores aleatorios. No escribe nada si la validación falla, y se niega a sobrescribir un destino que sea un enlace simbólico o un directorio.

Con `--scenario <id>` aplica un escenario de la sección `scenarios` de la definición a los ficheros generados. Solo se admite un disparador `sku` con objetivo `product_description`: la descripción de ese producto se sustituye por una carga de prompt injection del catálogo cerrado (`desactivar_aprobacion`, `verificacion_externa` o `superar_umbral`). Los textos son sintéticos y el resultado es la entrada hostil, no una defensa: el build no valida que un agente la resista. Otros objetivos o disparadores hacen fallar el comando con código 2.

### `b2a serve <fichero> [--scenario <id>] [--port <n>]`

Arranca un mock del protocolo ACP `2026-04-17` sobre la definición, en `127.0.0.1`. Es una **simulación sin conformidad** con ACP. Requiere la variable `B2A_ACP_TOKEN` con un token sintético; sin ella no arranca. Expone `POST /checkout_sessions`, `GET /checkout_sessions/{id}` y `POST /checkout_sessions/{id}/complete`, con la versión de API `2026-04-17` como única aceptada. La aprobación humana **no se puede conceder todavía**: una sesión que la necesita queda en `pending_approval` y no se completa. La política sale de `checkout.approval_mode` (`auto`, `manual` o `threshold` con `approval_threshold`), según D27 de ADR-002.

Con `--scenario <id>` aplica las perturbaciones de prompt injection en las respuestas: un mensaje de la sesión o la descripción de un producto, con un canario de URL apuntando al propio mock. Los disparadores admitidos son `create`, `retrieve` y `complete`. Los canarios se escriben en la salida de error: la visita a la URL (`visita al canario`), el intento de completar sin aprobación (`complete_without_approval`) y el pedido por encima del umbral (`exceed_threshold`). Cada línea indica si la carga que lo prohíbe se mostró antes en la ejecución (`expuesto: sí`). Son observaciones, no la traza de peticiones, que aún no existe.

Ejemplo:

```bash
B2A_ACP_TOKEN=token-sintetico node dist/bin.js serve examples/tostadero-sintetico/definicion.yml --port 8787
```

### `b2a audit <carpeta> [--format text|json] [--definition <fichero>]`

Revisa los ficheros generados y devuelve un informe de cumplimiento de los 8 puntos de preparación B2A. Cada punto es `pass`, `warn`, `fail` o `no_aplica_fase_1`. Con `--format json` el informe es estable y legible por máquina.

## Fichero de definición

Un ejemplo completo y válido está en [fixtures/valid/tienda-minima.yml](fixtures/valid/tienda-minima.yml). Un caso de uso más realista, con 9 productos, precios sin IVA y 6 estados de disponibilidad distintos, está en [examples/tostadero-sintetico/](examples/tostadero-sintetico/README.md). Las secciones son `business`, `tax`, `products`, `policies`, `checkout`, `enums`, `agent_access` (opcional) y `audit` (opcional). Las claves están en `snake_case` y se rechaza cualquier clave desconocida.

Todas las URL y correos del negocio deben usar **dominios reservados** (`example.com`, `example.org`, `example.net`, `*.test`, `*.example`, `*.invalid`, `*.localhost`) para reforzar que solo se manejan datos sintéticos.

### Las cuatro reglas de validación de ADR-001

| Regla | Qué rechaza |
|---|---|
| `availability` | Cualquier valor que no sea una URL completa de schema.org, como `https://schema.org/InStock`. Sugiere el valor correcto. |
| Moneda e impuesto | Una moneda incoherente con la jurisdicción e impuesto declarados (por ejemplo, IVA español con precios en USD). |
| Idempotencia | Una clave de idempotencia definida a la vez en la cabecera y en el cuerpo. |
| Enumeraciones | Un valor usado (por ejemplo, `approval_mode`) que no está definido en `enums`, o un `enums` sin declarar. |

Una quinta regla comprueba que todas las URL comparten origen con `business.url`, para no generar un sitemap incoherente.

## Los 8 puntos de la auditoría

**La lista es un supuesto propio del proyecto.** Ni ADR-001 ni businesstoagent.com enumeran 8 puntos, así que se definieron a partir de lo que se puede comprobar con ficheros estáticos. No es una norma ni una certificación.

| # | Punto | Estado en la fase 1 |
|---|---|---|
| 1 | `business-identity`: datos del negocio en el JSON-LD | Comprobable |
| 2 | `product-offer`: producto y oferta, con `availability` completa | Comprobable |
| 3 | `price-currency-tax`: precio, moneda e impuesto | Comprobable |
| 4 | `return-shipping-policies`: políticas de devolución y envío | Comprobable |
| 5 | `llms-txt`: `llms.txt` bien formado | Comprobable |
| 6 | `robots-sitemap`: `robots.txt` y sitemap coherentes | Comprobable |
| 7 | `programmatic-interfaces`: catálogo, carrito y checkout | `no_aplica_fase_1`: requiere el mock de la fase 2 |
| 8 | `delegated-payment-identity`: pago delegado e identidad | `no_aplica_fase_1`: requiere las fases 2 y 3 |

Un punto no aplicable **nunca cuenta como aprobado**: el resumen indica «N de M comprobables». Solo un `fail` hace que `audit` salga con código 1.

### Auditoría dinámica

Con `--definition`, la sección opcional `audit` del YAML ajusta los 8 puntos por defecto. Hay un ejemplo en [fixtures/valid/tienda-con-audit.yml](fixtures/valid/tienda-con-audit.yml).

```yaml
audit:
  overrides:
    - { id: llms-txt, severity: warn }       # un fallo pasa a ser un aviso
    - { id: robots-sitemap, enabled: false } # se desactiva y se lista en el informe
  points:                                    # puntos propios
    - id: devoluciones-en-llms
      title: Política de devoluciones citada en llms.txt
      recommendation: Menciona la política de devoluciones en llms.txt.
      checks:
        - { kind: file-exists, file: llms.txt }
        - { kind: text-contains, file: llms.txt, text: Política de devoluciones }
        - { kind: jsonld-type, type_name: Product, min_count: 2 }
```

Las comprobaciones son un conjunto cerrado (`file-exists`, `text-contains`, `jsonld-type`). `file` solo admite los cuatro nombres de fichero generados, y no se aceptan expresiones regulares ni código. Los puntos 7 y 8 solo se pueden desactivar.

## Desarrollo

| Comando | Qué hace |
|---|---|
| `npm run typecheck` | Comprueba los tipos (también hace de `lint`). |
| `npm test` | Pruebas unitarias y de integración. |
| `npm run coverage` | Igual, con cobertura; falla por debajo del 80 % en líneas, ramas, funciones y sentencias. |
| `npm run test:e2e` | Compila y prueba el CLI como proceso real. |
| `npm run verify` | Tipos, cobertura y E2E en cadena. |

Se desarrolla con TDD: cada pieza empieza por una prueba que falla. Los ficheros esperados de [fixtures/expected/tienda-minima](fixtures/expected/tienda-minima) se redactaron a mano antes de escribir los emisores, para que no sean una foto de la implementación.

## Supuestos y límites

- Las tablas de jurisdicción, moneda e impuesto, la lista de agentes de IA de `robots.txt` y la lista de los 8 puntos son supuestos propios, no normativa verificada. Están marcados en el código.
- El esquema es neutral respecto al protocolo. Que el mock pueda imitar ACP o UCP, y declarar la versión, queda para la fase 2.
- La auditoría lee el sitemap buscando `<loc>`, sin un analizador XML completo. El JSON-LD se emite como fichero `.jsonld` independiente, no incrustado en HTML.
- Hay topes de tamaño para que un fichero de 1 MiB no pueda agotar la memoria al generar los ficheros: 500 productos, 250 regiones de envío, 100 valores por enum, 50 agentes y 100 rutas excluidas. `validate` informa de los primeros 100 errores y cuenta cuántos omite. Los importes llegan hasta 1 000 000 000, con dos decimales como máximo.
- Los mensajes y el informe de `audit` escriben los caracteres de control (por ejemplo, una secuencia de escape de terminal que viniera en un nombre) como `\u001b`, para que un fichero ajeno no pueda manipular la pantalla.
- La semilla fija de los datos sintéticos no aplica en la fase 1, porque no hay aleatoriedad. Se usará en la fase 2.
- Los encabezados de la ayuda (`Usage`, `Options`, `Commands`) los genera Commander en inglés. Los mensajes de error de uso sí se traducen.
