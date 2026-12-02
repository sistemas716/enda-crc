/**
 * Tienda de reservas CRC Pozuelo Rugby
 * Guarda cada reserva en esta hoja de Google y envía un email de confirmación.
 *
 * La web está en tienda.crcpozuelorugby.com; este script solo recibe las reservas.
 * 1) Ejecuta una vez la función "configurar" (pedirá permisos).
 * 2) Implementar > Nueva implementación > Aplicación web
 *    Ejecutar como: Yo · Quién tiene acceso: Cualquier usuario.
 * 3) Copia la URL que termina en /exec y pásasela a Claude.
 */

const CONFIG = {
  CLUB_NOMBRE: 'CRC Pozuelo Rugby',
  // Email que recibe un aviso por cada reserva y al que responden las familias.
  // Si lo dejas vacío se usa la cuenta de Google con la que instalas el script.
  CLUB_EMAIL: '',
  AVISAR_AL_CLUB: true,
  HOJA_RESERVAS: 'Reservas',
  HOJA_RESUMEN: 'Resumen fabricante',
  MAX_CANTIDAD: 10,
  CIERRE: new Date('2026-12-09T00:00:00+01:00'), // 8 de diciembre a las 24:00, hora de Madrid
  ENTREGA: '18 y 19 de diciembre en las oficinas del club'
};

// Deben coincidir con los productos de Index.html
const PRODUCTOS = {
  chaqueton: { nombre: 'Anorak Sugon CRC', precio: 50, tallas: ['4','6','8','10','12','14','S','M','L','XL','XXL','3XL'] }
};

const CABECERA = ['Nº reserva','Fecha','Nombre','Email','Teléfono','Jugador/a','Categoría','Producto','Talla','Cantidad','Observaciones','Estado','Precio ud. (€)','Importe (€)'];

function doGet() {
  return ContentService.createTextOutput('Tienda CRC: servicio de reservas activo.');
}

/** Recibe las reservas desde tienda.crcpozuelorugby.com */
function doPost(e) {
  let res;
  try {
    const datos = JSON.parse(e && e.postData && e.postData.contents || '{}');
    res = { ok: true, pedido: enviarReserva(datos).pedido };
  } catch (err) {
    res = { ok: false, error: String(err && err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
}

/**
 * Rellena la pestaña "Resumen fabricante" con unidades e importe por producto y talla.
 * La calcula el propio script, sin fórmulas, para que funcione con cualquier idioma de la hoja.
 * No cuenta las filas con Estado = "Anulada".
 */
function actualizarResumen() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const hoja = ss.getSheetByName(CONFIG.HOJA_RESERVAS);
  const resumen = ss.getSheetByName(CONFIG.HOJA_RESUMEN) || ss.insertSheet(CONFIG.HOJA_RESUMEN);
  const datos = hoja && hoja.getLastRow() > 1 ? hoja.getRange(2, 1, hoja.getLastRow() - 1, CABECERA.length).getValues() : [];
  const orden = {};
  Object.keys(PRODUCTOS).forEach(id => PRODUCTOS[id].tallas.forEach((t, i) => orden[PRODUCTOS[id].nombre + '|' + t] = i));
  const acc = {};
  datos.forEach(r => {
    const producto = String(r[7]).trim(), talla = String(r[8]).trim(), estado = String(r[11]).trim().toLowerCase();
    if (!producto || estado === 'anulada') return;
    const k = producto + '|' + talla;
    acc[k] = acc[k] || [producto, talla, 0, 0];
    acc[k][2] += Number(r[9]) || 0;
    acc[k][3] += Number(r[13]) || 0;
  });
  const filas = Object.keys(acc).sort((a, b) => {
    const pa = acc[a][0], pb = acc[b][0];
    if (pa !== pb) return pa < pb ? -1 : 1;
    return (orden[a] ?? 99) - (orden[b] ?? 99);
  }).map(k => acc[k]);
  const totU = filas.reduce((s, f) => s + f[2], 0), totI = filas.reduce((s, f) => s + f[3], 0);
  resumen.clear();
  const tabla = [['Producto', 'Talla', 'Unidades', 'Importe (€)']].concat(filas.map(f => [f[0], "'" + f[1], f[2], f[3]]), [['TOTAL', '', totU, totI]]);
  resumen.getRange(1, 1, tabla.length, 4).setValues(tabla);
  resumen.getRange(1, 1, 1, 4).setFontWeight('bold').setBackground('#0b1f4b').setFontColor('#ffffff');
  resumen.getRange(tabla.length, 1, 1, 4).setFontWeight('bold').setBackground('#fff8d6');
  resumen.getRange(2, 4, tabla.length - 1, 1).setNumberFormat('#,##0.00 "€"');
  resumen.getRange(tabla.length + 2, 1).setValue('Actualizado: ' + Utilities.formatDate(new Date(), 'Europe/Madrid', 'dd/MM/yyyy HH:mm'));
  resumen.autoResizeColumns(1, 4);
}

/** Añade el menú "Tienda CRC" a la hoja. */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Tienda CRC').addItem('Actualizar resumen', 'actualizarResumen').addToUi();
}

/** Si cambias algo en la pestaña Reservas (por ejemplo, Estado = Anulada), el resumen se recalcula. */
function onEdit(e) {
  if (e && e.range && e.range.getSheet().getName() === CONFIG.HOJA_RESERVAS) actualizarResumen();
}

/** Ejecuta esto una vez desde el editor: crea las hojas y concede permisos. */
function configurar() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const hoja = ss.getSheetByName(CONFIG.HOJA_RESERVAS) || ss.insertSheet(CONFIG.HOJA_RESERVAS);
  hoja.getRange(1, 1, 1, CABECERA.length).setValues([CABECERA])
    .setFontWeight('bold').setBackground('#0b1f4b').setFontColor('#ffffff');
  hoja.setFrozenRows(1);
  actualizarResumen();
  MailApp.getRemainingDailyQuota(); // fuerza la petición de permiso de email
  Logger.log('Listo. Ahora: Implementar > Nueva implementación > Aplicación web.');
}

