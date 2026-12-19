/*
 * Quotation System - data access
 * Every page calls API.call(action, params). Depending on QS_CONFIG.mode the call goes to
 * Google Apps Script (web version) or runs the same engine against browser storage (demo).
 */
var API = (function () {
  'use strict';
  var cfg = window.QS_CONFIG || { mode: 'demo' };
  var SESSION_KEY = 'qs_session';

  // ---------- Session (one company at a time) ----------
  var Session = {
    get: function () { try { return JSON.parse(sessionStorage.getItem(SESSION_KEY)) || null; } catch (e) { return null; } },
    set: function (s) { sessionStorage.setItem(SESSION_KEY, JSON.stringify(s)); },
    patch: function (p) { var s = Session.get() || {}; Object.keys(p).forEach(function (k) { s[k] = p[k]; }); Session.set(s); return s; },
    clear: function () { sessionStorage.removeItem(SESSION_KEY); }
  };

  // ---------- Browser store (demo and guest modes, and the base for the Windows version) ----------
  function makeLocalStore(PREFIX) {
    var st = {
      read: function (t) { try { return JSON.parse(localStorage.getItem(PREFIX + t)) || []; } catch (e) { return []; } },
      write: function (t, rows) { localStorage.setItem(PREFIX + t, JSON.stringify(rows)); },
      append: function (t, row) { var r = st.read(t); r.push(JSON.parse(JSON.stringify(row))); st.write(t, r); },
      update: function (t, match, fn) { st.write(t, st.read(t).map(function (r) { return match(r) ? fn(r) : r; })); },
      remove: function (t, match) { st.write(t, st.read(t).filter(function (r) { return !match(r); })); },
      withLock: function (fn) { return fn(); },
      exportAll: function () {
        var out = {};
        Object.keys(Engine.SCHEMA).forEach(function (t) { out[t] = st.read(t); });
        return out;
      },
      importAll: function (data) { Object.keys(Engine.SCHEMA).forEach(function (t) { st.write(t, data[t] || []); }); }
    };
    return st;
  }
  var LocalStore = makeLocalStore('qs_db_');

  function callLocal(action, params, s) {
    return new Promise(function (resolve, reject) {
      try {
        if (action === 'uploadLogo') return resolve({ url: params.dataUrl });
        var ctx = s.guest ? { email: Engine.guestEmail(guestKey(true)), name: '', guest: true, store: LocalStore }
          : { email: s.email, name: s.name, store: LocalStore };
        resolve(JSON.parse(JSON.stringify(Engine.handle(action, params, ctx))));
      } catch (e) {
        if (e.code === 'not_registered' && !/register(\.html)?$/.test(location.pathname)) { location.href = 'register'; return; }
        reject(e);
      }
    });
  }

  // Visitors without an account get a random key kept in this browser; their quotes are saved under it.
  function guestKey(create) {
    var k = localStorage.getItem('qs_guest_key');
    if (!k && create) {
      var b = new Uint8Array(16); crypto.getRandomValues(b);
      k = Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
      localStorage.setItem('qs_guest_key', k);
    }
    return k || '';
  }

  function callGoogle(action, params, s) {
    if (!cfg.apiUrl) return Promise.reject(new Error('The Apps Script URL is missing in assets/config.js'));
    // text/plain avoids a CORS preflight, which Apps Script does not answer.
    return fetch(cfg.apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(s.guest ? { action: action, params: params, guestKey: guestKey(true) } : { action: action, params: params, idToken: s.idToken })
    }).then(function (r) { return r.json(); }).then(function (res) {
      if (!res.ok) {
        var e = new Error(res.error); e.code = res.code;
        if (res.code === 'auth') { Session.clear(); location.href = './?expired=1'; }
        if (res.code === 'not_registered' && !/register(\.html)?$/.test(location.pathname)) location.href = 'register';
        throw e;
      }
      return res.data;
    });
  }

  function call(action, params) {
    var s = Session.get();
    if (!s || !(s.email || s.guest)) { location.href = './'; return Promise.reject(new Error('Not signed in')); }
    params = params || {};
    if (!params.companyId && s.companyId) params.companyId = s.companyId;
    return cfg.mode === 'google' ? callGoogle(action, params, s) : callLocal(action, params, s);
  }

  return { call: call, Session: Session, LocalStore: LocalStore, guestKey: guestKey, mode: cfg.mode };
})();
