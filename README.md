# Inventario de venta

App web móvil (PWA) para registrar productos de segunda mano y prepararlos para su venta online.

**Abrir la app:** https://cristianalvarez-dev.github.io/inventario-venta/

## Funciones
- Ficha de producto: fotos (portada reordenable), título, categoría, estado, marca, color/material, precio y mínimo, coste de compra, medidas, peso, talla, entrega, tamaño de envío, zona, ubicación en casa y notas.
- Estados de venta: borrador, listo, publicado, reservado y vendido (precio final, plataforma y fecha).
- Referencia corta por producto, búsqueda, filtros por estado y categoría, orden por fecha, precio o antigüedad de publicación.
- Días publicado, aviso a partir de 30 días e historial de cambios de precio.
- Duplicar productos, deshacer borrado y aviso de cambios sin guardar.
- "Rellenar con IA" a partir de las fotos (API de Anthropic, con la clave del usuario).
- Textos adaptados para Wallapop, Vinted, eBay, Milanuncios y Facebook Marketplace, compartir fotos y enlace directo para publicar.
- Exportación a Shopify (CSV de productos), catálogo de Facebook/Instagram (Commerce Manager) y hoja de cálculo.
- Resumen: valor en venta, ingresos, beneficio, rebaja media e ingresos por plataforma.
- Funciona sin conexión; datos guardados en el dispositivo (IndexedDB) con copia de seguridad exportable/importable.

## Instalar en el móvil
- Android (Chrome): menú ⋮ › Instalar app / Añadir a pantalla de inicio.
- iPhone (Safari): Compartir › Añadir a pantalla de inicio.

## Privacidad
No hay servidor. Los datos y la clave de la API quedan en el navegador del dispositivo. Las fotos solo se envían a Anthropic al usar "Rellenar con IA".
