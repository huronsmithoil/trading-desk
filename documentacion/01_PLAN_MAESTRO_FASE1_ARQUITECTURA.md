# Plan Maestro de Migración y Arquitectura — HSO Trading (Fase 1: Auth, BaaS Bridge, Dashboard Principal & Oil/Gas Físico)

`[Target: trading-desk-Andres (Odoo 19/19 + FastAPI + React 19)] | [Odoo/Stack Version: Odoo 19 (ruta a 19) + Python 3.13 / FastAPI + React 19.1 / TS 5.9 / Vite 6] | [Token Wear Global: Desglosado en 14 Micro-Pasos Atómicos Low (< 2% c/u)] | [Security Vectors Mitigated: CWE-798, CSRF/CORS Origin Spoofing, BOLA/IDOR, SMTP Spoofing SPF/DKIM/DMARC, Replay BaaS, PRA IP Leakage]`

---

## 1. Diagnóstico Forense Pre-Implementación (Auditoría de Repositorios Conectados)

Tras auditar exhaustivamente el código fuente de `Web-app-main-2-main` (HSO Trade v2.6), `ArgusFK_2` (FuelTrack Pro v3.0 Sovereign Edition), el repositorio limpio `trading-desk-Andres` y los manuales rectores de arquitectura, se establecen los siguientes hallazgos técnicos y de seguridad que gobiernan el diseño de esta migración:

> **Vectores Críticos Detectados en el Código Fuente Heredado (Se Mitigan desde el Día 1 en `trading-desk-Andres`):**
> 1. **Credencial Productiva Hardcodeada (`CWE-798`):** En `Web-app-main-2-main/backend/app/config/settings.py` existe una llave viva `DEFAULT_FUELTRACK_API_KEY` en texto plano y una URL HTTP sin cifrado TLS en `fueltrack_connector.py`, enviando además el header legado `x-api-key` en lugar de `X-FuelTrack-Api-Key` validado con `hmac.compare_digest` (`SHA-256`).
> 2. **Remitente y Plantillas Legadas `HSO Trade Beta`:** En `Web-app-main-2-main/backend/app/services/email_service.py`, el remitente por defecto es `info@hsotrade.com` con textos `"Welcome to HSO Trade! Activate your Beta Account"`. Se migra estrictamente a **`info@hsotrading.com`** bajo identidad corporativa **HSO Trading**.
> 3. **Bloqueo de Login Social por Dominio Hardcodeado:** En `Web-app-main-2-main/frontend/src/features/auth/login/Login.tsx`, el `messageHandler` filtra literalmente `hsotrade.com` y `api.hsotrade.com`, lo cual rechazaría callbacks legítimos bajo `hsotrading.com`.
> 4. **Sobrecarga de Providers Excluidos en el Arranque:** En `Web-app-main-2-main/frontend/src/App.tsx`, `MarketDataProvider` y `P2PProvider` envuelven toda la SPA y disparan llamadas automáticas a `/api/argus/*` (~29,000 activos) y `/api/p2p/*`. Al excluir Mercados generales, Papers, P2P y Trading en esta fase, se desacoplan para evitar tráfico huérfano y lograr tiempos de carga `< 150 ms`.
> 5. **Acoplamiento Duro a Plaid en Rutas, Guards y Lifespan:** En `Web-app-main-2-main/backend/app/main.py` el backend aborta en producción si falta `PLAID_PRODUCTS="transfer"`, mientras `guards.tsx`, `Bank.tsx` y `FinancialHub.tsx` invocan `react-plaid-link`. Asimismo, al pasar HSO Trade a BaaS y retirar Plaid, debe sustituirse el filtro OFAC/PEP de `plaid_monitor.py` previo a `n8n`.

