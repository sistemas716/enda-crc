/**
 * Tienda CRC Pozuelo Rugby · Avisos por email a las familias
 *
 * Lo llama el Panel del club (tienda-crc.web.app/admin) al validar un pago, marcar un pedido
 * como listo o entregado, o recordar un pago pendiente. Envía el email desde la cuenta de Google con la que instalas este script.
 *
 * Es un proyecto de Apps Script APARTE del de las reservas (no lo toca).
 * Seguridad: solo funciona con la sesión de un administrador de la tienda. El script lee el pedido
 * de Firestore con esa sesión y envía el email al email del pedido, nunca a otra dirección.
 *
 * Instalación:
 * 1) https://script.new con la cuenta del club → pega este archivo → Guardar.
 * 2) Ejecuta una vez la función "probar" y acepta los permisos.
 * 3) Implementar → Nueva implementación → Aplicación web · Ejecutar como: Yo · Acceso: Cualquier usuario.
 * 4) Copia la URL que termina en /exec y pégala en el panel → Ajustes → «Servicio de avisos por email».
 */

const CONFIG = {
  PROYECTO: 'tienda-crc',
  CLUB_NOMBRE: 'CRC Pozuelo Rugby',
  // Email al que responden las familias. Vacío = la cuenta que instala el script.
  RESPONDER_A: '',
  ENTREGA: '18 y 19 de diciembre en las oficinas del club',
  // Clave para los avisos de pago con tarjeta o Bizum que envía Firebase. Cópiala del panel → Ajustes.
  CLAVE_FUNCIONES: ''
};

function doGet() {
  return ContentService.createTextOutput('Tienda CRC: servicio de avisos activo.');
}

function doPost(e) {
  let res;
  try {
    const d = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    res = Object.assign({ ok: true }, enviarAviso(d));
  } catch (err) {
    res = { ok: false, error: String((err && err.message) || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
}

/** Ejecútala una vez desde el editor para conceder permisos (no envía nada). */
function probar() {
  MailApp.getRemainingDailyQuota();
  UrlFetchApp.fetch('https://firestore.googleapis.com/', { muteHttpExceptions: true });
  Logger.log('Permisos concedidos. Emails que puedes enviar hoy: ' + MailApp.getRemainingDailyQuota());
}

function enviarAviso(d) {
  if (d.clave !== undefined) return avisoDesdeFunciones(d);
  const tipo = String(d.tipo || '');
  const id = String(d.pedido || '');
  const token = String(d.token || '');
  if (['validado', 'listo', 'entregado', 'recordatorio'].indexOf(tipo) < 0) throw new Error('Tipo de aviso no válido.');
  if (!/^CRC-\d{1,6}$/.test(id)) throw new Error('Número de pedido no válido.');
  if (!token) throw new Error('Falta la sesión.');

  // Email de quien llama, sacado de su sesión. Firestore comprueba la firma al usarla abajo.
  let parte = token.split('.')[1] || '';
  while (parte.length % 4) parte += '=';
  const datos = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parte)).getDataAsString());
  const quien = String(datos.email || '').toLowerCase();
  if (!quien || datos.email_verified !== true) throw new Error('Sesión no válida.');

  const leer = ruta => {
    const r = UrlFetchApp.fetch('https://firestore.googleapis.com/v1/projects/' + CONFIG.PROYECTO + '/databases/(default)/documents/' + ruta,
      { headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true });
    return { code: r.getResponseCode(), body: r.getContentText() };
  };
  const adm = leer('admins/' + encodeURIComponent(quien));
  if (adm.code === 401) throw new Error('La sesión ha caducado. Recarga el panel.');
  if (adm.code !== 200) throw new Error('Solo los administradores pueden enviar avisos.');

  const ped = leer('pedidos/' + encodeURIComponent(id));
  if (ped.code !== 200) throw new Error('No encuentro el pedido ' + id + '.');
  const p = desdeFirestore(JSON.parse(ped.body).fields || {});
  const cfgR = leer('config/tienda');
  const cfg = cfgR.code === 200 ? desdeFirestore(JSON.parse(cfgR.body).fields || {}) : {};
  return mandar(tipo, id, p, cfg, d.web);
}

