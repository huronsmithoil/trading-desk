# Plan Inicial de Migración — HSO Trading (`hsotrading.com`): Login, Registro, Botones Globales y Correo `info@hsotrading.com` (+ Hoja de Ruta Dashboard Oil & Gas)

`[Target: trading-desk-Andres & Header Odoo 18 hsotrading.com] | [Odoo/Stack Version: Odoo 18 (ruta a Odoo 19) + FastAPI / Python 3.13 + React 19 / TS 5.9 / Vite 6] | [Token Wear: Fase 1A dividida en 8 Micro-Pasos Low (< 2% c/u)] | [Security Vectors Mitigated: CWE-798, SMTP No-Timeout DoS, Header Injection, Origin Spoofing, User Enumeration, Session Loss on App Switch]`

---

## 1. Ajustes de Alcance Confirmados y Reglas de Exclusión

> **Frontera Estricta Actualizada:**
> * **EXCLUIDO por ahora (`Markets`):** No se subirá ni el módulo `/marketprice` ni el bloque lateral `Markets` de `Home.tsx`. El único flujo físico habilitado para el Dashboard (Fase 1B) será **exclusivamente Oil & Gas** (`Crudo` y `Gas` de `ArgusFK_2` bajo `Precio FuelTrack`).
> * **DIFERIDO para después (`Endpoint de Banking / BaaS`):** No se conectará ni expondrá el endpoint de Banking en esta entrega. Se eliminan los desvíos forzosos heredados hacia `/bank/verification` y `/plaid` para que el Login lleve directo al Dashboard limpio.
> * **EXCLUIDOS (`Papers`, `P2P`, `Trading`):** Cero rutas, contextos o llamadas en segundo plano de estos módulos.
> * **FOCO INMEDIATO (Fase 1A — Local Primero, Luego Integración):** Dejar 100% funcional en local y listo para `hsotrading.com` el **Botón `Login / Dashboard`**, los **Botones de Teléfono y WhatsApp** (conservando idéntico comportamiento al anterior sobre el header **Odoo 18**, con código limpio preparado para pasar a **Odoo 19**), el **Registro de Usuarios**, la **Activación/Recuperación de Cuenta**, el **Login**, el **Rebranding a `HSO Trading`** y el correo verificador **`info@hsotrading.com`**.

---

## 2. Botones Públicos en `hsotrading.com` (Conservación Funcional `1:1` sobre Odoo 18 → 19)

Sin alterar el contenido de las páginas pre-login de `hsotrading.com`, se replica exactamente el comportamiento auditado en `Web-app-main-2-main`:

| Componente Auditado | Archivo Origen | Funcionalidad Exacta Conservada |
| :--- | :--- | :--- |
| **Botón Inteligente `Login` ↔ `Dashboard`** | `LoginButton.tsx` | • **Sin sesión:** Icono usuario + texto `LOG IN` (`#14213D`, hover `#C8102E`) → redirige a `/login`.<br>• **Con sesión activa:** Muta automáticamente a icono layout + texto **`Dashboard`** en rojo (`#DC2626`) → entra en 1 clic al Dashboard (`/home`) sin pedir credenciales de nuevo. |
| **Teléfono en Header** | `Header.tsx` | • **Pantallas `>= 1150px`:** Muestra icono teléfono + número visible `+1 (866) 954-5938` con enlace `tel:+18669545938`.<br>• **Pantallas `< 1150px`:** Colapsa automáticamente a icono circular sin desbordar el encabezado. |
| **Botón Flotante WhatsApp** | `GlobalFloatButtons.tsx` + `global-float.css` | Círculo fijo inferior derecho (`bottom: 100px; right: 24px; 60x60px` desktop / `52x52px` móvil, `#25D366`, hover `translateY(-4px) scale(1.05)`) con animación de pulso continuo `hsoWhatsappPulse` (`2s infinite`) y enlace directo `https://wa.me/+16625055091`. |
| **Botón Flotante Teléfono** | `GlobalFloatButtons.tsx` + `global-float.css` | Círculo fijo inferior derecho (`bottom: 24px; right: 24px; 60x60px` desktop / `52x52px` móvil, `#dc3545`, hover `#bb2d3b` + elevación suave) con disparo nativo `tel:+18669545938`. |

