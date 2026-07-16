# LabTech Cliente — App Móvil (PWA)

App móvil (Progressive Web App) para clientes de **LabTech Minero**: registro y pago de muestras, seguimiento en 7 pasos y resultados. Mobile-first, instalable en la pantalla de inicio, con bottom navigation típica de apps nativas.

## Estructura de archivos

```
labtech-cliente-movil/
├── index.html              # Shell de la PWA: splash, auth, home y todas las pantallas (single file)
├── manifest.json            # Metadatos de instalación (íconos, nombre, color de tema, standalone)
├── sw.js                     # Service Worker: cachea el app shell para uso offline básico
├── css/
│   └── styles.css             # Complementos a Tailwind: glass, bottom nav, sheets, steps de seguimiento
├── js/
│   ├── data.js                 # Capa de datos (localStorage). Sustituir por fetch() al backend.
│   ├── auth.js                  # Login / registro / sesión
│   └── app.js                    # Router, home, oro en tiempo real, muestras, pagos, resultados
└── icons/
    ├── icon-192.png             # Ícono PWA 192×192
    ├── icon-512.png             # Ícono PWA 512×512
    ├── apple-touch-icon.png     # Ícono para iOS (Agregar a inicio)
    └── qr-yape-placeholder.png  # Placeholder visual de QR — reemplazar por el QR real de Yape
```

## Cómo probarla

Necesita servirse por HTTP (el Service Worker no funciona con `file://`):

```bash
cd labtech-cliente-movil
python3 -m http.server 8080
# abrir http://localhost:8080 desde el celular (misma red) o en el navegador del PC en modo responsive
```

**Cuenta demo:** `demo@labtech.pe` / `demo1234`.

**Instalar como app:**
- Android/Chrome: menú ⋮ → "Instalar app" / "Agregar a pantalla de inicio".
- iOS/Safari: botón Compartir → "Agregar a pantalla de inicio".

## Pantallas incluidas

1. **Splash + Login/Registro** — logo, crear cuenta (nombre, email, teléfono/WhatsApp, contraseña, RUC/DNI), iniciar sesión.
2. **Home** — bienvenida, precio del oro en vivo con mini-gráfico, tarjetas rápidas (Nueva Muestra, Mis Muestras, Pagos Pendientes), actividad reciente.
3. **Nueva Muestra** — datos autocompletados, tipo (Óxido/Sulfuro), mineral (7 opciones), descripción, precio calculado, botón "Continuar al pago" que abre el sheet de pago.
4. **Mis Muestras** — tarjetas con barra de progreso (1 de 7 pasos) y botón "Ver seguimiento" que abre el detalle con steps verticales.
5. **Pagos** — pestañas Yape/Plin (QR) y Transferencia BCP, subida de captura de comprobante (se guarda como imagen adjunta a la muestra).
6. **Mis Resultados** — tarjetas con ley del mineral, método y fecha de emisión.
7. **Perfil** — datos de cuenta y cerrar sesión.

Navegación inferior fija (Inicio · Muestras · **+ Nueva Muestra** en FAB central · Pagos · Perfil).

## Qué es simulado (y dónde reemplazarlo)

| Función simulada | Archivo | Reemplazar por |
|---|---|---|
| Usuarios y contraseñas en `localStorage` | `js/data.js` | `POST /api/auth/register`, `POST /api/auth/login` con hash de contraseña en servidor |
| Sesión activa | `js/data.js` → `getSession/setSession` | Cookie de sesión o JWT |
| Precio del oro XAU/USD | `js/app.js` → `tickGold()` (random walk cada 4s) | API de cotización en vivo (metals-api, GoldAPI) |
| Cálculo de precio de muestra | `js/data.js` → `calcularPrecio()` (S/60 base + S/15 si Sulfuro) | Endpoint `/api/pricing` |
| QR de Yape | `icons/qr-yape-placeholder.png` | QR real generado desde tu cuenta Yape/Plin comercial |
| Comprobante de pago | `js/app.js` → sheet de pago, guardado como base64 en la muestra | Subida a storage (S3/Cloud Storage) + verificación manual o automática |
| Avance de estados del laboratorio | `js/data.js` → `autoProgresarPendientes()` (cada 15s, probabilístico) | Webhooks reales del laboratorio (Front Desk → Tracking → Lab Assistant → Reporting → Billing) |
| Resultado de análisis | `js/data.js` → `_generarResultadoDemo()` | Endpoint `/api/samples/:id/result` con el informe real |

## Notas técnicas

- **Tailwind CSS vía CDN** (`cdn.tailwindcss.com`) con tema extendido: color `gold` (#C9A227), fuentes `Bebas Neue` (display) + `DM Sans` (cuerpo), fondo `#0a0b0d`.
- Contenedor centrado a `max-width: 430px` para que se vea como app móvil también en desktop/tablet.
- Service Worker con estrategia cache-first para el shell propio y network-first para fuentes/CDN externos — funciona offline tras la primera carga (salvo Tailwind CDN, que requiere red la primera vez).
- Para producción, se recomienda compilar Tailwind localmente (en vez del CDN) y usar HTTPS, requisito obligatorio para que el Service Worker y la instalación PWA funcionen fuera de `localhost`.
