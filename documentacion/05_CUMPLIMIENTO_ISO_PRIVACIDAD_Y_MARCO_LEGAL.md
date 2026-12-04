# 05 · Cumplimiento Técnico ISO, Protección de Datos Personales (PII) y Marco Legal Global — Dashboard HSO Trading

- **Fecha:** 2026-12-04
- **Rama:** `Andres`
- **Alcance:** Exclusivamente los controles reales implementados y brechas detectadas dentro del **Dashboard de HSO Trading** (`backend/app/` y `frontend/src/`). No cubre sistemas externos ni sustituye asesoría jurídica formal.
- **Impacto de Modelo / Desgaste Documental:** `Low (< 2%)`

---

## 1. Alcance y Declaración de Veracidad Regulatoria

Ninguna plataforma obtiene una **"certificación ISO"** únicamente por su código fuente; las certificaciones ISO son emitidas por organismos acreditados tras auditar a la organización, sus procesos, políticas operativas e infraestructura.

En consecuencia, la postura veraz del **Dashboard HSO Trading** ante clientes institucionales, bancos, contrapartes y auditores es que sus controles de software mantienen **alineación técnica comprobable** con los dominios aplicables de seguridad de la información, privacidad, datos maestros y mensajería, sin atribuirse certificaciones oficiales inexistentes y diferenciando expresamente los controles ya activos de las brechas pendientes antes de salir a producción global.

---

## 2. Normas ISO con Alineación Técnica Verificada en el Dashboard

| Norma | Nivel de Alineación en Dashboard | Evidencia Verificada en Código |
| :--- | :--- | :--- |
| **ISO/IEC 27001:2022** *(Seguridad de la Información — Controles Anexo A)* | **Alta** (capa aplicación) | **Criptografía de credenciales y sesiones:** contraseñas con `bcrypt` (12 rondas) y `DUMMY_BCRYPT_HASH` anti-enumeración (`backend/app/auth/security_passwords.py`); JWT firmado (`HS256`) con `aud`, `jti`, `sid` y expiración corta, más refresh tokens `HMAC-SHA256` rotables y revocables en BD (`backend/app/auth/security_jwt.py`, `backend/app/db/models/auth_models.py`).<br>**Control de acceso y compuertas KYC:** coerción estricta de roles (`admin`, `user`, `cliente`), compuertas `G0–G7` con bloqueo y revocación masiva de sesiones ante `G7` vía webhook autenticado por `HMAC-SHA256` (`backend/app/auth/auth_router.py`).<br>**Hardening HTTP e inputs:** cabeceras `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` y `Referrer-Policy: strict-origin-when-cross-origin`, desactivación de `/docs`, `/redoc` y `/openapi.json` cuando `DEBUG=false`, bloqueo de inicio ante secretos JWT débiles (`backend/app/main.py`, `backend/app/config/settings.py`), límite de 5 MB + validación real por *magic bytes* (`JPG/PNG/WEBP/PDF`) en cargas KYC, *rate limiting* por IP/usuario y mailer SMTP con TLS y prevención de inyección CRLF (`backend/app/services/mailer.py`). |
| **ISO/IEC 27701:2019** *(Gestión de Información de Privacidad — PIMS)* | **Parcial** | Aceptación explícita y separada de Términos y Política de Privacidad en `RegisterForm.tsx`; minimización de binarios KYC en BD local (solo metadatos y huella criptográfica interna `SHA-256` en `kyc_submissions`); borrado en cascada (`CASCADE`) en tablas dependientes (`session_tokens`, `kyc_submissions`). **Brechas pendientes:** persistencia auditable de consentimientos en BD y flujo automatizado de derechos ARCO/DSAR (ver Sección 4). |
| **ISO/IEC 27017 / ISO/IEC 27018** *(Seguridad y PII en Servicios Cloud)* | **Parcial** | Aislamiento de credenciales en variables de entorno (`.env`), lista blanca CORS (`CORS_ORIGINS`), validación de `ALLOWED_HOSTS`, timeouts explícitos (`timeout=(5, 15)` / `SMTP_TIMEOUT_SECONDS`), reintentos con *backoff* y *circuit breaker* en clientes internos (`backend/app/config/settings.py`, `backend/app/integrations/fueltrack/client.py`). |
| **ISO 8601 / ISO 4217 / ISO 3166** *(Estándares de Representación de Datos)* | **Cumplimiento técnico** | Marcas temporales en UTC bajo **ISO 8601**, divisa normalizada en `USD` (**ISO 4217**) y códigos soberanos de 3 letras (**ISO 3166-1 alpha-3**) en la cartografía logística (`frontend/src/components/markets/InteractiveFreightMap.tsx`, `frontend/src/data/geoMapsData.ts`). |

