# Plan de Ejecución — Ajustes Incoterms 2020, Gráficas ALL (Zoom 1M), UX Lateral HSO y Eliminación de SHA Visibles

> **Estado:** Aprobado y ejecutado sobre FastAPI + React + Vite (Odoo 19 Core).

---

## 1. Diagnóstico Técnico Resuelto

1. **Filtrado y Ubicaciones de Incoterms 2020:**
   - El frontend únicamente reordenaba instalaciones sin filtrar estados ni refinerías/pozos incompatibles con cada Incoterm (`EXW`, `FCA`, `FOB`, `CIF`, `CFR`, `RACK`, `DAP`, `DDP`).
   - El feed upstream introducía ubicaciones incoherentes en `PRODUCT_ORIGIN` (p. ej. WTI Cushing etiquetado como `Louisiana` o emparejado con Sicilia/Rotterdam; Brent North Sea etiquetado como `Texas`) debido a colisiones de subcadenas (`"LA"` en `"OKLAHOMA"`, `"MED"` en `"INTERMEDIATE"`).
2. **Gráficas Históricas (`ALL` + Zoom `1M`):**
   - Las gráficas cargaban únicamente `1M` (30 puntos). Se unifican todas las gráficas para cargar la serie histórica completa `ALL` y fijar automáticamente la ventana visible de **1 mes (`1M`)** al abrir y en cada cambio de activo.
3. **Navegación Market Price y Vista Lateral de 3 Opciones:**
   - En el listado de Market Price se sustituye `Velas & Envío` / `Velas & Papers` por **`Más Opciones`** y `Home ↗` por **`Trading ↗`**.
   - Dentro de **`Más Opciones`** se elimina la barra superior y se presenta la gráfica etiquetada como **Precio Físico** (si elegible) junto a una **barra lateral derecha** con:
     - **Activos físicos elegibles:** `Ir a Trade`, `Cotizar con HSO Logistics` (con sello destacado de seguridad operativa HSO, botón disponible sin flujo interno todavía), barrera visual divisoria, y `Cotización de Referencia para Envíos` (al abrirse oculta la gráfica y expande Incoterms a ancho completo).
     - **Activos digitales puros:** muestran únicamente `Ir a Trade`.
4. **Seguridad / Confidencialidad (`SHA-256` Oculto) y Hora de Actualización:**
   - Todos los hashes `SHA-256` quedan exclusivamente internos en backend/auditoría y se eliminan de pantallas, exportaciones PNG y PDFs referenciales, conservando la **hora de actualización en vivo**.
5. **Botón Flotante de Soporte:**
   - Eliminado el posicionamiento `position: fixed` duplicado en `.hso-floating-circle` / `.hso-type-phone` que superponía el botón rojo de teléfono sobre el botón rojo de Soporte.

---

## 2. Arquitectura Final

```mermaid
flowchart LR
    M["Market Price<br/>[Más Opciones] | [Trading ↗]"] -->|Más Opciones| W["Vista Aislada del Activo"]
    M -->|Trading ↗| T["Terminal Trading"]

    subgraph W["Vista por Defecto (Gráfico + Barra Lateral)"]
        direction LR
        C["Izquierda (68%)<br/>Precio Físico / Digital<br/>+ Gráfico ALL (Zoom inicial 1M)"]
        S["Barra Lateral (32%)<br/>1. Ir a Trade<br/>2. Cotizar con HSO Logistics (Más Seguro)<br/>── Barrera Visual ──<br/>3. Cotización de Referencia para Envíos"]
    end

    S -->|Ir a Trade| T
    S -->|HSO Logistics| L["Botón Disponible (Próximamente)"]
    S -->|Cotización de Referencia| R["Flujo Incoterms 2020 Full-Width<br/>(Sin Gráfica + Filtro Estricto por Incoterm)"]
    R -->|Volver a Gráfica| W
```
