# Tienda CRC Pozuelo Rugby

Web de reservas de ropa del club, publicada en https://tienda.crcpozuelorugby.com con GitHub Pages.

- `index.html`: la tienda (productos, carrito y formulario).
- `config.js`: la URL de la aplicación web de Google Apps Script que recibe las reservas.
- `backend/reservas-google.gs`: el script que guarda cada reserva en una Hoja de Google y envía los emails de confirmación. Se pega en Extensiones → Apps Script de la hoja.
- `CNAME`: el dominio propio.

## Versión Firebase (zona privada de pago)

La carpeta `firebase/` contiene la nueva web para Firebase Hosting:

- `public/index.html`: la misma tienda, con el botón **Mi pedido**.
- `public/mi-pedido.html`: zona privada de cada familia (acceso por enlace mágico al email de la reserva): prendas, importe, instrucciones de pago, subida del justificante y cambio de talla hasta la fecha límite.
- `public/admin.html`: panel del club: pedidos, justificantes, validar pagos, crear reservas, importar el CSV de la hoja, resumen para el fabricante y ajustes.
- `firestore.rules` y `storage.rules`: quién puede ver y cambiar qué.
- `PASOS-FIREBASE.md`: los pasos de puesta en marcha.

Para probarla en local sin tocar nada real: `cd firebase && firebase emulators:start --project demo-crc` y abre http://127.0.0.1:5000 (sin `firebase-config.js` rellenado usa los emuladores).