### Notas de Compatibilidad Odoo 18 → Odoo 19 (`odoo18_addons/hso_trading_header_bridge`)
* Manifiesto declarado bajo `18.0.1.0.0`, heredando `website.layout` vía QWeb estándar sin atributos obsoletos (`attrs`/`states`/`<tree>`), por lo que la actualización futura a `19.0.1.0.0` requerirá únicamente incrementar la versión del manifiesto.
* Sincronización instantánea en 0 ms mediante cookie `hso_logged_in=1` (`SameSite=Lax`, `Path=/`) validada silenciosamente contra `GET /api/auth/session-check`.

---

## 3. Flujo Completo de Registro, Verificación por `info@hsotrading.com`, Activación y Login

```mermaid
sequenceDiagram
    participant U as Usuario en hsotrading.com
    participant HDR as Header Odoo 18 (Login/Dashboard + Tel + WhatsApp)
    participant AUTH as Vistas React (/login, /register, /activate, /reset-password)
    participant API as FastAPI Auth (trading-desk-Andres)
    participant MAIL as Motor SMTP Unificado (info@hsotrading.com)

    U->>HDR: Clic en "LOG IN" (o "Sign Up" dentro de /login)
    HDR->>AUTH: Abre /login (con switch fluido Login <-> Register <-> Recovery)
    alt Registro de Nuevo Usuario (/register o /login?form=register)
        U->>AUTH: Elige "Business" o "Natural Person" y envía datos
        AUTH->>API: POST /api/auth/signup (Rate-limit + Validación strict)
        API->>API: Crea Usuario (is_active=False) + ActivationToken (SHA-256)
        API->>MAIL: Envía confirmación desde "HSO Trading <info@hsotrading.com>"
        MAIL-->>U: Correo HTML HSO Trading con enlace /activate?t=<token>
        U->>AUTH: Abre enlace /activate?t=<token> y configura contraseña fuerte
        AUTH->>API: POST /api/auth/activation?t=<token>
        API-->>AUTH: Hashea clave (bcrypt) + is_active=True + Cookie/JWT sesión
    else Login de Usuario Activo (/login)
        U->>AUTH: Ingresa Email + Contraseña (opción Remember Me)
        AUTH->>API: POST /api/auth/login (Rate-limit + anti-enumeración timing-safe)
        API-->>AUTH: Emite Access Token + Refresh Token (7 días) + Cookie hso_logged_in=1
        AUTH->>AUTH: Redirige directo al Dashboard (/home) — sin desvíos a Plaid/Banking
    else Recuperación de Contraseña (/login?form=recovery -> /reset-password)
        U->>AUTH: Solicita recuperación por correo
        AUTH->>API: POST /api/auth/forgot-password
        API->>MAIL: Envía enlace 1h desde "HSO Trading <info@hsotrading.com>"
        U->>AUTH: Define nueva contraseña en /reset-password
        AUTH->>API: POST /api/auth/reset-password (Revoca todas las sesiones previas)
    end
```

### Correcciones Críticas Aplicadas al Sistema de Correo (`info@hsotrading.com`)
1. **Unificación Total:** Eliminación de los 3 clientes SMTP dispersos heredados y reemplazo por `HSOTradingMailer` único con `EMAIL_SENDER="HSO Trading <info@hsotrading.com>"`.
2. **Protección DoS & Header Injection:** `timeout=15` obligatorio en sockets SMTP, TLS estricto, reintentos con *exponential backoff*, validación anti-CRLF en cabeceras y `html.escape()` en contenido dinámico.
3. **Nuevo Endpoint `POST /api/auth/activation/resend`:** Permite reenviar confirmación desde `info@hsotrading.com` revocando tokens anteriores (`revoked=True`) bajo respuesta neutra anti-enumeración.
4. **Rebranding Completo:** Eliminación del 100% de referencias `"HSO Trade"` y `"Beta"` en correos y pantallas de activación.

---

## 4. Plan de Ejecución Atómico — Fase 1A (Login, Registro, Botones y `info@hsotrading.com`)

