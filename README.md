# Inventario de venta

App web móvil (PWA) para registrar productos de segunda mano y prepararlos para su venta online.

**Abrir la app:** https://cristianalvarez-dev.github.io/inventario-venta/

## Funciones
- Ficha de producto: fotos (portada reordenable), título, categoría, estado, marca, color/material, precio y mínimo, coste de compra, medidas, peso, talla, entrega, tamaño de envío, zona, ubicación en casa y notas.
- Estados de venta: borrador, listo, publicado, reservado y vendido (precio final, plataforma y fecha).
- Referencia corta por producto, búsqueda, filtros por estado y categoría, orden por fecha, precio o antigüedad de publicación.
- Días publicado, aviso a partir de 30 días e historial de cambios de precio.
- Duplicar productos, deshacer borrado y aviso de cambios sin guardar.
- "Rellenar con IA" a partir de las fotos, con el servicio que elijas: Google Gemini, OpenRouter (modelos gratis), Groq, Claude o cualquier API compatible con OpenAI (Ollama, LM Studio).
- Textos adaptados para Wallapop, Vinted, eBay, Milanuncios y Facebook Marketplace, compartir fotos y enlace directo para publicar.
- Exportación a Shopify (CSV de productos), catálogo de Facebook/Instagram (Commerce Manager) y hoja de cálculo.
- Resumen: valor en venta, ingresos, beneficio, rebaja media e ingresos por plataforma.
- Cuenta de usuario con login: el mismo inventario en móvil y PC, sincronizado en tiempo real (Supabase).
- Acceso solo por invitación: lista de emails autorizados que gestiona el administrador.
- Copia de seguridad exportable/importable con fotos.

## Escaparate público
`/tienda/` es una web pública con los productos que marques para el escaparate, y cada uno tiene su ficha (`/tienda/p/<id>.html`) con vista previa al compartir por WhatsApp o redes. La app la publica en este repositorio con el botón **Resumen › Publicar ahora**, usando un token de GitHub de grano fino (solo este repositorio, permiso *Contents: Read and write*). Nunca se publican coste, precio mínimo, notas ni ubicación en casa.

## Instalar en el móvil
- Android (Chrome): menú ⋮ › Instalar app / Añadir a pantalla de inicio.
- iPhone (Safari): Compartir › Añadir a pantalla de inicio.

## Seguridad
- Login con email y contraseña (mínimo 10 caracteres con letras y números), confirmación por email y recuperación de contraseña.
- Solo pueden usar la app los emails de la tabla `acceso`. El primer usuario registrado es el administrador y autoriza al resto desde **Mi perfil**.
- Row Level Security en todas las tablas y en las fotos: cada usuario solo puede leer y modificar lo suyo, y los visitantes sin sesión no tienen acceso.
- Fotos en un almacenamiento privado (5 MB máx., solo imágenes).
- Content Security Policy estricta, sin scripts de terceros (la librería de Supabase va incluida en `vendor/`).
- Bloqueo progresivo tras 5 intentos fallidos, cierre de sesión en todos los dispositivos y cierre automático por inactividad opcional.
- Al cerrar sesión se borra la caché local de fotos.

## Puesta en marcha del servidor (una vez)
1. Crea un proyecto en supabase.com (plan Free, región Europa).
2. SQL Editor › New query › pega `supabase/esquema.sql` › Run.
3. Authentication › URL Configuration: Site URL y Redirect URLs = la dirección de la app en GitHub Pages.
4. Authentication › Sign In / Providers › Email: deja *Confirm email* activado y pon la longitud mínima de contraseña en 10.
5. Pon la Project URL y la Publishable key en `config.js`.
6. Crea tu cuenta en la app (serás el administrador) y después desactiva *Allow new users to sign up* si no vas a invitar a nadie más.

## Privacidad
Los datos, las fotos y los ajustes (claves de IA y token de GitHub incluidos) se guardan en tu proyecto de Supabase, protegidos por las políticas de seguridad. Las fotos solo salen del dispositivo al usar "Rellenar con IA" (al servicio elegido) o al publicar el escaparate.