### Estándares No-ISO de Referencia Usados por el Dashboard
- **Incoterms® 2020 (ICC):** Reglas comerciales de la Cámara de Comercio Internacional utilizadas para el simulador logístico referencial (`EXW`, `FCA`, `FOB`, `FAS`, `CFR`, `CIF`, `CPT`, `CIP`, `DAP`, `DDP`, `RACK`). No son una norma ISO y su cálculo en el Dashboard es estrictamente informativo/referencial.
- **OWASP ASVS / OWASP Top 10:** Marco técnico de mitigación de vulnerabilidades aplicado en autenticación, cabeceras HTTP, control de tasa, subida de archivos y sanitización HTML/PDF.
- **ASTM / API MPMS / GPA 2140:** Estándares fisicoquímicos citados exclusivamente como marco técnico referencial de gravedad °API, azufre, destilación TBP y gases/NGL en reportes referenciales bilingües (`backend/app/integrations/fueltrack/report_builder.py`).

---

## 3. Cómo Protegemos los Datos Personales (PII) en el Dashboard

### 3.1 Inventario de Datos Personales Tratados (`backend/app/db/models/auth_models.py`)
1. **Identidad y Perfil (`user`):** `first_name`, `last_name`, `email`, `phone`, `company`, `website`, `country`, `employee_count`, `account_type` (`natural` / `business`), identificadores de enlace CRM (`odoo_lead_id`, `odoo_partner_id`), estado `kyc_status` y compuerta `kyc_gate`.
2. **Telemetría de Sesión y Seguridad (`session_tokens`):** dirección IP, `User-Agent`, marca temporal de creación/expiración/`last_seen_at`, razón de revocación y duración activa (`active_seconds`).
3. **Verificación de Identidad (`kyc_submissions`):** `document_type`, `document_number`, `full_name`, nombre sanitizado de archivo (`front_filename`, `back_filename`), MIME real, tamaño en bytes y huellas `front_sha256` / `back_sha256`.

### 3.2 Controles Activos de Protección de PII
- **Zero Plaintext Secrets:** Las contraseñas se almacenan como hash `bcrypt` de 12 rondas; los tokens de activación (`24h`), restablecimiento (`1h`) y sesiones activas (`7 días`) se almacenan únicamente mediante digests `SHA-256` o `HMAC-SHA256`.
- **Cookies de Sesión Protegidas en Backend:** `_set_auth_cookies` (`backend/app/auth/auth_router.py`) emite `access_token` y `refresh_token` con atributos `HttpOnly=True`, `SameSite=Lax` y `Secure=True` cuando `DEBUG=false`, acompañados de token `csrf_token` (`X-CSRF-Token`).
- **Minimización Local de Documentos KYC:** `_decode_and_verify_kyc_doc` valida formato real por *magic bytes* en memoria, limita el peso máximo a `5 MB`, sanitiza el nombre del archivo y **no guarda binarios de documentos de identidad** en la base de datos local del Dashboard (solo metadatos y huella `SHA-256`).
- **Aislamiento de Hashes Internos en UI y Reportes:** Los digests `SHA-256` internos usados para trazabilidad e idempotencia no se exponen en la interfaz visual ni en los reportes PDF referenciales entregados al usuario final.
- **Control de Acceso y Revocación Inmediata:** Todo perfil en estado `G7` revoca de forma atómica sus `session_tokens` vigentes y bloquea cualquier acceso posterior.

---

## 4. Brechas Técnicas Prioritarias a Cerrar Antes de Producción Global

| # | Brecha Actual Verificada | Riesgo Técnico / Regulatorio | Remediación Requerida (Atómica `< 2%` c/u) |
| :--- | :--- | :--- | :--- |
| **1** | `frontend/src/services/tokenProvider.ts` almacena `hso_access_token`, `hso_refresh_token` y `hso_user` en `sessionStorage` y `localStorage`. | Exfiltración de tokens ante cualquier vector XSS a pesar de existir cookies `HttpOnly`. | Migrar el cliente HTTP a cookies `HttpOnly` exclusivas + validación server-side obligatoria de doble envío `X-CSRF-Token` en rutas mutantes. |
| **2** | `RegisterForm.tsx` valida `acceptTerms` y `acceptPrivacy` solo en frontend, sin enlaces a textos legales ni registro histórico en backend. | Falta de prueba jurídica verificable del consentimiento bajo GDPR, LGPD y Ley 1581. | Añadir columnas `accepted_terms_at`, `accepted_privacy_at`, `legal_version` e `accepted_ip` en `user`, exigir confirmación en `/auth/signup` y publicar vistas/modales legales dentro del Dashboard. |
| **3** | Ausencia de flujo automatizado para derechos del titular (ARCO / DSAR). | Incumplimiento de plazos legales de acceso, rectificación, portabilidad y supresión. | Implementar endpoints `/auth/privacy/export` (JSON/CSV), rectificación controlada de perfil y `/auth/privacy/delete-request` (anonimización respetando retención legal AML). |
| **4** | PII sensible (`document_number`, `phone`) almacenada en texto claro en SQLite local y ausencia de cabeceras `CSP`/`HSTS`. | Exposición directa ante respaldo comprometido o degradación de transporte. | Cifrado a nivel de campo (`AES-256-GCM`) para `document_number`/`phone`, despliegue productivo exclusivo sobre PostgreSQL con TLS y adición de `Content-Security-Policy` + `Strict-Transport-Security` en `SecurityHeadersMiddleware`. |

