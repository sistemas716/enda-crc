// Tienda CRC · Pago online con el TPV virtual (Redsys / Comercia) por redirección.
//
// iniciarPagoRedsys   (llamada desde Mi pedido, con sesión): comprueba que el pedido es de quien llama,
//                     calcula el importe en el servidor, firma la operación y devuelve el formulario.
// notificacionRedsys  (la llama Redsys, URL de notificación): comprueba la firma y el importe y
//                     marca el pedido como pagado. Es lo único que da un pago por bueno.
import crypto from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { onCall, onRequest, HttpsError } from 'firebase-functions/v2/https';
import { defineSecret, defineString } from 'firebase-functions/params';
import { logger, setGlobalOptions } from 'firebase-functions/v2';
import { crearPeticion, leerNotificacion, autorizado, numeroOperacion } from './redsys.js';

initializeApp();
const db = getFirestore();
setGlobalOptions({ region: 'europe-west1', maxInstances: 5 });

const REDSYS_CLAVE = defineSecret('REDSYS_CLAVE');
const REDSYS_FUC = defineString('REDSYS_FUC');
const REDSYS_TERMINAL = defineString('REDSYS_TERMINAL', { default: '1' });
const REDSYS_ENTORNO = defineString('REDSYS_ENTORNO', { default: 'test' });

// Webs desde las que se puede pagar (a ellas vuelve el cliente tras pagar).
const ORIGENES = [
  'https://tienda-crc.web.app', 'https://tienda-crc.firebaseapp.com', 'https://tienda.crcpozuelorugby.com',
  'http://127.0.0.1:5000', 'http://localhost:5000'
];

const urlNotificacion = () => process.env.URL_NOTIFICACION_REDSYS ||
  `https://europe-west1-${process.env.GCLOUD_PROJECT}.cloudfunctions.net/notificacionRedsys`;

export const iniciarPagoRedsys = onCall({ secrets: [REDSYS_CLAVE] }, async req => {
  const tok = req.auth && req.auth.token;
  if (!tok || !tok.email || tok.email_verified !== true) throw new HttpsError('unauthenticated', 'Entra con tu email para pagar.');
  const email = String(tok.email).toLowerCase();
  const id = String(req.data && req.data.pedido || '');
  if (!/^CRC-\d{1,6}$/.test(id)) throw new HttpsError('invalid-argument', 'Pedido no válido.');
  const origen = ORIGENES.includes(req.data && req.data.origen) ? req.data.origen : ORIGENES[0];
  const metodo = req.data && req.data.metodo === 'bizum' ? 'bizum' : 'tarjeta';

  const cfg = (await db.doc('config/tienda').get()).data() || {};
  if (metodo === 'tarjeta' && !cfg.pagoTarjeta) throw new HttpsError('failed-precondition', 'El pago con tarjeta no está activado.');
  if (metodo === 'bizum' && !cfg.pagoBizum) throw new HttpsError('failed-precondition', 'El pago con Bizum no está activado.');

  const ref = db.doc('pedidos/' + id);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpsError('not-found', 'No encontramos el pedido.');
  const p = snap.data();
  const esAdmin = (await db.doc('admins/' + email).get()).exists;
  if (p.email !== email && !esAdmin) throw new HttpsError('permission-denied', 'Este pedido no es tuyo.');
  if (p.estado === 'anulada') throw new HttpsError('failed-precondition', 'El pedido está anulado.');
  if (p.pago === 'validado') throw new HttpsError('failed-precondition', 'Este pedido ya está pagado.');

  const total = (p.lineas || []).reduce((s, l) => s + (Number(l.importe) || 0), 0);
  const centimos = Math.round(total * 100);
  if (!(centimos > 0)) throw new HttpsError('failed-precondition', 'El pedido no tiene importe.');

  const operacion = numeroOperacion(id);
  await db.doc('pagosRedsys/' + operacion).set({
    pedido: id, importe: centimos, email: p.email, estado: 'iniciado', entorno: REDSYS_ENTORNO.value(),
    iniciadoPor: email, origen, metodo, creado: FieldValue.serverTimestamp()
  });

  const vuelta = estado => `${origen}/mi-pedido?pago=${estado}&pedido=${encodeURIComponent(id)}`;
  const peticion = crearPeticion({
    clave: REDSYS_CLAVE.value(),
    entorno: REDSYS_ENTORNO.value(),
    parametros: {
      DS_MERCHANT_AMOUNT: String(centimos),
      DS_MERCHANT_ORDER: operacion,
      DS_MERCHANT_MERCHANTCODE: REDSYS_FUC.value(),
      DS_MERCHANT_CURRENCY: '978',
      DS_MERCHANT_TRANSACTIONTYPE: '0',
      DS_MERCHANT_TERMINAL: REDSYS_TERMINAL.value(),
      DS_MERCHANT_MERCHANTURL: urlNotificacion(),
      DS_MERCHANT_URLOK: vuelta('ok'),
      DS_MERCHANT_URLKO: vuelta('ko'),
      DS_MERCHANT_PRODUCTDESCRIPTION: ('Pedido ' + id + ' Tienda CRC').slice(0, 125),
      DS_MERCHANT_TITULAR: String(p.nombre || '').slice(0, 60),
      DS_MERCHANT_MERCHANTNAME: 'CRC Pozuelo Rugby',
      DS_MERCHANT_CONSUMERLANGUAGE: '001',
      // Bizum: el TPV Cyberpac necesita un botón aparte que mande directamente a Bizum.
      ...(metodo === 'bizum' ? { DS_MERCHANT_PAYMETHODS: 'z' } : {})
    }
  });
  logger.info('Pago iniciado', { pedido: id, operacion, centimos, metodo });
  return peticion;
});

