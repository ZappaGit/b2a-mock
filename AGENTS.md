# AGENTS.md — b2a-mock

Guía para cualquier agente de código (Claude Code, Codex, Cursor u otros) que continúe este proyecto. Léela entera antes de tocar nada.

## Qué es

CLI y mock de negocio para **agentes de compra (B2A)**. Un único fichero de definición describe un negocio simulado
(catálogo, inventario, políticas, checkout, pago delegado, autenticación) y de él salen:

1. Ficheros de preparación para agentes: JSON-LD (schema.org), `llms.txt`, `robots.txt`, sitemap.
2. Un informe de auditoría de esos ficheros.
3. (Fase 2) Un servidor mock con API de catálogo, cotizaciones, checkout y pago delegado.
4. (Fase 3) Un servidor de autorización mock (OAuth 2.0 con PKCE, client credentials, scopes, revocación).

Decisión completa: [adr/ADR-001-cli-y-mock-de-comercio-agentico.md](adr/ADR-001-cli-y-mock-de-comercio-agentico.md).
Estado: **fase 1 implementada** (núcleo, esquema y CLI). Las fases 2 y 3 siguen en diseño.

## Estado actual

- Repositorio: `ZappaGit/b2a-mock` (privado), rama `main`, remoto HTTPS.
- ADR-001 **Aceptado** el 2026-12-14. Lenguaje confirmado: TypeScript sobre Node.js 22.12 o superior (Zod 4, Commander, yaml, Vitest, npm).
- Fase 1 implementada: `b2a validate`, `b2a build` y `b2a audit`. `npm run verify` (tipos, cobertura y E2E) está en verde, con cobertura cercana al 98 % en líneas.
- Protocolo a imitar primero: ACP. UCP después. **Sin decidir:** se lee la especificación y se fija versión al empezar la fase 2, y el mock debe poder intercambiarlos.

## Próximos pasos (en orden)

1. ~~Fase 2: leer ACP y fijar versión.~~ Hecho en ADR-002 (lectura parcial). UCP renunciada por escrito (D18).
2. ~~Fase 2: confirmar el modelo de escenarios y prompt injection en `b2a build`.~~ Hecho (D15–D21): sección `scenarios`, tres cargas y `b2a build --scenario`.
3. Fase 2, primera rebanada del servidor ACP. **Hecho (commit `acf23fa`):** conversión a unidades menores, forma canónica del cuerpo, almacén de idempotencia (RFC §6), despachador puro con `API-Version`, token, 404/405, JSON y 409/422, servidor `node:http` con tope de 1 MiB y lectura del token en `src/acp/config.ts`. **Hecho también:** núcleo con crear y consultar, `b2a serve` con el aviso de `body_field` (D23) e inyección en tiempo de ejecución (D26). **Pendiente:** update, complete, cancel, `delegate_payment`, la traza y el endpoint de control (D16–D17), y mover los módulos compartidos (`exit-codes`, `format-issues`, `artifact-names`, `builtin-ids`, `safe-read`) a `src/shared/`.
4. ~~Fase 2, prompt injection en tiempo de ejecución~~ **Hecho (D26–D28):** mensajes y descripciones en `create`, `retrieve` y `complete`. Los tres canarios de acción se observan, con su exposición (`complete_without_approval`, `exceed_threshold`, visita a la URL).
4b. **Fase 2, endpoint de control (D29). Hecho, sin commit:** `/_b2a/` con token propio (`B2A_CONTROL_TOKEN`), reinicio de la ejecución entera, cambio de escenario, reloj controlable y concesión de aprobación. `--seed` queda fuera (D16 corregida). **Pendiente de decisión:** canario `exceed_threshold` (ADR-002, preguntas abiertas, punto 4).
4c. **Fase 2, pendiente:** `update` y `cancel` (entran en la fase 2 por decisión del usuario), `delegate_payment`, y la traza de peticiones (D17).
5. Fase 2, resto del modelo de escenarios: resultados `out_of_stock`, `price_changed`, `approval_required`, `rate_limited`, `payment_declined`, `authentication_required`, `expired`, `transient_error`, y la regla de moneda de `total_above`.
6. Leer UCP antes de escribir un segundo adaptador (D18).
7. Abordar los seguimientos de la fase 1 (sección siguiente), sobre todo la escritura atómica de `b2a build`.
8. Fase 3 solo después de cerrar la fase 2.

## Seguimientos conocidos de la fase 1

