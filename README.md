# b2a-mock

CLI y mock de negocio para agentes de compra (B2A). Un único fichero de definición genera ficheros de preparación para
agentes (JSON-LD, `llms.txt`, `robots.txt`, sitemap), un informe de auditoría y, en una fase posterior, un mock de
comercio con catálogo, checkout y autenticación OAuth.

**Estado:** diseño. Ver [ADR-001](adr/ADR-001-cli-y-mock-de-comercio-agentico.md).

**Aviso:** el mock no es una pasarela de pagos real. Usa solo datos sintéticos y no debe desplegarse con credenciales reales.