export const notificacionRedsys = onRequest({ secrets: [REDSYS_CLAVE], cors: false }, async (req, res) => {
  if (req.method !== 'POST') { res.status(405).send('Solo POST'); return; }
  let p;
  try {
    p = leerNotificacion({ clave: REDSYS_CLAVE.value(), ...req.body });
  } catch (e) {
    logger.warn('Notificación Redsys rechazada', { error: e.message });
    res.status(400).send('KO');
    return;
  }
  const operacion = String(p.Ds_Order);
  const ok = autorizado(p);
  try {
    let avisar = null;
    await db.runTransaction(async tx => {
      const pagoRef = db.doc('pagosRedsys/' + operacion);
      const pago = await tx.get(pagoRef);
      if (!pago.exists) throw new Error('Operación desconocida ' + operacion);
      const datos = pago.data();
      const pedRef = db.doc('pedidos/' + datos.pedido);
      const ped = await tx.get(pedRef);
      const importeOk = parseInt(p.Ds_Amount, 10) === datos.importe && String(p.Ds_MerchantCode) === REDSYS_FUC.value();
      const resumen = {
        estado: ok && importeOk ? 'pagado' : ok ? 'importe-no-coincide' : 'denegado',
        respuesta: String(p.Ds_Response ?? ''), autorizacion: String(p.Ds_AuthorisationCode || '').trim(),
        tarjeta: p.Ds_Card_Brand ? String(p.Ds_Card_Brand) : null, metodo: p.Ds_ProcessedPayMethod ? String(p.Ds_ProcessedPayMethod) : null,
        notificado: FieldValue.serverTimestamp()
      };
      tx.set(pagoRef, resumen, { merge: true });
      if (resumen.estado === 'pagado' && ped.exists && ped.data().pago !== 'validado') {
        tx.update(pedRef, {
          pago: 'validado', pagadoCon: datos.metodo || 'tarjeta', validadoPor: 'TPV virtual', validadoEn: FieldValue.serverTimestamp(),
          redsys: { operacion, autorizacion: resumen.autorizacion, importe: datos.importe / 100, entorno: datos.entorno || null },
          actualizado: FieldValue.serverTimestamp()
        });
        avisar = { id: datos.pedido, ...ped.data(), web: datos.origen, metodo: datos.metodo || 'tarjeta' };
      }
      if (resumen.estado === 'importe-no-coincide') logger.error('Importe distinto al esperado', { operacion, recibido: p.Ds_Amount, esperado: datos.importe });
    });
    if (avisar) await enviarAvisoPago(avisar);
    res.status(200).send('OK');
  } catch (e) {
    logger.error('Error procesando la notificación', { operacion, error: e.message });
    res.status(500).send('KO');
  }
});

/** Si el servicio de avisos por email está configurado, avisa a la familia de que el pago está validado. */
async function enviarAvisoPago(p) {
  try {
    const [pub, priv] = await Promise.all([db.doc('config/tienda').get(), db.doc('config/privado').get()]);
    const url = pub.exists && pub.data().urlAvisos, clave = priv.exists && priv.data().claveAvisos;
    if (!url || !clave) return;
    const r = await fetch(url, {
      method: 'POST', redirect: 'follow',
      body: JSON.stringify({ tipo: 'validado', clave, metodo: p.metodo, web: p.web || 'https://tienda-crc.web.app',
        datos: { numero: p.id, email: p.email, nombre: p.nombre, jugador: p.jugador, lineas: p.lineas, total: p.total, pago: 'validado', estado: p.estado } })
    });
    const res = await r.json().catch(() => ({}));
    if (res.ok) await db.doc('pedidos/' + p.id).update({ 'avisos.validado': FieldValue.serverTimestamp() });
    else logger.warn('Aviso por email no enviado', { pedido: p.id, error: res.error });
  } catch (e) { logger.warn('Aviso por email no enviado', { pedido: p.id, error: e.message }); }
}

