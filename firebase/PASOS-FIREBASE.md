# Tienda CRC en Firebase: lo que tienes que hacer tú

La web nueva ya está hecha y probada: tienda pública, **Mi pedido** (acceso por enlace al email, importe, cómo pagar, subida del justificante y cambio de talla) y el **Panel del club** (`/admin`) con todos los pedidos, justificantes, validar pago, crear reservas, importar de la hoja y resumen para el fabricante.

**Hoy no se toca nada de lo que está funcionando.** La tienda actual sigue en GitHub Pages y guardando en la Hoja de Google hasta las 24:00. El cambio de dominio se hace mañana, después de importar las reservas.

## 1. Crear el proyecto (10 minutos, puedes hacerlo hoy)
1. Entra en https://console.firebase.google.com → **Crear un proyecto**. Nombre: `tienda-crc` (o usa uno que ya tengas). Analytics no hace falta.
2. **Plan Blaze**: abajo a la izquierda, *Actualizar* → Blaze. Es obligatorio para guardar los justificantes y para mandar más de 5 enlaces de acceso al día. Con el volumen del club el coste será de céntimos o cero. Pon una alerta de presupuesto de 5 € para estar tranquilo.
3. **Configuración del proyecto** (rueda dentada) → *General* → *Nombre público*: `Tienda CRC Pozuelo Rugby`. Es el nombre que verán las familias en el email del enlace.
4. **Authentication** → *Comenzar* → *Método de acceso* → **Correo electrónico/contraseña** → activa también **Vínculo del correo electrónico (acceso sin contraseña)** → Guardar.
5. **Firestore Database** → *Crear base de datos* → ubicación `europe-southwest1 (Madrid)` → modo producción.
6. **Storage** → *Comenzar* → misma ubicación (`europe-southwest1`) → modo producción.
7. **Firestore** → *Iniciar colección* → ID de la colección `admins` → ID del documento **tu email en minúsculas** (el que usarás para entrar al panel) → añade un campo cualquiera, por ejemplo `nombre` = `Sergio` → Guardar.
8. **Configuración del proyecto** → *Tus apps* → icono `</>` (Web) → nombre `tienda` → **no** marques Hosting aquí → Registrar. Copia el bloque `firebaseConfig` y pásamelo (son datos públicos, no contraseñas). Yo lo pongo en `firebase/public/js/firebase-config.js`.

## 2. Publicar la web en Firebase (5 minutos)
Elige una de las dos:

- **Desde tu ordenador** (como hiciste ayer con tus otras webs): en la carpeta `firebase` del repositorio ejecuta
  `firebase use --add` (elige el proyecto) y después `firebase deploy`.
  Si me conectas el ordenador, lo hago yo con tu sesión de Firebase.
- **Automático desde GitHub**: en Google Cloud → *IAM* → *Cuentas de servicio* → crea una con el rol *Administrador de Firebase* → *Claves* → *Añadir clave JSON*. En GitHub → *Settings → Secrets and variables → Actions* crea el secreto `FIREBASE_SERVICE_ACCOUNT` con ese JSON y la variable `FIREBASE_PROJECT_ID` con el ID del proyecto. Desde entonces cada cambio en `main` se publica solo.

La web queda en `https://<id-del-proyecto>.web.app`. Pruébala ahí: entra en `/admin` con tu email.

## 3. Mañana 9 de diciembre, después del cierre
1. En la Hoja de Google, pestaña **Reservas**: *Archivo → Descargar → CSV*.
2. En el panel → **Importar de la hoja** → elige el CSV → *Revisar* → *Importar*. Se puede repetir sin duplicar nada.
3. Panel → **Ajustes**: escribe las instrucciones de pago (IBAN o Bizum, usando `{importe}` y `{pedido}`), la fecha límite de pago y, si quieres, hasta cuándo pueden cambiar la talla.
4. Dominio: Firebase → **Hosting** → *Añadir dominio personalizado* → `tienda.crcpozuelorugby.com`. Firebase te dará unos registros DNS: en tu proveedor **borra el CNAME `tienda` → `sistemas716.github.io`** y crea los que te diga Firebase. Tarda de minutos a unas horas.
5. **Authentication → Configuración → Dominios autorizados**: añade `tienda.crcpozuelorugby.com`.
6. Avisa a las familias: «Entra en tienda.crcpozuelorugby.com → Mi pedido con el email de tu reserva para ver cómo pagar y subir el justificante». En el panel, *Copiar emails de la lista* te los da todos para el CCO.

## Cómo se usa el panel
- **Validar pago**: cuando abras el justificante (📎 Ver) y compruebes el ingreso. La familia lo ve al momento.
- **Nueva reserva**: para los rezagados. Numera sola (CRC-0xxx, siguiendo a la hoja). Dile a la familia que entre en Mi pedido con ese email.
- **Listo / Entregado**: cuando llegue el pedido. «Marcar la lista como listo» lo hace con todas las que estés viendo.
- **Resumen fabricante**: unidades por talla, sin contar las anuladas, con descarga en CSV.
- Solo tú (y quien añadas en Ajustes → Administradores) puedes crear reservas a partir de ahora. Las familias solo pueden ver lo suyo, subir el justificante y cambiar la talla dentro del plazo.

