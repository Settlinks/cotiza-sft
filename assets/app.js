/*
 * Quotation System - shared page helpers: translations, menu, theme, formatting.
 */
var App = (function () {
  'use strict';

  // ---------- Translations (screen and printed documents) ----------
  var T = {
    en: {
      quotes: 'Quotes', invoices: 'Invoices', clients: 'Clients', products: 'Products', settings: 'Settings',
      lists: 'Lists and taxes', users: 'Users', signOut: 'Sign out', save: 'Save', saved: 'Saved', cancel: 'Cancel',
      del: 'Delete', edit: 'Edit', add: 'Add', search: 'Search', newQuote: 'New quote', status: 'Status', all: 'All',
      number: 'Number', date: 'Date', client: 'Client', total: 'Total', actions: 'Actions', print: 'Print / PDF',
      loading: 'Loading...', none: 'Nothing here yet.', confirmDelete: 'Delete this record?', language: 'Language',
      currency: 'Currency', name: 'Name', email: 'Email', phone: 'Phone', address: 'Address', role: 'Role',
      // document
      quotation: 'Quotation', invoice: 'Invoice', billTo: 'Bill To', shipTo: 'Ship To', customer: 'Customer',
      sameAsBilling: 'Same as billing address', line: 'Line', description: 'Description', unitCost: 'Unit Cost',
      quantity: 'Quantity', unit: 'Unit', amount: 'Amount', subtotal: 'Subtotal', discount: 'Discount',
      subtotalDiscount: 'Subtotal W/Discount', tax: 'Tax', totalWords: 'Total with letter', notes: 'Notes', dueDate: 'Due date',
      paid: 'Paid', balance: 'Balance due', quoteRef: 'Quote', revision: 'Revision', thankYou: 'Thank you for your business!',
      noTax: 'No TAX collected', payments: 'Payments', method: 'Method', note: 'Note', bankDetails: 'Payment details'
    },
    es: {
      quotes: 'Cotizaciones', invoices: 'Facturas', clients: 'Clientes', products: 'Productos', settings: 'Configuración',
      lists: 'Listas e impuestos', users: 'Usuarios', signOut: 'Salir', save: 'Guardar', saved: 'Guardado', cancel: 'Cancelar',
      del: 'Eliminar', edit: 'Editar', add: 'Agregar', search: 'Buscar', newQuote: 'Nueva cotización', status: 'Estado', all: 'Todas',
      number: 'Folio', date: 'Fecha', client: 'Cliente', total: 'Total', actions: 'Acciones', print: 'Imprimir / PDF',
      loading: 'Cargando...', none: 'Aún no hay registros.', confirmDelete: '¿Eliminar este registro?', language: 'Idioma',
      currency: 'Moneda', name: 'Nombre', email: 'Correo', phone: 'Teléfono', address: 'Dirección', role: 'Rol',
      quotation: 'Cotización', invoice: 'Factura', billTo: 'Facturar a', shipTo: 'Enviar a', customer: 'Cliente',
      sameAsBilling: 'Misma que facturación', line: 'Línea', description: 'Descripción', unitCost: 'Costo unitario',
      quantity: 'Cantidad', unit: 'Unidad', amount: 'Monto', subtotal: 'Subtotal', discount: 'Descuento',
      subtotalDiscount: 'Subtotal con descuento', tax: 'IVA', totalWords: 'Total con letra', notes: 'Notas', dueDate: 'Vencimiento',
      paid: 'Pagado', balance: 'Saldo', quoteRef: 'Cotización', revision: 'Revisión', thankYou: '¡Gracias por su preferencia!',
      noTax: 'No se cobra impuesto', payments: 'Pagos', method: 'Método', note: 'Nota', bankDetails: 'Datos de pago'
    }
  };

  // Header fields that can be shown, hidden or renamed per company.
  var FIELD_LABELS = Engine.FIELD_LABELS;
  var FIELD_DEFAULT_HIDDEN = { fob: true, shippingAccount: true, trackingNumber: true };

  // Interface language: the visitor's choice (ES / EN toggle), otherwise the website's primary language.
  function uiLang() {
    var l = localStorage.getItem('qs_ui_lang') || (window.QS_CONFIG && QS_CONFIG.defaultLanguage) || 'es';
    return l === 'en' ? 'en' : 'es';
  }
  function setLang(l) { localStorage.setItem('qs_ui_lang', l === 'en' ? 'en' : 'es'); document.documentElement.lang = l; }
  // ES / EN switch. onChange defaults to reloading the page in the new language.
  function langToggle(onChange) {
    var cur = uiLang(), wrap = document.createElement('div');
    wrap.className = 'lang-toggle no-print';
    wrap.setAttribute('role', 'group'); wrap.setAttribute('aria-label', 'Idioma / Language');
    ['es', 'en'].forEach(function (l) {
      var b = document.createElement('button');
      b.type = 'button'; b.textContent = l.toUpperCase(); b.setAttribute('aria-pressed', String(l === cur));
      if (l === cur) b.className = 'on';
      b.onclick = function () { if (b.className === 'on') return; setLang(l); if (onChange) onChange(l); else location.reload(); };
      wrap.appendChild(b);
    });
    return wrap;
  }
  function t(key, lang) { var d = T[lang || uiLang()] || T.en; return d[key] || T.en[key] || key; }
  function fieldShown(settings, key) {
    var f = (settings.fields || {})[key];
    return f && f.show !== undefined ? !!f.show : !FIELD_DEFAULT_HIDDEN[key];
  }
  function fieldLabel(settings, key, lang) {
    var f = (settings.fields || {})[key], l = lang || uiLang();
    return (f && f.label && f.label[l]) || (FIELD_LABELS[key] ? FIELD_LABELS[key][l] : key);
  }

  // ---------- Formatting ----------
  function esc(v) {
    return String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(n, currency, lang) {
    try {
      return new Intl.NumberFormat(lang === 'es' ? 'es-MX' : 'en-CA', { style: 'currency', currency: currency || 'MXN', currencyDisplay: 'narrowSymbol' }).format(Number(n) || 0);
    } catch (e) { return (Number(n) || 0).toFixed(2); }
  }
  var MONTHS = { en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    es: ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'] };
  function fmtDate(iso, lang) {
    if (!iso) return '-';
    var p = String(iso).slice(0, 10).split('-');
    if (p.length < 3) return iso;
    return p[2] + '-' + MONTHS[lang === 'es' ? 'es' : 'en'][Number(p[1]) - 1] + '-' + p[0].slice(2);
  }
  function qs(name) { return new URLSearchParams(location.search).get(name); }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  // ---------- Feedback ----------
  function toast(msg, kind) {
    var el = document.createElement('div');
    el.className = 'toast ' + (kind || 'ok');
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, kind === 'error' ? 6000 : 2500);
  }
  function fail(e) { console.error(e); toast(e.message || String(e), 'error'); }

  // ---------- Theme ----------
  function applyTheme(company) {
    if (!company) return;
    var r = document.documentElement.style;
    if (company.primaryColor) r.setProperty('--primary', company.primaryColor);
    if (company.accentColor) r.setProperty('--accent', company.accentColor);
    if (company.font) r.setProperty('--doc-font', company.font);
  }

  // ---------- Page shell: menu (one page per section) ----------
  var MENU = [
    { href: 'quotes', key: 'quotes' },
    { href: 'invoices', key: 'invoices' },
    { href: 'clients', key: 'clients' },
    { href: 'products', key: 'products' },
    { href: 'settings', key: 'settings', roles: ['owner', 'admin'] },
    { href: 'settings-lists', key: 'lists', roles: ['owner', 'admin'] },
    { href: 'users', key: 'users', roles: ['owner', 'admin'] }
  ];

  var cfgCache = null;
  // Loads the session company configuration and draws the menu. Returns the configuration.
  function init(opts) {
    opts = opts || {};
    var s = API.Session.get();
    if (!s || !(s.email || s.guest) || !s.companyId) { location.href = './'; return new Promise(function () {}); }
    var page = (location.pathname.split('/').pop() || '').replace(/\.html$/, '');
    var nav = document.createElement('header');
    nav.className = 'topbar no-print';
    var links = MENU.filter(function (m) { return (!m.roles || m.roles.indexOf(s.role) >= 0) && !(s.guest && m.key === 'users'); }).map(function (m) {
      return '<a href="' + m.href + '"' + (page === m.href || (opts.active === m.href) ? ' class="active"' : '') + '>' + esc(t(m.key)) + '</a>';
    }).join('');
    nav.innerHTML =
      '<div class="brand"><img id="brandLogo" alt="" hidden><span>' + esc(s.companyName || '') + '</span></div>' +
      '<nav>' + links + '</nav>' +
      '<div class="who"><span id="langSlot"></span>' +
      '<span class="muted">' + esc(s.guest ? (uiLang() === 'es' ? 'Invitado' : 'Guest') : s.email) + (API.mode === 'demo' && !s.guest ? ' (demo)' : '') + '</span>' +
      (s.guest ? '<a class="btn primary" href="register">' + esc(uiLang() === 'es' ? 'Regístrate gratis' : 'Register free') + '</a>' : '') +
      '<button class="link" id="signOut">' + esc(t('signOut')) + '</button></div>';
    document.body.insertBefore(nav, document.body.firstChild);
    $('#langSlot').appendChild(langToggle());
    document.documentElement.lang = uiLang();
    $('#signOut').onclick = function () {
      API.Session.clear(); // a guest's quotes stay saved in this browser for next time
      if (window.google && google.accounts && google.accounts.id) google.accounts.id.disableAutoSelect();
      location.href = './';
    };
    $$('[data-t]').forEach(function (el) { el.textContent = t(el.getAttribute('data-t')); });
    if (opts.roles && opts.roles.indexOf(s.role) < 0) { document.body.innerHTML = '<p class="pad">Not allowed.</p>'; return new Promise(function () {}); }
    return API.call('getCompany').then(function (cfg) {
      cfgCache = cfg;
      applyTheme(cfg.company);
      if (cfg.company.logoUrl && !s.guest) { var l = $('#brandLogo'); l.src = cfg.company.logoUrl; l.hidden = false; }
      if (window.Brand && Brand.required(cfg.company)) nav.insertAdjacentHTML('afterend', Brand.banner(uiLang()));
      return cfg;
    }).catch(function (e) { fail(e); throw e; });
  }

  function statusBadge(st) {
    var cls = { Draft: 'grey', Sent: 'blue', Accepted: 'green', Declined: 'red', Expired: 'red', Invoiced: 'accent',
      Issued: 'blue', 'Partially paid': 'amber', Paid: 'green', Cancelled: 'red' }[st] || 'grey';
    var es = { Draft: 'Borrador', Sent: 'Enviada', Accepted: 'Aceptada', Declined: 'Rechazada', Expired: 'Vencida', Invoiced: 'Facturada',
      Issued: 'Emitida', 'Partially paid': 'Pago parcial', Paid: 'Pagada', Cancelled: 'Cancelada' };
    return '<span class="badge ' + cls + '">' + esc(uiLang() === 'es' && es[st] ? es[st] : st) + '</span>';
  }

  // Reads an image file, scales it to fit maxPx and returns a PNG data URL.
  function readImage(file, maxPx) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onerror = reject;
      fr.onload = function () {
        var img = new Image();
        img.onload = function () {
          var k = Math.min(1, maxPx / Math.max(img.width, img.height));
          var c = document.createElement('canvas');
          c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          resolve(c.toDataURL('image/png'));
        };
        img.onerror = reject;
        img.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  }

  // ---------- Simple list + form editor used by Clients and Products ----------
  // opts: { table, key, columns: [{k, label, type, wide}], listCols: [k] }
  function crud(opts) {
    var rows = [], editing = null;
    var form = $('#form'), body = $('#rows');
    form.innerHTML = opts.columns.map(function (c) {
      var id = 'c_' + c.k, input = c.type === 'textarea' ? '<textarea id="' + id + '"></textarea>'
        : c.type === 'check' ? '<label class="check"><input type="checkbox" id="' + id + '"> ' + esc(c.label) + '</label>'
        : '<input id="' + id + '"' + (c.type ? ' type="' + c.type + '"' : '') + (c.list ? ' list="' + c.list + '"' : '') + (c.step ? ' step="' + c.step + '"' : '') + '>';
      return '<div' + (c.wide ? ' class="wide"' : '') + '>' + (c.type === 'check' ? '' : '<label for="' + id + '">' + esc(c.label) + '</label>') + input + '</div>';
    }).join('') + '<div class="wide"><button class="primary" type="submit">' + esc(t('save')) + '</button> <button type="button" id="crudNew">' + esc(t('cancel')) + '</button></div>';
    $('#head').innerHTML = opts.listCols.map(function (k) {
      var c = opts.columns.filter(function (x) { return x.k === k; })[0];
      return '<th' + (c.type === 'number' ? ' class="num"' : '') + '>' + esc(c.label) + '</th>';
    }).join('') + '<th></th>';
    function fill(r) {
      editing = r;
      opts.columns.forEach(function (c) {
        var el = $('#c_' + c.k);
        if (c.type === 'check') el.checked = r ? String(r[c.k]) !== 'false' : true; else el.value = r ? (r[c.k] || '') : '';
      });
      $('#formTitle').textContent = r ? t('edit') : t('add');
    }
    function draw() {
      var term = ($('#q').value || '').toLowerCase();
      var list = rows.filter(function (r) { return !term || JSON.stringify(r).toLowerCase().indexOf(term) >= 0; });
      body.innerHTML = list.length ? list.map(function (r, i) {
        return '<tr>' + opts.listCols.map(function (k) {
          var c = opts.columns.filter(function (x) { return x.k === k; })[0];
          return '<td' + (c.type === 'number' ? ' class="num"' : ' style="white-space:pre-line"') + '>' + esc(r[k]) + '</td>';
        }).join('') + '<td class="num"><button class="link" data-e="' + i + '">' + esc(t('edit')) + '</button> &nbsp; <button class="link" data-d="' + i + '">' + esc(t('del')) + '</button></td></tr>';
      }).join('') : '<tr><td colspan="' + (opts.listCols.length + 1) + '" class="muted">' + esc(t('none')) + '</td></tr>';
      $$('[data-e]', body).forEach(function (b) { b.onclick = function () { fill(list[b.dataset.e]); form.scrollIntoView({ behavior: 'smooth' }); }; });
      $$('[data-d]', body).forEach(function (b) {
        b.onclick = function () {
          if (!confirm(t('confirmDelete'))) return;
          API.call('deleteRecord', { table: opts.table, key: list[b.dataset.d][opts.key] }).then(load).catch(fail);
        };
      });
    }
    function load() { return API.call('list', { table: opts.table }).then(function (r) { rows = r; draw(); }).catch(fail); }
    form.onsubmit = function (e) {
      e.preventDefault();
      var rec = editing ? JSON.parse(JSON.stringify(editing)) : {};
      opts.columns.forEach(function (c) { var el = $('#c_' + c.k); rec[c.k] = c.type === 'check' ? String(el.checked) : el.value; });
      API.call('saveRecord', { table: opts.table, record: rec }).then(function () { toast(t('saved')); fill(null); load(); }).catch(fail);
    };
    $('#crudNew').onclick = function () { fill(null); };
    $('#q').placeholder = t('search'); $('#q').oninput = draw;
    fill(null); load();
  }

  // ---------- Email a quote or invoice ----------
  function emailDialog(type, no, rev, cfg) {
    var s = API.Session.get(), es = uiLang() === 'es', L = function (e, x) { return es ? x : e; };
    var canSend = API.mode === 'google' && !s.guest && cfg.company.plan !== 'guest';
    var brand = null;
    if (window.Brand && Brand.ok && Brand.required(cfg.company)) {
      var b = Brand.data;
      brand = { name: b.name, website: b.showWebsite ? b.website : '', logoUrl: /^https?:/.test(b.logo || '') ? b.logo : '', signupUrl: b.signupUrl, color: b.color };
    }
    var box = document.createElement('div');
    box.className = 'modal';
    box.innerHTML = '<div class="modal-card"><h2 style="margin-top:0">' + esc(L('Email', 'Enviar por correo')) + '</h2>' +
      '<div class="grid two"><div><label for="mTo">' + esc(L('To', 'Para')) + '</label><input id="mTo" type="email" multiple></div>' +
      '<div><label for="mCc">Cc</label><input id="mCc" type="email" multiple></div>' +
      '<div class="wide"><label for="mMsg">' + esc(L('Message (optional, shown above the quote)', 'Mensaje (opcional, aparece arriba de la cotización)')) + '</label><textarea id="mMsg" rows="2"></textarea></div></div>' +
      '<iframe id="mPrev" title="preview" style="width:100%;height:420px;border:1px solid var(--line);border-radius:6px;margin-top:12px;background:#f4f4f4"></iframe>' +
      '<p class="muted" id="mNote"></p>' +
      '<div class="toolbar" style="margin:0">' + (canSend ? '<button class="primary" id="mSend">' + esc(L('Send', 'Enviar')) + '</button>' : '') +
      '<button id="mApp">' + esc(L('Open in my email app', 'Abrir en mi app de correo')) + '</button>' +
      '<button id="mCopy">' + esc(L('Copy formatted email', 'Copiar correo con formato')) + '</button>' +
      '<span class="spacer"></span><button id="mClose">' + esc(t('cancel')) + '</button></div></div>';
    document.body.appendChild(box);
    var mail = null, timer = null;
    $('#mNote', box).textContent = canSend
      ? L('Sent from the system\'s Gmail account with your company name; replies go to your company email.', 'Se envía desde la cuenta de Gmail del sistema con el nombre de tu empresa; las respuestas llegan al correo de tu empresa.')
      : L('Without registering, open the email in your own email app, or copy it and paste it into a new Gmail or Outlook message. Register for free to send it directly with your own branding.',
        'Sin registro, abre el correo en tu propia app, o cópialo y pégalo en un mensaje nuevo de Gmail u Outlook. Regístrate gratis para enviarlo directamente con tu propia marca.');
    function render() {
      return API.call('renderEmail', { type: type, no: no, rev: rev, message: $('#mMsg', box).value, brand: brand }).then(function (m) {
        mail = m; if (!$('#mTo', box).value) $('#mTo', box).value = m.to || '';
        $('#mPrev', box).srcdoc = m.html;
      }).catch(fail);
    }
    $('#mMsg', box).oninput = function () { clearTimeout(timer); timer = setTimeout(render, 500); };
    $('#mClose', box).onclick = function () { box.remove(); };
    $('#mApp', box).onclick = function () {
      var body = mail.text.length > 1800 ? mail.text.slice(0, 1800) + '\n...' : mail.text;
      if ($('#mMsg', box).value) body = $('#mMsg', box).value + '\n\n' + body;
      location.href = 'mailto:' + encodeURIComponent($('#mTo', box).value) + '?subject=' + encodeURIComponent(mail.subject) +
        ($('#mCc', box).value ? '&cc=' + encodeURIComponent($('#mCc', box).value) : '') + '&body=' + encodeURIComponent(body);
    };
    $('#mCopy', box).onclick = function () {
      var done = function () { toast(L('Copied. Paste it into a new email.', 'Copiado. Pégalo en un correo nuevo.')); };
      if (navigator.clipboard && window.ClipboardItem) {
        navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([mail.html], { type: 'text/html' }), 'text/plain': new Blob([mail.text], { type: 'text/plain' }) })])
          .then(done).catch(function () { legacyCopy(); });
      } else legacyCopy();
      function legacyCopy() {
        var doc = $('#mPrev', box).contentDocument, r = doc.createRange();
        r.selectNodeContents(doc.body); var sel = doc.getSelection(); sel.removeAllRanges(); sel.addRange(r);
        doc.execCommand('copy'); sel.removeAllRanges(); done();
      }
    };
    if (canSend) $('#mSend', box).onclick = function () {
      var btn = this; btn.disabled = true;
      API.call('emailDocument', { type: type, no: no, rev: rev, to: $('#mTo', box).value, cc: $('#mCc', box).value, message: $('#mMsg', box).value })
        .then(function (r) { toast(L('Email sent to ', 'Correo enviado a ') + r.to.join(', ')); box.remove(); if (window.onEmailSent) window.onEmailSent(); })
        .catch(fail).then(function () { btn.disabled = false; });
    };
    render();
  }

  return {
    emailDialog: emailDialog,
    crud: crud,
    T: T, t: t, uiLang: uiLang, setLang: setLang, langToggle: langToggle, FIELD_LABELS: FIELD_LABELS, fieldShown: fieldShown, fieldLabel: fieldLabel,
    esc: esc, money: money, fmtDate: fmtDate, qs: qs, $: $, $$: $$, toast: toast, fail: fail,
    applyTheme: applyTheme, init: init, statusBadge: statusBadge, readImage: readImage,
    config: function () { return cfgCache; }
  };
})();