### Estado Verificado de `ArgusFK_2` (Últimos Ajustes de FuelTrack Pro v3.0)
De acuerdo con `ArgusFK_2/REPORTE_IMPLEMENTACION_SOBERANIA_Y_SEGURIDAD_FUELTRACK.md` y `sovereign_physical_catalog.py`, FuelTrack cuenta con:
* **Soberanía de Datos (`SOVEREIGN_PUBLIC_MODE=true`):** Costo de licencias `\$0.00 USD/mes` sobre fuentes públicas y federales abiertas (`17 U.S.C. § 105`: U.S. EIA API v2, FRED, Alberta Open Data, OPEP ORB/MOMR, MOEX ISS), con `Yahoo Finance`, `DTN` y `OilPriceAPI` bloqueados para redistribución externa.
* **Expresión Universal `FuelTrack Price` (`Precio FuelTrack`):** Erradicación total de códigos propietarios de agencias (`PA_Code`, `V_CODE`, `CM-1..CM-77`, `NYMEX`, `ICE`, `Platts`, `Argus`).
* **Catálogo Exclusivo de Oil & Gas Físico (`93` Corrientes `FT-*`):** Expuesto en `GET /api/v1/logistics/physical-orders/crude-and-gas`, compuesto por **86 Petróleos Crudos Físicos (`FT-CRU-*`)** y **7 Corrientes de Gas Natural y NGLs (`FT-NG-*` / `FT-NGL-*`)**, cada una con gravedad `°API`, `% Azufre`, Hub/Cuenca física, Incoterms 2020 aplicables y hash `SHA-256`.
* **Motores Cuantitativos y SOX 404 (`FT-1` a `FT-9`):** Endpoint reparado `GET /api/v1/public/ohlcv/{symbol}` sobre `FuelTrackCandlestickEngine` (freno anti-desbalance `tanh`, rampa `Exponential Glide Path` máx. `±0.20%` por vela de 5m, cuarentena `|Z| > 3.5` y doble referencia `official_gov_benchmark` vs `fueltrack_dynamic_price`), Curva Forward mensual `M+1..M+36` (`GET /api/v1/public/forward-curve/{symbol}`), filtro `business_days_only=true` y limpieza OTC `exclude_non_price=true` + `only_crude_and_gas`.

---

## 2. Frontera Estricta de Alcance — Fase 1 (Qué Entra vs. Qué NO Se Migra Ahora)

| Dominio / Módulo | Decisión | Detalle Arquitectónico de Ejecución |
| :--- | :---: | :--- |
| **Páginas Públicas Pre-Login (`hsotrading.com`)** | **NO SE TOCAN** | Las páginas públicas actuales en Odoo permanecen intactas. No se migran `MainBanner`, `AboutUS`, `Services` ni `ContactUs`. |
| **Botón Header `Login / Dashboard` + Registro + Activación + Login** | **ENTRA AL 100%** | Integración del botón dinámico (`LoginButton`), `/register` (`Natural` y `Business`), `/activate?t=...`, `/reset-password`, `/login` y puente con Odoo. |
| **Correo Oficial de Confirmación y Verificación** | **ENTRA AL 100%** | Configuración exclusiva de **`info@hsotrading.com`** en SMTP/Backend/Odoo, plantillas HTML institucionales **HSO Trading** y validación SPF/DKIM/DMARC. |
| **Rebranding Global `HSO Trade` → `HSO Trading`** | **ENTRA AL 100%** | Sustitución sistemática en toda la UI migrada, Sidebar, Auth, `i18n` (`es`/`en`), correos y metadatos. |
| **Dashboard Principal + Commodities Físicos Oil & Gas** | **ENTRA EN FASE 1B** | Migración del shell del Dashboard, Header, Campana de Notificaciones, Modal KYC Soberano, Perfil/Sesiones integrado exclusivamente con las **93 corrientes físicas de Oil & Gas (`FT-*`)** de `ArgusFK_2`. |
| **Conexión Banking: HSO Trade (BaaS) ↔ HSO Trading** | **DIFERIDO** | Arquitectura `BaaSBankAdapter` diseñada en este plan y reservada para una fase posterior tras estabilizar Auth + Dashboard Oil & Gas. |
| **Visualizaciones Mejoradas y Animaciones Sencillas / Fluidas** | **ENTRA EN FASE 1B** | Rediseño Bento Grid legible, tipografía tabular `tabular-nums`, virtualización de listas y micro-interacciones GPU a `60fps` sin *layout shift*. |
| **Mercados Generales Legacy (`MarketPrice` ~29k activos, acciones, cripto, metales)** | **EXCLUIDO** | No se suben `/marketprice`, `/argus-analytics` ni el bloque `Markets` en `Home.tsx`. |
| **Papers, P2P y Terminal de Trading** | **EXCLUIDOS** | No se migran `TransfersPage`, `OrderFlowModal`, `TradingTools`, Order Tickets ni libros de órdenes en esta fase. |

---

## 3. Arquitectura Integral de 4 Capas: Odoo + HSO Trading Desk + FuelTrack + HSO Trade BaaS

