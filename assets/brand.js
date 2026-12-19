/*
 * Quotation System - host directory branding
 * Each directory site (for example Santa Fe Tijuana) ships its own branding.js with an encoded
 * payload: directory name, logo, website and sign-up link. Free and guest quotes print this
 * branding in exchange for the free service. Paid companies print without it.
 *
 * Protection: the payload is encoded and signed, the band is drawn on a canvas (not a plain
 * image link), and a watcher puts it back if it is removed or hidden before printing.
 * This stops casual edits. Anything that runs in a browser can be changed by a determined
 * programmer, so the strongest guarantee remains that the quote is printed from your site.
 */
var Brand = (function () {
  'use strict';
  var K = 'qs·brand·2026·v1';

  function fnv(str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return ('0000000' + h.toString(16)).slice(-8);
  }
  function xor(bytes, key) {
    var out = new Uint8Array(bytes.length);
    for (var i = 0; i < bytes.length; i++) out[i] = bytes[i] ^ key.charCodeAt((i * 7 + 3) % key.length) ^ (i & 0xff);
    return out;
  }
  function toB64(bytes) { var s = ''; for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); }
  function fromB64(b64) { var s = atob(b64), out = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out; }

  function encode(obj) {
    var json = JSON.stringify(obj);
    var body = toB64(xor(new TextEncoder().encode(json), K));
    return fnv(json + K) + '.' + body.split('').reverse().join('');
  }
  function decode(token) {
    try {
      var p = String(token || '').split('.');
      var json = new TextDecoder().decode(xor(fromB64(p[1].split('').reverse().join('')), K));
      if (fnv(json + K) !== p[0]) return null;
      return JSON.parse(json);
    } catch (e) { return null; }
  }

  var data = decode(window.QS_BRAND);

  // Should this company's documents carry the directory branding?
  function required(company) {
    var s = (window.API && API.Session.get()) || {};
    var plan = String((company && company.plan) || 'free');
    if (s.guest || plan === 'guest') return true;
    return !!(window.QS_CONFIG && QS_CONFIG.brandFreePlans) && plan !== 'paid';
  }
  function lang(l) { return l === 'en' ? 'en' : 'es'; }
  function text(key, l) {
    var T = {
      madeWith: { en: 'Free quotation made with', es: 'Cotización gratuita hecha con' },
      cta: { en: 'Create your own free quotes', es: 'Crea tus cotizaciones gratis' },
      signin: { en: 'Sign in / Subscribe', es: 'Entrar / Suscribirse' },
      invalid: { en: 'This site’s branding file is missing or was modified. Free quotes cannot be printed.',
        es: 'El archivo de marca del sitio falta o fue modificado. Las cotizaciones gratuitas no se pueden imprimir.' }
    };
    return T[key][lang(l)];
  }

  // Draws the band on a canvas: logo, "made with <directory>", website, call to action.
  function drawBand(canvas, l, done) {
    var W = 1600, H = 150, ctx = canvas.getContext('2d');
    canvas.width = W; canvas.height = H;
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#999999'; ctx.lineWidth = 2; ctx.strokeRect(1, 1, W - 2, H - 2);
    function rest(logoW) {
      var x = 32 + logoW + (logoW ? 32 : 0);
      ctx.fillStyle = '#444'; ctx.font = '28px Arial, sans-serif'; ctx.textBaseline = 'middle';
      ctx.fillText(text('madeWith', l) + ' ' + data.name, x, data.showWebsite && data.website ? 55 : 75);
      if (data.showWebsite && data.website) { ctx.fillStyle = '#1a4d8f'; ctx.font = 'bold 30px Arial, sans-serif'; ctx.fillText(data.website.replace(/^https?:\/\//, ''), x, 100); }
      // call-to-action button on the right
      var label = text('cta', l); ctx.font = 'bold 28px Arial, sans-serif';
      var bw = ctx.measureText(label).width + 56, bx = W - bw - 32;
      ctx.fillStyle = data.color || '#1a4d8f'; ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(bx, 40, bw, 70, 12); else ctx.rect(bx, 40, bw, 70);
      ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillText(label, bx + 28, 76);
      if (done) done({ bx: bx / W, bw: bw / W });
    }
    if (data.logo) {
      var img = new Image();
      img.onload = function () { var h = 110, w = Math.min(420, img.width * h / img.height); ctx.drawImage(img, 32, 20, w, h); rest(w); };
      img.onerror = function () { rest(0); };
      img.src = data.logo;
    } else rest(0);
  }

  // Adds the band to a printed document and keeps it there.
  function protectPrint(container, l) {
    var page = container;
    if (!data) {
      page.innerHTML = '<p style="padding:40px;color:#a12a1f;font-weight:700">' + text('invalid', l) + '</p>';
      window.addEventListener('beforeprint', function () { document.body.style.visibility = 'hidden'; });
      return;
    }
    var id = 'qsb' + Math.random().toString(36).slice(2, 8);
    function build() {
      var wrap = document.createElement('div');
      wrap.id = id;
      wrap.setAttribute('style', 'position:relative;margin-top:14px;display:block;visibility:visible;opacity:1;height:auto;');
      var cv = document.createElement('canvas');
      cv.setAttribute('style', 'width:100%;height:auto;display:block;visibility:visible;opacity:1;');
      wrap.appendChild(cv);
      drawBand(cv, l, function (pos) {
        var a = document.createElement('a');
        a.href = data.signupUrl || data.website || '#'; a.target = '_blank'; a.rel = 'noopener';
        a.setAttribute('aria-label', text('cta', l));
        a.setAttribute('style', 'position:absolute;top:0;bottom:0;left:0;right:0;display:block;');
        wrap.appendChild(a);
      });
      page.appendChild(wrap);
    }
    function ok() {
      var el = document.getElementById(id);
      if (!el || !page.contains(el)) return false;
      var st = getComputedStyle(el), cv = el.querySelector('canvas');
      return st.display !== 'none' && st.visibility !== 'hidden' && Number(st.opacity) > 0.5 && cv && cv.offsetHeight > 20 && getComputedStyle(cv).display !== 'none';
    }
    function ensure() { if (!ok()) { var old = document.getElementById(id); if (old) old.remove(); build(); } }
    build();
    new MutationObserver(function () { setTimeout(ensure, 0); }).observe(document.body, { childList: true, subtree: true, attributes: true });
    window.addEventListener('beforeprint', ensure);
  }

  // Banner on app pages for guests and free plans: directory logo and sign-in / subscribe button.
  function banner(l) {
    if (!data) return '';
    return '<div class="host-banner no-print">' + (data.logo ? '<img src="' + data.logo + '" alt="">' : '') +
      '<span>' + text('madeWith', l) + ' <b>' + App.esc(data.name) + '</b>' + (data.showWebsite && data.website ? ' &middot; ' + App.esc(data.website.replace(/^https?:\/\//, '')) : '') + '</span>' +
      '<a class="btn primary" href="' + App.esc(data.signupUrl || data.website || './') + '">' + text('signin', l) + '</a></div>';
  }

  return { data: data, ok: !!data, drawBand: function (cv, l) { if (data) drawBand(cv, l); }, encode: encode, decode: decode, required: required, protectPrint: protectPrint, banner: banner, text: text };
})();
