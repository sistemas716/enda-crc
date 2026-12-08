// Firma y verificación de Redsys (HMAC_SHA256_V1), sin dependencias.
import crypto from 'node:crypto';

export const URL_PAGO = {
  test: 'https://sis-t.redsys.es:25443/sis/realizarPago',
  real: 'https://sis.redsys.es/sis/realizarPago'
};

const b64 = s => Buffer.from(s).toString('base64');
const desdeB64 = s => Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
const normaliza = s => String(s || '').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Clave específica del pedido: 3DES-CBC (IV a ceros) del número de pedido con la clave del comercio. */
function claveDelPedido(claveComercio, pedido) {
  const key = Buffer.from(claveComercio, 'base64');
  const datos = Buffer.from(String(pedido), 'utf8');
  const relleno = Buffer.concat([datos, Buffer.alloc((8 - (datos.length % 8)) % 8, 0)]);
  const c = crypto.createCipheriv('des-ede3-cbc', key, Buffer.alloc(8, 0));
  c.setAutoPadding(false);
  return Buffer.concat([c.update(relleno), c.final()]);
}

export function firmar(claveComercio, pedido, parametrosB64) {
  return crypto.createHmac('sha256', claveDelPedido(claveComercio, pedido)).update(parametrosB64).digest('base64');
}

/** Prepara el formulario que el navegador envía a Redsys. */
export function crearPeticion({ clave, entorno, parametros }) {
  const parametrosB64 = b64(JSON.stringify(parametros));
  return {
    url: URL_PAGO[entorno === 'real' ? 'real' : 'test'],
    Ds_SignatureVersion: 'HMAC_SHA256_V1',
    Ds_MerchantParameters: parametrosB64,
    Ds_Signature: firmar(clave, parametros.DS_MERCHANT_ORDER, parametrosB64)
  };
}

/** Comprueba la notificación de Redsys y devuelve sus parámetros, o lanza un error si la firma no cuadra. */
export function leerNotificacion({ clave, Ds_MerchantParameters, Ds_Signature }) {
  if (!Ds_MerchantParameters || !Ds_Signature) throw new Error('Notificación incompleta');
  const p = JSON.parse(desdeB64(Ds_MerchantParameters).toString('utf8'));
  const pedido = p.Ds_Order || p.DS_ORDER;
  if (!pedido) throw new Error('Notificación sin Ds_Order');
  const esperada = firmar(clave, pedido, Ds_MerchantParameters);
  const a = Buffer.from(normaliza(esperada)), b = Buffer.from(normaliza(Ds_Signature));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new Error('Firma no válida');
  return p;
}

/** Ds_Response entre 0000 y 0099 = pago autorizado. */
export const autorizado = p => {
  const r = parseInt(p.Ds_Response ?? p.DS_RESPONSE, 10);
  return Number.isFinite(r) && r >= 0 && r <= 99;
};

/** Número de operación para Redsys: 4 cifras del pedido + 8 caracteres únicos (12 en total). */
export function numeroOperacion(numeroPedido) {
  const n = String(parseInt(String(numeroPedido).replace(/\D/g, ''), 10) || 0).padStart(4, '0').slice(-4);
  const unico = (Date.now().toString(36) + crypto.randomBytes(4).toString('hex')).replace(/[^a-z0-9]/gi, '').slice(-8);
  return n + unico;
}