```mermaid
flowchart TD
    subgraph Public["1. Capa Pública e Identidad Maestra (hsotrading.com - Odoo 19 -> 19)"]
        P1["Web Pública Intacta"]
        P2["Botón Header Inteligente: Login / Dashboard + Teléfono + WhatsApp"]
        P3["Odoo Core: res.partner + crm_hso + Compuertas KYC G0-G7 + account"]
    end

    subgraph Desk["2. HSO Trading Desk (React 19 SPA + FastAPI Desk + Redis)"]
        A1["Módulo Auth Funcional: /login, /register (Natural/Business), /activate, /reset-password"]
        A2["Servicio SMTP Verificado: info@hsotrading.com (Tokens SHA-256)"]
        D1["Dashboard Principal Fluido (60fps): Bento KPIs + Explorador Oil & Gas + KYC Modal + Alertas"]
        B1["BaaSBankAdapter (Reservado para Fase BaaS posterior)"]
        F1["FuelTrackSovereignAdapter (Caché Redis + X-FuelTrack-Api-Key)"]
    end

    subgraph Fuel["3. Motor Soberano ArgusFK_2 (FuelTrack Pro v3.0)"]
        FT1["Catálogo Físico Oil & Gas: 93 Corrientes FT-* (86 Crudos + 7 Gas/NGLs)"]
        FT2["FuelTrackCandlestickEngine (Freno tanh + Glide Path + SOX 404 Dual Ref)"]
        FT3["Curva Forward M+1..M+12 + Portones Estadísticos (EIA / FRED / Alberta / OPEP)"]
    end

    subgraph BaaS["4. HSO Trade BaaS (Core Bancario Independiente - Fase Posterior)"]
        BK1["Cuentas FBO & Subcuentas USD por Cliente"]
        BK2["Rieles ACH / Wire / FedNow + Libro Mayor ACID"]
        BK3["Motor Sanctions OFAC/PEP + Emisión Proof of Funds"]
    end

    P2 -->|"Sin sesión -> /login | Con sesión -> /home"| A1
    A1 <-->|"Sincronización sesión & Partner/KYC"| P3
    A1 -->|"Confirmación de Registro"| A2
    D1 --> F1
    F1 <-->|"HTTPS + X-FuelTrack-Api-Key ($0 Licencias)"| FT1
    F1 <--> FT2
    F1 <--> FT3
    D1 -.->|"Fase Posterior"| B1
    B1 -.->|"mTLS + HMAC-SHA256 + Idempotency-Key"| BK1
    BK2 -.-> B1
    B1 -.-> P3
```

---

## 4. Diseño Detallado por Subsistema

### 4.1. Login 100% Funcional, Registro de Usuarios y Correo `info@hsotrading.com`
1. **Configuración Criptográfica y Entregabilidad de `info@hsotrading.com`:**
   * Centralización de un **único motor de correo** (`HSOTradingMailer`) alimentado exclusivamente por `.env`:
     * `EMAIL_SENDER="HSO Trading <info@hsotrading.com>"`
     * `SMTP_USER="info@hsotrading.com"`
     * `SMTP_TLS=true`, `SMTP_TIMEOUT_SECONDS=15`, contexto TLS estricto y reintentos con *exponential backoff*.
   * **Requisito DNS de Infraestructura:** Verificación de registros `SPF`, `DKIM` y `DMARC` en `hsotrading.com`.
   * **Nueva Plantilla Transaccional HTML `HSO Trading`:** Eliminación total de `"HSO Trade"` y `"Beta Program"`. Diseño sobrio institucional con botón de activación, fecha de expiración UTC, escape HTML anti-XSS y enlace de reenvío controlado por *rate-limit* (`POST /api/auth/activation/resend`).
2. **Flujo Completo de Registro y Login:**
   * **Registro:** Selector `Persona Natural` vs. `Empresa (Business)` con transición de altura suave sin saltos de layout, asignación estricta a `natural` por defecto hasta aprobar expediente corporativo, validación internacional y trazabilidad de consentimiento.
   * **Login:** Limpieza de dominios hardcodeados `hsotrade.com`, protección contra enumeración de usuarios (validación en tiempo constante), rotación automática de *Refresh Token* (7 días) y soporte nativo de cookies `HttpOnly + Secure + SameSite=Lax`.

### 4.2. Arquitectura Futura del Puente Bancario: HSO Trade (BaaS) ↔ HSO Trading (Diferida)
Al transformarse **HSO Trade** en plataforma **BaaS (*Banking-as-a-Service*)**, **HSO Trading** se conectará en una fase posterior mediante `BaaSBankAdapter` (`mTLS` / `HMAC-SHA256` + `Idempotency-Key` + anti-replay `60s`), sustituyendo completamente `plaid_router.py`, `react-plaid-link` y `plaid_monitor.py`.

