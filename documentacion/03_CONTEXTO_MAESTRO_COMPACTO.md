# Contexto Maestro Compacto — Migración HSO Trading (`trading-desk-Andres`)

> **Uso:** Leer este archivo al iniciar una nueva sesión o tras `/compact` para retomar la migración con mínimo consumo de tokens, sin re-auditar `Web-app-main-2-main` ni `ArgusFK_2`.

## 1. Identidad, Repositorio y Entorno
- **Marca Oficial:** **HSO Trading** (`https://www.hsotrading.com`) — **PROHIBIDO** usar `"HSO Trade"`, `"info@hsotrade.com"` o `"Beta"`.
- **Correo Oficial de Verificación / Alertas:** `info@hsotrading.com` (`HSO Trading <info@hsotrading.com>`).
- **Contacto Público (1:1):** WhatsApp `https://wa.me/+16625055091` | Teléfono `tel:+18669545938` (`+1 (866) 954-5938`).
- **Git:** Remoto `https://github.com/huronsmithoil/trading-desk.git` | Rama `Andres` | Usuario `AndresFlores922` (Windows Credential Manager).
- **Stack Local:** Python `3.13.2` + FastAPI `0.143.0` + SQLAlchemy `2.1.4` + SQLite (`backend/`) | React `19.1` + Vite `6.4` + Tailwind `4.1` + Framer Motion `12.9` (`frontend/`) | Header público en **Odoo 19** (`odoo19_addons/hso_trading_header_bridge/`, listo para **Odoo 19**).
- **Nota Windows:** Usar siempre `npm.cmd` (no `npm`). En backend usar `bcrypt` nativo (no `passlib`) y `ValidatedEmail` propio (no `email-validator`).

## 2. Alcance y Frontera de Fases
- **FASE 1A (COMPLETADA — Commit `5457c64` en `origin/Andres`):**
  - `documentacion/`: `README.md`, `01_PLAN_MAESTRO_FASE1_ARQUITECTURA.md`, `02_PLAN_INICIAL_FASE1A_LOGIN_REGISTRO_CORREO.md`.
  - `backend/`: Auth completo (`/api/auth/signup`, `/activation`, `/activation/resend`, `/login`, `/refresh`, `/session-check`, `/ping`, `/logout`, `/profile`, `/forgot-password`, `/reset-password`) + `HSOTradingMailer` (`info@hsotrading.com`, `timeout=15s`, anti-CRLF, `html.escape`) + `6/6 pytest` pasando.
  - `odoo19_addons/hso_trading_header_bridge/`: Botón `LOG IN ↔ Dashboard`, teléfono adaptable y flotantes WhatsApp/Teléfono sin tocar páginas pre-login.
  - `frontend/`: Login, Registro (`Business`/`Natural`), Activación, Recuperación, Header/Flotantes, `DashboardLayout` (Modo Claro por defecto + toggle Dark, Sidebar colapsable, `DashboardHeader` con badge `Dashboard`, notificaciones, avatar, scrollbar rojo `.pagination-thin-scroll`, shimmers `.hso-skeleton`) y `DashboardHomePage` con paridad visual de `Web-app-main-2-main`.
- **FASE 1B (SIGUIENTE PASO — Paso a paso, `< 2%` desgaste por micro-paso):**
  - Conectar **únicamente** las **93 corrientes físicas de Oil & Gas** de `ArgusFK_2` (`presio_gasolina/backend/services/sovereign_physical_catalog.py`):
    - `GET /api/v1/logistics/physical-orders/crude-and-gas?category=all|crude|gas` -> **86 Crudos (`FT-CRU-*`) + 7 Gas/NGLs (`FT-NG-*` / `FT-NGL-*`)**.
    - `GET /api/v1/public/ohlcv/{symbol}` (`FuelTrackCandlestickEngine`, doble referencia SOX 404).
    - `GET /api/v1/public/forward-curve/{symbol}` (curva 12M con banda 95%).
    - Estándar único: **`FuelTrack Price` (`Precio FuelTrack`)**, `SHA-256`, `0` códigos `CM-*`/Argus/Platts/NYMEX/ICE.
- **EXCLUIDOS POR AHORA:** `Markets` legacy (~29k activos), endpoint de `Banking` / BaaS (diferido), `Papers`, `P2P` y `Trading`.

## 3. Reglas Innegociables
1. **Cero Datos Sintéticos:** Nunca usar `random` ni precios mock; si no hay feed vivo, mostrar skeletons + `$0.00 +0.00%`.
2. **Cero Secretos:** Nunca escribir contraseñas, tokens o API keys en código, `.md` ni `.zip`.
3. **Micro-pasos `< 2%`:** Migrar módulo por módulo desde `Web-app-main-2-main` y `ArgusFK_2`, verificando con `pytest` y `npm.cmd run build` tras cada cambio.
