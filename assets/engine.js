/*
 * Quotation System - shared engine
 * The same file runs in two places:
 *   - Google Apps Script (copy it as Engine.gs), with a Google Sheets store
 *   - The browser (assets/engine.js), with a local store for demo / Windows mode
 * It holds all business rules: permissions, numbering, totals, amounts in words,
 * quote revisions, quote-to-invoice conversion, payments and exchange rates.
 */
var Engine = (function () {
  'use strict';

  // ---------- Schema: one entry per Sheet tab, columns in order ----------
  var SCHEMA = {
    Companies: ['id', 'name', 'legalName', 'taxId', 'address', 'phone', 'email', 'website', 'logoUrl', 'slogan',
      'primaryColor', 'accentColor', 'font', 'language', 'currency', 'footer', 'plan'],
    Settings: ['companyId', 'key', 'value'],
    Lists: ['companyId', 'list', 'value', 'order'],
    TaxRates: ['companyId', 'region', 'taxName', 'rate'],
    Currencies: ['companyId', 'code', 'name', 'rate', 'source', 'updated'],
    Users: ['email', 'name', 'initials', 'role', 'companyIds', 'active', 'phone', 'business', 'city', 'contactEmail',
      'source', 'registeredAt', 'lastLogin', 'logins'],
    Clients: ['companyId', 'id', 'name', 'contact', 'email', 'phone', 'billTo', 'shipTo', 'taxId'],
    Products: ['companyId', 'sku', 'description', 'unit', 'price', 'taxable'],
    Quotes: ['companyId', 'quoteNo', 'rev', 'date', 'expiry', 'salesperson', 'clientId', 'clientName', 'attn',
      'billTo', 'shipTo', 'fields', 'notes', 'currency', 'language', 'discountPct', 'taxName', 'taxRate',
      'subtotal', 'discount', 'tax', 'total', 'status', 'invoiceNo', 'createdBy', 'updated'],
    QuoteLines: ['companyId', 'quoteNo', 'rev', 'line', 'description', 'unitCost', 'qty', 'unit', 'amount'],
    Invoices: ['companyId', 'invoiceNo', 'quoteNo', 'date', 'dueDate', 'salesperson', 'clientId', 'clientName',
      'attn', 'billTo', 'shipTo', 'fields', 'notes', 'currency', 'language', 'discountPct', 'taxName', 'taxRate',
      'subtotal', 'discount', 'tax', 'total', 'paid', 'balance', 'status', 'createdBy', 'updated'],
    InvoiceLines: ['companyId', 'invoiceNo', 'line', 'description', 'unitCost', 'qty', 'unit', 'amount'],
    Payments: ['companyId', 'invoiceNo', 'date', 'amount', 'method', 'note', 'createdBy'],
    Counters: ['companyId', 'series', 'period', 'last'],
    Log: ['timestamp', 'user', 'companyId', 'record', 'action']
  };

  // ---------- Default settings for a new company ----------
  var HEADER_FIELDS = [
    'salesperson', 'customerId', 'paymentTerms', 'date', 'attn', 'fob', 'shippingMethod', 'shippingAccount',
    'email', 'shippingCarrier', 'trackingNumber', 'phone', 'delivery', 'leadTime', 'expiry',
    'service', 'expectedDate', 'advancePayment'
  ];

  var DEFAULT_SETTINGS = {
    quotePattern: 'QA{####}-{REV}',
    invoicePattern: 'INV{####}-{YY}',
    counterReset: 'never',            // never | yearly
    validityDays: 30,
    invoiceDueDays: 30,
    leadTime: '',
    defaultNotes: '',
    taxMode: 'afterDiscount',          // afterDiscount | beforeDiscount
    noTaxText: 'No TAX collected',
    amountWordsStyle: 'words',        // words | fraction (cents in the amount in words)
    // field key -> {show: bool, label: {en, es}}
    fields: {},
    paymentLink: '',
    paymentLabel: 'Pay and Book',
    showPaymentButton: false,
    bankDetails: '',
    banxicoToken: '',
    paperSize: 'Letter'
  };

  var DEFAULT_LISTS = {
    units: ['Ea', 'Pack', 'Box', 'In', 'Ft', 'Gal', 'Mt', 'Cm', 'mm', 'Lt', 'Hr', 'Min'],
    paymentTerms: ['Credit Card', 'Cash', 'Transfer', 'NET 15', 'NET 30'],
    discounts: ['0', '5', '10', '15', '20', '25', '30', '35', '40', '45', '50'],
    advancePayment: ['0', '30', '50', '75', '100'],
    services: [],
    shippingMethods: ['Pickup', 'Delivery', 'Courier'],
    delivery: ['Complete', 'Partial']
  };

  var QUOTE_STATUSES = ['Draft', 'Sent', 'Accepted', 'Declined', 'Expired', 'Invoiced'];
  var INVOICE_STATUSES = ['Issued', 'Partially paid', 'Paid', 'Cancelled'];
  var ROLES = ['owner', 'admin', 'sales'];
  var PLANS = ['free', 'paid', 'guest']; // registered companies; guests use plan 'guest' (directory branding)

  // ---------- Small helpers ----------
  function err(msg, code) { var e = new Error(msg); e.code = code || 'error'; return e; }
  function num(v) { var n = parseFloat(v); return isNaN(n) ? 0 : n; }
  function round2(n) { return Math.round((num(n) + Number.EPSILON) * 100) / 100; }
  function str(v) { return v === null || v === undefined ? '' : String(v); }
  function lower(v) { return str(v).trim().toLowerCase(); }
  function pad(n, w) { var s = String(n); while (s.length < w) s = '0' + s; return s; }
  function isoDate(d) {
    if (!d) return '';
    if (typeof d === 'string') return d.slice(0, 10);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1, 2) + '-' + pad(d.getDate(), 2);
  }
  function addDays(iso, days) {
    var p = str(iso).split('-');
    var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    d.setDate(d.getDate() + Number(days || 0));
    return isoDate(d);
  }
  function parseJSON(v, fallback) {
    if (v && typeof v === 'object') return v;
    try { return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
  }
  function uid(prefix) { return (prefix || '') + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function pick(obj, cols) { var o = {}; cols.forEach(function (c) { o[c] = obj[c] === undefined ? '' : obj[c]; }); return o; }
  function byCompany(rows, cid) { return rows.filter(function (r) { return str(r.companyId) === str(cid); }); }

  // ---------- Numbering ----------
  // Placeholders: {####} counter (width = number of #), {YY} {YYYY} {MM} {REV} {USER}
  function formatNumber(pattern, n, dateIso, rev, initials) {
    var d = str(dateIso) || isoDate(new Date());
    return str(pattern)
      .replace(/\{(#+)\}/g, function (_, h) { return pad(n, h.length); })
      .replace(/\{YYYY\}/g, d.slice(0, 4))
      .replace(/\{YY\}/g, d.slice(2, 4))
      .replace(/\{MM\}/g, d.slice(5, 7))
      .replace(/\{REV\}/g, pad(rev || 0, 2))
      .replace(/\{USER\}/g, str(initials).toUpperCase());
  }
  // The base number (used to group revisions) is the pattern with {REV} removed.
  function baseNumber(pattern, n, dateIso, initials) {
    return formatNumber(str(pattern).replace(/[-_ .\/]?\{REV\}/g, ''), n, dateIso, 0, initials);
  }

  // ---------- Totals ----------
  function calcLines(lines) {
    return (lines || []).filter(function (l) {
      return str(l.description).trim() || num(l.unitCost) || num(l.qty);
    }).map(function (l, i) {
      return {
        line: i + 1,
        description: str(l.description),
        unitCost: round2(l.unitCost),
        qty: num(l.qty),
        unit: str(l.unit),
        amount: round2(num(l.unitCost) * num(l.qty))
      };
    });
  }
  function calcTotals(lines, discountPct, taxRate, taxMode) {
    var subtotal = round2(lines.reduce(function (s, l) { return s + num(l.amount); }, 0));
    var discount = round2(subtotal * num(discountPct) / 100);
    var afterDiscount = round2(subtotal - discount);
    var taxBase = taxMode === 'beforeDiscount' ? subtotal : afterDiscount;
    var tax = round2(taxBase * num(taxRate) / 100);
    return { subtotal: subtotal, discount: discount, afterDiscount: afterDiscount, tax: tax, total: round2(afterDiscount + tax) };
  }

  // ---------- Amount in words ----------
  var EN_ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
    'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  var EN_TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  function enBelow1000(n) {
    var out = [];
    if (n >= 100) { out.push(EN_ONES[Math.floor(n / 100)] + ' Hundred'); n = n % 100; }
    if (n >= 20) { out.push(EN_TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + EN_ONES[n % 10] : '')); }
    else if (n > 0) { out.push(EN_ONES[n]); }
    return out.join(' ');
  }
  function enWords(n) {
    if (n === 0) return 'Zero';
    var scales = ['', ' Thousand', ' Million', ' Billion'], parts = [], i = 0;
    while (n > 0) {
      var chunk = n % 1000;
      if (chunk) parts.unshift(enBelow1000(chunk) + scales[i]);
      n = Math.floor(n / 1000); i++;
    }
    return parts.join(' ');
  }
  var ES_UNITS = ['', 'UN', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE', 'DIEZ', 'ONCE', 'DOCE',
    'TRECE', 'CATORCE', 'QUINCE', 'DIECISÉIS', 'DIECISIETE', 'DIECIOCHO', 'DIECINUEVE', 'VEINTE', 'VEINTIÚN',
    'VEINTIDÓS', 'VEINTITRÉS', 'VEINTICUATRO', 'VEINTICINCO', 'VEINTISÉIS', 'VEINTISIETE', 'VEINTIOCHO', 'VEINTINUEVE'];
  var ES_TENS = ['', '', '', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA'];
  var ES_HUNDREDS = ['', 'CIENTO', 'DOSCIENTOS', 'TRESCIENTOS', 'CUATROCIENTOS', 'QUINIENTOS', 'SEISCIENTOS',
    'SETECIENTOS', 'OCHOCIENTOS', 'NOVECIENTOS'];
  function esBelow100(n) {
    if (n < 30) return ES_UNITS[n];
    return ES_TENS[Math.floor(n / 10)] + (n % 10 ? ' Y ' + ES_UNITS[n % 10] : '');
  }
  function esBelow1000(n) {
    if (n === 100) return 'CIEN';
    var h = Math.floor(n / 100), r = n % 100;
    return [ES_HUNDREDS[h], r ? esBelow100(r) : ''].filter(Boolean).join(' ');
  }
  function esWords(n) {
    if (n === 0) return 'CERO';
    var millions = Math.floor(n / 1000000), thousands = Math.floor((n % 1000000) / 1000), rest = n % 1000, out = [];
    if (millions) out.push(millions === 1 ? 'UN MILLÓN' : esWords(millions) + ' MILLONES');
    if (thousands) out.push(thousands === 1 ? 'MIL' : esBelow1000(thousands) + ' MIL');
    if (rest) out.push(esBelow1000(rest));
    return out.join(' ');
  }
  var CURRENCY_WORDS = {
    MXN: { en: ['Peso', 'Pesos'], es: ['PESO', 'PESOS'] },
    USD: { en: ['US Dollar', 'US Dollars'], es: ['DÓLAR', 'DÓLARES'] },
    CAD: { en: ['Dollar', 'Dollars'], es: ['DÓLAR CANADIENSE', 'DÓLARES CANADIENSES'] },
    EUR: { en: ['Euro', 'Euros'], es: ['EURO', 'EUROS'] }
  };
  // style 'words' (default): cents spelled out, e.g. "... Dollars and Seventy Two Cents" / "... PESOS CON SETENTA Y DOS CENTAVOS"
  // style 'fraction': cents as a fraction, e.g. "... PESOS 72/100 MXN" (common on Mexican documents)
  function amountInWords(amount, currency, lang, style) {
    var a = round2(Math.abs(num(amount))), whole = Math.floor(a), cents = Math.round((a - whole) * 100);
    var code = str(currency).toUpperCase(), cw = CURRENCY_WORDS[code];
    if (lang === 'es') {
      var w = esWords(whole), unit = cw ? cw.es[whole === 1 ? 0 : 1] : code;
      if (/(MILLÓN|MILLONES)$/.test(w)) unit = 'DE ' + unit;
      var tail = style === 'fraction'
        ? pad(cents, 2) + '/100 ' + code
        : 'CON ' + (cents === 1 ? 'UN CENTAVO' : esWords(cents) + ' CENTAVOS');
      return (w + ' ' + unit + ' ' + tail).replace(/\s+/g, ' ').trim();
    }
    var e = enWords(whole), u = cw ? cw.en[whole === 1 ? 0 : 1] : code;
    if (style === 'fraction') return e + ' ' + u + ' and ' + pad(cents, 2) + '/100';
    return e + ' ' + u + ' and ' + enWords(cents) + ' Cent' + (cents === 1 ? '' : 's');
  }

  // ---------- Exchange rates (free central bank sources) ----------
  // Bank of Canada Valet API: no key. Rates are "1 foreign unit in CAD".
  // Banco de México SIE API: free token (register at banxico.org.mx). Series SF43718 = USD FIX in MXN.
  function fetchRates(store, cid, base, settings, http) {
    var out = {}, notes = [];
    base = str(base).toUpperCase();
    var codes = byCompany(store.read('Currencies'), cid).map(function (c) { return str(c.code).toUpperCase(); })
      .filter(function (c) { return c && c !== base; });
    if (base === 'CAD') {
      codes.forEach(function (code) {
        try {
          var j = JSON.parse(http('https://www.bankofcanada.ca/valet/observations/FX' + code + 'CAD/json?recent=1'));
          var obs = j.observations && j.observations[0];
          var v = obs && obs['FX' + code + 'CAD'] && obs['FX' + code + 'CAD'].v;
          if (v) out[code] = { rate: num(v), source: 'Bank of Canada ' + obs.d };
          else notes.push(code + ': no Bank of Canada series');
        } catch (e) { notes.push(code + ': ' + e.message); }
      });
    } else if (base === 'MXN') {
      if (!settings.banxicoToken) notes.push('Banxico token missing in settings');
      else {
        var series = { USD: 'SF43718', EUR: 'SF46410', CAD: 'SF60632', JPY: 'SF46406', GBP: 'SF46407' };
        codes.forEach(function (code) {
          if (!series[code]) { notes.push(code + ': no Banxico series configured'); return; }
          try {
            var j = JSON.parse(http('https://www.banxico.org.mx/SieAPIRest/service/v1/series/' + series[code] +
              '/datos/oportuno?token=' + encodeURIComponent(settings.banxicoToken)));
            var d = j.bmx.series[0].datos[0];
            out[code] = { rate: num(String(d.dato).replace(/,/g, '')), source: 'Banxico ' + d.fecha };
          } catch (e) { notes.push(code + ': ' + e.message); }
        });
      }
    } else {
      notes.push('Automatic rates are available when the default currency is CAD or MXN');
    }
    var today = isoDate(new Date());
    Object.keys(out).forEach(function (code) {
      store.update('Currencies', function (r) { return str(r.companyId) === str(cid) && str(r.code).toUpperCase() === code; },
        function (r) { r.rate = out[code].rate; r.source = out[code].source; r.updated = today; return r; });
    });
    return { updated: out, notes: notes };
  }

  // ---------- Context and permissions ----------
  function getUser(store, email) {
    var e = lower(email);
    return store.read('Users').filter(function (u) { return lower(u.email) === e && str(u.active) !== 'false'; })[0] || null;
  }
  function userCompanies(store, user) {
    var all = store.read('Companies');
    if (!user) return [];
    if (user.role === 'owner') return all;
    var ids = str(user.companyIds).split(',').map(function (s) { return s.trim(); });
    return all.filter(function (c) { return ids.indexOf(str(c.id)) >= 0; });
  }
  function nowIso() { return new Date().toISOString(); }
  // Guests are identified by a random key kept in their browser.
  function guestEmail(key) { return 'guest-' + lower(key).replace(/[^a-z0-9]/g, '').slice(0, 40) + '@guest.local'; }

  function requireUser(ctx, action) {
    var u = getUser(ctx.store, ctx.email);
    if (u) return u;
    // Bootstrap: the very first person to sign in with Google becomes the owner.
    if (!ctx.guest && ctx.email && ctx.store.read('Users').length === 0) {
      u = { email: lower(ctx.email), name: ctx.name || ctx.email, initials: initialsOf(ctx.name || ctx.email), role: 'owner', companyIds: '',
        active: 'true', contactEmail: lower(ctx.email), source: 'google', registeredAt: nowIso(), lastLogin: nowIso(), logins: 1 };
      ctx.store.append('Users', u);
      return u;
    }
    if (ctx.guest) throw err('Your guest session was not found. Please start again.', 'guest_missing');
    throw err('This Google account is not registered yet.', 'not_registered');
  }
  function touchLogin(ctx, user) {
    ctx.store.update('Users', function (r) { return lower(r.email) === lower(user.email); },
      function (r) { r.lastLogin = nowIso(); r.logins = num(r.logins) + 1; return r; });
    log(ctx, str(user.companyIds).split(',')[0], 'User ' + (user.contactEmail || user.email), 'login');
  }
  function newCompanyRow(p, plan) {
    var lang = p.language === 'en' ? 'en' : 'es', cur = str(p.currency || 'MXN').toUpperCase();
    return { id: uid('C'), name: str(p.business || p.name).trim() || 'Mi empresa', legalName: '', taxId: '', address: str(p.city),
      phone: str(p.phone), email: lower(p.contactEmail || p.email), website: str(p.website), logoUrl: '', slogan: '',
      primaryColor: '#1f3a5f', accentColor: '#c0392b', font: '', language: lang, currency: cur,
      footer: lang === 'es' ? '¡Gracias por su preferencia!' : 'Thank you for your business!', plan: plan };
  }
  function addCompanyDefaults(store, c) {
    if (c.currency === 'MXN') store.append('TaxRates', { companyId: c.id, region: 'México', taxName: 'IVA', rate: 16 });
    var names = { MXN: 'Peso mexicano', CAD: 'Canadian Dollar', USD: 'US Dollar', EUR: 'Euro' };
    store.append('Currencies', { companyId: c.id, code: c.currency, name: names[c.currency] || c.currency, rate: 1, source: '', updated: '' });
  }
  function contactCheck(p) {
    if (!str(p.name).trim()) throw err('Please enter your name', 'bad_request');
    if (!isEmail(p.contactEmail) && !str(p.phone).trim()) throw err('Please enter an email or a phone number', 'bad_request');
    if (p.contactEmail && !isEmail(p.contactEmail)) throw err('Please check the email address', 'bad_request');
  }

  // Guest: no account. Contact details and every quote are still saved.
  function guestStart(ctx, p) {
    if (!ctx.guest) throw err('Guest mode only', 'bad_request');
    var store = ctx.store, u = getUser(store, ctx.email);
    var contact = { name: str(p.name).trim(), phone: str(p.phone).trim(), business: str(p.business).trim(), city: str(p.city).trim(), contactEmail: lower(p.contactEmail) };
    if (!u) {
      if (ctx.allowGuests === false) throw err('Quotes without registration are not available on this site', 'forbidden');
      contactCheck(contact);
      var c = newCompanyRow(contact, 'guest');
      store.append('Companies', c);
      addCompanyDefaults(store, c);
      u = { email: ctx.email, name: contact.name, initials: initialsOf(contact.name), role: 'guest', companyIds: c.id, active: 'true',
        phone: contact.phone, business: contact.business, city: contact.city, contactEmail: contact.contactEmail, source: 'guest',
        registeredAt: nowIso(), lastLogin: nowIso(), logins: 1 };
      store.append('Users', u);
      log(ctx, c.id, 'Guest ' + (contact.contactEmail || contact.phone), 'guest started');
    } else {
      if (contact.name) {
        store.update('Users', function (r) { return lower(r.email) === lower(u.email); }, function (r) {
          ['name', 'phone', 'business', 'city', 'contactEmail'].forEach(function (k) { if (contact[k]) r[k] = contact[k]; });
          return r;
        });
      }
      touchLogin(ctx, u);
    }
    return whoami(ctx, getUser(store, ctx.email));
  }

  // Registration: Google sign-in plus contact details. Creates the business and its company (free plan).
  function register(ctx, p) {
    if (ctx.guest || !ctx.email) throw err('Sign in with Google to register', 'bad_request');
    var store = ctx.store, u = getUser(store, ctx.email);
    var contact = { name: str(p.name || ctx.name).trim(), phone: str(p.phone).trim(), business: str(p.business).trim(), city: str(p.city).trim(),
      contactEmail: lower(p.contactEmail || ctx.email), website: str(p.website).trim(), language: p.language, currency: p.currency };
    contactCheck(contact);
    if (!contact.business) throw err('Please enter your business name', 'bad_request');
    if (u) {
      // Already registered: just update the contact details.
      store.update('Users', function (r) { return lower(r.email) === lower(u.email); }, function (r) {
        ['name', 'phone', 'business', 'city', 'contactEmail'].forEach(function (k) { if (contact[k]) r[k] = contact[k]; });
        return r;
      });
      return whoami(ctx, getUser(store, ctx.email));
    }
    if (ctx.registrationOpen === false) throw err('Registration is closed on this site', 'forbidden');
    var cid = '';
    // A guest who registers keeps the quotes made before registering.
    if (p.guestKey) {
      var g = getUser(store, guestEmail(p.guestKey));
      if (g && g.role === 'guest' && str(g.companyIds)) {
        cid = str(g.companyIds).split(',')[0];
        store.update('Companies', function (r) { return str(r.id) === cid; }, function (r) {
          r.plan = 'free'; r.name = contact.business; if (contact.phone) r.phone = contact.phone;
          r.email = contact.contactEmail; if (contact.website) r.website = contact.website; return r;
        });
        store.remove('Users', function (r) { return lower(r.email) === lower(g.email); });
        log(ctx, cid, 'Guest ' + g.email + ' became ' + ctx.email, 'registered from guest');
      }
    }
    if (!cid) {
      var c = newCompanyRow(contact, 'free');
      store.append('Companies', c);
      addCompanyDefaults(store, c);
      cid = c.id;
    }
    u = { email: lower(ctx.email), name: contact.name, initials: initialsOf(contact.name), role: 'admin', companyIds: cid, active: 'true',
      phone: contact.phone, business: contact.business, city: contact.city, contactEmail: contact.contactEmail, source: 'google',
      registeredAt: nowIso(), lastLogin: nowIso(), logins: 1 };
    store.append('Users', u);
    log(ctx, cid, 'User ' + u.email, 'registered');
    return whoami(ctx, u);
  }

  function whoami(ctx, user) {
    return { user: user, canCreate: user.role === 'owner',
      companies: userCompanies(ctx.store, user).map(function (c) { return { id: c.id, name: c.name, logoUrl: c.logoUrl, plan: c.plan || 'free' }; }) };
  }

  function requireCompany(ctx, user, cid) {
    if (!cid) throw err('No company selected', 'bad_request');
    var ok = userCompanies(ctx.store, user).some(function (c) { return str(c.id) === str(cid); });
    if (!ok) throw err('You do not have access to this company', 'forbidden');
  }
  function requireRole(user, roles) {
    if (roles.indexOf(user.role) < 0) throw err('Your role (' + user.role + ') cannot do this', 'forbidden');
  }
  function initialsOf(name) {
    return str(name).split(/[\s@.]+/).filter(Boolean).slice(0, 2).map(function (s) { return s[0].toUpperCase(); }).join('');
  }
  function log(ctx, cid, record, action) {
    ctx.store.append('Log', { timestamp: new Date().toISOString(), user: ctx.email, companyId: cid, record: record, action: action });
  }

  // ---------- Company configuration ----------
  function loadCompany(store, cid) {
    var company = store.read('Companies').filter(function (c) { return str(c.id) === str(cid); })[0];
    if (!company) throw err('Company not found', 'not_found');
    var settings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
    byCompany(store.read('Settings'), cid).forEach(function (r) { settings[r.key] = parseJSON(r.value, r.value); });
    var lists = JSON.parse(JSON.stringify(DEFAULT_LISTS)), seen = {};
    byCompany(store.read('Lists'), cid)
      .sort(function (a, b) { return num(a.order) - num(b.order); })
      .forEach(function (r) {
        if (!seen[r.list]) { lists[r.list] = []; seen[r.list] = true; }
        lists[r.list].push(str(r.value));
      });
    return {
      company: company,
      settings: settings,
      lists: lists,
      taxRates: byCompany(store.read('TaxRates'), cid),
      currencies: byCompany(store.read('Currencies'), cid)
    };
  }

  function saveCompany(ctx, user, p) {
    var store = ctx.store, c = p.company || {}, cid = str(c.id);
    if (!cid) {
      if (user.role !== 'owner') throw err('Only an owner can create companies', 'forbidden');
      cid = uid('C');
      c.id = cid;
      // Companies the owner creates default to paid.
      c.plan = PLANS.indexOf(c.plan) >= 0 ? c.plan : 'paid';
      store.append('Companies', pick(c, SCHEMA.Companies));
    } else {
      requireCompany(ctx, user, cid);
      requireRole(user, ['owner', 'admin', 'guest']);
      var existing = store.read('Companies').filter(function (r) { return str(r.id) === cid; })[0] || {};
      // Only the owner can change the plan.
      if (user.role !== 'owner' || PLANS.indexOf(c.plan) < 0) c.plan = existing.plan || 'free';
      // Guests print with the directory branding: no own logo, colors or font.
      if (user.role === 'guest') { c.logoUrl = ''; c.primaryColor = existing.primaryColor; c.accentColor = existing.accentColor; c.font = existing.font; c.plan = 'guest'; }
      store.update('Companies', function (r) { return str(r.id) === cid; }, function () { return pick(c, SCHEMA.Companies); });
    }
    if (p.settings) {
      Object.keys(p.settings).forEach(function (key) {
        var val = p.settings[key];
        var value = typeof val === 'object' ? JSON.stringify(val) : str(val);
        var exists = store.read('Settings').some(function (r) { return str(r.companyId) === cid && r.key === key; });
        if (exists) store.update('Settings', function (r) { return str(r.companyId) === cid && r.key === key; }, function (r) { r.value = value; return r; });
        else store.append('Settings', { companyId: cid, key: key, value: value });
      });
    }
    if (p.lists) {
      store.remove('Lists', function (r) { return str(r.companyId) === cid; });
      Object.keys(p.lists).forEach(function (list) {
        (p.lists[list] || []).forEach(function (v, i) { store.append('Lists', { companyId: cid, list: list, value: str(v), order: i + 1 }); });
      });
    }
    if (p.taxRates) {
      store.remove('TaxRates', function (r) { return str(r.companyId) === cid; });
      p.taxRates.forEach(function (t) { t.companyId = cid; store.append('TaxRates', pick(t, SCHEMA.TaxRates)); });
    }
    if (p.currencies) {
      store.remove('Currencies', function (r) { return str(r.companyId) === cid; });
      p.currencies.forEach(function (t) { t.companyId = cid; store.append('Currencies', pick(t, SCHEMA.Currencies)); });
    }
    log(ctx, cid, 'Company', 'saved');
    return loadCompany(store, cid);
  }

  // ---------- Counters ----------
  function nextCounter(store, cid, series, dateIso, reset) {
    var period = reset === 'yearly' ? str(dateIso).slice(0, 4) : 'all';
    var match = function (r) { return str(r.companyId) === str(cid) && r.series === series && str(r.period) === period; };
    var row = store.read('Counters').filter(match)[0], n;
    if (row) { n = num(row.last) + 1; store.update('Counters', match, function (r) { r.last = n; return r; }); }
    else { n = 1; store.append('Counters', { companyId: cid, series: series, period: period, last: n }); }
    return n;
  }

  // ---------- Quotes ----------
  function latestQuotes(store, cid) {
    var latest = {};
    byCompany(store.read('Quotes'), cid).forEach(function (q) {
      var k = str(q.quoteNo);
      if (!latest[k] || num(q.rev) > num(latest[k].rev)) latest[k] = q;
    });
    return Object.keys(latest).map(function (k) { return latest[k]; })
      .sort(function (a, b) { return str(b.date).localeCompare(str(a.date)) || str(b.quoteNo).localeCompare(str(a.quoteNo)); });
  }
  function getQuote(store, cid, quoteNo, rev) {
    var all = byCompany(store.read('Quotes'), cid).filter(function (q) { return str(q.quoteNo) === str(quoteNo); });
    if (!all.length) throw err('Quote not found', 'not_found');
    var revs = all.map(function (q) { return num(q.rev); }).sort(function (a, b) { return a - b; });
    var r = (rev === undefined || rev === null || rev === '') ? revs[revs.length - 1] : num(rev);
    var q = all.filter(function (x) { return num(x.rev) === r; })[0];
    if (!q) throw err('Revision not found', 'not_found');
    q = JSON.parse(JSON.stringify(q));
    q.fields = parseJSON(q.fields, {});
    q.lines = byCompany(store.read('QuoteLines'), cid)
      .filter(function (l) { return str(l.quoteNo) === str(quoteNo) && num(l.rev) === r; })
      .sort(function (a, b) { return num(a.line) - num(b.line); });
    q.revisions = revs;
    return q;
  }
  function displayQuoteNo(settings, q) {
    // Quote numbers are stored as the base number; the revision is shown per the pattern.
    var m = str(settings.quotePattern).match(/([-_ .\/]?)\{REV\}/);
    return m ? str(q.quoteNo) + m[1] + pad(q.rev, 2) : str(q.quoteNo);
  }

  function saveQuote(ctx, user, cid, p) {
    var store = ctx.store, cfg = loadCompany(store, cid), s = cfg.settings;
    var q = p.quote || {}, lines = calcLines(p.lines);
    var t = calcTotals(lines, q.discountPct, q.taxRate, s.taxMode);
    var now = new Date().toISOString();
    var rev = 0, isNew = !q.quoteNo;
    if (isNew) {
      if (user.role === 'guest') {
        var day = isoDate(new Date());
        var made = store.read('Log').filter(function (r) { return str(r.companyId) === cid && r.action === 'created' && str(r.timestamp).slice(0, 10) === day; }).length;
        if (made >= (num(ctx.guestDailyLimit) || 30)) throw err('Daily limit of quotes without registration reached. Register for free to continue.', 'limit');
      }
      q.date = q.date || isoDate(new Date());
      var n = nextCounter(store, cid, 'quote', q.date, s.counterReset);
      q.quoteNo = baseNumber(s.quotePattern, n, q.date, user.initials);
    } else {
      var current = getQuote(store, cid, q.quoteNo);
      if (current.status === 'Invoiced') throw err('This quote was already invoiced and is locked', 'locked');
      rev = num(current.rev);
      // Editing a quote that was already sent creates a new revision.
      if (current.status !== 'Draft' || p.newRevision) { rev = rev + 1; q.status = 'Draft'; }
    }
    var row = pick(q, SCHEMA.Quotes);
    row.companyId = cid; row.rev = rev;
    row.expiry = q.expiry || addDays(q.date, s.validityDays);
    row.fields = JSON.stringify(q.fields || {});
    row.subtotal = t.subtotal; row.discount = t.discount; row.tax = t.tax; row.total = t.total;
    row.status = q.status || 'Draft';
    row.createdBy = row.createdBy || ctx.email; row.updated = now;
    var match = function (r) { return str(r.companyId) === cid && str(r.quoteNo) === str(q.quoteNo) && num(r.rev) === rev; };
    if (store.read('Quotes').some(match)) store.update('Quotes', match, function () { return row; });
    else store.append('Quotes', row);
    store.remove('QuoteLines', function (l) { return str(l.companyId) === cid && str(l.quoteNo) === str(q.quoteNo) && num(l.rev) === rev; });
    lines.forEach(function (l) { l.companyId = cid; l.quoteNo = q.quoteNo; l.rev = rev; store.append('QuoteLines', pick(l, SCHEMA.QuoteLines)); });
    log(ctx, cid, 'Quote ' + q.quoteNo + ' rev ' + rev, isNew ? 'created' : 'saved');
    return getQuote(store, cid, q.quoteNo, rev);
  }

  function setQuoteStatus(ctx, cid, quoteNo, status) {
    if (QUOTE_STATUSES.indexOf(status) < 0 || status === 'Invoiced') throw err('Invalid status', 'bad_request');
    var q = getQuote(ctx.store, cid, quoteNo);
    if (q.status === 'Invoiced') throw err('This quote was already invoiced and is locked', 'locked');
    ctx.store.update('Quotes', function (r) { return str(r.companyId) === str(cid) && str(r.quoteNo) === str(quoteNo) && num(r.rev) === num(q.rev); },
      function (r) { r.status = status; r.updated = new Date().toISOString(); return r; });
    log(ctx, cid, 'Quote ' + quoteNo, 'status ' + status);
    return getQuote(ctx.store, cid, quoteNo);
  }

  // ---------- Invoices ----------
  function getInvoice(store, cid, invoiceNo) {
    var inv = byCompany(store.read('Invoices'), cid).filter(function (i) { return str(i.invoiceNo) === str(invoiceNo); })[0];
    if (!inv) throw err('Invoice not found', 'not_found');
    inv = JSON.parse(JSON.stringify(inv));
    inv.fields = parseJSON(inv.fields, {});
    inv.lines = byCompany(store.read('InvoiceLines'), cid).filter(function (l) { return str(l.invoiceNo) === str(invoiceNo); })
      .sort(function (a, b) { return num(a.line) - num(b.line); });
    inv.payments = byCompany(store.read('Payments'), cid).filter(function (p) { return str(p.invoiceNo) === str(invoiceNo); });
    return inv;
  }

  function convertToInvoice(ctx, user, cid, quoteNo) {
    var store = ctx.store, s = loadCompany(store, cid).settings;
    var q = getQuote(store, cid, quoteNo);
    if (q.status === 'Invoiced') throw err('Already invoiced as ' + q.invoiceNo, 'locked');
    if (q.status !== 'Accepted') throw err('Mark the quote as Accepted before converting it', 'bad_request');
    var date = isoDate(new Date());
    var n = nextCounter(store, cid, 'invoice', date, s.counterReset);
    var invoiceNo = formatNumber(s.invoicePattern, n, date, 0, user.initials);
    var inv = pick(q, SCHEMA.Invoices);
    inv.companyId = cid; inv.invoiceNo = invoiceNo; inv.quoteNo = displayQuoteNo(s, q);
    inv.date = date; inv.dueDate = addDays(date, s.invoiceDueDays);
    inv.fields = JSON.stringify(q.fields || {});
    inv.paid = 0; inv.balance = q.total; inv.status = 'Issued';
    inv.createdBy = ctx.email; inv.updated = new Date().toISOString();
    store.append('Invoices', inv);
    q.lines.forEach(function (l) {
      store.append('InvoiceLines', { companyId: cid, invoiceNo: invoiceNo, line: l.line, description: l.description, unitCost: l.unitCost, qty: l.qty, unit: l.unit, amount: l.amount });
    });
    store.update('Quotes', function (r) { return str(r.companyId) === cid && str(r.quoteNo) === str(quoteNo) && num(r.rev) === num(q.rev); },
      function (r) { r.status = 'Invoiced'; r.invoiceNo = invoiceNo; r.updated = inv.updated; return r; });
    log(ctx, cid, 'Invoice ' + invoiceNo, 'created from quote ' + quoteNo);
    return getInvoice(store, cid, invoiceNo);
  }

  function refreshInvoiceBalance(store, cid, invoiceNo) {
    var inv = getInvoice(store, cid, invoiceNo);
    var paid = round2(inv.payments.reduce(function (s, p) { return s + num(p.amount); }, 0));
    var balance = round2(num(inv.total) - paid);
    var status = inv.status === 'Cancelled' ? 'Cancelled' : (balance <= 0 ? 'Paid' : (paid > 0 ? 'Partially paid' : 'Issued'));
    store.update('Invoices', function (r) { return str(r.companyId) === str(cid) && str(r.invoiceNo) === str(invoiceNo); },
      function (r) { r.paid = paid; r.balance = balance; r.status = status; r.updated = new Date().toISOString(); return r; });
    return getInvoice(store, cid, invoiceNo);
  }

  // ---------- Field labels (shared by screens, print and email) ----------
  var FIELD_LABELS = {
    salesperson: { en: 'Salesman', es: 'Vendedor' },
    customerId: { en: 'Customer ID', es: 'ID cliente' },
    paymentTerms: { en: 'Payment Terms', es: 'Condiciones de pago' },
    date: { en: 'Date', es: 'Fecha' },
    attn: { en: 'Attn', es: 'Dirigido a' },
    fob: { en: 'F.O.B.', es: 'L.A.B.' },
    shippingMethod: { en: 'Shipping Method', es: 'Método de envío' },
    shippingAccount: { en: 'Shipping Account', es: 'Cuenta de envío' },
    email: { en: 'Email', es: 'Correo' },
    shippingCarrier: { en: 'Shipping Carrier', es: 'Paquetería' },
    trackingNumber: { en: 'Tracking Number', es: 'Número de guía' },
    phone: { en: 'Phone', es: 'Teléfono' },
    delivery: { en: 'Delivery', es: 'Entrega' },
    leadTime: { en: 'Lead Time', es: 'Tiempo de entrega' },
    expiry: { en: 'Expiration date', es: 'Válida hasta' },
    service: { en: 'Service', es: 'Servicio' },
    expectedDate: { en: 'Expected date', es: 'Fecha esperada' },
    advancePayment: { en: 'Payment in advance required', es: 'Anticipo requerido' }
  };
  var FIELD_DEFAULT_HIDDEN = { fob: true, shippingAccount: true, trackingNumber: true };
  function fieldShown(settings, key) {
    var f = (settings.fields || {})[key];
    return f && f.show !== undefined ? !!f.show : !FIELD_DEFAULT_HIDDEN[key];
  }
  function fieldLabel(settings, key, lang) {
    var f = (settings.fields || {})[key];
    return (f && f.label && f.label[lang]) || (FIELD_LABELS[key] ? FIELD_LABELS[key][lang] : key);
  }

  // ---------- Email version of a quote or invoice ----------
  // Built from tables and inline styles so it reads well in Gmail, Outlook and phones.
  var MAIL_T = {
    en: { quotation: 'Quotation', invoice: 'Invoice', billTo: 'Bill To', shipTo: 'Ship To', same: 'Same as billing address',
      line: 'Line', description: 'Description', unitCost: 'Unit Cost', qty: 'Qty', unit: 'Unit', amount: 'Amount', subtotal: 'Subtotal',
      discount: 'Discount', tax: 'Tax', total: 'Total', paid: 'Paid', balance: 'Balance due', dueDate: 'Due date', notes: 'Notes / Restrictions',
      questions: 'Questions? Contact', phone: 'Phone', email: 'Email', website: 'Website', currency: 'Currency', words: 'Total with letter',
      preview: 'Your {doc} #{no} from {co}', payment: 'Payment details', made: 'Free quotation made with', cta: 'Create your own free quotes' },
    es: { quotation: 'Cotización', invoice: 'Factura', billTo: 'Facturar a', shipTo: 'Enviar a', same: 'Misma que facturación',
      line: 'Línea', description: 'Descripción', unitCost: 'Costo unitario', qty: 'Cant.', unit: 'Unidad', amount: 'Monto', subtotal: 'Subtotal',
      discount: 'Descuento', tax: 'Impuesto', total: 'Total', paid: 'Pagado', balance: 'Saldo', dueDate: 'Vencimiento', notes: 'Notas / Restricciones',
      questions: '¿Dudas? Escriba a', phone: 'Teléfono', email: 'Correo', website: 'Sitio web', currency: 'Moneda', words: 'Total con letra',
      preview: 'Su {doc} #{no} de {co}', payment: 'Datos de pago', made: 'Cotización gratuita hecha con', cta: 'Crea tus cotizaciones gratis' }
  };
  function h(v) {
    return str(v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function nl(v) { return h(v).replace(/\n/g, '<br>'); }
  var MON = { en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], es: ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'] };
  function dmy(iso, lang) {
    var p = str(iso).slice(0, 10).split('-');
    return p.length < 3 ? (str(iso) || '-') : p[2] + '-' + MON[lang][Number(p[1]) - 1] + '-' + p[0].slice(2);
  }
  function fmtMoney(n, lang) {
    var v = round2(n), neg = v < 0, parts = Math.abs(v).toFixed(2).split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-$' : '$') + parts.join('.');
  }
  // cfg = loadCompany result, doc = quote or invoice with lines, brand = {name, website, logoUrl, signupUrl} or null
  function emailDocument(cfg, doc, type, brand, message) {
    var c = cfg.company, s = cfg.settings, lang = doc.language === 'en' ? 'en' : (doc.language === 'es' ? 'es' : (c.language === 'en' ? 'en' : 'es'));
    var T = MAIL_T[lang], accent = c.accentColor || '#c00000', primary = c.primaryColor || '#1f3a5f', f = doc.fields || {};
    var no = type === 'invoice' ? doc.invoiceNo : displayQuoteNo(s, doc);
    var docName = type === 'invoice' ? T.invoice : T.quotation;
    var subject = (c.name ? c.name + ' ' : '') + docName + ' #' + no;
    var cell = 'padding:4px 8px 4px 0;font-size:13px;line-height:1.4;vertical-align:top;';
    function val(k) {
      if (k === 'date' || k === 'expiry') return dmy(doc[k], lang);
      if (k === 'expectedDate') return f[k] ? dmy(f[k], lang) : '-';
      if (k === 'salesperson' || k === 'attn') return str(doc[k]) || '-';
      return str(f[k]) || '-';
    }
    var keys = HEADER_FIELDS.filter(function (k) { return (fieldShown(s, k) || k === 'date' || k === 'salesperson') && !(type === 'invoice' && k === 'expiry'); })
      .filter(function (k) { return val(k) !== '-'; });
    var fieldRows = '';
    for (var i = 0; i < keys.length; i += 2) {
      fieldRows += '<tr>' + [keys[i], keys[i + 1]].map(function (k) {
        return k ? '<td style="' + cell + 'width:22%;"><strong>' + h(fieldLabel(s, k, lang)) + ':</strong></td><td style="' + cell + 'width:28%;color:#555;">' + h(val(k)) + '</td>'
          : '<td></td><td></td>';
      }).join('') + '</tr>';
    }
    if (type === 'invoice') fieldRows += '<tr><td style="' + cell + '"><strong>' + T.dueDate + ':</strong></td><td style="' + cell + 'color:#555;">' + dmy(doc.dueDate, lang) + '</td><td></td><td></td></tr>';
    var th = 'padding:10px 8px;border:1px solid #dddddd;font-size:13px;background:#f8f8f8;';
    var td = 'padding:10px 8px;border:1px solid #dddddd;font-size:13px;vertical-align:top;';
    var lines = (doc.lines || []).map(function (l) {
      return '<tr><td style="' + td + 'text-align:center;">' + h(l.line) + '</td><td style="' + td + '">' + nl(l.description) + '</td>' +
        '<td style="' + td + 'text-align:right;white-space:nowrap;">' + fmtMoney(l.unitCost) + '</td><td style="' + td + 'text-align:center;white-space:nowrap;">' + h(l.qty) + ' ' + h(l.unit) + '</td>' +
        '<td style="' + td + 'text-align:right;white-space:nowrap;">' + fmtMoney(l.amount) + '</td></tr>';
    }).join('');
    var tot = function (label, v, strong) {
      if (strong) return '<tr><td colspan="2" style="height:8px;line-height:8px;font-size:1px;">&nbsp;</td></tr>' + tot0(label, v, strong);
      return tot0(label, v, strong);
    };
    var tot0 = function (label, v, strong) {
      return '<tr' + (strong ? ' style="font-size:16px;font-weight:bold;"' : '') + '><td style="padding:' + (strong ? '12px' : '6px') + ' 0 0 0;' + (strong ? 'border-top:2px solid ' + accent + ';' : '') + '">' + (strong ? '' : '<strong>') + h(label) + (strong ? '' : '</strong>') + ':</td>' +
        '<td style="padding:' + (strong ? '12px' : '6px') + ' 0 0 0;text-align:right;white-space:nowrap;' + (strong ? 'border-top:2px solid ' + accent + ';' : '') + '">' + fmtMoney(v) + '</td></tr>';
    };
    var totals = tot(T.subtotal, doc.subtotal) + (num(doc.discount) ? tot(T.discount + ' (' + num(doc.discountPct) + '%)', -num(doc.discount)) : '') +
      (doc.taxName ? tot(doc.taxName + ' (' + num(doc.taxRate) + '%)', doc.tax) : '') + tot(T.total, doc.total, true) +
      (type === 'invoice' ? tot(T.paid, doc.paid) + tot(T.balance, doc.balance, true) : '');
    var brandBlock = brand && brand.name ? '<tr><td style="padding:16px 30px;border-top:1px solid #dddddd;background:#fafafa;text-align:center;font-size:12px;color:#555;">' +
      (brand.logoUrl ? '<img src="' + h(brand.logoUrl) + '" alt="' + h(brand.name) + '" height="40" style="height:40px;width:auto;display:block;margin:0 auto 8px auto;" border="0">' : '') +
      T.made + ' <strong>' + h(brand.name) + '</strong>' + (brand.website ? ' &middot; <a href="' + h(/^https?:/.test(brand.website) ? brand.website : 'https://' + brand.website) + '" style="color:' + primary + ';">' + h(brand.website.replace(/^https?:\/\//, '')) + '</a>' : '') +
      (brand.signupUrl ? '<br><br><a href="' + h(brand.signupUrl) + '" style="display:inline-block;padding:10px 18px;background:' + h(brand.color || primary) + ';color:#ffffff;text-decoration:none;border-radius:6px;font-weight:bold;">' + T.cta + '</a>' : '') +
      '</td></tr>' : '';
    var preview = T.preview.replace('{doc}', docName.toLowerCase()).replace('{no}', no).replace('{co}', c.name || '');
    var html = '<!DOCTYPE html><html lang="' + lang + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>' + h(subject) + '</title></head>' +
      '<body style="margin:0;padding:0;background:#f4f4f4;font-family:Arial,Helvetica,sans-serif;color:#333333;">' +
      '<div style="display:none;font-size:1px;color:#f4f4f4;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;">' + h(preview) + '</div>' +
      '<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="background:#f4f4f4;"><tr><td align="center" style="padding:20px 10px;">' +
      '<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="600" style="max-width:600px;width:100%;background:#ffffff;border:1px solid #dddddd;border-top:4px solid ' + primary + ';">' +
      (message ? '<tr><td style="padding:24px 30px 0 30px;font-size:14px;line-height:1.5;">' + nl(message) + '</td></tr>' : '') +
      '<tr><td style="padding:24px 30px 8px 30px;text-align:center;">' +
        (c.logoUrl ? '<img src="' + h(c.logoUrl) + '" alt="' + h(c.name) + '" width="180" style="max-width:180px;height:auto;display:block;margin:0 auto;" border="0">' : '<div style="font-size:22px;font-weight:bold;color:' + primary + ';">' + h(c.name) + '</div>') + '</td></tr>' +
      '<tr><td style="padding:0 30px 18px 30px;text-align:center;font-size:24px;color:' + accent + ';font-weight:bold;">' + h(docName) + ' #' + h(no) + '</td></tr>' +
      '<tr><td style="padding:0 30px 20px 30px;font-size:14px;line-height:1.5;"><strong>' + h(c.legalName || c.name) + '</strong><br>' + nl(c.address) +
        (c.phone ? '<br>' + T.phone + ': ' + h(c.phone) : '') + (c.email ? '<br>' + T.email + ': <a href="mailto:' + h(c.email) + '" style="color:' + accent + ';">' + h(c.email) + '</a>' : '') +
        (c.website ? '<br>' + T.website + ': <a href="' + h(/^https?:/.test(c.website) ? c.website : 'https://' + c.website) + '" style="color:' + accent + ';">' + h(c.website) + '</a>' : '') + '</td></tr>' +
      '<tr><td style="padding:0 30px 20px 30px;"><table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">' + fieldRows + '</table></td></tr>' +
      '<tr><td style="padding:0 30px 24px 30px;"><table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%"><tr>' +
        '<td style="width:50%;padding:14px;border:1px solid #cccccc;vertical-align:top;font-size:13px;line-height:1.5;"><strong>' + T.billTo + ':</strong><br>' + h(doc.clientName) + '<br>' + nl(doc.billTo) + '</td>' +
        '<td style="width:50%;padding:14px;border:1px solid #cccccc;vertical-align:top;font-size:13px;line-height:1.5;"><strong>' + T.shipTo + ':</strong><br>' + (str(doc.shipTo).trim() ? nl(doc.shipTo) : T.same) + '</td></tr></table></td></tr>' +
      '<tr><td style="padding:0 30px 16px 30px;"><table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;">' +
        '<tr><th style="' + th + 'text-align:center;">' + T.line + '</th><th style="' + th + 'text-align:left;">' + T.description + '</th><th style="' + th + 'text-align:right;">' + T.unitCost + '</th><th style="' + th + 'text-align:center;">' + T.qty + '</th><th style="' + th + 'text-align:right;">' + T.amount + '</th></tr>' +
        lines + '</table></td></tr>' +
      '<tr><td style="padding:0 30px 24px 30px;font-size:14px;"><table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width:320px;margin-left:auto;">' + totals +
        '<tr><td colspan="2" style="padding:10px 0 0 0;font-style:italic;color:#555;font-size:13px;">' + T.words + ': ' + h(amountInWords(doc.total, doc.currency, lang, s.amountWordsStyle)) + '</td></tr>' +
        '<tr><td colspan="2" style="padding:4px 0 0 0;color:#555;font-size:13px;">' + T.currency + ': ' + h(doc.currency) + '</td></tr></table></td></tr>' +
      (doc.notes ? '<tr><td style="padding:0 30px 24px 30px;font-size:13px;color:' + accent + ';font-style:italic;"><strong>' + T.notes + ':</strong><br>' + nl(doc.notes) + '</td></tr>' : '') +
      (s.bankDetails ? '<tr><td style="padding:0 30px 24px 30px;font-size:13px;"><strong>' + T.payment + ':</strong><br>' + nl(s.bankDetails) + '</td></tr>' : '') +
      (s.showPaymentButton && s.paymentLink ? '<tr><td style="padding:0 30px 24px 30px;text-align:center;"><a href="' + h(s.paymentLink) + '" style="display:inline-block;padding:12px 22px;background:#000;color:#fff;text-decoration:none;border-radius:6px;font-weight:bold;">' + h(s.paymentLabel || 'Pay') + '</a></td></tr>' : '') +
      '<tr><td style="padding:22px 30px;text-align:center;font-size:12px;color:#777777;border-top:1px solid #dddddd;">' + h(c.footer || (lang === 'es' ? '¡Gracias por su preferencia!' : 'Thank you for your business!')) +
        '<br><br>' + h(c.name) + (c.address ? ' | ' + h(str(c.address).replace(/\n/g, ' • ')) : '') +
        (c.email ? '<br>' + T.questions + ' <a href="mailto:' + h(c.email) + '" style="color:' + accent + ';">' + h(c.email) + '</a>' : '') + '</td></tr>' +
      brandBlock +
      '</table></td></tr></table></body></html>';
    // plain-text version for email apps and the "open in my email app" option
    var text = [subject, '', c.name, str(c.address), ''].concat(keys.map(function (k) { return fieldLabel(s, k, lang) + ': ' + val(k); }))
      .concat(['', T.billTo + ': ' + str(doc.clientName), str(doc.billTo), ''])
      .concat((doc.lines || []).map(function (l) { return l.line + '. ' + str(l.description).replace(/\n/g, ' ') + ' | ' + l.qty + ' ' + str(l.unit) + ' x ' + fmtMoney(l.unitCost) + ' = ' + fmtMoney(l.amount); }))
      .concat(['', T.subtotal + ': ' + fmtMoney(doc.subtotal), num(doc.discount) ? T.discount + ': ' + fmtMoney(-num(doc.discount)) : '',
        doc.taxName ? doc.taxName + ' ' + num(doc.taxRate) + '%: ' + fmtMoney(doc.tax) : '', T.total + ': ' + fmtMoney(doc.total) + ' ' + str(doc.currency),
        amountInWords(doc.total, doc.currency, lang, s.amountWordsStyle), '', doc.notes ? T.notes + ': ' + doc.notes : '', brand && brand.name ? T.made + ' ' + brand.name + (brand.website ? ' - ' + brand.website : '') : ''])
      .filter(function (x, i, a) { return !(x === '' && a[i - 1] === ''); }).join('\n');
    return { subject: subject, html: html, text: text, to: str(f.email) };
  }

  function isEmail(v) { return /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(str(v).trim()); }
  function loadDoc(store, cid, type, p) {
    return type === 'invoice' ? getInvoice(store, cid, p.no) : getQuote(store, cid, p.no, p.rev);
  }
  // Directory branding: always for guests; for registered free companies only if the site turns it on.
  function brandFor(ctx, cfg, p) {
    var plan = str(cfg.company.plan || 'free');
    if (plan !== 'guest' && !(ctx.brandFreePlans && plan === 'free')) return null;
    return ctx.brand || p.brand || null;
  }

  // ---------- Action router ----------
  // ctx = { email, name, store, http(url) -> text }
  function handle(action, p, ctx) {
    p = p || {};
    var store = ctx.store;
    if (action === 'guestStart') return guestStart(ctx, p);
    if (action === 'register') return register(ctx, p);
    var user = requireUser(ctx, action);
    var cid = str(p.companyId);
    var needCompany = function () { requireCompany(ctx, user, cid); };

    switch (action) {
      case 'whoami':
        return whoami(ctx, user);

      case 'login':
        touchLogin(ctx, user);
        return whoami(ctx, getUser(store, ctx.email));

      case 'getCompany':
        needCompany(); return loadCompany(store, cid);

      case 'saveCompany':
        return saveCompany(ctx, user, p);

      case 'listUsers':
        requireRole(user, ['owner', 'admin']);
        return store.read('Users').filter(function (u) {
          return user.role === 'owner' || str(u.companyIds).split(',').map(function (s) { return s.trim(); }).indexOf(cid) >= 0;
        });

      case 'saveUser': {
        requireRole(user, ['owner', 'admin']);
        var prev = store.read('Users').filter(function (r) { return lower(r.email) === lower((p.user || {}).email); })[0] || {};
        var u = pick(p.user || {}, SCHEMA.Users);
        u.email = lower(u.email);
        ['phone', 'business', 'city', 'contactEmail', 'source', 'registeredAt', 'lastLogin', 'logins'].forEach(function (k) { if (!str(u[k])) u[k] = prev[k] === undefined ? '' : prev[k]; });
        if (!u.registeredAt) { u.registeredAt = nowIso(); u.source = u.source || 'added by admin'; }
        if (!u.email) throw err('Email is required', 'bad_request');
        if (ROLES.indexOf(u.role) < 0) u.role = 'sales';
        if (prev.role === 'guest') throw err('Guests become users by registering', 'bad_request');
        if (u.role === 'owner' && user.role !== 'owner') throw err('Only an owner can create owners', 'forbidden');
        if (user.role === 'admin') u.companyIds = cid; // admins manage users of their own company only
        u.initials = u.initials || initialsOf(u.name || u.email);
        u.active = u.active === '' ? 'true' : str(u.active);
        var m = function (r) { return lower(r.email) === u.email; };
        if (store.read('Users').some(m)) store.update('Users', m, function () { return u; }); else store.append('Users', u);
        log(ctx, cid, 'User ' + u.email, 'saved');
        return u;
      }

      case 'deleteUser':
        requireRole(user, ['owner', 'admin']);
        if (lower(p.email) === lower(user.email)) throw err('You cannot remove yourself', 'bad_request');
        store.remove('Users', function (r) { return lower(r.email) === lower(p.email); });
        return { ok: true };

      case 'list': {
        needCompany();
        if (['Clients', 'Products'].indexOf(p.table) < 0) throw err('Unknown table', 'bad_request');
        return byCompany(store.read(p.table), cid);
      }

      case 'saveRecord': {
        needCompany();
        var key = { Clients: 'id', Products: 'sku' }[p.table];
        if (!key) throw err('Unknown table', 'bad_request');
        var rec = pick(p.record || {}, SCHEMA[p.table]);
        rec.companyId = cid;
        if (!str(rec[key])) rec[key] = p.table === 'Clients' ? uid('CL') : uid('P');
        var mm = function (r) { return str(r.companyId) === cid && str(r[key]) === str(rec[key]); };
        if (store.read(p.table).some(mm)) store.update(p.table, mm, function () { return rec; }); else store.append(p.table, rec);
        return rec;
      }

      case 'deleteRecord': {
        needCompany();
        var k2 = { Clients: 'id', Products: 'sku' }[p.table];
        if (!k2) throw err('Unknown table', 'bad_request');
        store.remove(p.table, function (r) { return str(r.companyId) === cid && str(r[k2]) === str(p.key); });
        return { ok: true };
      }

      case 'listQuotes':
        needCompany(); return latestQuotes(store, cid);

      case 'getQuote':
        needCompany(); return getQuote(store, cid, p.quoteNo, p.rev);

      case 'saveQuote':
        needCompany(); return store.withLock(function () { return saveQuote(ctx, user, cid, p); });

      case 'setQuoteStatus':
        needCompany(); return setQuoteStatus(ctx, cid, p.quoteNo, p.status);

      case 'convertToInvoice':
        needCompany(); return store.withLock(function () { return convertToInvoice(ctx, user, cid, p.quoteNo); });

      case 'listInvoices':
        needCompany();
        return byCompany(store.read('Invoices'), cid).sort(function (a, b) { return str(b.date).localeCompare(str(a.date)) || str(b.invoiceNo).localeCompare(str(a.invoiceNo)); });

      case 'getInvoice':
        needCompany(); return getInvoice(store, cid, p.invoiceNo);

      case 'updateInvoice': {
        needCompany();
        var inv = getInvoice(store, cid, p.invoiceNo);
        store.update('Invoices', function (r) { return str(r.companyId) === cid && str(r.invoiceNo) === str(p.invoiceNo); }, function (r) {
          if (p.dueDate !== undefined) r.dueDate = p.dueDate;
          if (p.notes !== undefined) r.notes = p.notes;
          if (p.cancel) { requireRole(user, ['owner', 'admin', 'guest']); r.status = 'Cancelled'; }
          r.updated = new Date().toISOString();
          return r;
        });
        log(ctx, cid, 'Invoice ' + inv.invoiceNo, p.cancel ? 'cancelled' : 'updated');
        return getInvoice(store, cid, p.invoiceNo);
      }

      case 'addPayment': {
        needCompany();
        var amt = round2(p.amount);
        if (amt <= 0) throw err('Payment amount must be greater than zero', 'bad_request');
        var invc = getInvoice(store, cid, p.invoiceNo);
        if (invc.status === 'Cancelled') throw err('Invoice is cancelled', 'locked');
        store.append('Payments', { companyId: cid, invoiceNo: p.invoiceNo, date: p.date || isoDate(new Date()), amount: amt, method: str(p.method), note: str(p.note), createdBy: ctx.email });
        log(ctx, cid, 'Invoice ' + p.invoiceNo, 'payment ' + amt);
        return refreshInvoiceBalance(store, cid, p.invoiceNo);
      }

      case 'renderEmail': {
        needCompany();
        var cfgE = loadCompany(store, cid);
        return emailDocument(cfgE, loadDoc(store, cid, p.type, p), p.type, brandFor(ctx, cfgE, p), p.message);
      }

      case 'emailDocument': {
        needCompany();
        if (user.role === 'guest') throw err('Register for free to send quotes by email with your own branding.', 'register_needed');
        if (!ctx.sendMail) throw err('Sending email needs the online version. Use "Open in my email app" instead.', 'unsupported');
        var to = str(p.to).split(/[,;]/).map(function (x) { return x.trim(); }).filter(Boolean);
        var cc = str(p.cc).split(/[,;]/).map(function (x) { return x.trim(); }).filter(Boolean);
        if (!to.length || to.concat(cc).some(function (x) { return !isEmail(x); })) throw err('Check the email addresses', 'bad_request');
        if (to.length + cc.length > 5) throw err('Up to 5 recipients per email', 'bad_request');
        // Daily limit per company protects the shared sending quota.
        var today = isoDate(new Date()), limit = num(ctx.dailyMailLimit) || 50;
        var sentToday = store.read('Log').filter(function (r) { return str(r.companyId) === cid && r.action === 'emailed' && str(r.timestamp).slice(0, 10) === today; }).length;
        if (sentToday >= limit) throw err('Daily email limit reached for this company (' + limit + ')', 'limit');
        var cfgM = loadCompany(store, cid), docM = loadDoc(store, cid, p.type, p);
        var mail = emailDocument(cfgM, docM, p.type, brandFor(ctx, cfgM, p), p.message);
        ctx.sendMail({ to: to.join(','), cc: cc.join(','), subject: mail.subject, html: mail.html, text: mail.text,
          name: cfgM.company.name || 'Quotations', replyTo: cfgM.company.email || ctx.email });
        log(ctx, cid, (p.type === 'invoice' ? 'Invoice ' : 'Quote ') + p.no + ' to ' + to.join(','), 'emailed');
        if (p.type !== 'invoice' && docM.status === 'Draft') setQuoteStatus(ctx, cid, docM.quoteNo, 'Sent');
        return { ok: true, to: to };
      }

      case 'updateRates': {
        needCompany();
        var cfg = loadCompany(store, cid);
        if (!ctx.http) throw err('Automatic rates are not available here', 'unsupported');
        return fetchRates(store, cid, cfg.company.currency, cfg.settings, ctx.http);
      }

      default:
        throw err('Unknown action: ' + action, 'bad_request');
    }
  }

  return {
    SCHEMA: SCHEMA,
    HEADER_FIELDS: HEADER_FIELDS,
    FIELD_LABELS: FIELD_LABELS,
    guestEmail: guestEmail,
    emailDocument: emailDocument,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    DEFAULT_LISTS: DEFAULT_LISTS,
    QUOTE_STATUSES: QUOTE_STATUSES,
    INVOICE_STATUSES: INVOICE_STATUSES,
    ROLES: ROLES,
    PLANS: PLANS,
    handle: handle,
    formatNumber: formatNumber,
    baseNumber: baseNumber,
    displayQuoteNo: displayQuoteNo,
    calcLines: calcLines,
    calcTotals: calcTotals,
    amountInWords: amountInWords,
    addDays: addDays,
    isoDate: isoDate,
    round2: round2
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Engine;