### 4.3. Dashboard Principal + Integración Exclusiva de Oil & Gas Físico (`ArgusFK_2`)
* **Catálogo Exclusivo (`93` Corrientes `FT-*`):** Consumo de `GET /api/v1/logistics/physical-orders/crude-and-gas` (`86` Crudos `FT-CRU-*` + `7` Gas Natural/NGLs `FT-NG-*`/`FT-NGL-*`), con gravedad `°API`, `% Azufre`, Hub físico, Incoterms 2020 y hash `SHA-256`.
* **Visualizaciones Mejoradas y Micro-Animaciones `60fps`:**
  * Modo dual en visor gráfico: Histórico `Precio FuelTrack` (`lightweight-charts` v5.2.1 con doble referencia SOX 404) y Curva Forward Física 12M (banda 95% CI).
  * Unificación de animaciones de navegación con Framer Motion `layoutId` (eliminando colisiones GSAP), *Bento Cascade* (`260ms`), *Price Tick Glow* (`350ms`), tipografía `tabular-nums`, virtualización (`@tanstack/react-virtual`) y soporte `prefers-reduced-motion`.

---

## 5. Matriz de Rebranding Integral: `HSO Trade` → `HSO Trading`

| Capa | Valor Anterior (`HSO Trade`) | Nuevo Estándar (`HSO Trading`) |
| :--- | :--- | :--- |
| **Correo Oficial** | `info@hsotrade.com` / `noreply@hsotrade.com` | **`info@hsotrading.com`** (`"HSO Trading <info@hsotrading.com>"`) |
| **Plantillas SMTP** | `"Welcome to HSO Trade! Activate your Beta Account"` | **`"Welcome to HSO Trading — Verify your account"`** (Sin `Beta`) |
| **Sidebar & Auth UI** | `HSO Trade` + badge `BETA` | **`HSO Trading`** |
| **Backend & OpenAPI** | `APP_NAME = "HSOTrade API"` | **`APP_NAME = "HSO Trading API"`** |

---

## 6. Plan de Ejecución Atómico y Análisis de Impacto de Modelo (`< 2%` por Micro-Paso)

| Micro-Paso | Módulo / Entregable Atómico | Desgaste Modelo | Verificación Obligatoria |
| :---: | :--- | :---: | :--- |
| **MP-01** | Estructura Base `trading-desk-Andres` & `.env.example` Zero-Trust. | **Low (`1.2%`)** | `git status` y auditoría de cero secretos. |
| **MP-02** | Modelos `User`, `ActivationToken`, `PasswordResetToken`, `SessionToken` y seguridad criptográfica. | **Low (`1.6%`)** | `py_compile` + tests de modelos. |
| **MP-03** | Motor Único `HSOTradingMailer` (`info@hsotrading.com`) & Plantillas `HSO Trading`. | **Low (`1.4%`)** | `pytest` (remitente, escaping XSS, timeout SMTP). |
| **MP-04** | Endpoints Backend de Registro, Activación (`/activate` + `/resend`), Login, Refresh, Session-Check y Recovery. | **Low (`1.8%`)** | `pytest` ciclo completo E2E. |
| **MP-05** | Frontend Base Auth, `httpClient` y Persistencia de Sesión de 7 Días. | **Low (`1.5%`)** | `npm.cmd run type-check` y `build`. |
| **MP-06** | Pantallas `/login`, `/register`, `/activate` y `/reset-password` rebrandeadas a `HSO Trading`. | **Low (`1.8%`)** | `npm.cmd run type-check` y `lint`. |
| **MP-07** | Botones `Login ↔ Dashboard`, Teléfono y WhatsApp en `hsotrading.com` (Addon Odoo 19 con ruta v19). | **Low (`1.4%`)** | Validación XML + conmutación sin parpadeos. |
| **MP-08** | Auditoría de Seguridad Fase 1A y Certificación E2E. | **Low (`1.3%`)** | `pytest`, `pip-audit`, `npm audit`. |
| **MP-09..14** | Fase 1B: Shell Dashboard + Explorador Oil & Gas 93 corrientes (`ArgusFK_2`) + Visor `Precio FuelTrack` + Micro-animaciones `60fps` (sin `Markets` y difiriendo endpoint de `Banking`). | **Low (`< 2%` c/u)** | `pytest` + `vite build` + verificación visual. |
