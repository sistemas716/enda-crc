# Propuestas para el club: lo que tienes que hacer tú

Página nueva: **https://tienda.crcpozuelorugby.com/propuestas**

Socios y familias entran con su email (código de 6 cifras, igual que en Mi pedido, pero **no hace falta tener pedido**), escriben su nombre una vez y pueden:
- Enviar propuestas: título, tema, explicación y coste aproximado (opcional).
- Ver las de los demás y **apoyarlas** (un apoyo por persona y propuesta; se puede quitar).
- Editar o retirar las suyas.

En el **Panel del club → Propuestas** los administradores:
- Abren o cierran el envío de propuestas y los apoyos (por separado: puedes recoger ideas primero y votar después).
- Cambian el texto de presentación, el plazo, los **objetivos de la rifa** (de serie: 1º Videomarcador, 2º Carpa, 3º Material de gimnasio) y la **foto de cabecera** (de serie, el cartel de la rifa del Clásico; se cambia desde ahí mismo).
- Ven quién propone qué, con su email, ordenado por apoyos.
- Marcan cada propuesta como *En estudio*, *Aprobada* o *Descartada* y escriben una respuesta que ve todo el mundo.
- **Ocultan** las propuestas inadecuadas (solo las sigue viendo su autor) o las borran.
- Descargan todo en CSV.

## Publicarlo (desde tu PC, unos 5 minutos)
En `C:\proyectos\enda-crc`:
1. `git fetch` y `git checkout` de la rama del PR (o fusiona el PR en GitHub y haz `git pull` en `main`).
2. En la carpeta `firebase`: `firebase deploy --only firestore:rules,storage,hosting,functions:pedirCodigo,functions:verificarCodigo`
   (si dice que la sesión ha caducado: `firebase login --reauth`).

## Abrirlo
1. Entra en `/admin` → pestaña **Propuestas** → marca «Se admiten propuestas nuevas» y «Se pueden apoyar propuestas» → Guardar. Hasta que no lo hagas, la página se ve pero no deja proponer ni apoyar.
2. Comparte el enlace con el club. Texto de ejemplo:
   > Con lo que recaudemos en la rifa del club queremos hacer mejoras decididas entre todos. Entra en tienda.crcpozuelorugby.com/propuestas con tu email, propón tus ideas y apoya las que más te gusten.

## Opcional: el email del código
El email del código dice «entrar en la tienda». Si quieres que, al entrar en propuestas, diga «la página de propuestas del club», abre el script **Tienda CRC – Avisos**, pega el nuevo `avisos-email.gs` y haz **Implementar → Gestionar implementaciones → editar (lápiz) → Versión: Nueva versión → Implementar** (la misma implementación, para que la URL no cambie).

## A tener en cuenta
- Gmail permite unos 100 emails al día con una cuenta normal (1.500 con Google Workspace). Si se apunta mucha gente el mismo día y se llega al límite, la web manda un enlace de acceso de Firebase en su lugar.
- Cualquiera con un email puede entrar. Si alguien abusa, oculta o borra su propuesta desde el panel.
