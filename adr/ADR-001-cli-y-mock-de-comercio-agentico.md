# ADR-001 — CLI y mock de negocio para agentes de compra (B2A)

- **Estado:** Aceptado el 2026-12-14. Fase 1 implementada; fases 2 y 3 pendientes.
- **Fecha:** 2026-12-14
- **Origen:** trasladado desde `izmaResolution/adr/REPO-026-laboratorio-b2a-mock-de-comercio-agentico.md`, donde se
  redactó como propuesta de laboratorio nuevo. El usuario decidió que vive en repositorio propio.

## Contexto

- El objetivo es simular un negocio B2A: un comercio o servicio que un agente de IA puede consultar y, si procede,
  comprar o reservar, sin scraping de interfaz.
- Hace falta probar agentes contra un entorno repetible: catálogo, inventario, precios, políticas, checkout, pago
  delegado, autenticación y errores controlados.
- Referencias de mercado: ACP (OpenAPI y JSON Schema publicados en `agentic-commerce-protocol`) y UCP (documentación de
  Google, en evolución). No se han leído las especificaciones completas. Cualquier mock que las imite declara la versión.
- Los datos son sintéticos. No hay pagos ni credenciales reales.

## Opciones

### Option A — Generador de ficheros estáticos y auditoría
- Ventajas: simple, demostrable en una sesión.
- Inconvenientes: no sirve APIs, carrito ni pago. No permite probar agentes.

### Option B — CLI, núcleo de configuración y mock en tiempo de ejecución (elegida)
- Ventajas: un único fichero de definición genera el mock, los ficheros estáticos y el informe de auditoría. Cubre los
  puntos 1–8 de la preparación B2A.
- Inconvenientes: más trabajo; el mock debe mantenerse alineado con las especificaciones que imite.

### Option C — Servicio web de configuración desde el principio
- Ventajas: sin instalación para el usuario final.
- Inconvenientes: autenticación de usuarios, almacenamiento por negocio y privacidad desde el primer día. Se descarta
  en esta fase; puede llegar como capa web sobre el mismo núcleo.

## Decisión: B, en tres fases

1. **Fase 1 — núcleo y CLI.** Esquema del fichero de definición (Zod). Comandos `b2a validate`, `b2a build` (genera
   `llms.txt`, JSON-LD, `robots.txt`, sitemap) y `b2a audit`. Pruebas primero (TDD).
2. **Fase 2 — mock.** Catálogo, inventario, cotizaciones con caducidad, checkout y confirmación de pago delegado.
   Errores normalizados: 403 límite de gasto, 409 precio o stock cambiado, 422 consentimiento pendiente, 429 límite de
   peticiones. Semilla fija para datos deterministas. Escenarios de fallo configurables.
   **Enmendado por [ADR-002](ADR-002-acp-2026-04-17-y-alcance-del-mock.md) (2026-12-15):** la lista de errores HTTP
   (403, 409, 422, 429) queda sustituida por resultados neutros del núcleo y su traducción a ACP. En ACP 409 y 422
   son errores de idempotencia, no de stock ni de consentimiento.
3. **Fase 3 — autenticación.** Servidor de autorización mock con `client_credentials` y `authorization_code` con PKCE,
   scopes por recurso, caducidad y revocación de tokens, y firma de identidad de agente con claves rotables.

### Reglas de diseño

- **D1. Un único fichero de definición** como fuente de verdad. El Markdown y el mock se generan desde él.
- **D2. Validación al cargar.** Como mínimo: `availability` debe ser una URL completa de schema.org; la moneda debe ser
  coherente con el impuesto aplicado; una clave de idempotencia no puede definirse en dos sitios; los valores de
  enumeración usados deben estar definidos.
- **D3. El mock se etiqueta** como simulación de una especificación y versión concretas. No declara conformidad.
- **D4. Docker solo para el mock.** Imagen multietapa, usuario no root, `HEALTHCHECK` sobre el manifiesto, configuración
  por variables de entorno (fichero de definición, semilla, puerto). `docker-compose.yml` con el servidor de
  autorización de la fase 3. El CLI se ejecuta en local.
- **D5. Sin secretos en la imagen.** El README indica que el contenedor no es una pasarela real de pagos y no debe
  desplegarse con credenciales reales.

### Decisiones tomadas en la fase 1

- **D6. Formato de definición: YAML.** JSON también carga. Sin alias, sin claves duplicadas y hasta 1 MiB.
- **D7. Los 8 puntos de `b2a audit` son un supuesto propio**, porque ni este ADR ni businesstoagent.com los
  enumeran. Son dinámicos: la sección opcional `audit:` del fichero desactiva puntos, cambia su severidad o añade
  puntos propios con comprobaciones de un conjunto cerrado. Los puntos que no se pueden comprobar con ficheros
  estáticos salen como `no_aplica_fase_1` y nunca cuentan como aprobados.
- **D8. Solo datos sintéticos, reforzado en el esquema.** Las URL y los correos usan dominios reservados (RFC 2606 y
  RFC 6761). La tabla jurisdicción, moneda e impuesto y la lista de agentes de IA son supuestos propios.
- **D9. Códigos de salida del CLI.** `0` éxito; `1` definición inválida o algún punto en `fail`; `2` uso, entrada y
  salida, o error inesperado. Los avisos nunca hacen fallar.
- **D10. Invariante y topes.** Toda definición que `validate` acepta produce ficheros que el audit por defecto no
  marca como fallo. El esquema acota el tamaño (500 productos, 250 regiones, 100 valores por enum) y `validate`
  informa de los 100 primeros errores.

## Decisiones resueltas

- **Lenguaje.** TypeScript sobre Node.js 22.12 o superior (Zod 4, Commander, yaml, Vitest, npm). Python queda descartado.
- **Alojamiento del repositorio.** GitHub, privado: `ZappaGit/b2a-mock`.

## Decisiones abiertas

- **Protocolo a imitar primero.** Propuesto ACP por tener especificación publicada. UCP queda para una versión
  posterior. El mock debe poder intercambiar ACP y UCP: la fase 1 es neutral y no implementa ninguno. Se decide al
  empezar la fase 2, tras leer y fijar la versión de la especificación.

## Consecuencias

- Antes de implementar la fase 2, leer y citar con versión las especificaciones de ACP y UCP.
- Cada entrega lleva la lista de cambios y, para cada uno, su finalidad.
- Antes de cerrar la fase 2, abordar los seguimientos de la fase 1 recogidos en [AGENTS.md](../AGENTS.md), en especial
  la escritura atómica de `b2a build`.