// ---------- Acceso con código de 6 cifras ----------
// Los filtros de Outlook/Hotmail abren los enlaces de los emails para revisarlos y gastan el enlace de un
// solo uso. Con un código que la persona escribe en la página no pasa. El código se envía por el script
// de avisos (Apps Script) con la clave compartida. Si no está configurado, la web vuelve al enlace.
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const emailValido = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 120;
const MIN = 60 * 1000;

export const pedirCodigo = onCall(async req => {
  const email = String(req.data && req.data.email || '').trim().toLowerCase();
  if (!emailValido(email)) throw new HttpsError('invalid-argument', 'Revisa el email.');
  const [pub, priv] = await Promise.all([db.doc('config/tienda').get(), db.doc('config/privado').get()]);
  const url = pub.exists && pub.data().urlAvisos, clave = priv.exists && priv.data().claveAvisos;
  if (!url || !clave) return { ok: false, motivo: 'sin-correo' };

  // En la tienda solo se envía a emails con alguna reserva o de un administrador. Si no hay ninguna, se dice
  // claramente: muchas familias escriben un email distinto del que usaron al reservar.
  // En Propuestas puede entrar cualquier miembro del club, tenga o no pedido.
  const zona = req.data && req.data.zona === 'propuestas' ? 'propuestas' : 'tienda';
  const conocido = zona === 'propuestas' || (await db.doc('admins/' + email).get()).exists ||
    !(await db.collection('pedidos').where('email', '==', email).limit(1).get()).empty;
  if (!conocido) { logger.info('Código pedido para un email sin reservas', { dominio: email.split('@')[1] }); return { ok: false, motivo: 'sin-reserva' }; }

  const ref = db.doc('codigosAcceso/' + sha(email));
  const ahora = Date.now();
  const codigo = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  await db.runTransaction(async tx => {
    const d = (await tx.get(ref)).data() || {};
    const envios = (d.envios || []).filter(t => t > ahora - 60 * MIN);
    if (envios.length && ahora - envios[envios.length - 1] < 30 * 1000) throw new HttpsError('resource-exhausted', 'Espera medio minuto antes de pedir otro código.');
    if (envios.length >= 6) throw new HttpsError('resource-exhausted', 'Has pedido muchos códigos. Espera un rato e inténtalo de nuevo.');
    tx.set(ref, { hash: sha(codigo + '|' + email), expira: ahora + 15 * MIN, intentos: 0, envios: [...envios, ahora] });
  });
  try {
    const r = await fetch(url, { method: 'POST', redirect: 'follow', body: JSON.stringify({ tipo: 'codigo', clave, datos: { email, codigo, zona } }) });
    const res = await r.json().catch(() => ({}));
    if (!res.ok) { logger.warn('No se ha enviado el código', { error: res.error }); return { ok: false, motivo: 'error-envio' }; }
  } catch (e) { logger.warn('No se ha enviado el código', { error: e.message }); return { ok: false, motivo: 'error-envio' }; }
  return { ok: true };
});

export const verificarCodigo = onCall(async req => {
  const email = String(req.data && req.data.email || '').trim().toLowerCase();
  const codigo = String(req.data && req.data.codigo || '').replace(/\D/g, '');
  if (!emailValido(email) || codigo.length !== 6) throw new HttpsError('invalid-argument', 'Escribe el código de 6 cifras.');
  const origen = ORIGENES.includes(req.data && req.data.origen) ? req.data.origen : ORIGENES[0];
  const ruta = /^\/(mi-pedido|admin|propuestas)$/.test(String(req.data && req.data.ruta)) ? req.data.ruta : '/mi-pedido';
  const ref = db.doc('codigosAcceso/' + sha(email));
  const resultado = await db.runTransaction(async tx => {
    const s = await tx.get(ref);
    if (!s.exists) return 'caducado';
    const d = s.data();
    if (Date.now() > d.expira) { tx.delete(ref); return 'caducado'; }
    if ((d.intentos || 0) >= 5) return 'intentos';
    if (sha(codigo + '|' + email) !== d.hash) { tx.update(ref, { intentos: (d.intentos || 0) + 1 }); return 'mal'; }
    tx.delete(ref);
    return 'ok';
  });
  if (resultado === 'caducado') throw new HttpsError('failed-precondition', 'El código ha caducado. Pide uno nuevo.');
  if (resultado === 'intentos') throw new HttpsError('resource-exhausted', 'Demasiados intentos. Pide un código nuevo.');
  if (resultado === 'mal') throw new HttpsError('permission-denied', 'El código no es correcto. Revísalo.');
  // Enlace de acceso de un solo uso, entregado directamente a este navegador (no pasa por el email).
  const enlace = await getAuth().generateSignInWithEmailLink(email, { url: origen + ruta, handleCodeInApp: true });
  return { enlace };
});