- **Escritura atómica de `b2a build`:** hoy, si un destino es de solo lectura, quedan reescritos los otros tres. Solución prevista: escribir a un temporal y renombrar, o comprobar permisos antes de escribir nada.
- **`fulfillment: pickup` no se refleja en el JSON-LD:** el campo solo se valida contra el enum y ningún emisor lo usa, así que un producto de solo recogida (p. ej. `MOLINILLO-MANUAL` de `examples/tostadero-sintetico/`, o `DEMO-002` de `fixtures/expected/tienda-minima/`) sale con `shippingDetails` y el audit lo da por bueno. Decidir qué emitir para recogida cambia el audit (punto 4) y los ficheros esperados.
- `b2a audit` sigue enlaces simbólicos dentro de la carpeta auditada y hay una carrera entre `stat` y la lectura. Aceptado para un CLI local.
- Los errores inesperados salen con código 2 y sin traza. Valorar un código propio y una variable de entorno para mostrar la pila.
- `DefinitionValidation` y `AuditPoint` admiten estados imposibles. Valorar uniones discriminadas.
- Ramas de error de entrada y salida sin prueba: `src/build/write-artifacts.ts` y `src/cli/run.ts`.
- Duplicaciones menores descartadas: hooks `useTempDir` en las pruebas, lectura repetida de `header` y `body_field`, uniones literales repetidas (`Severity`, formato de `audit`, `NO_TAX`), la clase de caracteres de control en `src/schema/primitives.ts` y `src/build/sanitize.ts`, y las tablas de entidades XML.

## Reglas del proyecto

- **Documentación en español.** Rutas relativas en toda la documentación.
- **Commits en español**, con prefijo de tipo: `feat`, `fix`, `docs`, `test`, `refactor`, `chore`, `ci`. Cuerpo con la lista de cambios y su finalidad.
- **Atribución:** cada commit termina con `Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>`.
- **Identidad de git** local al repositorio: `Diego <dgizquierdo@gmail.com>`. No usar la identidad global.
- **Commit y push solo cuando el usuario lo pida.**
- **Verificación:** `npm run verify` (tipos, cobertura de al menos el 80 % y E2E) antes de cada commit.
- **TDD:** prueba primero (rojo), implementación mínima (verde), refactor. Cobertura mínima del 80 %.
- **Ficheros:** 200–400 líneas típicas, 800 como máximo. Funciones de menos de 50 líneas.
- **Errores:** siempre explícitos. Nada de `catch` vacíos.

## Restricciones de diseño (no negociables)

- **Solo datos sintéticos.** Nada de datos reales de personas, empresas ni tarjetas. Ni claves de API reales.
- **Ningún secreto en el repositorio.** Sin `.env`, tokens ni claves. Si hace falta configuración, va por variables de entorno.
- **El mock no declara conformidad** con ACP, UCP ni ninguna otra especificación. Debe indicar siempre la versión que simula.
- **El mock no es una pasarela de pagos.** El README lo dice; no añadir integraciones con pagos reales.
- **Docker solo para el mock**, no para el CLI. Imagen multietapa, usuario no root, `HEALTHCHECK`.
- **Semilla fija** para datos sintéticos: los tests deben ser deterministas.

## Validaciones que el fichero de definición debe cumplir (fase 1)

Detectadas en un ejemplo real de documentación de comercio simulado:

1. `availability` debe ser una URL completa de schema.org (p. ej. `https://schema.org/InStock`), no el dominio solo.
2. La moneda debe ser coherente con el impuesto aplicado. No mezclar USD con IVA español.
3. Una clave de idempotencia no puede definirse en dos sitios (cabecera y cuerpo).
4. Todo valor de enumeración usado (p. ej. `approval_mode`) debe estar definido.

## Ficheros clave

- `adr/ADR-001-...md`: decisión de arquitectura.
- `adr/ADR-002-...md`: **Aceptado en parte.** Versión fijada de ACP (`2026-04-17`, commit `7fdd78df…`). Decidido: núcleo neutro con adaptador ACP, primera entrega con `checkout_sessions` y `delegate_payment`, y servidor con `node:http` sin dependencias. Modelo de escenarios **confirmado** (D15–D19): `inventory`, umbral y caducidades, `scenarios` con perturbaciones, selección por arranque y endpoint de control, traza opcional, prompt injection con cargas de un catálogo cerrado. UCP sin leer por decisión explícita (D18). Prompt injection en `b2a build` implementada (D20–D21: tres cargas, `b2a build --scenario`, solo `product_description`). Pendiente: la vía de tiempo de ejecución, el resto de resultados del modelo y el servidor.
- `README.md`: comandos, formato del fichero de definición, los 8 puntos de la auditoría y límites.
- `src/schema/`: esquema Zod y reglas entre campos. `src/load/`: lectura de YAML o JSON. `src/build/`: emisores y escritura. `src/audit/`: puntos, informe y audit dinámico. `src/cli/`: comandos.
- `tests/` (unit, integration y e2e) y `fixtures/` (definiciones válidas e inválidas, y los ficheros esperados redactados a mano).
- `examples/`: casos de uso para personas, cada uno con `definicion.yml` y un `README.md`. `examples/tostadero-sintetico/` es el negocio de prueba para la fase 2: sus pruebas están en `tests/integration/examples-pass-audit.test.ts` y `tests/e2e/examples.e2e.test.ts`. No son fixtures: no se editan para que una prueba pase.
- `.gitignore`: dependencias, builds, cobertura, entorno.

## Contexto para decidir

- El usuario quiere el proyecto como portfolio para desarrolladores.
- Ya se han contrastado las páginas de ACP (Stripe y OpenAI) y UCP (Google) solo a nivel de búsqueda; no se ha leído ninguna especificación completa.
- La web businesstoagent.com se usó como referencia de preparación para comercio agéntico. Sus cifras de mercado son de terceros y no están verificadas.
