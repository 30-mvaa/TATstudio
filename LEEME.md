# TAT Studio · Web con panel de administración (Cloudflare)

Este proyecto publica la web de TAT Studio en Cloudflare Workers, sin dominio propio
(queda en una dirección gratuita del tipo `https://tat-studio.TU-USUARIO.workers.dev`).

- **La web:** `/`
- **El panel:** `/admin.html`, protegido con la contraseña que tú eliges.

## Qué puedes cambiar desde el panel

| Pestaña | Qué cambia en la web |
|---|---|
| Inicio | Lema, título y descripción de la portada (español e inglés) |
| Redes sociales | Enlaces de Facebook, Instagram, TikTok y LinkedIn |
| Proyectos | Agregar, editar, ordenar o quitar proyectos, con su captura |
| Testimonios | Testimonios reales; la sección aparece cuando hay al menos uno |
| Secciones nuevas | Bloques propios con título, texto, imagen y botón |
| Preguntas frecuentes | Preguntas, respuestas y categorías (también las usa TAT-Bot) |
| Mensajes | Copia de lo que envían por el formulario, la auditoría y el cotizador |
| Ajustes | Número de WhatsApp y copia de seguridad del contenido |

Los cambios se ven en la web en menos de un minuto después de pulsar **Guardar cambios**.

## Publicarlo (una sola vez)

Necesitas una cuenta gratuita de Cloudflare y Node.js 18 o superior instalado.

1. Abre una terminal en esta carpeta e instala las herramientas:
   ```bash
   npm install
   ```
2. Inicia sesión en Cloudflare (se abre el navegador):
   ```bash
   npx wrangler login
   ```
3. Crea el espacio de almacenamiento:
   ```bash
   npx wrangler kv namespace create TAT
   ```
   Copia el `id` que aparece y pégalo en `wrangler.toml`, en lugar de `REEMPLAZA_CON_TU_ID_DE_KV`.
4. Crea la contraseña del panel. Escríbela cuando te la pida; no queda guardada en el código:
   ```bash
   npx wrangler secret put ADMIN_PASSWORD
   ```
5. Crea la clave secreta de las sesiones. Pega un texto largo y aleatorio (40 caracteres o más):
   ```bash
   npx wrangler secret put SESSION_SECRET
   ```
6. Publica:
   ```bash
   npx wrangler deploy
   ```
   Al terminar, la terminal muestra la dirección de tu web.

Para publicar cambios del código más adelante, solo repite el paso 6.
También puedes conectar esta carpeta a un repositorio de GitHub y activar el
despliegue automático desde **Workers & Pages → tu Worker → Settings → Builds**.

## Probarlo en tu computadora

Crea un archivo `.dev.vars` en esta carpeta con:
```
ADMIN_PASSWORD="una-contraseña-de-prueba"
SESSION_SECRET="un-texto-largo-y-aleatorio-de-prueba"
```
Luego ejecuta `npx wrangler dev` y abre `http://localhost:8787`.

## Seguridad

- Solo entra al panel quien conoce la contraseña. La sesión dura 12 horas.
- Tras 5 intentos fallidos, el panel se bloquea 10 minutos para esa conexión.
- El formulario también tiene límite: 5 mensajes cada 10 minutos por conexión.
- Las imágenes se limitan a JPG, PNG, WebP, GIF o AVIF de hasta 5 MB.
- Los textos que escribes en el panel se muestran como texto en la web, nunca como código.
- Cada vez que guardas, se conserva la versión anterior como respaldo (`content:backup` en KV).
- Si la contraseña se filtra, cámbiala con el paso 4 y vuelve a desplegar.

## Límites del plan gratuito de Cloudflare

- KV gratuito: 100 000 lecturas y 1 000 escrituras por día. Para una web de estudio sobra.
- Cada imagen subida ocupa espacio en KV (1 GB gratis en total).

## Archivos

```
wrangler.toml        configuración del Worker
src/worker.js        API: contenido, imágenes, mensajes y sesión
public/index.html    la web
public/admin.html    el panel
public/defaults.js   contenido inicial que usa el panel la primera vez
public/*.webp        logo, capturas y mascota
```
