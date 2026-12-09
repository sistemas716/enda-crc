// Comprueba contra el entorno de PRUEBAS de Redsys que la firma es correcta.
// Uso (PowerShell):  $env:REDSYS_CLAVE="clave-de-test"; $env:REDSYS_FUC="numero-de-comercio"; node scripts/probar-firma-en-redsys.mjs
// Si Redsys responde con la pantalla de pago, la firma está bien. SIS0042 = firma incorrecta.
import { crearPeticion, numeroOperacion } from '../redsys.js';
const clave = process.env.REDSYS_CLAVE;
if (!clave || !process.env.REDSYS_FUC) { console.error('Faltan REDSYS_CLAVE y REDSYS_FUC'); process.exit(1); }
const r = crearPeticion({ clave, entorno: 'test', parametros: {
  DS_MERCHANT_AMOUNT: '100', DS_MERCHANT_ORDER: numeroOperacion('CRC-9999'), DS_MERCHANT_MERCHANTCODE: process.env.REDSYS_FUC,
  DS_MERCHANT_CURRENCY: '978', DS_MERCHANT_TRANSACTIONTYPE: '0', DS_MERCHANT_TERMINAL: '1',
  DS_MERCHANT_MERCHANTURL: 'https://example.com/notificacion', DS_MERCHANT_URLOK: 'https://example.com/ok', DS_MERCHANT_URLKO: 'https://example.com/ko'
} });
const res = await fetch(r.url, { method: 'POST', body: new URLSearchParams({ Ds_SignatureVersion: r.Ds_SignatureVersion, Ds_MerchantParameters: r.Ds_MerchantParameters, Ds_Signature: r.Ds_Signature }) });
const html = await res.text();
const err = (html.match(/SIS\d{4}/) || [])[0];
console.log('HTTP', res.status, err ? 'ERROR ' + err : 'sin código de error SIS');
console.log(err === 'SIS0042' ? 'FIRMA INCORRECTA' : err ? 'Redsys devolvió ' + err + ' (revisar)' : 'FIRMA CORRECTA: Redsys muestra la pantalla de pago');