---

## 5. Leyes y Marcos Regulatorios Globales Aplicables al Dashboard

Dado que el Dashboard permite el registro y operación de usuarios en múltiples jurisdicciones (`frontend/src/features/auth/countries.ts`), aplican marcos legales territoriales (sede de la entidad operadora) y extraterritoriales (residencia del usuario y destino de las mercancías):

### 5.1 Protección de Datos Personales y Privacidad (Extraterritorial)
- **Unión Europea / EEE — RGPD / GDPR (Reglamento UE 2016/679):** Exige base jurídica lícita, transparencia (aviso de privacidad), consentimiento verificable e informado, derechos de acceso, rectificación, supresión y portabilidad, acuerdos DPA con encargados de tratamiento y notificación de brechas a la autoridad dentro de las **72 horas**.
- **Reino Unido — UK GDPR y *Data Protection Act 2018*:** Régimen equivalente para residentes del Reino Unido y transferencias internacionales de datos.
- **Estados Unidos — CCPA / CPRA (California) y leyes estatales equivalentes (TDPSA Texas, VCDPA Virginia, CPA Colorado):** Derechos de conocimiento, acceso, eliminación y exclusión; adicionalmente **GLBA (*Gramm-Leach-Bliley Act*)** si se prestan servicios financieros a residentes estadounidenses.
- **Canadá — PIPEDA y Ley 25 de Quebec:** Consentimiento expreso, minimización de datos, designación de responsable de privacidad y notificación de incidentes.
- **Latinoamérica:**
  - **Brasil — LGPD (Lei nº 13.709/2018)**
  - **Colombia — Ley Estatutaria 1581 de 2012 y Decreto 1377 de 2013** (principio de finalidad, autorización previa y derecho de hábeas data)
  - **México — LFPDPPP** (Aviso de Privacidad integral y derechos ARCO)
  - **Panamá — Ley 81 de 2019** (protección de datos personales y custodia de datos sensibles)
- **Asia-Pacífico y Medio Oriente:** **PDPA** (Singapur) y **PDPL** (Emiratos Árabes Unidos / Arabia Saudita).

### 5.2 Prevención de Lavado de Activos (AML), KYC y Sanciones Internacionales
Activado directamente por la recolección de documentos en `kyc_submissions`, compuertas `G0–G7` y comercio físico de hidrocarburos:
- **Recomendaciones GAFI / FATF:** Debida diligencia del cliente (KYC/KYB), identificación de beneficiario final (UBO), monitoreo continuo y conservación de registros de auditoría.
- **Regímenes de Sanciones Internacionales:** Listas **OFAC** (EE.UU.), sanciones de la **Unión Europea** y resoluciones del **Consejo de Seguridad de la ONU** (obligatorias antes de habilitar transacciones físicas o de contrapartes en crudo y gas).
- **Marcos regionales AML:** **BSA / FinCEN** (EE.UU.), **AMLD / AMLR** (UE) y unidades de inteligencia financiera locales según jurisdicción de liquidación.

### 5.3 Contratación Electrónica, Firma y Comercio Internacional
- **Validez de registros y aceptaciones digitales:** **ESIGN Act / UETA** (EE.UU.), **Reglamento eIDAS** (UE) y **Ley Modelo de la CNUDMI (UNCITRAL)** sobre Comercio Electrónico.
- **Comercio Físico Internacional:** Las cotizaciones **Incoterms® 2020** mostradas actualmente en el Dashboard son estimaciones referenciales no vinculantes; solo adquieren fuerza contractual cuando las partes las incorporan expresamente en un contrato físico de compraventa, bajo **CISG** (Convención de Viena) o ley mercantil aplicable (*lex contractus*).

### 5.4 Regulación Financiera y de Mercados de Commodities (Fase Futura `Trading`)
- **Estado actual (Modo Referencial):** Mientras el Dashboard opere exclusivamente como portal informativo, visor de precios de referencia y simulador logístico (sin ejecución real de órdenes ni custodia de fondos/valores de clientes), no actúa como bróker, bolsa ni cámara de compensación.
- **Activación futura de ejecución real (`Trading` / `Papers`):** Al habilitar contratación vinculante, derivados o intermediación financiera, aplicarán las licencias y reglas del regulador competente según jurisdicción de operación (**CFTC / SEC** en EE.UU., **MiFID II / MiFIR / ESMA** en UE, **FCA** en Reino Unido o regulador nacional equivalente).

---

## 6. Criterios de Verificación Técnica Vigentes
- `backend`: `pytest tests -v` (`23 passed` verificado).
- `frontend`: `npm.cmd run build` (`tsc -b && vite build`, `0` errores verificado).
- Revisión previa a cada commit: prohibido incluir archivos `.env`, bases SQLite `.db`, credenciales en claro o carpetas locales de agente (`.agents/`).