/* ======================================================================
 * Santa Fe Tijuana shell: language hand-off, header bridge and footer.
 * Does nothing on print.html (printed quotes and invoices stay untouched).
 * ====================================================================== */
(function () {
  'use strict';
  if (/\/print(\.html)?\/?$/.test(location.pathname)) return;

  var SITE = 'https://santafetijuana.com/';
  var LOGO = 'https://static.wixstatic.com/shapes/49ea47_c66ce2c314d141f6b444d9c1616d1524.svg';
  var root = document.documentElement;

  // 1) Language arriving from the main site (?lang=es|en): remember it and clean the address.
  try {
    var qp = new URLSearchParams(location.search), ql = qp.get('lang');
    if (ql === 'en' || ql === 'es') {
      localStorage.setItem('qs_ui_lang', ql);
      qp.delete('lang');
      var qs = qp.toString();
      history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
    }
  } catch (e) { /* storage blocked: ignore */ }

  root.classList.add('sft');

  // 2) Fonts and favicon
  if (!document.querySelector('link[data-sft-fonts]')) {
    var f = document.createElement('link');
    f.rel = 'stylesheet'; f.setAttribute('data-sft-fonts', '1');
    f.href = 'https://fonts.googleapis.com/css2?family=Montserrat:wght@500;600;700;800&family=Poppins:wght@400;500;600&display=swap';
    document.head.appendChild(f);
  }
  if (!document.querySelector('link[rel~="icon"]')) {
    var ic = document.createElement('link'); ic.rel = 'icon'; ic.href = LOGO; document.head.appendChild(ic);
  }

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function lang() { return (window.App && App.uiLang) ? App.uiLang() : 'es'; }

  var S = {
    es: {
      back: 'Volver a Santa Fe Tijuana', sub: 'Directorio Comunitario', home: 'Inicio', dir: 'Directorio', quotes: 'Cotizaciones', about: 'Nosotros',
      tag: 'Cotizaciones profesionales para los negocios de Santa Fe, Tijuana. Gratis y con tu propia marca.',
      colNav: 'Navegación', colQ: 'Cotizaciones', create: 'Crea tus cotizaciones', reg: 'Regístrate gratis', colC: 'Contacto',
      group: 'Grupo', page: 'Página', by: 'Diseñado por YATELASA', rights: 'santafetijuana.com · Directorio Comunitario'
    },
    en: {
      back: 'Back to Santa Fe Tijuana', sub: 'Community Directory', home: 'Home', dir: 'Directory', quotes: 'Quotations', about: 'About',
      tag: 'Professional quotations for the businesses of Santa Fe, Tijuana. Free and with your own brand.',
      colNav: 'Navigation', colQ: 'Quotations', create: 'Create your quotations', reg: 'Register free', colC: 'Contact',
      group: 'Group', page: 'Page', by: 'Designed by YATELASA', rights: 'santafetijuana.com · Community Directory'
    }
  };

  function build() {
    var l = lang(), s = S[l], q = '?lang=' + l;
    var arrow = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>';

    var bar = document.createElement('div');
    bar.className = 'sft-bridge no-print';
    bar.innerHTML =
      '<a class="sft-brand" href="' + SITE + q + '" aria-label="Santa Fe Tijuana">' +
        '<img src="' + LOGO + '" alt="" width="30" height="30">' +
        '<span class="sft-word">Santa Fe <span>Tijuana</span></span>' +
        '<span class="sft-sub">' + esc(s.sub) + '</span>' +
      '</a>' +
      '<nav class="sft-links" aria-label="Santa Fe Tijuana">' +
        '<a class="sft-back" href="' + SITE + q + '">' + arrow + '<span>' + esc(s.back) + '</span></a>' +
        '<a class="sft-opt" href="' + SITE + q + '">' + esc(s.home) + '</a>' +
        '<a class="sft-opt" href="' + SITE + 'directory' + q + '">' + esc(s.dir) + '</a>' +
        '<a class="sft-opt active" href="./" aria-current="page">' + esc(s.quotes) + '</a>' +
        '<a class="sft-opt" href="' + SITE + 'about' + q + '">' + esc(s.about) + '</a>' +
      '</nav>';
    document.body.insertBefore(bar, document.body.firstChild);

    var ft = document.createElement('footer');
    ft.className = 'sft-footer no-print';
    ft.innerHTML =
      '<div class="sft-footer-inner">' +
        '<div><div class="sft-flogo"><img src="' + LOGO + '" alt="" width="28" height="28"><span>Santa Fe <b>Tijuana</b></span></div>' +
          '<p class="sft-tag">' + esc(s.tag) + '</p>' +
          '<div class="sft-social">' +
            '<a href="https://www.facebook.com/groups/1882727718596148" target="_blank" rel="noopener">' + esc(s.group) + ' Facebook</a>' +
            '<a href="https://www.facebook.com/profile.php?id=61579330882423" target="_blank" rel="noopener">' + esc(s.page) + ' Facebook</a>' +
            '<a href="https://chat.whatsapp.com/I7A1gycBvilEVZ0i3UkDVj" target="_blank" rel="noopener">WhatsApp</a>' +
          '</div></div>' +
        '<div><div class="sft-ftitle">' + esc(s.colNav) + '</div><div class="sft-flinks">' +
          '<a href="' + SITE + q + '">' + esc(s.home) + '</a>' +
          '<a href="' + SITE + 'directory' + q + '">' + esc(s.dir) + '</a>' +
          '<a href="' + SITE + 'about' + q + '">' + esc(s.about) + '</a></div></div>' +
        '<div><div class="sft-ftitle">' + esc(s.colQ) + '</div><div class="sft-flinks">' +
          '<a href="./">' + esc(s.create) + '</a>' +
          '<a href="register">' + esc(s.reg) + '</a></div></div>' +
        '<div><div class="sft-ftitle">' + esc(s.colC) + '</div><div class="sft-flinks">' +
          '<a href="mailto:info@santafetijuana.com">info@santafetijuana.com</a>' +
          '<a href="' + SITE + q + '">santafetijuana.com</a></div></div>' +
      '</div>' +
      '<div class="sft-fbottom"><span>&copy; ' + new Date().getFullYear() + ' ' + esc(s.rights) + '</span><span>' + esc(s.by) + '</span></div>';
    document.body.appendChild(ft);
  }

  // Runs after the page's own inline scripts have built their own top bar.
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
  else build();
})();
