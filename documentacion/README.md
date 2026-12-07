# Documentación Técnica y Planes de Migración — HSO Trading

Índice maestro de planes arquitectónicos, bitácoras de ajustes y especificaciones técnicas del proyecto **HSO Trading** (`https://www.hsotrading.com`, rama `Andres`).

| Documento | Versión / Fase | Fecha | Alcance y Estado |
| :--- | :--- | :--- | :--- |
| [`01_PLAN_MAESTRO_FASE1_ARQUITECTURA.md`](./01_PLAN_MAESTRO_FASE1_ARQUITECTURA.md) | Fase 1 (Arquitectura Integral) | 2026-12-01 | Diagnóstico forense de `Web-app-main-2-main` y `ArgusFK_2` (FuelTrack Pro v3.0 — 93 corrientes físicas Oil & Gas), arquitectura desacoplada HSO Trade BaaS ↔ HSO Trading, Login/Registro/`info@hsotrading.com`, rebranding integral, visualizaciones 60fps y desglose en 14 micro-pasos (`< 2%` c/u). |
| [`02_PLAN_INICIAL_FASE1A_LOGIN_REGISTRO_CORREO.md`](./02_PLAN_INICIAL_FASE1A_LOGIN_REGISTRO_CORREO.md) | Fase 1A (Ejecución Activa) | 2026-12-01 | Plan inicial acotado para migración en local e integración en `hsotrading.com` (header Odoo 19 con ruta a Odoo 19): exclusión explícita de `Markets` y diferimiento del endpoint de `Banking`, botones globales 1:1 (`Login ↔ Dashboard`, Teléfono y WhatsApp), Login/Registro/Activación funcional y correo unificado `info@hsotrading.com`. |
| [`03_CONTEXTO_MAESTRO_COMPACTO.md`](./03_CONTEXTO_MAESTRO_COMPACTO.md) | Contexto Maestro | 2026-12-02 | Referencia compacta de arquitectura, endpoints, integración Odoo 19 y variables de entorno requeridas en despliegue. |
| [`04_PLAN_INCOTERMS_MARKETS_UX.md`](./04_PLAN_INCOTERMS_MARKETS_UX.md) | Fase 2 (Markets & Incoterms UX) | 2026-12-04 | Normalización estricta de orígenes/estados Incoterms 2020, vista lateral de 3 opciones, gráficas `ALL` con zoom automático `1M`, reportes técnicos referenciales bilingües `ES/EN`, ocultamiento de SHA-256 y corrección cartográfica global. |
| [`05_CUMPLIMIENTO_ISO_PRIVACIDAD_Y_MARCO_LEGAL.md`](./05_CUMPLIMIENTO_ISO_PRIVACIDAD_Y_MARCO_LEGAL.md) | Cumplimiento & Legal (Dashboard) | 2026-12-04 | Auditoría técnica de alineación ISO (27001, 27701, 27017/27018, 8601/4217/3166), protección actual de datos personales (PII), plan de cierre de 4 brechas y marco legal global aplicable al Dashboard. |

## Convenciones de Registro de Ajustes
1. Cada cambio arquitectónico, migración de módulo o ajuste de seguridad debe documentarse en esta carpeta mediante un archivo `.md` numerado secuencialmente (`03_...`, `04_...`).
2. Ninguna credencial, contraseña, llave privada o API Key real debe registrarse dentro de los archivos `.md` versionados en Git.
3. Todo plan debe incluir estimación de impacto/desgaste de modelo (`Low < 2%`, `Medium 2-5%`, `High > 5%`) y criterios de verificación en terminal.
