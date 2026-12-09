import test from 'node:test';
import assert from 'node:assert/strict';
import { crearPeticion, leerNotificacion, autorizado, numeroOperacion, firmar } from '../redsys.js';

import crypto from 'node:crypto';
// Clave aleatoria de 24 bytes, solo para las pruebas.
const CLAVE = crypto.randomBytes(24).toString('base64');

test('numeroOperacion: 12 caracteres, 4 primeros numéricos', () => {
  const n = numeroOperacion('CRC-0042');
  assert.match(n, /^0042[a-z0-9]{8}$/);
  assert.notEqual(numeroOperacion('CRC-0042'), n);
});

test('crearPeticion firma y codifica los parámetros', () => {
  const r = crearPeticion({ clave: CLAVE, entorno: 'test', parametros: { DS_MERCHANT_AMOUNT: '5000', DS_MERCHANT_ORDER: '0001abc12345' } });
  assert.equal(r.url, 'https://sis-t.redsys.es:25443/sis/realizarPago');
  assert.equal(JSON.parse(Buffer.from(r.Ds_MerchantParameters, 'base64')).DS_MERCHANT_AMOUNT, '5000');
  assert.equal(r.Ds_Signature, firmar(CLAVE, '0001abc12345', r.Ds_MerchantParameters));
  assert.equal(Buffer.from(r.Ds_Signature, 'base64').length, 32);
});

const notif = (params, firmaDe = params.Ds_Order) => {
  const mp = Buffer.from(JSON.stringify(params)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_');
  const sig = firmar(CLAVE, firmaDe, mp).replace(/\+/g, '-').replace(/\//g, '_');
  return { Ds_SignatureVersion: 'HMAC_SHA256_V1', Ds_MerchantParameters: mp, Ds_Signature: sig };
};

test('leerNotificacion acepta una firma correcta (base64 URL-safe)', () => {
  const p = leerNotificacion({ clave: CLAVE, ...notif({ Ds_Order: '0001abc12345', Ds_Amount: '5000', Ds_Response: '0000' }) });
  assert.equal(p.Ds_Amount, '5000');
  assert.ok(autorizado(p));
});

test('leerNotificacion rechaza parámetros manipulados', () => {
  const n = notif({ Ds_Order: '0001abc12345', Ds_Amount: '5000', Ds_Response: '0000' });
  const otro = Buffer.from(JSON.stringify({ Ds_Order: '0001abc12345', Ds_Amount: '1', Ds_Response: '0000' })).toString('base64');
  assert.throws(() => leerNotificacion({ clave: CLAVE, ...n, Ds_MerchantParameters: otro }), /Firma no válida/);
  assert.throws(() => leerNotificacion({ clave: CLAVE, ...notif({ Ds_Order: '0001abc12345' }, '9999zzzzzzzz') }), /Firma no válida/);
  assert.throws(() => leerNotificacion({ clave: 'Zm9vYmFyYmF6Zm9vYmFyYmF6Zm9vYmFy', ...n }), /Firma no válida/);
});

test('autorizado: 0000-0099 sí; resto no', () => {
  assert.ok(autorizado({ Ds_Response: '0099' }));
  assert.ok(!autorizado({ Ds_Response: '0190' }));
  assert.ok(!autorizado({ Ds_Response: '9915' }));
  assert.ok(!autorizado({}));
});
