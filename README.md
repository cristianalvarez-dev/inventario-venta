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
Cada usuario crea su escaparate en **Mi perfil › Mi escaparate** (nombre, dirección, WhatsApp). Los productos marcados para el escaparate que estén Listos, Publicados o Reservados aparecen solos al guardarlos, en `/tienda/?u=<dirección>`, y cada uno tiene su ficha en `/tienda/p.html?u=<dirección>&id=<id>`. Al venderlos o desmarcarlos desaparecen. Solo se publican datos de venta: nunca coste, precio mínimo, notas ni ubicación en casa.

## Inventario compartido
En **Mi perfil › Compartir mi inventario** se añade el email de otro usuario autorizado: podrá ver, editar y publicar tus productos, y en su app aparece un selector "Mi inventario / Inventario de…". Cada producto guarda quién lo editó por última vez. Requiere `supabase/esquema-3-compartir.sql`.

## Vistas previas al compartir
Una GitHub Action (`.github/workflows/fichas.yml`) se ejecuta cada hora, lee los datos públicos del escaparate y genera `tienda/e/<escaparate>.html` y `tienda/f/<escaparate>--<id>.html` con Open Graph (foto, título y precio) y datos estructurados de producto. Hasta que se generan, `404.html` redirige a la versión dinámica. También evita que el proyecto gratuito de Supabase se pause por inactividad.

## IA compartida
El administrador puede compartir su configuración de IA (**Ajustes › Compartir esta IA con todos**) para que los demás usuarios usen "Rellenar con IA" sin configurar nada. El uso cuenta en la clave del administrador. Cada usuario puede poner su propia clave si lo prefiere.

## Instalar en el móvil
- Android (Chrome): menú ⋮ › Instalar app / Añadir a pantalla de inicio.
- iPhone (Safari): Compartir › Añadir a pantalla de inicio.

## Seguridad
- Login con email y contraseña (mínimo 10 caracteres con letras y números), confirmación por email y recuperación de contraseña.
- Solo pueden usar la app los emails de la tabla `acceso`. El primer usuario registrado es el administrador y autoriza al resto desde **Mi perfil**.
- Row Level Security en todas las tablas y en las fotos (las del escaparate van en un almacenamiento público aparte, solo con las fotos de productos publicados): cada usuario solo puede leer y modificar lo suyo, y los visitantes sin sesión no tienen acceso.
- Fotos en un almacenamiento privado (5 MB máx., solo imágenes).
- Content Security Policy estricta, sin scripts de terceros (la librería de Supabase va incluida en `vendor/`).
- Bloqueo progresivo tras 5 intentos fallidos, cierre de sesión en todos los dispositivos y cierre automático por inactividad opcional.
- Al cerrar sesión se borra la caché local de fotos.

## Puesta en marcha del servidor (una vez)
1. Crea un proyecto en supabase.com (plan Free, región Europa).
2. SQL Editor › New query › pega `supabase/esquema.sql` › Run. Después, igual con `supabase/esquema-2-escaparate.sql` y `supabase/esquema-3-compartir.sql`.
3. Authentication › URL Configuration: Site URL y Redirect URLs = la dirección de la app en GitHub Pages.
4. Authentication › Sign In / Providers › Email: deja *Confirm email* activado y pon la longitud mínima de contraseña en 10.
5. Pon la Project URL y la Publishable key en `config.js`.
6. Crea tu cuenta en la app (serás el administrador) y después desactiva *Allow new users to sign up* si no vas a invitar a nadie más.

## Privacidad
Los datos, las fotos y los ajustes (claves de IA incluidas) se guardan en tu proyecto de Supabase, protegidos por las políticas de seguridad. Las fotos solo salen del dispositivo al usar "Rellenar con IA" (al servicio elegido) o al publicar el escaparate.