/** Aviso de pago con tarjeta, enviado por las Cloud Functions de Firebase con la clave compartida. */
function avisoDesdeFunciones(d) {
  if (!CONFIG.CLAVE_FUNCIONES || String(d.clave) !== CONFIG.CLAVE_FUNCIONES) throw new Error('Clave no válida.');
  if (d.tipo === 'codigo') return enviarCodigo(d.datos || {});
  if (d.tipo !== 'validado') throw new Error('Tipo de aviso no válido.');
  const p = d.datos || {};
  if (!/^CRC-\d{1,6}$/.test(String(p.numero || ''))) throw new Error('Número de pedido no válido.');
  return mandar('validado', p.numero, p, {}, d.web, d.metodo === 'bizum' ? ' por Bizum' : ' con tarjeta');
}

/** Código de 6 cifras para entrar en Mi pedido o en el panel. */
function enviarCodigo(d) {
  const email = String(d.email || '');
  const codigo = String(d.codigo || '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Email no válido.');
  if (!/^\d{6}$/.test(codigo)) throw new Error('Código no válido.');
  const sitio = d.zona === 'propuestas' ? 'Propuestas para el club' : 'Tienda del club';
  const donde = d.zona === 'propuestas' ? 'la página de propuestas del club' : 'la tienda';
  const html =
    '<div style="font-family:Arial,sans-serif;color:#14213d;max-width:520px">' +
    '<div style="background:#0b1f4b;color:#fff;padding:16px 20px;border-bottom:4px solid #f2c200"><b style="font-size:18px">' + CONFIG.CLUB_NOMBRE + '</b><br>' + sitio + '</div>' +
    '<div style="padding:20px"><p>Tu código para entrar en ' + donde + ' es:</p>' +
    '<p style="font-size:34px;font-weight:bold;letter-spacing:8px;color:#0b1f4b;margin:10px 0">' + codigo + '</p>' +
    '<p>Escríbelo en la página donde lo pediste. Caduca en 15 minutos.</p>' +
    '<p style="color:#5b6478;font-size:13px">Si no lo has pedido tú, ignora este email.</p></div></div>';
  const opts = { name: CONFIG.CLUB_NOMBRE, htmlBody: html };
  if (/@/.test(CONFIG.RESPONDER_A)) opts.replyTo = CONFIG.RESPONDER_A;
  MailApp.sendEmail(email, codigo + ' es tu código de acceso – ' + sitio + ' ' + CONFIG.CLUB_NOMBRE,
    'Tu código para entrar en ' + donde + ' es: ' + codigo + '\n\nEscríbelo en la página donde lo pediste. Caduca en 15 minutos.\nSi no lo has pedido tú, ignora este email.\n\n' + CONFIG.CLUB_NOMBRE, opts);
  return { enviadoA: email };
}