## Emails automáticos a las familias (opcional, 5 minutos)
Cuando en el panel se valida un pago o se marca un pedido como **Listo** o **Entregado**, se puede mandar un email a la familia desde la cuenta de Google del club. Es un script aparte: no toca el de las reservas.
1. Con la cuenta del club, abre https://script.new. Llama al proyecto «Tienda CRC – Avisos», borra lo que haya y pega el contenido de **avisos-email.gs**. Guarda.
2. Arriba elige la función **probar** y pulsa **Ejecutar**. Acepta los permisos: *Configuración avanzada → Ir a … → Permitir*.
3. **Implementar → Nueva implementación → Aplicación web**, con *Ejecutar como: Yo* y *Acceso: Cualquier usuario*. Pulsa *Implementar* y copia la URL que termina en `/exec`.
4. En el panel → **Ajustes** → pega la URL en «Servicio de avisos por email» → Guardar.
5. En la pestaña Pedidos aparece la casilla «Avisar por email a la familia». Si la desmarcas, se cambia el estado sin mandar email. En cada pedido verás «✉ avisado: …».

Solo un administrador con sesión abierta puede hacer que se envíe un email, y siempre va al email del pedido. Gmail permite unos 100 emails al día con una cuenta normal y 1.500 con Google Workspace.

## Dar de alta a los administrativos
Panel → **Ajustes → Administradores** → escribe su email → *Añadir*. Entran en `/admin` con ese email y reciben el enlace de acceso. Tienen los mismos permisos que tú: validar pagos, marcar listo o entregado, crear, editar y anular reservas e importar.

## Pago con tarjeta (TPV virtual de CaixaBank / Comercia)
Integración por **redirección**: en Mi pedido la familia pulsa «Pagar ahora con tarjeta», paga en la página del banco y vuelve. El pedido queda **validado solo** cuando Redsys avisa a Firebase y la firma, el importe y el número de comercio cuadran. La transferencia y el justificante siguen disponibles.

Cómo está montado:
- Dos Cloud Functions (`firebase/functions`): `iniciarPagoRedsys` firma la operación con el importe calculado en el servidor, y `notificacionRedsys` recibe el aviso del banco.
- URL de notificación: `https://europe-west1-tienda-crc.cloudfunctions.net/notificacionRedsys`.
- Número de comercio en `functions/.env.tienda-crc` (`REDSYS_FUC=...`), que no se sube al repositorio. Terminal y entorno (`test` o `real`) en `functions/.env`.
- La clave secreta va en Secret Manager, nunca en el repositorio: `firebase functions:secrets:set REDSYS_CLAVE`.
- En el panel → **Ajustes** → «Permitir pagar con tarjeta». Mientras esté en pruebas, los pagos salen como «(PRUEBA)» en el panel.
- Para que la familia reciba también el email de «pago recibido», genera la clave en Ajustes y cópiala en `CLAVE_FUNCIONES` del script de avisos.
- Para comprobar la firma contra Redsys: `scripts/probar-firma-en-redsys.mjs`.

### Paso a entorno real
1. Haz una compra de prueba con la tarjeta de prueba aceptada que te mandó Comercia y otra con la tarjeta denegada.
2. Responde al email de Comercia (tu número de caso) con algo así:
   > Hola. Hemos terminado las pruebas en el entorno de test con nuestro número de comercio, terminal 1. Tipo de integración: Hosted / Redirección. Plataforma: desarrollo propio. Web: https://tienda.crcpozuelorugby.com. Solicitamos el paso a entorno real. Gracias.
3. Cuando te manden la **clave real**: `firebase functions:secrets:set REDSYS_CLAVE` (pegas la clave real). En `functions/.env` cambia `REDSYS_ENTORNO=real` y, si te dan otro número de comercio o terminal, cámbialos en `.env.tienda-crc` y `.env`. Después: `firebase deploy --only functions`.
4. Haz un pago real pequeño y comprueba que el pedido sale validado.

### Bizum
Comercia ya ha activado Bizum en el terminal (tarda 24/48 h en estar operativo). Como es un terminal Cyberpac, Mi pedido muestra un botón **«Pagar con Bizum»** aparte, que manda directamente a Bizum en la misma pasarela. Se activa en el panel → **Ajustes** → «Permitir pagar con Bizum». Para probar en test: teléfono 700 000 000 e importe máximo 10 € (crea una reserva de prueba de 1 anorak y edita el precio o usa un pedido pequeño).

## Acceso con código de 6 cifras
Para entrar en Mi pedido o en el panel, la web envía un **código de 6 cifras** al email y la persona lo escribe en la página. Sustituye al enlace, que los filtros de Outlook y Hotmail gastaban al revisarlo. El código caduca a los 15 minutos, admite 5 intentos y solo se envía a emails con alguna reserva o de un administrador.

El email con el código lo envía el **script de avisos**, con la clave de Ajustes. Si el script no está instalado o falla, la web vuelve a mandar el enlace como antes.

Si ya tenías el script instalado, para actualizarlo: pega el nuevo `avisos-email.gs` (conservando tu `CLAVE_FUNCIONES`) → Guardar → **Implementar → Gestionar implementaciones → ✏️ Editar → Versión: Nueva versión → Implementar**. Así la URL `/exec` no cambia.
