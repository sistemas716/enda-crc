// Tienda CRC: conexión con Firebase y utilidades comunes de la zona privada.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {
  getAuth, connectAuthEmulator, sendSignInLinkToEmail, isSignInWithEmailLink,
  signInWithEmailLink, onAuthStateChanged, signOut
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { getFirestore, connectFirestoreEmulator, doc, getDoc } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { getStorage, connectStorageEmulator } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-storage.js';
import { getFunctions, connectFunctionsEmulator, httpsCallable } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-functions.js';

const conf = window.FIREBASE_CONFIG || {};
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
// Abierta en tu ordenador (localhost), la web usa siempre los emuladores de Firebase (pruebas).
export const EMULADOR = local;

const app = initializeApp(EMULADOR
  ? { apiKey: 'demo', authDomain: location.host, projectId: 'demo-crc', storageBucket: 'demo-crc.appspot.com', appId: 'demo' }
  : conf);
export const auth = getAuth(app);
auth.languageCode = 'es';
export const db = getFirestore(app);
export const storage = getStorage(app);
export const functions = getFunctions(app, 'europe-west1');
export const llamar = nombre => httpsCallable(functions, nombre);
if (EMULADOR) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectStorageEmulator(storage, '127.0.0.1', 9199);
  connectFunctionsEmulator(functions, '127.0.0.1', 5001);
}

// ---------- Producto (debe coincidir con index.html y con firestore.rules) ----------
export const PRODUCTO = { id: 'chaqueton', nombre: 'Anorak Sugon CRC', precio: 50 };
export const TALLAS = ['4', '6', '8', '10', '12', '14', 'S', 'M', 'L', 'XL', 'XXL', '3XL'];
export const CATEGORIAS = ['Escuela', 'Sub-14', 'Sub-16', 'Sub-18', 'Sénior masculino', 'Sénior femenino', 'Veteranos', 'Familia / Socio', 'Otro'];
export const ENTREGA = '18 y 19 de diciembre en las oficinas del club';

// ---------- Utilidades ----------
export const $ = (s, r = document) => r.querySelector(s);
export const el = (tag, props = {}, kids = []) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'dataset') Object.assign(e.dataset, v);
    else if (k === 'style' && typeof v === 'string') e.style.cssText = v;
    else e[k] = v;
  }
  (Array.isArray(kids) ? kids : [kids]).forEach(k => k != null && k !== false && e.append(k));
  return e;
};
export const euro = n => (Number(n) || 0).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });
export const aFecha = v => v ? (v.toDate ? v.toDate() : new Date(v)) : null;
export const fechaTxt = (v, conHora = true) => {
  const d = aFecha(v); if (!d || isNaN(d)) return '';
  return d.toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short', year: 'numeric', ...(conHora ? { hour: '2-digit', minute: '2-digit' } : {}) });
};
export const totalDe = lineas => (lineas || []).reduce((s, l) => s + (Number(l.importe) || 0), 0);
export const unidadesDe = lineas => (lineas || []).reduce((s, l) => s + (Number(l.cantidad) || 0), 0);
export const numeroPedido = n => 'CRC-' + String(n).padStart(4, '0');

export const ESTADO_PAGO = {
  pendiente: 'Pendiente de pago',
  recibido: 'Justificante recibido',
  validado: 'Pago validado'
};
export const chipPago = p => el('span', { className: 'chip ' + (p || 'pendiente'), textContent: ESTADO_PAGO[p] || ESTADO_PAGO.pendiente });

/** Sustituye {pedido}, {importe} y {nombre} en las instrucciones de pago. */
export const rellenar = (txt, p) => String(txt || '')
  .replaceAll('{pedido}', p.numero || p.id || '')
  .replaceAll('{importe}', euro(p.total))
  .replaceAll('{nombre}', p.jugador || p.nombre || '');

export async function leerConfig() {
  try {
    const s = await getDoc(doc(db, 'config', 'tienda'));
    return s.exists() ? s.data() : {};
  } catch (e) { console.warn(e); return {}; }
}

// ---------- Acceso por enlace mágico ----------
const CLAVE_EMAIL = 'crcEmailAcceso';

/**
 * Pinta el formulario de acceso en `caja` y gestiona el enlace mágico.
 * Llama a onUsuario(user) cuando hay sesión, y a onSinSesion() cuando no.
 */