function mandar(tipo, id, p, cfg, webPedida, como) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email || '')) throw new Error('El pedido no tiene un email válido.');
  if (p.estado === 'anulada') throw new Error('El pedido está anulado.');
  if (tipo === 'recordatorio' && p.pago === 'validado') throw new Error('Este pedido ya está pagado.');

  const web = /^https:\/\/[\w.-]+$/.test(String(webPedida || '')) ? webPedida : 'https://tienda-crc.web.app';
  const enlace = web + '/mi-pedido';
  const eur = n => (Number(n) || 0).toFixed(2).replace('.', ',') + ' €';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const lineas = Array.isArray(p.lineas) ? p.lineas : [];
  const total = p.total != null ? p.total : lineas.reduce((s, l) => s + (Number(l.importe) || 0), 0);
  const saludo = p.nombre ? 'Hola ' + p.nombre + ',' : 'Hola,';
  const para = p.jugador ? ' de ' + p.jugador : '';

  const textos = {
    validado: {
      asunto: 'Pago recibido · pedido ' + id,
      titulo: '✓ Hemos validado tu pago',
      cuerpo: 'Hemos recibido y validado el pago' + (como || '') + ' de ' + eur(total) + ' del pedido ' + id + para + '. Gracias, no tienes que hacer nada más.',
      extra: 'Te avisaremos cuando el pedido esté listo para recoger.'
    },
    listo: {
      asunto: '¡Tu pedido ' + id + ' está listo para recoger!',
      titulo: '📦 Tu pedido está listo',
      cuerpo: 'El pedido ' + id + para + ' ya está preparado. ' + (cfg.avisoListo || ('Puedes recogerlo el ' + CONFIG.ENTREGA + '.')),
      extra: p.pago === 'validado' ? '' : 'Recuerda que todavía no nos consta el pago: en «Mi pedido» tienes cómo pagar y puedes subir el justificante.'
    },
    recordatorio: {
      asunto: 'Pago pendiente · reserva ' + id,
      titulo: 'Tienes un pago pendiente',
      cuerpo: 'La reserva ' + id + para + ' (' + eur(total) + ') todavía está pendiente de pago. Puedes pagar con tarjeta o Bizum en «Mi pedido»: entra con este email y te llegará un código de acceso. Si ya has pagado por transferencia, sube allí el justificante.',
      extra: 'La entrega será el ' + CONFIG.ENTREGA + '. ¡Gracias!'
    },
    entregado: {
      asunto: 'Pedido ' + id + ' entregado',
      titulo: '✓ Pedido entregado',
      cuerpo: 'Te confirmamos que hemos entregado el pedido ' + id + para + '. ¡Que lo disfrutéis!',
      extra: 'Si hay algún problema con la talla o la prenda, responde a este email.'
    }
  }[tipo];

  const tabla = '<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:14px">' +
    '<tr style="background:#0b1f4b;color:#fff"><th style="padding:6px 10px;text-align:left">Prenda</th><th style="padding:6px 10px">Talla</th><th style="padding:6px 10px">Cant.</th><th style="padding:6px 10px;text-align:right">Importe</th></tr>' +
    lineas.map(l => '<tr><td style="padding:6px 10px;border-bottom:1px solid #ddd">' + esc(l.producto) + '</td><td style="padding:6px 10px;border-bottom:1px solid #ddd;text-align:center">' + esc(l.talla) + '</td><td style="padding:6px 10px;border-bottom:1px solid #ddd;text-align:center">' + esc(l.cantidad) + '</td><td style="padding:6px 10px;border-bottom:1px solid #ddd;text-align:right">' + eur(l.importe) + '</td></tr>').join('') +
    '<tr><td colspan="3" style="padding:8px 10px;text-align:right"><b>Total</b></td><td style="padding:8px 10px;text-align:right"><b>' + eur(total) + '</b></td></tr></table>';

  const html =
    '<div style="font-family:Arial,sans-serif;color:#14213d;max-width:560px">' +
    '<div style="background:#0b1f4b;color:#fff;padding:16px 20px;border-bottom:4px solid #f2c200"><b style="font-size:18px">' + esc(CONFIG.CLUB_NOMBRE) + '</b><br>' + sitio + '</div>' +
    '<div style="padding:20px"><h2 style="color:#0b1f4b;margin:0 0 12px">' + esc(textos.titulo) + '</h2>' +
    '<p>' + esc(saludo) + '</p><p>' + esc(textos.cuerpo) + '</p>' + tabla +
    (textos.extra ? '<p>' + esc(textos.extra) + '</p>' : '') +
    '<p><a href="' + esc(enlace) + '" style="display:inline-block;background:#f2c200;color:#0b1f4b;font-weight:bold;padding:10px 16px;border-radius:8px;text-decoration:none">Ver mi pedido</a></p>' +
    '<p>Un saludo,<br>' + esc(CONFIG.CLUB_NOMBRE) + '</p></div></div>';
  const texto = saludo + '\n\n' + textos.cuerpo + '\n\n' +
    lineas.map(l => '- ' + l.producto + ' · talla ' + l.talla + ' · ' + l.cantidad + ' ud. · ' + eur(l.importe)).join('\n') +
    '\nTotal: ' + eur(total) + '\n\n' + (textos.extra ? textos.extra + '\n\n' : '') + 'Ver mi pedido: ' + enlace + '\n\n' + CONFIG.CLUB_NOMBRE;

  const opts = { name: CONFIG.CLUB_NOMBRE, htmlBody: html };
  if (/@/.test(CONFIG.RESPONDER_A)) opts.replyTo = CONFIG.RESPONDER_A;
  MailApp.sendEmail(p.email, textos.asunto + ' – ' + CONFIG.CLUB_NOMBRE, texto, opts);
  return { enviadoA: p.email, quedan: MailApp.getRemainingDailyQuota() };
}

/** Convierte los campos de la API REST de Firestore en valores normales. */
function desdeFirestore(fields) {
  const v = x => {
    if (!x) return null;
    if ('stringValue' in x) return x.stringValue;
    if ('integerValue' in x) return Number(x.integerValue);
    if ('doubleValue' in x) return Number(x.doubleValue);
    if ('booleanValue' in x) return x.booleanValue;
    if ('timestampValue' in x) return x.timestampValue;
    if ('nullValue' in x) return null;
    if ('arrayValue' in x) return (x.arrayValue.values || []).map(v);
    if ('mapValue' in x) return desdeFirestore(x.mapValue.fields || {});
    return null;
  };
  const o = {};
  Object.keys(fields).forEach(k => o[k] = v(fields[k]));
  return o;
}