| Micro-Paso | Alcance Técnico Exacto (Fase 1A) | Desgaste Modelo | Verificación en Terminal |
| :---: | :--- | :---: | :--- |
| **MP-01** | **Scaffolding Base & Git Rama `Andres` + `.env.example` Zero-Trust:** Archivo `.gitignore` endurecido, repositorio Git local en rama `Andres` apuntando a `huronsmithoil/trading-desk.git`, estructura `backend/` y `documentacion/` sin credenciales hardcodeadas. | **Low (`1.2%`)** | `git status`, `git branch`, auditoría de cero secretos. |
| **MP-02** | **Modelos Relacionales de Identidad y Seguridad:** Tablas `User`, `ActivationToken`, `PasswordResetToken`, `SessionToken` + `security_passwords.py` (bcrypt nativo), `security_jwt.py` (PyJWT + HMAC), `security_activation.py` (`SHA-256`) y `rate_limit.py`. | **Low (`1.6%`)** | `python -m py_compile` y pruebas de hashing/JWT. |
| **MP-03** | **Motor Unificado `HSOTradingMailer` (`info@hsotrading.com`) y Plantillas `HSO Trading`:** Servicio SMTP único con `timeout=15`, `STARTTLS/SSL` estricto, plantillas HTML/Texto de Confirmación de Registro y Reset Password (sin `HSO Trade` ni `Beta`) + modo captura local cuando `DEBUG=true`. | **Low (`1.4%`)** | `pytest` (verifica remitente `info@hsotrading.com`, anti-CRLF, escaping HTML). |
| **MP-04** | **Endpoints Backend de Registro, Activación (`/activate` + `/resend`), Login, Refresh, Session-Check y Recovery:** Routers `/api/auth/*` endurecidos con cookies `HttpOnly` + `hso_logged_in=1`, listos para correr en local contra SQLite/MySQL. | **Low (`1.8%`)** | `pytest` ciclo E2E completo (Signup → `info@hsotrading.com` → Activate → Login → Refresh → Reset → Logout). |
| **MP-05** | **Infraestructura Frontend Auth, `httpClient` y Persistencia de Sesión de 7 Días:** Configuración en React 19 de `AuthContext.tsx`, `tokenProvider.ts`, `httpClient.ts`, `guards.tsx` (sin desvío a `/bank/verification`), `i18n` (`es`/`en` **HSO Trading**). | **Low (`1.5%`)** | `npm.cmd run type-check` y `build`. |
| **MP-06** | **Migración y Rebranding Visual de `/login`, `/register`, `/activate` y `/reset-password`:** Portado completo bajo identidad **HSO Trading** sin `Beta` y con transiciones fluidas. | **Low (`1.8%`)** | `npm.cmd run type-check` y `lint`. |
| **MP-07** | **Addon Odoo 18 `hso_trading_header_bridge` + Botones en `hsotrading.com`:** Conservación `1:1` de `Login ↔ Dashboard`, Teléfono header (`+1 (866) 954-5938`) y botones flotantes WhatsApp (`+16625055091`) y Teléfono. | **Low (`1.4%`)** | Validación XML QWeb Odoo 18 y prueba local de estado de sesión. |
| **MP-08** | **Auditoría de Seguridad Fase 1A y Certificación E2E:** `pytest`, `pip-audit`, `npm.cmd audit`, grep cero referencias `HSO Trade`. | **Low (`1.3%`)** | Suite completa en verde. |

---

## 5. Hoja de Ruta Inmediata Posterior — Fase 1B (Dashboard Solo Oil & Gas Físico)

* **MP-09 (`1.6%`):** Shell del Dashboard (`PaginationHSO` + `Sidebar` fluido con `layoutId` + Header + Modal KYC), excluyendo `Markets`, `Banking`, `Papers`, `P2P` y `Trading`.
* **MP-10 (`1.7%`):** Conector `FuelTrackSovereignAdapter` hacia `ArgusFK_2` (`GET /api/v1/logistics/physical-orders/crude-and-gas`) con **93 corrientes físicas puras de Oil & Gas** (`86` Crudos + `7` Gas/NGLs) bajo `Precio FuelTrack`.
* **MP-11 (`1.8%`):** Vista principal del Dashboard enfocada 100% en **Oil & Gas Físico** (KPIs `tabular-nums`, visor gráfico limpio + Curva Forward 12M, ficha `°API` / `% Azufre` / `Incoterm`, sin bloque `Markets`).
* **MP-12 (`1.3%`):** Pulido final de micro-animaciones sencillas a `60fps` (*Bento Cascade*, *Price Tick Glow*, virtualización y `CLS = 0.00`).