/** Llamada desde la página al pulsar "Enviar reserva". */
function enviarReserva(d) {
  if (new Date() >= CONFIG.CIERRE) throw new Error('Los pedidos se cerraron el 8 de diciembre a las 24:00.');
  // --- Validación en el servidor ---
  const txt = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
  const nombre = txt(d && d.nombre, 120);
  const email = txt(d && d.email, 120);
  const telefono = txt(d && d.telefono, 30);
  const jugador = txt(d && d.jugador, 120);
  const categoria = txt(d && d.categoria, 60);
  const obs = txt(d && d.observaciones, 1000);
  if (!nombre) throw new Error('Falta el nombre.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('El email no es válido.');
  if (telefono.replace(/\D/g, '').length < 9) throw new Error('El teléfono no es válido.');
  if (!categoria) throw new Error('Falta la categoría.');
  const lineas = (d && Array.isArray(d.lineas) ? d.lineas : []).slice(0, 30).map(l => {
    const p = PRODUCTOS[l && l.id];
    const cant = parseInt(l && l.cantidad, 10);
    if (!p || p.tallas.indexOf(String(l.talla)) < 0 || !(cant >= 1 && cant <= CONFIG.MAX_CANTIDAD)) {
      throw new Error('Hay una prenda con talla o cantidad no válida.');
    }
    return { producto: p.nombre, talla: String(l.talla), cantidad: cant, precio: p.precio, importe: p.precio * cant };
  });
  if (!lineas.length) throw new Error('La reserva está vacía.');

  // --- Guardar en la hoja (con bloqueo para numerar sin duplicados) ---
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let pedido;
  try {
    const props = PropertiesService.getScriptProperties();
    const n = Number(props.getProperty('ULTIMO_PEDIDO') || 0) + 1;
    props.setProperty('ULTIMO_PEDIDO', String(n));
    pedido = 'CRC-' + ('0000' + n).slice(-4);

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let hoja = ss.getSheetByName(CONFIG.HOJA_RESERVAS);
    if (!hoja || hoja.getRange(1, CABECERA.length).getValue() !== CABECERA[CABECERA.length - 1]) { configurar(); hoja = ss.getSheetByName(CONFIG.HOJA_RESERVAS); }
    const fecha = new Date();
    // Un apóstrofo delante evita que Sheets interprete "8/10" como fecha o texto con "=" como fórmula.
    const safe = v => (typeof v === 'string' ? "'" + v : v);
    const filas = lineas.map(l => [pedido, fecha, nombre, email, telefono, jugador, categoria, l.producto, l.talla, l.cantidad, obs, 'Pendiente', l.precio, l.importe].map(safe));
    hoja.getRange(hoja.getLastRow() + 1, 1, filas.length, CABECERA.length).setValues(filas);
    try { actualizarResumen(); } catch (err) { console.error(err); }
  } finally {
    lock.releaseLock();
  }

  // --- Emails ---
  const total = lineas.reduce((s, l) => s + l.importe, 0);
  const eur = n => n.toFixed(2).replace('.', ',') + ' €';
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const tabla = '<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:14px">' +
    '<tr style="background:#0b1f4b;color:#fff"><th style="padding:6px 10px;text-align:left">Prenda</th><th style="padding:6px 10px">Talla</th><th style="padding:6px 10px">Cantidad</th><th style="padding:6px 10px;text-align:right">Importe</th></tr>' +
    lineas.map(l => '<tr><td style="padding:6px 10px;border-bottom:1px solid #ddd">' + esc(l.producto) + '</td><td style="padding:6px 10px;border-bottom:1px solid #ddd;text-align:center">' + esc(l.talla) + '</td><td style="padding:6px 10px;border-bottom:1px solid #ddd;text-align:center">' + l.cantidad + '</td><td style="padding:6px 10px;border-bottom:1px solid #ddd;text-align:right">' + eur(l.importe) + '</td></tr>').join('') +
    '<tr><td colspan="3" style="padding:8px 10px;text-align:right"><b>Total</b></td><td style="padding:8px 10px;text-align:right"><b>' + eur(total) + '</b></td></tr>' +
    '</table>';
  const textoPlano = lineas.map(l => '- ' + l.producto + ' · talla ' + l.talla + ' · ' + l.cantidad + ' ud. · ' + eur(l.importe)).join('\n') + '\nTotal: ' + eur(total);

  const cuerpo =
    '<div style="font-family:Arial,sans-serif;color:#14213d;max-width:560px">' +
    '<div style="background:#0b1f4b;color:#fff;padding:16px 20px;border-bottom:4px solid #f2c200"><b style="font-size:18px">' + esc(CONFIG.CLUB_NOMBRE) + '</b><br>Tienda del club · Reservas</div>' +
    '<div style="padding:20px">' +
    '<p>Hola ' + esc(nombre) + ',</p>' +
    '<p>Hemos recibido tu reserva <b>' + pedido + '</b>:</p>' + tabla +
    (jugador ? '<p>Jugador/a: ' + esc(jugador) + ' · ' + esc(categoria) + '</p>' : '<p>Categoría: ' + esc(categoria) + '</p>') +
    (obs ? '<p>Observaciones: ' + esc(obs) + '</p>' : '') +
    '<p style="background:#fff8d6;padding:10px 12px;border-radius:6px"><b>Esto es una reserva, no un pago.</b> Enviaremos el pedido conjunto al fabricante y te confirmaremos la forma de pago. Ahora no tienes que pagar nada.</p>' +
    '<p style="background:#0b1f4b;color:#fff;padding:10px 12px;border-radius:6px;border-left:6px solid #f2c200">📦 <b>Entrega:</b> ' + esc(CONFIG.ENTREGA) + '.</p>' +
    '<p>Si necesitas cambiar algo, responde a este email indicando tu número de reserva.</p>' +
    '<p>Un saludo,<br>' + esc(CONFIG.CLUB_NOMBRE) + '</p></div></div>';

  const clubEmail = /@/.test(CONFIG.CLUB_EMAIL) ? CONFIG.CLUB_EMAIL : Session.getEffectiveUser().getEmail();
  const opts = { name: CONFIG.CLUB_NOMBRE, htmlBody: cuerpo };
  if (clubEmail) opts.replyTo = clubEmail;
  MailApp.sendEmail(email, 'Hemos recibido tu reserva ' + pedido + ' – Tienda ' + CONFIG.CLUB_NOMBRE,
    'Hola ' + nombre + ',\n\nHemos recibido tu reserva ' + pedido + ':\n' + textoPlano +
    '\n\nEsto es una reserva, no un pago. Te confirmaremos la forma de pago.\nEntrega: ' + CONFIG.ENTREGA + '.\n\n' + CONFIG.CLUB_NOMBRE, opts);

  if (clubEmail && CONFIG.AVISAR_AL_CLUB) {
    MailApp.sendEmail({
      to: clubEmail, replyTo: email, name: 'Tienda CRC',
      subject: 'Nueva reserva ' + pedido + ' – ' + nombre,
      htmlBody: '<p><b>' + esc(nombre) + '</b> (' + esc(email) + ', ' + esc(telefono) + ') · ' + esc(categoria) + (jugador ? ' · Jugador/a: ' + esc(jugador) : '') + '</p>' + tabla + (obs ? '<p>Observaciones: ' + esc(obs) + '</p>' : '')
    });
  }

  return { pedido: pedido, total: total };
}