export function iniciarAcceso({ caja, onUsuario, onSinSesion, titulo, texto }) {
  let completando = false;

  async function completarEnlace(email) {
    completando = true;
    caja.textContent = '';
    caja.append(el('p', { className: 'muted', textContent: 'Entrando…' }));
    try {
      await signInWithEmailLink(auth, email.trim().toLowerCase(), location.href);
      localStorage.removeItem(CLAVE_EMAIL);
      history.replaceState(null, '', location.pathname);
    } catch (e) {
      console.error(e);
      completando = false;
      pintarFormulario(errorAuth(e, true));
    }
  }

  function pedirEmailParaEnlace() {
    caja.textContent = '';
    const inp = el('input', { type: 'email', id: 'emailConfirma', autocomplete: 'email', required: true });
    const err = el('p', { className: 'err', role: 'alert' });
    const f = el('form', { noValidate: true }, [
      el('h2', { textContent: 'Confirma tu email' }),
      el('p', { className: 'muted', textContent: 'Has abierto el enlace en otro navegador o dispositivo. Escribe el mismo email al que te lo enviamos.' }),
      el('div', { className: 'field' }, [el('label', { htmlFor: 'emailConfirma', textContent: 'Email' }), inp]),
      el('button', { type: 'submit', className: 'btn btn-gold btn-full', textContent: 'Entrar' }),
      err
    ]);
    f.onsubmit = e => { e.preventDefault(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inp.value.trim())) return err.textContent = 'Revisa el email.'; completarEnlace(inp.value); };
    caja.append(f); inp.focus();
  }

  function pintarFormulario(msgError = '') {
    caja.textContent = '';
    const inp = el('input', { type: 'email', id: 'emailAcceso', autocomplete: 'email', required: true, value: localStorage.getItem(CLAVE_EMAIL) || '' });
    const err = el('p', { className: 'err', role: 'alert', textContent: msgError });
    const btn = el('button', { type: 'submit', className: 'btn btn-gold btn-full', textContent: 'Enviarme el enlace' });
    const f = el('form', { noValidate: true }, [
      el('h2', { textContent: titulo }),
      el('p', { className: 'muted', textContent: texto }),
      el('div', { className: 'field' }, [el('label', { htmlFor: 'emailAcceso', textContent: 'Email' }), inp]),
      btn, err
    ]);
    f.onsubmit = async e => {
      e.preventDefault();
      const email = inp.value.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return err.textContent = 'Revisa el email.';
      btn.disabled = true; btn.textContent = 'Enviando…'; err.textContent = '';
      try {
        await sendSignInLinkToEmail(auth, email, { url: location.origin + location.pathname, handleCodeInApp: true });
        localStorage.setItem(CLAVE_EMAIL, email);
        caja.textContent = '';
        caja.append(el('div', { className: 'done' }, [
          el('div', { className: 'tick', textContent: '✉' }),
          el('h2', { textContent: 'Revisa tu correo' }),
          el('p', {}, ['Te hemos enviado un enlace a ', el('b', { textContent: email }), '. Ábrelo desde este mismo dispositivo para entrar.']),
          el('p', { className: 'muted small', textContent: 'Si no llega en unos minutos, mira en la carpeta de spam o promociones. El enlace caduca en unas horas.' }),
          Object.assign(el('button', { type: 'button', className: 'link', textContent: 'Usar otro email' }), { onclick: () => pintarFormulario() })
        ]));
      } catch (e2) {
        console.error(e2);
        btn.disabled = false; btn.textContent = 'Enviarme el enlace';
        err.textContent = errorAuth(e2);
      }
    };
    caja.append(f);
  }

  if (isSignInWithEmailLink(auth, location.href)) {
    const guardado = localStorage.getItem(CLAVE_EMAIL);
    if (guardado) completarEnlace(guardado); else pedirEmailParaEnlace();
  }

  onAuthStateChanged(auth, user => {
    if (user) { onUsuario(user); return; }
    if (completando || isSignInWithEmailLink(auth, location.href)) return;
    if (onSinSesion) onSinSesion();
    pintarFormulario();
  });
}

function errorAuth(e, alEntrar) {
  const c = e && e.code || '';
  if (c.includes('invalid-action-code') || c.includes('expired')) return 'El enlace ha caducado o ya se usó. Pide uno nuevo.';
  if (c.includes('invalid-email')) return alEntrar ? 'Ese email no coincide con el del enlace. Pide uno nuevo.' : 'Revisa el email.';
  if (c.includes('quota') || c.includes('too-many')) return 'Se han pedido demasiados enlaces. Espera unos minutos e inténtalo de nuevo.';
  if (c.includes('network')) return 'Sin conexión. Revísala e inténtalo de nuevo.';
  if (c.includes('unauthorized-continue-uri') || c.includes('unauthorized-domain')) return 'Este dominio todavía no está autorizado en Firebase.';
  return 'No se ha podido completar. Inténtalo de nuevo en unos minutos.';
}

export function salir() { return signOut(auth).then(() => location.replace(location.pathname)); }

export function pintarSesion(user) {
  const s = $('#sesion'); if (!s) return;
  s.textContent = '';
  s.append(el('div', { textContent: user.email }), Object.assign(el('button', { type: 'button', className: 'link', textContent: 'Salir' }), { onclick: salir }));
}
