import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signOut } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getFirestore, collection, doc, setDoc, writeBatch, serverTimestamp, deleteField, query, orderBy, limit, onSnapshot } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const firebaseConfig = {
  apiKey: 'AIzaSyAZQFSKasHuCwg1I--hrvfT75nQJvdAyxU',
  authDomain: 'citas-e16ea.firebaseapp.com',
  projectId: 'citas-e16ea',
  appId: '1:922843428138:web:1d0df86ffa79eb414a5a53'
};

(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var pad = function (n) { return String(n).padStart(2, '0'); };
  var iso = function (d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  var parse = function (s) { var p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); };
  var todayISO = function () { return iso(new Date()); };
  var addDays = function (s, n) { var d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
  var dayDiff = function (a, b) { return Math.round((parse(b) - parse(a)) / 86400000); };
  var fmtLong = function (d) { return new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long' }).format(d); };
  var fmtFull = function (d) { return new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long', year: 'numeric' }).format(d); };
  var fmtShort = function (d) { return new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }).format(d); };
  var pl = function (n, one, many) { return n === 1 ? one : many; };
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  var ICONS = {
    bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    tv: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
    pin: '<path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    list: '<path d="M4 7l2 2 3-3M4 17l2 2 3-3M13 8h7M13 18h7"/>',
    heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    trash: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    pencil: '<path d="M4 20l4-1 11-11-3-3L5 16l-1 4zM14 6l3 3"/>',
    left: '<path d="M15 5l-7 7 7 7"/>',
    right: '<path d="M9 5l7 7-7 7"/>'
  };
  function icon(name) {
    var s = document.createElement('span');
    s.className = 'ic';
    s.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICONS[name] + '</svg>';
    return s;
  }

  function h(tag, props) {
    var el = document.createElement(tag);
    var p = props || {};
    Object.keys(p).forEach(function (k) {
      var v = p[k];
      if (v == null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) {
      var kids = [].concat(arguments[i]);
      for (var j = 0; j < kids.length; j++) {
        var c = kids[j];
        if (c == null || c === false) continue;
        el.append(c.nodeType ? c : document.createTextNode(String(c)));
      }
    }
    return el;
  }

  var CATS = {
    comida: { l: 'Comida', c: 'var(--amber)' },
    salida: { l: 'Salida', c: 'var(--rose)' },
    descanso: { l: 'Descanso', c: 'var(--sky)' },
    stream: { l: 'Stream', c: 'var(--violet)' },
    casa: { l: 'Casa', c: 'var(--sage)' },
    otro: { l: 'Otro', c: 'var(--ink-3)' }
  };
  var KINDS = { serie: 'Serie', anime: 'Anime', pelicula: 'Película', juego: 'Videojuego' };
  var WSTAT = [['por-ver', 'Por ver'], ['viendo', 'En curso'], ['terminado', 'Terminado']];
  var PSTAT = [['idea', 'Idea'], ['agendada', 'Agendada'], ['hecha', 'Hecha']];
  var IDEAS = ['Cena especial en casa', 'Picnic en el parque', 'Noche de cine', 'Caminata al atardecer', 'Cocinar algo nuevo juntos', 'Noche de juegos', 'Café y libros', 'Maratón en pijama'];
  var WD = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

  var savedMe = 'a';
  try { savedMe = localStorage.getItem('nd-me') || 'a'; } catch (e) {}

  var S = {
    events: [], watch: [], plans: [], todos: [], memories: [], countdowns: [], polls: [], letters: [],
    loaded: {},
    settings: { nameA: 'Gary', nameB: 'Yumi' },
    me: savedMe,
    day: todayISO(), tab: 'hoy', sub: 'cartas',
    evCat: 'comida', wf: 'all', wkf: 'all', tf: 'all', yearly: false, pinLetter: true,
    sagaEdit: null, sagaRename: null, sagaOpen: {}, wView: null, uid: null, armed: null, pickId: null, ties: {}, editingRev: null
  };
  var db = null, auth = null, unsubs = [], armTimer = 0, toastTimer = 0, pickTimer = 0;

  var chains = {};
  function seq(path, fn) {
    var prev = chains[path] || Promise.resolve();
    var next = prev.catch(function () {}).then(fn);
    chains[path] = next;
    return next;
  }
  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 3200);
  }
  function run(fn) {
    if (!db) { toast('Todavía no hay conexión con Firebase.'); return Promise.resolve(false); }
    return Promise.resolve().then(fn).then(function () { return true; }).catch(function (e) {
      var code = e && e.code;
      toast(code === 'permission-denied' ? 'No tienes permiso para guardar. Entra con tu correo.'
        : code === 'resource-exhausted' ? 'Se llegó al límite gratuito de Firebase por hoy.'
        : 'No se pudo guardar. Intenta de nuevo.');
      return false;
    });
  }
  function add(col, data) {
    data.createdAt = Date.now();
    data.by = S.me;
    var ref = doc(collection(db, col));
    var batch = writeBatch(db);
    batch.set(ref, data);
    return commitActivity(batch, stageActivity(batch, col, 'created')).then(function () { return ref; });
  }

  var ACTIVITY_COLLECTION = 'activity';
  var ACTIVITY_LIMIT = 50;
  var ACTIVITY_SECTIONS = {
    events: { item: 'una actividad', tab: 'hoy' },
    watch: { item: 'un título del catálogo', tab: 'ver' },
    plans: { item: 'un plan', tab: 'planes' },
    todos: { item: 'un pendiente', tab: 'pendientes' },
    memories: { item: 'un recuerdo', tab: 'nosotros', sub: 'recuerdos' },
    countdowns: { item: 'una cuenta regresiva', tab: 'nosotros', sub: 'cuenta' },
    polls: { item: 'una votación', tab: 'nosotros', sub: 'votos' },
    letters: { item: 'una cartita', tab: 'nosotros', sub: 'cartas' }
  };
  var ACTIVITY_VERBS = { rate: 'completó', created: 'agregó', updated: 'actualizó', deleted: 'eliminó', completed: 'completó', reopened: 'reabrió' };
  var activityItems = [], activityRead = new Set(), activityReady = false, activityError = false;
  var activityDate = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' });

  function stageActivity(batch, col, action) {
    if (!S.uid || !Object.hasOwn(ACTIVITY_SECTIONS, col)) return;
    var ref = doc(collection(db, ACTIVITY_COLLECTION));
    var actorName = cleanActivityName(S.me === 'a' || S.me === 'b' ? nm(S.me) : '');
    batch.set(ref, { actorUid: S.uid, actorName: actorName, section: col, action: action, at: serverTimestamp() });
    return ref;
  }

  function activityUpdateAction(col, data) {
    var changed = Object.keys(data);
    if (!changed.length || (col === 'watch' && changed.every(function (key) { return key === 'sagaPos' || key === 'saga' || key === 'sagaAt'; })) ||
        (col === 'letters' && changed.every(function (key) { return key === 'pinned'; }))) return '';
    if (col === 'todos' && typeof data.done === 'boolean') return data.done ? 'completed' : 'reopened';
    if ((col === 'watch' && data.status === 'terminado') || (col === 'plans' && data.status === 'hecha') ||
        (col === 'events' && data.done === true)) return 'completed';
    return 'updated';
  }

  function cleanActivityName(name) {
    return typeof name === 'string' ? name.replace(/[\s\p{Cc}\u202A-\u202E\u2066-\u2069]+/gu, ' ').trim().slice(0, 24).trimEnd() : '';
  }

  function activityText(item) {
    if (item.action === 'rate') {
      return item.title ? 'Nyappy marcó «' + item.title + '» como terminado. Ya pueden puntuarlo.'
        : 'Una campaña está lista para puntuar.';
    }
    var sender = cleanActivityName(item.actorName) || 'Tu pareja';
    var verb = item.section === 'letters' && item.action === 'created' ? 'envió' : ACTIVITY_VERBS[item.action];
    return sender + ' ' + verb + ' ' + ACTIVITY_SECTIONS[item.section].item + '.';
  }

  function readActivityIds(uid) {
    try {
      var ids = JSON.parse(localStorage.getItem('nd-activity-read:' + uid) || '[]');
      return new Set(Array.isArray(ids) ? ids : []);
    } catch (e) { return new Set(); }
  }

  function markActivityRead() {
    if (!S.uid || activityItems.every(function (item) { return activityRead.has(item.id); })) return;
    var reads = new Set(activityRead);
    activityItems.forEach(function (item) { reads.add(item.id); });
    activityRead = new Set(Array.from(reads).slice(-ACTIVITY_LIMIT * 2));
    try { localStorage.setItem('nd-activity-read:' + S.uid, JSON.stringify(Array.from(activityRead))); } catch (e) {}
  }

  function renderActivity() {
    var btn = $('#btn-activity'), badge = $('#activity-count');
    var count = activityItems.filter(function (item) { return !activityRead.has(item.id); }).length;
    btn.hidden = !S.uid;
    btn.setAttribute('aria-label', count ? 'Avisos: ' + count + ' sin leer' : 'Avisos');
    badge.textContent = String(count);
    badge.hidden = !count;

    var rows = activityItems.map(function (item) {
      var route = ACTIVITY_SECTIONS[item.section];
      var date = item.at?.toDate?.();
      return h('li', {}, h('button', { type: 'button', onclick: function () {
        setActivityOpen(false);
        if (item.watchId) openGameForRating(item.watchId);
        else goTo(route.tab, route.sub);
      } }, h('span', { text: activityText(item) }),
        date ? h('time', { datetime: date.toISOString(), text: activityDate.format(date) }) : null));
    });
    $('#activity-list').replaceChildren(...rows);
    $('#activity-status').textContent = activityError ? 'No se pudieron cargar los avisos.'
      : !activityReady ? 'Cargando avisos…' : rows.length ? '' : 'Aún no hay avisos.';
    renderDeviceNotifications();
  }

  function renderDeviceNotifications() {
    var btn = $('#btn-activity-device'), help = $('#activity-device-help');
    var permission = 'Notification' in window && 'serviceWorker' in navigator ? Notification.permission : 'unsupported';
    var active = !!S.uid && pushDevice?.uid === S.uid;
    var standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    var needsHomeScreen = WEB_PUSH_WORKER && /iphone|ipad|ipod/i.test(navigator.userAgent) && !standalone;
    btn.disabled = pushBusy;
    btn.hidden = needsHomeScreen || (pushConfig ? !pushSupported() || permission === 'denied' : permission !== 'default');
    btn.textContent = pushConfig && active ? 'Desactivar avisos del teléfono' : 'Activar avisos del dispositivo';
    help.textContent = pushBusy ? 'Actualizando avisos del dispositivo…'
      : needsHomeScreen ? 'En iPhone, agrega Nuestro Día a la pantalla de inicio y ábrelo desde ahí para activar los avisos.'
      : pushConfig && active && permission === 'granted' ? 'Avisos en la barra del teléfono activados.'
      : permission === 'denied' ? 'El navegador bloquea los avisos del dispositivo.'
      : pushConfig && pushSupported() ? 'Actívalos para recibir avisos aunque cierres Nuestro Día.'
      : permission === 'granted' ? 'Avisos del dispositivo activos mientras Nuestro Día esté abierto.'
      : 'Los avisos se guardan aquí aunque tengas la app cerrada.';
  }

  function setActivityOpen(open) {
    var panel = $('#activity-panel');
    panel.hidden = !open;
    $('#btn-activity').setAttribute('aria-expanded', String(open));
    if (open) markActivityRead();
    renderActivity();
  }

  function deliverActivity(items) {
    if (!items.length) return;
    var first = items[0], route = ACTIVITY_SECTIONS[first.section];
    var message = items.length === 1 ? activityText(first) : 'Tienes ' + items.length + ' avisos nuevos en Nuestro Día.';
    if (!document.hidden) { toast(message); return; }
    if (pushConfig && pushDevice?.uid === S.uid && first.action !== 'rate') return;
    if (!('Notification' in window) || Notification.permission !== 'granted' || !('serviceWorker' in navigator)) return;
    var uid = S.uid;
    navigator.serviceWorker.getRegistration().then(function (registration) {
      if (!registration || S.uid !== uid) return;
      return registration.showNotification('Nuestro Día', {
        body: message, icon: 'icons/icon-192.png', badge: 'icons/badge-96.png',
        tag: 'actividad-' + first.id, data: { tab: route.tab, sub: route.sub || '', game: first.watchId || '' }
      });
    }).catch(function () {});
  }

  function loadActivity(uid) {
    var activity = collection(db, ACTIVITY_COLLECTION);
    return onSnapshot(query(activity, orderBy('at', 'desc'), limit(ACTIVITY_LIMIT)),
      { includeMetadataChanges: true }, function (snapshot) {
        if (S.uid !== uid) return;
        var prior = new Set(activityItems.map(function (item) { return item.id; }));
        var rows = snapshot.docs.filter(function (doc) { return !doc.metadata.hasPendingWrites; }).map(function (doc) {
          return { ...doc.data(), id: doc.id };
        }).filter(function (item) {
          return item.actorUid && item.actorUid !== uid && Object.hasOwn(ACTIVITY_SECTIONS, item.section) &&
            Object.hasOwn(ACTIVITY_VERBS, item.action);
        });
        if (snapshot.metadata.fromCache) {
          if (!activityReady) { activityItems = rows; renderActivity(); }
          return;
        }
        activityItems = rows;
        var open = !$('#activity-panel').hidden;
        if (activityReady && !open) deliverActivity(rows.filter(function (item) {
          return !prior.has(item.id) && !activityRead.has(item.id);
        }));
        activityReady = true;
        activityError = false;
        if (open) markActivityRead();
        renderActivity();
      }, function () {
        if (S.uid !== uid) return;
        activityError = true;
        renderActivity();
      });
  }

  function resetActivity(uid) {
    activityItems = [];
    activityRead = uid ? readActivityIds(uid) : new Set();
    activityReady = false;
    activityError = false;
    setActivityOpen(false);
  }

  function setupActivity() {
    var btn = $('#btn-activity'), panel = $('#activity-panel'), root = $('#activity');
    btn.prepend(icon('bell'));
    btn.addEventListener('click', function () { setActivityOpen(panel.hidden); });
    document.addEventListener('click', function (e) {
      if (!panel.hidden && !root.contains(e.target)) setActivityOpen(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !panel.hidden) { setActivityOpen(false); btn.focus(); }
    });
    window.addEventListener('storage', function (e) {
      if (S.uid && e.key === 'nd-activity-read:' + S.uid) {
        activityRead = readActivityIds(S.uid);
        renderActivity();
      }
    });
    $('#btn-activity-device').addEventListener('click', changeDeviceNotifications);
  }


  // Send Firebase tokens only to this deployment.
  var WEB_PUSH_WORKER = 'https://nuestro-dia-push.edgar-lopez-dguez.workers.dev';
  var pushConfig = null;
  var pushDevice = null;
  var pushBusy = false;

  function pushSupported() {
    return 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window;
  }

  function pushOptInKey(uid) { return 'nd-browser-push:' + uid; }

  function savedPushDevice(uid) {
    try { return localStorage.getItem(pushOptInKey(uid)); } catch (e) { return null; }
  }

  function rememberPushDevice(uid, id) {
    try {
      if (id) localStorage.setItem(pushOptInKey(uid), id);
      else localStorage.removeItem(pushOptInKey(uid));
    } catch (e) {}
  }

  function browserPushId() {
    var id = localStorage.getItem('nd-browser-installation');
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem('nd-browser-installation', id);
    }
    return id;
  }

  function decodePublicKey(base64url) {
    return Uint8Array.from(atob(base64url.replace(/-/g, '+').replace(/_/g, '/')), function (char) {
      return char.charCodeAt(0);
    });
  }

  async function registerWebPush(uid) {
    if (!uid || uid !== S.uid || !pushConfig || !pushSupported() || Notification.permission !== 'granted') return;
    var registration = await navigator.serviceWorker.ready;
    var manager = registration.pushManager;
    var key = decodePublicKey(pushConfig);
    var subscription = await manager.getSubscription();
    if (subscription) {
      var currentKey = new Uint8Array(subscription.options.applicationServerKey || []);
      if (key.length !== currentKey.length || key.some(function (byte, i) { return byte !== currentKey[i]; })) {
        await subscription.unsubscribe();
        subscription = null;
      }
    }
    if (!subscription) subscription = await manager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    if (uid !== S.uid) return;

    var id = browserPushId();
    var info = subscription.toJSON();
    await setDoc(doc(db, 'settings', 'browser-push-' + id), {
      kind: 'browser-push', uid: uid, endpoint: info.endpoint,
      p256dh: info.keys.p256dh, auth: info.keys.auth, updatedAt: serverTimestamp()
    });
    if (uid === S.uid) {
      rememberPushDevice(uid, id);
      pushDevice = { uid: uid, id: id };
    }
  }

  async function stopWebPush(uid) {
    var id = pushDevice?.uid === uid ? pushDevice.id : savedPushDevice(uid);
    if (!id) return;
    var registration = await navigator.serviceWorker.getRegistration();
    var subscription = registration && await registration.pushManager.getSubscription();
    if (subscription) await subscription.unsubscribe();
    rememberPushDevice(uid, null);
    if (pushDevice?.uid === uid) pushDevice = null;
    if (navigator.onLine) {
      var batch = writeBatch(db);
      batch.delete(doc(db, 'settings', 'browser-push-' + id));
      await batch.commit();
    }
  }

  async function loadWebPush(uid) {
    if (!WEB_PUSH_WORKER || !pushSupported()) return;
    var response = await fetch(WEB_PUSH_WORKER + '/config', { cache: 'no-store' });
    if (!response.ok) return;
    var config = await response.json();
    if (uid !== S.uid || !/^[A-Za-z0-9_-]{87}$/.test(config.vapidKey)) return;
    pushConfig = config.vapidKey;
    renderDeviceNotifications();
    if (savedPushDevice(uid)) await registerWebPush(uid);
    renderDeviceNotifications();
  }

  async function sendActivityPush(ref, user) {
    if (!WEB_PUSH_WORKER || !ref || !user) return;
    var token = await user.getIdToken();
    var url = WEB_PUSH_WORKER + '/notify/' + encodeURIComponent(ref.id);
    var options = { method: 'POST', headers: { Authorization: 'Bearer ' + token }, keepalive: true, redirect: 'error' };
    var result = await fetch(url, options).catch(function () { return null; });
    if (!result || result.status >= 500) await fetch(url, options);
  }

  function commitActivity(batch, ref) {
    var user = auth?.currentUser;
    return batch.commit().then(function () {
      sendActivityPush(ref, user).catch(function () {});
    });
  }

  async function changeDeviceNotifications() {
    if (pushBusy) return;
    var uid = S.uid;
    pushBusy = true;
    renderDeviceNotifications();
    try {
      if (pushConfig && pushDevice?.uid === uid) {
        await stopWebPush(uid);
      } else {
        var permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
        if (permission === 'granted' && pushConfig) await registerWebPush(uid);
      }
    } catch (e) {
      toast('No se pudo cambiar el aviso del dispositivo. Intenta de nuevo.');
    } finally {
      pushBusy = false;
      renderDeviceNotifications();
    }
  }

  function goTo(tab, sub) {
    var t = $('.tab[data-tab="' + tab + '"]');
    if (t) t.click();
    if (sub) { var c = $('.chip[data-sub="' + sub + '"]'); if (c) c.click(); }
  }
  var gameToRate = null;

  function focusGameForRating() {
    if (!gameToRate) return;
    var target = document.getElementById('watch-item-' + gameToRate);
    if (target) {
      gameToRate = null;
      target.scrollIntoView({ block: 'start' });
      target.focus({ preventScroll: true });
    }
  }

  function openGameForRating(id) {
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) return;
    gameToRate = id;
    S.wkf = 'juego';
    S.wf = 'all';
    goTo('ver');
    renderWatch();
  }

  function setupDeepLink() {
    try {
      var q = new URLSearchParams(location.search);
      if (q.get('juego')) openGameForRating(q.get('juego'));
      else if (q.get('tab')) goTo(q.get('tab'), q.get('sub'));
      if (q.get('wrapped') && wrappedRange().visible && wrappedRange().ready) setTimeout(openWrapped, 1200);
    } catch (e) {}
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', function (ev) {
        if (ev.data && ev.data.type === 'nd-goto') {
          if (ev.data.game) openGameForRating(ev.data.game);
          else goTo(ev.data.tab, ev.data.sub);
        }
      });
    }
  }

  function upd(col, id, data) {
    var p = col + '/' + id;
    return seq(p, function () {
      var batch = writeBatch(db);
      batch.update(doc(db, p), data);
      var action = activityUpdateAction(col, data);
      return commitActivity(batch, action ? stageActivity(batch, col, action) : null);
    });
  }
  function del(col, id) {
    var p = col + '/' + id;
    return seq(p, function () {
      var batch = writeBatch(db);
      batch.delete(doc(db, p));
      return commitActivity(batch, stageActivity(batch, col, 'deleted'));
    });
  }

  function compressImage(file) {
    return new Promise(function (resolve, reject) {
      if (!file) return resolve('');
      var reader = new FileReader();
      reader.onload = function (ev) {
        var img = new Image();
        img.onload = function () {
          var maxW = 800, w = img.width, h = img.height;
          if (w > maxW) { h = Math.round(h * maxW / w); w = maxW; }
          var canvas = document.createElement('canvas');
          canvas.width = w; canvas.height = h;
          var ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', 0.72));
        };
        img.onerror = reject;
        img.src = ev.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function checkBtn(on, fn) {
    return h('button', { type: 'button', class: 'icon-btn ok' + (on ? ' on' : ''), 'aria-pressed': String(!!on), 'aria-label': on ? 'Marcar como pendiente' : 'Marcar como hecha', onclick: fn }, icon('check'));
  }
  function delBtn(col, id) {
    var key = col + '/' + id, armed = S.armed === key;
    return h('button', {
      type: 'button', class: 'icon-btn' + (armed ? ' armed' : ''), 'aria-label': armed ? 'Confirmar borrado' : 'Borrar',
      onclick: function () {
        if (S.armed === key) { S.armed = null; run(function () { return del(col, id); }); renderAll(); return; }
        S.armed = key; renderAll();
        clearTimeout(armTimer);
        armTimer = setTimeout(function () { if (S.armed === key) { S.armed = null; renderAll(); } }, 3000);
      }
    }, armed ? 'Borrar' : icon('trash'));
  }
  function emptyMsg(key, text) { return h('li', { class: 'empty', text: S.loaded[key] ? text : 'Cargando…' }); }
  function nm(k) { return k === 'a' ? S.settings.nameA : k === 'b' ? S.settings.nameB : 'Ambos'; }
  function chip(label, on, fn, extra) {
    return h('button', { type: 'button', class: 'chip' + (on ? ' on' : ''), 'aria-pressed': String(!!on), onclick: fn }, label, extra || null);
  }

  function renderRibbon() {
    var rib = $('#ribbon');
    var now = todayISO();
    var upcoming = S.countdowns.map(function (c) {
      var target = c.date;
      if (c.yearly && target) {
        var curYear = new Date().getFullYear();
        var md = target.slice(5);
        target = curYear + '-' + md;
        if (dayDiff(now, target) < 0) target = (curYear + 1) + '-' + md;
      }
      return { title: c.title, diff: dayDiff(now, target) };
    }).filter(function (c) { return c.diff >= 0; }).sort(function (a, b) { return a.diff - b.diff; });

    if (!upcoming.length) {
      rib.hidden = true;
      return;
    }
    rib.hidden = false;
    var next = upcoming[0];
    rib.replaceChildren(
      next.diff === 0
        ? h('span', {}, '¡Hoy es ', h('b', { text: next.title }), '!')
        : h('span', {}, 'Faltan ', h('b', { text: next.diff + ' ' + pl(next.diff, 'día', 'días') }), ' para ', h('b', { text: next.title }))
    );
  }

  function renderHoy() {
    var d = parse(S.day);
    $('#day-label').textContent = fmtLong(d);
    var week = $('#week');
    week.replaceChildren();
    var dow = (d.getDay() + 6) % 7, start = addDays(S.day, -dow), has = {};
    S.events.forEach(function (e) { has[e.date] = true; });
    for (var i = 0; i < 7; i++) {
      (function (s, i) {
        var dd = parse(s);
        week.append(h('button', {
          type: 'button', class: 'wd' + (s === S.day ? ' on' : '') + (s === todayISO() ? ' is-today' : ''),
          'aria-pressed': String(s === S.day), 'aria-label': fmtLong(dd),
          onclick: function () { S.day = s; renderHoy(); }
        }, h('span', { class: 'wd-n', text: WD[i] }), h('span', { class: 'wd-d', text: dd.getDate() }), h('span', { class: 'wd-dot' + (has[s] ? ' has' : '') })));
      })(addDays(start, i), i);
    }
    var items = S.events.filter(function (e) { return e.date === S.day; })
      .sort(function (a, b) { return (a.time || '').localeCompare(b.time || '') || (a.createdAt || 0) - (b.createdAt || 0); });
    var ul = $('#ev-list');
    ul.replaceChildren();
    if (!items.length) ul.append(emptyMsg('events', 'Nada planeado para este día. Agrega la primera actividad arriba.'));
    items.forEach(function (e) {
      var cat = CATS[e.cat] || CATS.otro;
      ul.append(h('li', { class: 'ev' + (e.done ? ' done' : ''), style: '--cat:' + cat.c },
        h('span', { class: 'ev-time', text: e.time || 'Todo el día' }),
        h('span', { class: 'ev-dot' }),
        h('div', { class: 'ev-body' },
          h('span', { class: 'ev-title', text: e.title }),
          e.note ? h('span', { class: 'ev-note', text: e.note }) : null,
          h('span', { class: 'tag', text: cat.l })),
        h('div', { class: 'row-actions' },
          checkBtn(e.done, function () { run(function () { return upd('events', e.id, { done: !e.done }); }); }),
          delBtn('events', e.id))));
    });
    var done = items.filter(function (e) { return e.done; }).length;
    $('#prog').hidden = !items.length;
    $('#prog-t').textContent = done + ' de ' + items.length + ' ' + pl(items.length, 'hecha', 'hechas');
    $('#prog-b').style.width = items.length ? Math.round(done / items.length * 100) + '%' : '0';
  }

  function buildCats() {
    var box = $('#ev-cats');
    Object.keys(CATS).forEach(function (k) {
      box.append(h('button', {
        type: 'button', role: 'radio', class: 'chip' + (k === S.evCat ? ' on' : ''), 'aria-checked': String(k === S.evCat),
        style: '--cat:' + CATS[k].c, dataset: { k: k },
        onclick: function () {
          S.evCat = k;
          $$('#ev-cats .chip').forEach(function (b) { var on = b.dataset.k === k; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
        }
      }, h('i', { class: 'cdot' }), CATS[k].l));
    });
  }

  /* ============================================================
     BÚSQUEDA (rápida, progresiva, con detección de categoría)
     ------------------------------------------------------------
     Una sola barra para todo. Busca por título en español, inglés
     o romaji (ej. "Koi to Uso" = "Love and Lies").
     Fuentes sin llave (funcionan tal cual):
       Anime        -> AniList (romaji, inglés, nativo y sinónimos)
       Serie        -> TVMaze + iTunes (tienda MX, títulos en español)
       Película     -> iTunes (tienda MX, títulos en español)
       Videojuego   -> CheapShark (PC)
     Opcional: pega una llave gratuita de RAWG para mejores
     resultados de videojuegos (https://rawg.io/apidocs).
     ============================================================ */
  var RAWG_KEY = '';
  // Llave gratis de TMDB (themoviedb.org → Configuración → API). Mejora mucho la búsqueda de películas en español.
  var TMDB_KEY = 'c0c4040a9c629e4f871e96dbf4bdb8ff';
  var SEARCH_TIMEOUT = 5000;
  var DEBOUNCE_MS = 180;
  var MAX_SUGGESTIONS = 8;

  var searchTimer = null;
  var searchCache = {};
  var activeSearch = null;
  var kindAuto = false;      // true cuando la categoría la puso la detección automática
  var currentItems = [];
  var activeIdx = -1;

  function norm(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\p{L}\p{N}\p{M}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  }
  function httpsUrl(u) { return u ? String(u).replace(/^http:\/\//i, 'https://') : ''; }
  function yearOf(s) { var m = /^(\d{4})/.exec(s || ''); return m ? m[1] : ''; }
  function getJson(url, opts) {
    return fetch(url, opts).then(function (r) { return r.ok ? r.json() : null; });
  }

  /* ---------- Fuentes ---------- */
  function srcAnime(q, signal) {
    var gql = 'query($s:String){Page(perPage:5){media(search:$s,type:ANIME,sort:SEARCH_MATCH){' +
      'seasonYear synonyms title{romaji english native} coverImage{large} externalLinks{site type}}}}';
    return getJson('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ query: gql, variables: { s: q } }),
      signal: signal
    }).then(function (d) {
      if (!d || !d.data || !d.data.Page) return null;
      return (d.data.Page.media || []).map(function (m) {
        var t = m.title || {};
        var plats = (m.externalLinks || []).filter(function (l) { return l.type === 'STREAMING' && l.site; })
          .map(function (l) { return l.site; });
        var title = t.english || t.romaji || '';
        var alts = [t.romaji, t.english, t.native].concat(m.synonyms || []).filter(function (x) { return x && x !== title; });
        return {
          title: title,
          aka: t.romaji && t.romaji !== title ? t.romaji : '',
          alts: alts,
          kind: 'anime',
          img: httpsUrl(m.coverImage && m.coverImage.large),
          plats: plats,
          year: m.seasonYear ? String(m.seasonYear) : '',
          src: 'anilist'
        };
      });
    });
  }

  function srcSeries(q, signal) {
    return getJson('https://api.tvmaze.com/search/shows?q=' + encodeURIComponent(q), { signal: signal })
      .then(function (d) {
        if (!Array.isArray(d)) return null;
        return d.slice(0, 4).map(function (s) {
          var sh = s.show || {};
          var plats = [];
          if (sh.webChannel && sh.webChannel.name) plats.push(sh.webChannel.name);
          if (sh.network && sh.network.name) plats.push(sh.network.name);
          var isAnime = (sh.genres || []).indexOf('Anime') !== -1 || (sh.type === 'Animation' && sh.language === 'Japanese');
          return {
            title: sh.name || '',
            kind: isAnime ? 'anime' : 'serie',
            img: httpsUrl(sh.image && (sh.image.medium || sh.image.original)),
            plats: plats,
            year: yearOf(sh.premiered),
            src: 'tvmaze'
          };
        });
      });
  }

  // Series en español (tienda MX). Muestra el nombre de la serie, no el de cada temporada.
  function srcTvItunes(q, signal) {
    var url = 'https://itunes.apple.com/search?media=tvShow&entity=tvSeason&limit=10&country=MX&term=' + encodeURIComponent(q);
    return getJson(url, { signal: signal }).then(function (d) {
      if (!d || !Array.isArray(d.results)) return null;
      var out = [], seen = {};
      d.results.forEach(function (r) {
        var name = r.artistName ||
          String(r.collectionName || '').replace(/,\s*(temporada|season|parte|part|volumen|vol\.?)\s*\d+.*$/i, '');
        var k = norm(name);
        if (!k || seen[k]) return;
        seen[k] = true;
        // Descarta resultados que no se parecen a lo escrito.
        if (matchScore({ title: name }, q) > 2) return;
        var art = httpsUrl(r.artworkUrl100 || '').replace(/\/\d+x\d+bb\.(jpg|png)/, '/300x450bb.$1');
        out.push({ title: name, kind: 'serie', img: art, plats: [], year: yearOf(r.releaseDate), src: 'itunes-tv' });
      });
      return out.slice(0, 3);
    });
  }

  function srcMovies(q, signal) {
    var url = 'https://itunes.apple.com/search?media=movie&entity=movie&limit=8&country=MX&term=' + encodeURIComponent(q);
    return getJson(url, { signal: signal }).then(function (d) {
      if (!d || !Array.isArray(d.results)) return null;
      return d.results.map(function (m) {
        var art = httpsUrl(m.artworkUrl100 || '').replace(/\/\d+x\d+bb\.(jpg|png)/, '/300x450bb.$1');
        return { title: m.trackName || '', kind: 'pelicula', img: art, plats: [], year: yearOf(m.releaseDate), src: 'itunes-movie' };
      });
    });
  }

  function srcMoviesTmdb(q, signal) {
    if (!TMDB_KEY) return Promise.resolve([]);
    var url = 'https://api.themoviedb.org/3/search/movie?include_adult=false&language=es-MX&page=1&api_key=' +
      encodeURIComponent(TMDB_KEY) + '&query=' + encodeURIComponent(q);
    return getJson(url, { signal: signal }).then(function (d) {
      if (!d || !Array.isArray(d.results)) return null;
      return Promise.all(d.results.slice(0, 6).map(function (m) {
        var title = m.title || m.original_title || '';
        var item = {
          title: title,
          aka: m.original_title && m.original_title !== title ? m.original_title : '',
          alts: [m.original_title],
          kind: 'pelicula',
          img: m.poster_path ? 'https://image.tmdb.org/t/p/w300' + m.poster_path : '',
          plats: [],
          year: yearOf(m.release_date),
          src: 'tmdb'
        };
        // Dónde verla en México (suscripción primero; si no hay, renta o compra).
        var purl = 'https://api.themoviedb.org/3/movie/' + m.id + '/watch/providers?api_key=' + encodeURIComponent(TMDB_KEY);
        return getJson(purl, { signal: signal }).then(function (pd) {
          var mx = pd && pd.results && pd.results.MX;
          var list = mx ? (mx.flatrate && mx.flatrate.length ? mx.flatrate : (mx.rent || mx.buy || [])) : [];
          item.plats = list.map(function (x) { return x.provider_name; }).filter(Boolean).slice(0, 4);
          return item;
        }).catch(function () { return item; });
      }));
    });
  }

  function srcGames(q, signal) {
    if (RAWG_KEY) {
      var url = 'https://api.rawg.io/api/games?page_size=4&search_precise=true&key=' + encodeURIComponent(RAWG_KEY) +
        '&search=' + encodeURIComponent(q);
      return getJson(url, { signal: signal }).then(function (d) {
        if (!d || !Array.isArray(d.results)) return null;
        return d.results.map(function (g) {
          var plats = (g.platforms || []).map(function (p) { return p.platform && p.platform.name; }).filter(Boolean);
          return { title: g.name || '', kind: 'juego', img: httpsUrl(g.background_image), plats: plats.slice(0, 3), year: yearOf(g.released) };
        });
      });
    }
    return getJson('https://www.cheapshark.com/api/1.0/games?limit=4&title=' + encodeURIComponent(q), { signal: signal })
      .then(function (d) {
        if (!Array.isArray(d)) return null;
        return d.map(function (g) {
          return { title: g.external || '', kind: 'juego', img: httpsUrl(g.thumb), plats: ['PC'], year: '' };
        });
      });
  }

  var SOURCES = { anime: [srcAnime], serie: [srcSeries, srcTvItunes], pelicula: [srcMoviesTmdb, srcMovies], juego: [srcGames] };

  /* ---------- Relevancia ----------
     0 = igual, 1 = empieza con, 2 = contiene (o tiene todas las palabras), 3 = otro.
     Mira el título y todos sus nombres alternos (romaji, inglés, sinónimos). */
  function matchScore(it, q) {
    var qq = norm(q), toks = qq.split(' '), best = 3;
    if (!qq) return best;
    [it.title].concat(it.alts || []).forEach(function (t) {
      var n = norm(t);
      if (!n) return;
      var sc = n === qq ? 0 : n.indexOf(qq) === 0 ? 1
        : (n.indexOf(qq) !== -1 || toks.every(function (w) { return n.indexOf(w) !== -1; })) ? 2 : 3;
      if (sc < best) best = sc;
    });
    return best;
  }
  function rank(items, q) {
    // Misma relevancia: gana el título más corto (más parecido a lo escrito); luego, el que llegó primero.
    return items.map(function (it, i) { return { it: it, score: matchScore(it, q), len: String(it.title || '').length, i: i }; })
      .sort(function (a, b) {
        return a.score - b.score || (a.score < 3 ? a.len - b.len : 0) || a.i - b.i;
      })
      .map(function (x) { return x.it; });
  }

  /* ---------- Búsqueda progresiva ----------
     onPartial(items, done) se llama cada vez que responde una fuente.
     Devuelve un handle con abort(). */
  function searchProgressive(query, kindHint, onPartial) {
    var q = (query || '').trim();
    var key = norm(q) + '|' + (kindHint || 'auto');
    var ctrl = new AbortController();
    var handle = { dead: false, abort: function () { handle.dead = true; ctrl.abort(); } };

    if (q.length < 2) { onPartial([], true); return handle; }
    if (searchCache[key]) { onPartial(searchCache[key], true); return handle; }

    var kinds = kindHint && SOURCES[kindHint] ? [kindHint] : Object.keys(SOURCES);
    var jobs = [];
    kinds.forEach(function (k) { SOURCES[k].forEach(function (fn) { jobs.push(fn); }); });
    // Si AniList está activo, ignora los animes que TVMaze marca (AniList los trae mejor).
    var dropTvAnime = kinds.indexOf('anime') !== -1;
    var pending = jobs.length, all = [], seen = {}, failed = false;
    var timer = setTimeout(function () { ctrl.abort(); }, SEARCH_TIMEOUT);

    function finishOne(items, ok) {
      if (handle.dead) return;
      if (!ok) failed = true;
      (items || []).forEach(function (it) {
        if (dropTvAnime && it.src === 'tvmaze' && it.kind === 'anime') return;
        var k = norm(it.title) + '|' + it.kind;
        if (!norm(it.title)) return;
        if (seen[k] !== undefined) {           // repetido: completa lo que falte
          var cur = all[seen[k]];
          if (!cur.img && it.img) cur.img = it.img;
          if (!cur.year && it.year) cur.year = it.year;
          if (!(cur.plats && cur.plats.length) && it.plats) cur.plats = it.plats;
          return;
        }
        seen[k] = all.length;
        all.push(it);
      });
      pending--;
      var done = pending === 0;
      var sorted = rank(all, q);
      if (done) {
        clearTimeout(timer);
        if (!failed) searchCache[key] = sorted;
      }
      onPartial(sorted, done);
    }

    jobs.forEach(function (fn) {
      var p;
      try { p = fn(q, ctrl.signal); } catch (e) { p = Promise.reject(e); }
      p.then(
        function (items) { finishOne(items || [], items !== null && items !== undefined); },
        function () { finishOne([], false); }
      );
    });
    return handle;
  }

  // Versión en promesa: espera a que terminen todas las fuentes.
  function fetchAllMatches(query, kindHint) {
    return new Promise(function (resolve) {
      searchProgressive(query, kindHint || null, function (items, done) { if (done) resolve(items); });
    });
  }

  /* ---------- Plataformas detectadas ---------- */
  function setDetectedPlatforms(plats, queryTitle, kind) {
    var box = $('#detected-plats-box'), list = $('#detected-plats');
    list.replaceChildren();
    var unique = [];
    (plats || []).forEach(function (p) { if (p && unique.indexOf(p) === -1) unique.push(p); });

    var animeSites = ['JKanime', 'AnimeFLV', 'MonosChinos'];
    var extra = kind === 'anime' ? animeSites
              : kind === 'juego' ? ['PC', 'Xbox', 'PlayStation', 'Switch']
              : [];
    extra.forEach(function (site) { if (unique.indexOf(site) === -1) unique.push(site); });

    if (!unique.length && !queryTitle) { box.hidden = true; return; }
    box.hidden = false;
    unique.forEach(function (p) {
      var isCustomWeb = animeSites.indexOf(p) !== -1;
      var chipClass = 'chip' + ($('#w-plat').value === p ? ' on' : '');

      if (isCustomWeb && queryTitle) {
        var searchUrl = p === 'JKanime' ? 'https://jkanime.net/es/buscar/?q=' + encodeURIComponent(queryTitle)
                      : p === 'AnimeFLV' ? 'https://animeskak.com/browse?q=' + encodeURIComponent(queryTitle)
                      : 'https://monoschinos.com/animes?q=' + encodeURIComponent(queryTitle);

        list.append(h('a', {
          href: searchUrl,
          target: '_blank',
          rel: 'noopener noreferrer',
          class: chipClass,
          style: 'text-decoration:none;',
          text: p + ' ↗'
        }));
      } else {
        list.append(h('button', {
          type: 'button',
          class: chipClass,
          onclick: function () {
            $('#w-plat').value = p;
            $$('#detected-plats .chip').forEach(function (c) { c.classList.toggle('on', c.textContent === p); });
            toast('Plataforma elegida: ' + p);
          }
        }, p));
      }
    });

    if (queryTitle && kind !== 'juego') {
      list.append(h('a', {
        href: 'https://www.justwatch.com/mx/buscar?q=' + encodeURIComponent(queryTitle),
        target: '_blank', rel: 'noopener noreferrer',
        class: 'chip', style: 'text-decoration:none;border-style:dashed;color:var(--gold)',
        text: 'Verificar en JustWatch MX ↗'
      }));
    }
  }

  /* ---------- Elegir un resultado ---------- */
  function applyPick(it) {
    $('#w-title').value = it.title;
    $('#w-kind').value = it.kind;
    kindAuto = true;
    $('#w-cover').value = it.img || '';
    $('#w-plat').value = (it.plats && it.plats[0]) || '';
    setDetectedPlatforms(it.plats, it.title, it.kind);
    toast('Detectado como ' + (KINDS[it.kind] || it.kind));
  }

  function itemSub(it) {
    return (KINDS[it.kind] || 'Título') + (it.year ? ' · ' + it.year : '') + (it.plats && it.plats[0] ? ' · ' + it.plats[0] : '');
  }
  function placeholderThumb(it) {
    return h('span', { class: 'auto-ph', text: (KINDS[it.kind] || '?').slice(0, 5) });
  }

  // Reparte los lugares entre categorías (cada una aporta su mejor resultado primero),
  // para que las series no tapen a las películas ni a los juegos.
  function diversify(items, max) {
    var groups = {}, order = [];
    items.forEach(function (it) {
      if (!groups[it.kind]) { groups[it.kind] = []; order.push(it.kind); }
      groups[it.kind].push(it);
    });
    var out = [], round = 0;
    while (out.length < max && order.some(function (k) { return groups[k].length > round; })) {
      order.forEach(function (k) { if (out.length < max && groups[k][round]) out.push(groups[k][round]); });
      round++;
    }
    return out;
  }

  /* ---------- Desplegable tipo buscador ---------- */
  function setupAutocomplete() {
    var input = $('#w-title');
    var dropdown = $('#autocomplete-list');
    var kindSel = $('#w-kind');

    function markActive() {
      var els = $$('.auto-item', dropdown);
      els.forEach(function (el, i) { el.classList.toggle('active', i === activeIdx); });
      if (els[activeIdx] && els[activeIdx].scrollIntoView) els[activeIdx].scrollIntoView({ block: 'nearest' });
    }

    function renderDropdown(items, done) {
      currentItems = diversify(items, MAX_SUGGESTIONS);
      activeIdx = -1;
      dropdown.replaceChildren();
      dropdown.hidden = false;
      if (!currentItems.length) {
        dropdown.append(h('div', { class: 'auto-note', text: done ? 'Sin coincidencias. Puedes escribirlo a mano.' : 'Buscando…' }));
        return;
      }
      currentItems.forEach(function (it, i) {
        var thumb = it.img
          ? h('img', { src: it.img, alt: '', loading: 'lazy', onerror: function () { this.replaceWith(placeholderThumb(it)); } })
          : placeholderThumb(it);
        dropdown.append(h('button', {
          type: 'button', class: 'auto-item',
          onmousedown: function (e) { e.preventDefault(); },
          onclick: function () { applyPick(it); dropdown.hidden = true; }
        },
          thumb,
          h('div', { class: 'auto-info' },
            h('span', { class: 'auto-title', text: it.title }),
            it.aka ? h('span', { class: 'auto-aka', text: it.aka }) : null,
            h('span', { class: 'auto-sub', text: itemSub(it) })
          )
        ));
      });
      if (!done) dropdown.append(h('div', { class: 'auto-note', text: 'Buscando más…' }));
    }

    input.addEventListener('input', function () {
      var val = this.value.trim();
      clearTimeout(searchTimer);
      if (activeSearch) activeSearch.abort();
      // Si la categoría la había puesto la detección, vuelve a automático para el nuevo título.
      if (kindAuto) { kindSel.value = 'auto'; kindAuto = false; }
      $('#w-cover').value = '';     // la portada guardada era del título anterior
      if (val.length < 2) { dropdown.hidden = true; return; }
      searchTimer = setTimeout(function () {
        var kind = kindSel.value === 'auto' ? null : kindSel.value;
        activeSearch = searchProgressive(val, kind, renderDropdown);
      }, DEBOUNCE_MS);
    });

    input.addEventListener('keydown', function (e) {
      if (dropdown.hidden) return;
      var n = currentItems.length;
      if (e.key === 'Escape') { dropdown.hidden = true; return; }
      if (!n) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); activeIdx = activeIdx < 0 ? 0 : (activeIdx + 1) % n; markActive(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); activeIdx = activeIdx < 0 ? n - 1 : (activeIdx - 1 + n) % n; markActive(); }
      else if (e.key === 'Enter' && activeIdx >= 0) { e.preventDefault(); applyPick(currentItems[activeIdx]); dropdown.hidden = true; }
    });

    // Si cambias la categoría a mano, deja de ser automática.
    kindSel.addEventListener('change', function () { kindAuto = false; });

    document.addEventListener('click', function (e) {
      if (!input.contains(e.target) && !dropdown.contains(e.target)) dropdown.hidden = true;
    });
  }

  /* ============== FIN BÚSQUEDA ============== */

  function calcMetacritic(w) {
    var sa = typeof w.scoreA === 'number' ? w.scoreA : null;
    var sb = typeof w.scoreB === 'number' ? w.scoreB : null;
    if (sa === null && sb === null && w.rating > 0) {
      sa = w.rating * 20;
    }
    var scores = [sa, sb].filter(function (v) { return v !== null; });
    if (!scores.length) return { avg: null, cls: 'tbd', verdict: 'Sin calificar todavía', sub: 'Cada quien puede poner su nota del 0 al 100' };
    var avg = Math.round(scores.reduce(function (a, b) { return a + b; }, 0) / scores.length);
    var cls = avg >= 75 ? 'green' : avg >= 50 ? 'yellow' : 'red';
    var verdict = avg >= 85 ? 'Obra maestra de pareja' : avg >= 75 ? 'Aclamada por ambos' : avg >= 60 ? 'Entretenida / Recomendable' : avg >= 50 ? 'Opiniones divididas' : 'Decepción compartida';
    var sub = scores.length === 2 ? 'Promedio entre ' + nm('a') + ' (' + sa + ') y ' + nm('b') + ' (' + sb + ')' : 'Falta la calificación de ' + (sa === null ? nm('a') : nm('b'));
    return { avg: avg, cls: cls, verdict: verdict, sub: sub };
  }

  function renderWatch() {
    var kf = $('#w-kind-filters');
    kf.replaceChildren();
    kf.append(chip('Todo ' + S.watch.length, S.wkf === 'all', function () { S.wkf = 'all'; renderWatch(); }));
    Object.keys(KINDS).forEach(function (k) {
      var c = S.watch.filter(function (w) { return (w.kind || 'serie') === k; }).length;
      kf.append(chip(KINDS[k] + 's ' + c, S.wkf === k, function () { S.wkf = k; renderWatch(); }));
    });

    var f = $('#w-filters');
    f.replaceChildren();
    var byKind = S.watch.filter(function (w) { return S.wkf === 'all' || (w.kind || 'serie') === S.wkf; });
    var count = function (s) { return byKind.filter(function (w) { return (w.status || 'por-ver') === s; }).length; };
    f.append(chip('Todos estados ' + byKind.length, S.wf === 'all', function () { S.wf = 'all'; renderWatch(); }));
    WSTAT.forEach(function (s) { f.append(chip(s[1] + ' ' + count(s[0]), S.wf === s[0], function () { S.wf = s[0]; renderWatch(); })); });

    var order = { viendo: 0, 'por-ver': 1, terminado: 2 };
    var list = byKind.filter(function (w) { return S.wf === 'all' || (w.status || 'por-ver') === S.wf; })
      .sort(function (a, b) { return order[a.status || 'por-ver'] - order[b.status || 'por-ver'] || (b.createdAt || 0) - (a.createdAt || 0); });
    var ul = $('#w-list');
    ul.replaceChildren();
    if (!list.length) ul.append(emptyMsg('watch', S.watch.length ? 'No hay títulos con estos filtros.' : 'Agrega series, animes, películas o juegos arriba para armar su catálogo.'));

    function buildItem(w, tag) {
      var status = w.status || 'por-ver', season = w.season || 1, ep = w.ep || 0;
      var mc = calcMetacritic(w);
      var showProgress = status === 'viendo' && (w.kind === 'serie' || w.kind === 'anime');

      var revCard = function (whoKey) {
        var score = whoKey === 'a' ? w.scoreA : w.scoreB;
        var text = whoKey === 'a' ? w.revA : w.revB;
        var isEditing = S.editingRev === (w.id + ':' + whoKey);
        var color = whoKey === 'a' ? 'var(--rose)' : 'var(--sky)';

        var editForm = null;
        if (isEditing) {
          var inpScore = h('input', { type: 'number', min: '0', max: '100', placeholder: '0-100', value: typeof score === 'number' ? score : '' });
          var inpText = h('textarea', { maxlength: '300', placeholder: 'Tu reseña individual…' }, text || '');
          editForm = h('div', { class: 'rev-edit' },
            h('div', { class: 'rev-edit-row' },
              h('span', { class: 'step-l', text: 'Nota (0-100):' }),
              inpScore,
              h('button', {
                type: 'button', class: 'btn sm',
                onclick: function () {
                  var raw = inpScore.value.trim();
                  var val = raw === '' ? null : Math.max(0, Math.min(100, Number(raw)));
                  var patch = {};
                  if (whoKey === 'a') { patch.scoreA = val; patch.revA = inpText.value.trim(); }
                  else { patch.scoreB = val; patch.revB = inpText.value.trim(); }
                  S.editingRev = null;
                  run(function () { return upd('watch', w.id, patch); });
                }
              }, 'Guardar'),
              h('button', { type: 'button', class: 'btn ghost sm', onclick: function () { S.editingRev = null; renderWatch(); } }, 'Cancelar')
            ),
            inpText
          );
        }

        return h('div', { class: 'rev-card' },
          h('div', { class: 'rev-head' },
            h('span', { class: 'rev-who', style: 'color:' + color, text: nm(whoKey) }),
            h('div', { style: 'display:flex;gap:6px;align-items:center' },
              h('span', { class: 'rev-score', text: typeof score === 'number' ? score + ' / 100' : 'Sin nota' }),
              !isEditing ? h('button', {
                type: 'button', class: 'icon-btn', style: 'height:26px;min-width:26px;font-size:.72rem',
                onclick: function () { S.editingRev = w.id + ':' + whoKey; renderWatch(); }
              }, 'Editar') : null
            )
          ),
          text ? h('p', { class: 'rev-text', text: text }) : h('p', { class: 'rev-empty', text: 'Aún no escribe reseña.' }),
          editForm
        );
      };

      return h(tag || 'li', { class: 'w', id: 'watch-item-' + w.id, tabindex: '-1' },
        h('div', { class: 'w-top' },
          w.cover ? h('img', { class: 'w-cover', src: w.cover, alt: w.title }) : h('div', { class: 'w-cover-empty', text: KINDS[w.kind] || 'Título' }),
          h('div', {},
            h('h3', { class: 'w-title', text: w.title }),
            h('p', { class: 'w-meta', text: [KINDS[w.kind] || 'Serie', w.platform].filter(Boolean).join(' · ') }),
            addedText(w) ? h('p', { class: 'w-by' + (addedBy(w) ? ' by-' + w.by : ''), text: addedText(w) }) : null,
            sagaControl(w),
            h('div', { class: 'w-controls', style: 'margin-top:10px' },
              h('div', { class: 'seg', role: 'group', 'aria-label': 'Estado' }, WSTAT.map(function (s) {
                return h('button', { type: 'button', class: 'seg-b' + (status === s[0] ? ' on' : ''), 'aria-pressed': String(status === s[0]),
                  onclick: function () { if (status !== s[0]) run(function () { return upd('watch', w.id, s[0] === 'terminado' ? { status: s[0], finishedAt: Date.now() } : { status: s[0] }); }); } }, s[1]);
              })),
              showProgress ? h('div', { class: 'steps' },
                stepper('Temp', season, 1, function (v) { run(function () { return upd('watch', w.id, { season: v }); }); }),
                stepper('Ep', ep, 0, function (v) { run(function () { return upd('watch', w.id, { ep: v }); }); })) : null
            )
          ),
          delBtn('watch', w.id)
        ),
        status === 'terminado' ? h('div', { class: 'mc-panel' },
          h('div', { class: 'mc-header' },
            h('div', { class: 'mc-badge ' + mc.cls, text: mc.avg !== null ? mc.avg : 'TBD' }),
            h('div', { class: 'mc-summary' },
              h('p', { class: 'mc-verdict', text: mc.verdict }),
              h('p', { class: 'mc-sub', text: mc.sub })
            )
          ),
          h('div', { class: 'mc-reviews' }, revCard('a'), revCard('b'))
        ) : null
      );
    }

    var sagas = {}, placed = {};
    S.watch.forEach(function (w) { if (w.saga) (sagas[w.saga] = sagas[w.saga] || []).push(w); });
    ul.className = 'list mosaic';
    list.forEach(function (w) {
      if (!w.saga) { ul.append(buildTile(w)); return; }
      if (placed[w.saga]) return;
      placed[w.saga] = true;
      ul.append(buildSagaTile(w.saga, sagaOrder(sagas[w.saga], sagaMode(w.saga))));
    });
    if (gameToRate) {
      var gw = S.watch.filter(function (x) { return x.id === gameToRate; })[0];
      if (gw) S.wView = { type: 'item', id: gw.id, back: null };
    }
    renderWatchDialog(buildItem);
    if (S.tab === 'ver' && S.uid) focusGameForRating();
  }

  /* ---------- Mosaicos del catálogo ---------- */
  function statusLabel(st) {
    var f = WSTAT.filter(function (x) { return x[0] === st; })[0];
    return f ? f[1] : '';
  }
  function openView(v) { S.wView = v; renderWatch(); }

  function addedBy(w) { return w.by === 'a' || w.by === 'b'; }
  function addedText(w) {
    var t = addedBy(w) ? 'Agregó ' + nm(w.by) : '';
    if (typeof w.createdAt === 'number' && w.createdAt > 1e11) {
      var d = new Date(w.createdAt).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });
      t = t ? t + ' · ' + d : 'Agregado el ' + d;
    }
    return t;
  }

  function buildTile(w, back) {
    var status = w.status || 'por-ver', mc = calcMetacritic(w);
    var inProg = status === 'viendo' && (w.kind === 'serie' || w.kind === 'anime');
    return h('li', { class: 'tile' },
      h('button', { type: 'button', class: 'tile-btn', 'aria-label': 'Abrir ' + w.title,
        onclick: function () { openView({ type: 'item', id: w.id, back: back || null }); } },
        h('div', { class: 'tile-cover' },
          w.cover ? h('img', { class: 'tile-img', src: w.cover, alt: '', loading: 'lazy' }) : h('div', { class: 'tile-ph', text: KINDS[w.kind] || 'Título' }),
          h('div', { class: 'tile-badges' },
            h('span', { class: 'tile-st st-' + status, text: statusLabel(status) }),
            status === 'terminado' && mc.avg !== null ? h('span', { class: 'tile-sc ' + mc.cls, text: String(mc.avg) }) : null),
          addedBy(w) ? h('span', { class: 'tile-by by-' + w.by, title: 'Agregó ' + nm(w.by), text: nm(w.by).charAt(0).toUpperCase() }) : null,
          inProg ? h('span', { class: 'tile-prog', text: 'T' + (w.season || 1) + ' · E' + (w.ep || 0) }) : null),
        h('div', { class: 'tile-info' },
          h('h3', { class: 'tile-title', text: w.title }),
          h('p', { class: 'tile-meta', text: [KINDS[w.kind] || 'Serie', w.platform].filter(Boolean).join(' · ') }))));
  }

  function buildSagaTile(name, ordered) {
    var done = ordered.filter(function (w) { return w.status === 'terminado'; }).length;
    var covers = ordered.filter(function (w) { return w.cover; }).slice(0, 4).map(function (w) { return w.cover; });
    return h('li', { class: 'tile tile-saga' },
      h('button', { type: 'button', class: 'tile-btn', 'aria-label': 'Abrir saga ' + name,
        onclick: function () { openView({ type: 'saga', name: name }); } },
        h('div', { class: 'tile-cover' },
          covers.length
            ? h('div', { class: 'tile-collage c' + covers.length }, covers.map(function (c) { return h('img', { src: c, alt: '', loading: 'lazy' }); }))
            : h('div', { class: 'tile-ph', text: sagaIcon(name) || name }),
          h('div', { class: 'tile-badges' }, h('span', { class: 'tile-st st-saga', text: (sagaIcon(name) ? sagaIcon(name) + ' ' : '') + ordered.length })),
          h('span', { class: 'tile-bar' }, h('i', { style: 'width:' + Math.round(done * 100 / ordered.length) + '%' }))),
        h('div', { class: 'tile-info' },
          h('h3', { class: 'tile-title', text: name }),
          h('p', { class: 'tile-meta', text: ordered.length + ' ' + pl(ordered.length, 'título', 'títulos') + ' · ' + done + ' ✓' }))));
  }

  /* ---------- Ficha (ventana) de un título o de una saga ---------- */
  var wdKeyBound = false;
  function closeView() { S.wView = null; S.sagaEdit = null; S.sagaRename = null; renderWatch(); }

  function renderWatchDialog(buildItem) {
    var box = document.getElementById('w-dialog');
    if (!box) {
      box = h('div', { id: 'w-dialog', class: 'dlg', hidden: true });
      document.body.append(box);
    }
    if (!wdKeyBound) {
      wdKeyBound = true;
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && S.wView) closeView(); });
    }
    var v = S.wView, item = null, members = null;
    if (v && v.type === 'item') item = S.watch.filter(function (x) { return x.id === v.id; })[0] || null;
    if (v && v.type === 'saga') members = S.watch.filter(function (x) { return x.saga === v.name; });
    if (v && ((v.type === 'item' && !item) || (v.type === 'saga' && !members.length))) { S.wView = v = null; }

    var oldBody = box.querySelector('.dlg-body');
    var key = v ? v.type + ':' + (v.id || v.name) : '';
    var keep = oldBody && box.dataset.key === key ? oldBody.scrollTop : 0;
    box.replaceChildren();
    box.dataset.key = key;
    document.body.classList.toggle('dlg-open', !!v);
    if (!v) { box.hidden = true; return; }
    box.hidden = false;

    var back = item && v.back && item.saga === v.back ? v.back : null;
    var title = item ? item.title : sagaLabel(v.name);
    var body = h('div', { class: 'dlg-body' });
    if (item) body.append(buildItem(item, 'div'));
    else body.append(buildSagaBody(v.name, members));

    box.append(
      h('div', { class: 'dlg-back', onclick: closeView }),
      h('div', { class: 'dlg-panel', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
        h('div', { class: 'dlg-head' },
          back ? h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Volver a la saga', onclick: function () { openView({ type: 'saga', name: back }); } }, '← ' + (sagaIcon(back) || 'Saga')) : null,
          h('p', { class: 'dlg-title', text: title }),
          h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Cerrar', onclick: closeView }, '✕')),
        body));
    body.scrollTop = keep;
  }

  /* ---------- Sagas: agrupar y ordenar (por cola o arrastrando) ---------- */
  var SAGA_EMOJIS = ['📚', '🎬', '🍿', '⭐', '💖', '🎮', '👾', '🌸', '🧙', '🚀', '⚔️', '👻', '🏹', '🦇'];
  function sagaIcon(name) {
    var m = S.settings.sagaMeta && S.settings.sagaMeta[name];
    return m && typeof m.emoji === 'string' ? m.emoji : '📚';
  }
  function sagaLabel(name) { var e = sagaIcon(name); return e ? e + ' ' + name : name; }
  function sagaMode(name) { return (S.settings.sagaModes && S.settings.sagaModes[name]) || 'cola'; }
  function sagaOrder(members, mode) {
    var at = function (w) { return w.sagaAt || w.createdAt || 0; };
    return members.slice().sort(function (a, b) {
      if (mode === 'manual') {
        var pa = typeof a.sagaPos === 'number' ? a.sagaPos : 1e9, pb = typeof b.sagaPos === 'number' ? b.sagaPos : 1e9;
        if (pa !== pb) return pa - pb;
      }
      return at(a) - at(b);
    });
  }
  function sagaNames() {
    var seen = {};
    S.watch.forEach(function (w) { if (w.saga) seen[w.saga] = 1; });
    return Object.keys(seen).sort();
  }
  function sagaControl(w) {
    var editing = S.sagaEdit === w.id;
    var chip = h('button', {
      type: 'button', class: 'saga-chip' + (w.saga ? ' on' : ''),
      onclick: function () { S.sagaEdit = editing ? null : w.id; renderWatch(); }
    }, w.saga ? sagaLabel(w.saga) : '＋ Saga');
    if (!editing) return chip;
    var inp = h('input', { type: 'text', maxlength: '60', placeholder: 'Nombre de la saga', value: w.saga || '', list: 'saga-names' });
    var dl = h('datalist', { id: 'saga-names' }, sagaNames().map(function (n) { return h('option', { value: n }); }));
    return h('div', {},
      chip,
      h('div', { class: 'saga-edit' }, inp, dl,
        h('button', { type: 'button', class: 'btn sm', onclick: function () {
          var name = inp.value.trim();
          S.sagaEdit = null;
          if (!name) { renderWatch(); return; }
          if (name === w.saga) { renderWatch(); return; }
          var mates = S.watch.filter(function (x) { return x.saga === name; });
          var maxPos = mates.reduce(function (m, x) { return Math.max(m, typeof x.sagaPos === 'number' ? x.sagaPos : -1); }, -1);
          run(function () { return upd('watch', w.id, { saga: name, sagaAt: Date.now(), sagaPos: Math.max(maxPos, mates.length - 1) + 1 }); });
        } }, 'Guardar'),
        w.saga ? h('button', { type: 'button', class: 'btn ghost sm', onclick: function () {
          S.sagaEdit = null;
          run(function () { return upd('watch', w.id, { saga: '', sagaAt: null, sagaPos: null }); });
        } }, 'Quitar de la saga') : null,
        h('button', { type: 'button', class: 'btn ghost sm', onclick: function () { S.sagaEdit = null; renderWatch(); } }, 'Cancelar')
      )
    );
  }
  function setSagaMode(name, mode) {
    S.settings.sagaModes = S.settings.sagaModes || {};
    S.settings.sagaModes[name] = mode;
    renderWatch();
    var patch = { sagaModes: {} };
    patch.sagaModes[name] = mode;
    run(function () { return setDoc(doc(db, 'settings', 'config'), patch, { merge: true }); });
  }
  function saveSagaOrder(ids) {
    run(function () {
      return Promise.all(ids.map(function (id, i) { return upd('watch', id, { sagaPos: i }); }));
    });
  }
  function saveSagaEdit(oldName, members, newName, emoji) {
    var renamed = newName !== oldName;
    var mode = sagaMode(oldName);
    var patch = { sagaModes: {}, sagaMeta: {} };
    S.settings.sagaModes = S.settings.sagaModes || {};
    S.settings.sagaMeta = S.settings.sagaMeta || {};
    patch.sagaMeta[newName] = { emoji: emoji };
    patch.sagaModes[newName] = mode;
    S.settings.sagaMeta[newName] = { emoji: emoji };
    S.settings.sagaModes[newName] = mode;
    if (renamed) {
      patch.sagaMeta[oldName] = deleteField();
      patch.sagaModes[oldName] = deleteField();
      delete S.settings.sagaMeta[oldName];
      delete S.settings.sagaModes[oldName];
      members.forEach(function (m) { m.saga = newName; });   // se ve al instante; Firestore lo confirma enseguida
      S.wView = { type: 'saga', name: newName };
    }
    S.sagaRename = null;
    renderWatch();
    run(function () {
      var jobs = renamed ? members.map(function (m) { return upd('watch', m.id, { saga: newName }); }) : [];
      return Promise.all(jobs).then(function () { return setDoc(doc(db, 'settings', 'config'), patch, { merge: true }); });
    });
  }

  function sagaEditForm(name, members) {
    var chosen = sagaIcon(name);
    var inp = h('input', { type: 'text', maxlength: '60', value: name, 'aria-label': 'Nombre de la saga' });
    var custom = h('input', { type: 'text', maxlength: '8', class: 'sg-emoji-in', placeholder: 'Otro emoji', 'aria-label': 'Escribe tu propio emoji' });
    var chips = h('div', { class: 'sg-emojis' });
    function paint() {
      chips.replaceChildren();
      SAGA_EMOJIS.forEach(function (e) {
        chips.append(h('button', { type: 'button', class: 'sg-em' + (chosen === e ? ' on' : ''), 'aria-pressed': String(chosen === e),
          onclick: function () { chosen = e; custom.value = ''; paint(); } }, e));
      });
      chips.append(h('button', { type: 'button', class: 'sg-em none' + (chosen === '' ? ' on' : ''), 'aria-pressed': String(chosen === ''),
        onclick: function () { chosen = ''; custom.value = ''; paint(); } }, 'Sin emoji'));
    }
    custom.addEventListener('input', function () { if (custom.value.trim()) { chosen = custom.value.trim(); paint(); } });
    paint();
    return h('div', { class: 'sg-edit' },
      h('label', { class: 'sg-lab', text: 'Nombre' }), inp,
      h('label', { class: 'sg-lab', text: 'Emoji' }), chips, custom,
      h('div', { class: 'sg-edit-btns' },
        h('button', { type: 'button', class: 'btn sm', onclick: function () {
          var n = inp.value.replace(/\s+/g, ' ').trim();
          if (!n) { toast('Escribe un nombre para la saga.'); return; }
          if (n !== name && S.watch.some(function (x) { return x.saga === n; }) && !confirm('Ya existe una saga llamada «' + n + '». ¿Unirlas?')) return;
          saveSagaEdit(name, members, n, chosen);
        } }, 'Guardar'),
        h('button', { type: 'button', class: 'btn ghost sm', onclick: function () { S.sagaRename = null; renderWatch(); } }, 'Cancelar')));
  }

  function buildSagaBody(name, members) {
    var mode = sagaMode(name);
    var ordered = sagaOrder(members, mode);
    var done = members.filter(function (w) { return w.status === 'terminado'; }).length;
    var grid = h('ol', { class: 'sg-grid' });

    ordered.forEach(function (w, i) {
      var li = h('li', { class: 'sg-tile', dataset: { id: w.id } });
      var status = w.status || 'por-ver';
      li.append(
        h('button', { type: 'button', class: 'sg-open', 'aria-label': 'Abrir ' + w.title,
          onclick: function () { openView({ type: 'item', id: w.id, back: name }); } },
          h('div', { class: 'tile-cover' },
            w.cover ? h('img', { class: 'tile-img', src: w.cover, alt: '', loading: 'lazy' }) : h('div', { class: 'tile-ph', text: KINDS[w.kind] || 'Título' }),
            h('span', { class: 'sg-n', text: String(i + 1) }),
            h('span', { class: 'sg-dot st-' + status, title: statusLabel(status) })),
          h('span', { class: 'sg-t', text: w.title })));

      if (mode === 'manual') {
        var handle = h('button', { type: 'button', class: 'sg-handle', 'aria-label': 'Arrastrar para reordenar', title: 'Arrastra' }, '⋮⋮');
        handle.addEventListener('pointerdown', function (e) {
          e.preventDefault();
          li.classList.add('dragging');
          var scroller = grid.closest('.dlg-body');
          var lastX = e.clientX, lastY = e.clientY, raf = 0;
          var place = function () {
            var best = null, bd = Infinity;
            Array.prototype.forEach.call(grid.children, function (sib) {
              if (sib === li) return;
              var r = sib.getBoundingClientRect();
              var dx = lastX - (r.left + r.width / 2), dy = lastY - (r.top + r.height / 2);
              var d = dx * dx + dy * dy;
              if (d < bd) { bd = d; best = { el: sib, r: r }; }
            });
            if (!best) return;
            var before = lastY < best.r.top ? true : lastY > best.r.bottom ? false : lastX < best.r.left + best.r.width / 2;
            var target = before ? best.el : best.el.nextSibling;
            if (target !== li && li.nextSibling !== target) grid.insertBefore(li, target);
          };
          // Si el dedo llega al borde de la ventana, se desplaza sola.
          var tick = function () {
            if (scroller) {
              var sr = scroller.getBoundingClientRect(), edge = 70;
              if (lastY < sr.top + edge) scroller.scrollTop -= Math.ceil((sr.top + edge - lastY) / 5);
              else if (lastY > sr.bottom - edge) scroller.scrollTop += Math.ceil((lastY - (sr.bottom - edge)) / 5);
            }
            place();
            raf = requestAnimationFrame(tick);
          };
          raf = requestAnimationFrame(tick);
          var move = function (ev) { lastX = ev.clientX; lastY = ev.clientY; place(); };
          var up = function () {
            cancelAnimationFrame(raf);
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
            window.removeEventListener('pointercancel', up);
            li.classList.remove('dragging');
            saveSagaOrder(Array.prototype.map.call(grid.children, function (x) { return x.dataset.id; }));
          };
          window.addEventListener('pointermove', move);
          window.addEventListener('pointerup', up);
          window.addEventListener('pointercancel', up);
        });
        var step = function (d) {
          return function () {
            var ids = ordered.map(function (x) { return x.id; });
            var j = i + d;
            if (j < 0 || j >= ids.length) return;
            var t = ids[i]; ids[i] = ids[j]; ids[j] = t;
            saveSagaOrder(ids);
          };
        };
        li.append(h('div', { class: 'sg-tools' },
          h('button', { type: 'button', class: 'sg-mv', 'aria-label': 'Mover antes', onclick: step(-1) }, '◀'),
          handle,
          h('button', { type: 'button', class: 'sg-mv', 'aria-label': 'Mover después', onclick: step(1) }, '▶')));
      }
      grid.append(li);
    });

    var editing = S.sagaRename === name;
    return h('div', { class: 'sg' },
      h('div', { class: 'sg-top' },
        h('p', { class: 'sg-sum', text: members.length + ' ' + pl(members.length, 'título', 'títulos') + ' · ' + done + ' ' + pl(done, 'terminado', 'terminados') }),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Editar saga', onclick: function () { S.sagaRename = editing ? null : name; renderWatch(); } }, '✏️ Editar')),
      editing ? sagaEditForm(name, members) : null,
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Orden de la saga' },
        [['cola', 'Por cola'], ['manual', 'Arrastrar']].map(function (m) {
          return h('button', { type: 'button', class: 'seg-b' + (mode === m[0] ? ' on' : ''), 'aria-pressed': String(mode === m[0]),
            onclick: function () { if (mode !== m[0]) setSagaMode(name, m[0]); } }, m[1]);
        })),
      mode === 'manual' ? h('p', { class: 'sg-hint', text: 'Arrastra ⋮⋮ o usa ◀ ▶ para ordenar.' }) : h('p', { class: 'sg-hint', text: 'Van en el orden en que los agregaste a la saga.' }),
      grid);
  }

  function stepper(label, val, min, fn) {
    return h('div', { class: 'step' },
      h('span', { class: 'step-l', text: label }),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Restar ' + label.toLowerCase(), onclick: function () { if (val > min) fn(val - 1); } }, icon('minus')),
      h('span', { class: 'step-v', text: val }),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Sumar ' + label.toLowerCase(), onclick: function () { fn(val + 1); } }, icon('plus')));
  }

  function pickRandom() {
    var pool = S.watch.filter(function (w) { return (w.status || 'por-ver') === 'por-ver' && (S.wkf === 'all' || (w.kind || 'serie') === S.wkf); });
    var box = $('#pick'), t = $('#pick-t'), m = $('#pick-m'), go = $('#pick-go'), again = $('#pick-again');
    box.hidden = false;
    clearInterval(pickTimer);
    if (!pool.length) {
      S.pickId = null; t.textContent = 'Nada pendiente en este filtro'; m.textContent = 'Agrega títulos con el estado «Por ver» y vuelve a sortear.'; go.hidden = true; again.hidden = true; return;
    }
    var final = pool[Math.floor(Math.random() * pool.length)];
    var show = function (w) {
      S.pickId = w.id; t.textContent = w.title;
      m.textContent = [KINDS[w.kind] || 'Serie', w.platform].filter(Boolean).join(' · ');
    };
    go.hidden = true; again.hidden = true;
    var finish = function () { show(final); go.hidden = false; again.hidden = pool.length < 2; };
    if (reduce || pool.length < 2) { finish(); return; }
    var n = 0;
    pickTimer = setInterval(function () {
      n++;
      if (n >= 9) { clearInterval(pickTimer); finish(); return; }
      show(pool[Math.floor(Math.random() * pool.length)]);
    }, 80);
  }

  function renderPlans() {
    var rank = { agendada: 0, idea: 1, hecha: 2 };
    var list = S.plans.slice().sort(function (a, b) {
      var sa = a.status || 'idea', sb = b.status || 'idea';
      if (rank[sa] !== rank[sb]) return rank[sa] - rank[sb];
      if (sa === 'agendada') return (a.date || '9999').localeCompare(b.date || '9999');
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
    var ul = $('#p-list');
    ul.replaceChildren();
    if (!list.length) ul.append(emptyMsg('plans', 'Todavía no hay planes. Toca una idea de arriba o escribe la tuya.'));
    list.forEach(function (p) {
      var status = p.status || 'idea', bits = [];
      if (p.place) bits.push(h('span', { text: p.place }));
      if (p.date) bits.push(h('span', { class: 'when', text: fmtLong(parse(p.date)) }));
      var meta = [];
      bits.forEach(function (b, i) { if (i) meta.push(' · '); meta.push(b); });
      ul.append(h('li', { class: 'plan st-' + status },
        h('div', { class: 'plan-head' },
          h('div', {}, h('h3', { class: 'plan-t', text: p.title }), meta.length ? h('p', { class: 'plan-m' }, meta) : null),
          delBtn('plans', p.id)),
        h('div', { class: 'seg', role: 'group', 'aria-label': 'Estado' }, PSTAT.map(function (s) {
          return h('button', { type: 'button', class: 'seg-b' + (status === s[0] ? ' on' : ''), 'aria-pressed': String(status === s[0]),
            onclick: function () { if (status !== s[0]) run(function () { return upd('plans', p.id, { status: s[0] }); }); } }, s[1]);
        }))));
    });
  }
  function buildIdeas() {
    var box = $('#p-ideas');
    IDEAS.forEach(function (t) {
      box.append(h('button', { type: 'button', class: 'chip', onclick: function () { var i = $('#p-title'); i.value = t; i.focus(); } }, t));
    });
  }

  function buildWho() {
    var sel = $('#td-who'), v = sel.value || 'both';
    sel.replaceChildren(h('option', { value: 'both', text: 'Ambos' }), h('option', { value: 'a', text: S.settings.nameA }), h('option', { value: 'b', text: S.settings.nameB }));
    sel.value = v;
    var meSel = $('#who-am-i');
    if (meSel) {
      meSel.replaceChildren(h('option', { value: 'a', text: S.settings.nameA }), h('option', { value: 'b', text: S.settings.nameB }));
      meSel.value = S.me;
    }
  }
  var WHOC = { a: 'var(--rose)', b: 'var(--sky)', both: 'var(--gold)' };
  function renderTodos() {
    var f = $('#td-filters');
    f.replaceChildren();
    [['all', 'Todos'], ['a', nm('a')], ['b', nm('b')], ['both', 'Ambos']].forEach(function (o) {
      f.append(chip(o[1], S.tf === o[0], function () { S.tf = o[0]; renderTodos(); }));
    });
    var list = S.todos.filter(function (t) { return S.tf === 'all' || (t.who || 'both') === S.tf; })
      .sort(function (a, b) { return (a.done ? 1 : 0) - (b.done ? 1 : 0) || (b.createdAt || 0) - (a.createdAt || 0); });
    var ul = $('#td-list');
    ul.replaceChildren();
    if (!list.length) ul.append(emptyMsg('todos', S.todos.length ? 'No hay pendientes para esta persona.' : 'Sin pendientes por ahora. Agrega el primero arriba.'));
    var sepDone = false;
    list.forEach(function (t) {
      if (t.done && !sepDone) { sepDone = true; if (list.some(function (x) { return !x.done; })) ul.append(h('li', { class: 'sect', text: 'Hechos' })); }
      var who = t.who || 'both';
      ul.append(h('li', { class: 'td' + (t.done ? ' done' : '') },
        checkBtn(t.done, function () { run(function () { return upd('todos', t.id, { done: !t.done }); }); }),
        h('span', { class: 'td-t', text: t.title }),
        h('span', { class: 'who', style: '--cat:' + WHOC[who], text: nm(who) }),
        h('div', { class: 'row-actions' }, delBtn('todos', t.id))));
    });
  }

  function renderLetters() {
    var list = S.letters.slice().sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    var pinned = list.find(function (l) { return l.pinned; });
    var pBox = $('#pinned-box');
    if (pinned) {
      pBox.hidden = false;
      pBox.replaceChildren(h('div', { class: 'pinned-letter' },
        h('div', {},
          h('p', { class: 'pinned-letter-k', text: 'Nota fijada de ' + nm(pinned.from || 'a') }),
          h('p', { class: 'pinned-letter-b', text: pinned.body }),
          h('p', { class: 'pinned-letter-m', text: fmtShort(new Date(pinned.createdAt || Date.now())) })
        ),
        pinned.from === S.me ? h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Desfijar', onclick: function () { run(function () { return upd('letters', pinned.id, { pinned: false }); }); } }, icon('pin')) : null
      ));
    } else {
      pBox.hidden = true;
    }

    var ul = $('#lt-list');
    ul.replaceChildren();
    if (!list.length) {
      ul.append(h('p', { class: 'empty', text: S.loaded.letters ? 'No hay cartitas todavía. Escribe la primera arriba.' : 'Cargando…' }));
      return;
    }
    list.forEach(function (l) {
      ul.append(h('div', { class: 'letter' + (l.pinned ? ' pinned' : '') },
        h('div', { class: 'letter-head' },
          h('span', { class: 'letter-from', text: 'De ' + nm(l.from || 'a') }),
          h('div', { style: 'display:flex;gap:6px;align-items:center' },
            h('span', { class: 'letter-date', text: fmtShort(new Date(l.createdAt || Date.now())) }),
            l.from === S.me ? h('button', {
              type: 'button', class: 'icon-btn' + (l.pinned ? ' ok on' : ''),
              'aria-label': l.pinned ? 'Desfijar' : 'Fijar nota',
              onclick: function () {
                var willPin = !l.pinned;
                var p = Promise.resolve();
                if (willPin) {
                  S.letters.forEach(function (x) {
                    if (x.pinned && x.id !== l.id) p = p.then(function () { return upd('letters', x.id, { pinned: false }); });
                  });
                }
                p.then(function () { return run(function () { return upd('letters', l.id, { pinned: willPin }); }); });
              }
            }, icon('pin')) : null,
            l.from === S.me ? delBtn('letters', l.id) : null
          )
        ),
        h('p', { class: 'letter-body', text: l.body })
      ));
    });
  }

  function renderCountdowns() {
    var ul = $('#cd-list');
    ul.replaceChildren();
    var now = todayISO();
    var list = S.countdowns.map(function (c) {
      var target = c.date;
      if (c.yearly && target) {
        var curYear = new Date().getFullYear();
        var md = target.slice(5);
        target = curYear + '-' + md;
        if (dayDiff(now, target) < 0) target = (curYear + 1) + '-' + md;
      }
      return Object.assign({}, c, { nextDate: target, diff: dayDiff(now, target) });
    }).sort(function (a, b) { return (a.nextDate || '').localeCompare(b.nextDate || ''); });

    if (!list.length) {
      ul.append(h('p', { class: 'empty', text: S.loaded.countdowns ? 'No hay cuentas regresivas. Agrega una fecha especial arriba.' : 'Cargando…' }));
      return;
    }
    list.forEach(function (c) {
      var abs = Math.abs(c.diff);
      var kText = c.diff > 0 ? 'Faltan' : c.diff === 0 ? '¡Es hoy!' : 'Pasó hace';
      ul.append(h('div', { class: 'cd' },
        delBtn('countdowns', c.id),
        h('span', { class: 'cd-k', text: kText }),
        h('span', { class: 'cd-n', text: c.diff === 0 ? '0' : abs }),
        h('span', { class: 'cd-u', text: pl(abs, 'día', 'días') }),
        h('h3', { class: 'cd-t', text: c.title }),
        h('p', { class: 'cd-d', text: fmtFull(parse(c.nextDate)) + (c.yearly ? ' · Anual' : '') })
      ));
    });
  }

  function renderPolls() {
    var ul = $('#v-list');
    ul.replaceChildren();
    if (!S.polls.length) {
      ul.append(h('p', { class: 'empty', text: S.loaded.polls ? 'No hay votaciones activas. Crea una arriba.' : 'Cargando…' }));
      return;
    }
    S.polls.forEach(function (p) {
      var votes = p.votes || {};
      var myVote = votes[S.me] || null;
      var otherKey = S.me === 'a' ? 'b' : 'a';
      var otherVote = votes[otherKey] || null;
      var bothVoted = Boolean(myVote && otherVote);

      var countA = (votes.a === 'a' ? 1 : 0) + (votes.b === 'a' ? 1 : 0);
      var countB = (votes.a === 'b' ? 1 : 0) + (votes.b === 'b' ? 1 : 0);

      var voteFn = function (opt) {
        var nextVotes = Object.assign({}, votes);
        if (nextVotes[S.me] === opt) delete nextVotes[S.me];
        else nextVotes[S.me] = opt;
        run(function () { return upd('polls', p.id, { votes: nextVotes }); });
      };

      var statusText = bothVoted
        ? (countA === countB ? '¡Empate! Toca decidir juntos.' : 'Ganó: ' + (countA > countB ? p.a : p.b))
        : (myVote ? 'Esperando el voto de ' + nm(otherKey) + '…' : 'Toca tu opción favorita.');

      ul.append(h('div', { class: 'poll' },
        h('div', { class: 'poll-head' },
          h('h3', { class: 'poll-q', text: p.q }),
          delBtn('polls', p.id)
        ),
        h('div', { class: 'opts' },
          h('button', {
            type: 'button',
            class: 'opt' + (myVote === 'a' ? ' mine' : '') + (bothVoted && countA > countB ? ' win' : ''),
            onclick: function () { voteFn('a'); }
          },
            h('strong', { text: p.a }),
            bothVoted ? h('span', { class: 'opt-n', text: countA + ' ' + pl(countA, 'voto', 'votos') }) : null
          ),
          h('button', {
            type: 'button',
            class: 'opt' + (myVote === 'b' ? ' mine' : '') + (bothVoted && countB > countA ? ' win' : ''),
            onclick: function () { voteFn('b'); }
          },
            h('strong', { text: p.b }),
            bothVoted ? h('span', { class: 'opt-n', text: countB + ' ' + pl(countB, 'voto', 'votos') }) : null
          )
        ),
        h('p', { class: 'poll-s', text: statusText })
      ));
    });
  }

  function renderMemories() {
    var grid = $('#m-list');
    grid.replaceChildren();
    var list = S.memories.slice().sort(function (a, b) { return (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0); });
    if (!list.length) {
      grid.append(h('p', { class: 'empty', text: S.loaded.memories ? 'Aún no hay recuerdos guardados. Agrega el primero arriba.' : 'Cargando…' }));
      return;
    }
    list.forEach(function (m) {
      grid.append(h('div', { class: 'mem-card' },
        m.photo ? h('img', { class: 'mem-img', src: m.photo, alt: m.title }) : null,
        h('div', { class: 'mem-body' },
          h('div', { class: 'mem-top' },
            h('div', {},
              m.date ? h('time', { text: fmtFull(parse(m.date)) }) : null,
              h('h3', { class: 'mem-t', text: m.title })
            ),
            delBtn('memories', m.id)
          ),
          m.note ? h('p', { class: 'mem-n', text: m.note }) : null
        )
      ));
    });
  }

  /* ---------- Vistas directas (?vista=notas / ?vista=fotos) ---------- */
  function setupSoloView() {
    var v = new URLSearchParams(location.search).get('vista');
    if (v !== 'notas' && v !== 'fotos') return;
    var titulo = v === 'notas' ? 'Notas' : 'Fotos';
    document.body.classList.add('solo', 'solo-' + v);
    document.title = titulo + ' · Nuestro Día';
    var h1 = $('.top h1'); if (h1) h1.textContent = titulo;
    var metaTitle = $('meta[name="apple-mobile-web-app-title"]'); if (metaTitle) metaTitle.setAttribute('content', titulo);
    var touch = $('link[rel="apple-touch-icon"]'); if (touch) touch.setAttribute('href', 'icons/' + v + '-192.png');
    $('.tab[data-tab="nosotros"]').click();
    $('.subtabs .chip[data-sub="' + (v === 'notas' ? 'cartas' : 'recuerdos') + '"]').click();
  }

  /* ---------- Instalar como app ---------- */
  function setupInstall() {
    var txt = $('#install-txt'), btn = $('#btn-install'), short = $('#install-short');
    var deferred = null;
    var standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
    var ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var android = /android/i.test(navigator.userAgent);

    if (standalone) {
      txt.hidden = true;
    } else {
      txt.textContent = ios
        ? 'Para instalarla en iPhone: ábrela en Safari, toca Compartir y luego «Agregar a pantalla de inicio».'
        : 'Instálala como app para abrirla desde la pantalla de inicio, sin la barra del navegador.';
    }
    short.textContent = ios
      ? 'Para un icono aparte de notas o fotos: abre «Solo notas» o «Solo fotos» en Safari y agrégalo a la pantalla de inicio.'
      : android
        ? 'Para un icono aparte de notas o fotos: con la app instalada, mantén presionado su icono y arrastra «Notas» o «Fotos» a la pantalla de inicio.'
        : 'Para un icono aparte de notas o fotos, usa estos accesos directos desde el celular.';

    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      deferred = e;
      btn.hidden = false;
    });
    btn.addEventListener('click', function () {
      if (!deferred) return;
      deferred.prompt();
      deferred.userChoice.then(function () { deferred = null; btn.hidden = true; });
    });
    window.addEventListener('appinstalled', function () { btn.hidden = true; toast('¡App instalada!'); });
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }


  /* ---------- Wrapped (1 de enero → 2 de diciembre) ---------- */
  var WRAPPED_COLLECTIONS = ['events', 'watch', 'plans', 'memories', 'letters'];
  var WRAPPED_KINDS = { serie: 'Series', pelicula: 'Películas', anime: 'Anime', juego: 'Videojuegos' };
  var WRAPPED_SAFE_TITLES = new Set([
    'actividad al aire libre', 'cafe', 'cafe y libreria', 'cafe y libros', 'cafe juntos', 'caminar',
    'caminata', 'caminata al atardecer', 'cena', 'cena especial en casa', 'cena juntos', 'cine',
    'cita de podcasts', 'cocinar juntos', 'cocinar algo nuevo juntos', 'comida', 'compras',
    'desayuno', 'desayuno juntos', 'ejercicio', 'helado', 'juegos de mesa', 'maraton en pijama',
    'museo', 'noche de cine', 'noche de juegos', 'paseo', 'paseo en bici', 'paseo por el parque',
    'pelicula', 'pelicula en casa', 'picnic', 'picnic en el parque', 'podcast', 'salida al cine',
    'visita al museo', 'ver anime', 'ver una pelicula', 'ver una serie'
  ]);
  var WRAPPED_SAFE_NOTES = new Set(['', 'en casa', 'juntos', 'pendiente', 'plan pendiente', 'por confirmar']);
  var wrappedReads = {};
  var wrappedEl = null;

  function wrappedRange() {
    var t = todayISO(), y = new Date().getFullYear();
    var unlock = y + '-12-02';
    return {
      y: y, from: y + '-01-01', to: unlock,
      visible: t >= y + '-11-28' && t <= y + '-12-31',
      ready: t >= unlock,
      daysLeft: Math.max(0, dayDiff(t, unlock))
    };
  }
  function inISO(d, r) { return typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= r.from && d <= r.to; }
  function tsISO(t) { return t ? iso(new Date(t)) : ''; }

  function safeWrappedActivity(event) {
    // La clasificación es local y conservadora. Ante texto libre que no reconocemos, se omite toda la actividad.
    function safeText(value) {
      if (typeof value !== 'string' || !/^[\p{L}\p{M}\s]*[.!?]*$/u.test(value.trim())) return null;
      return norm(value);
    }
    var title = safeText(event.title);
    var note = event.note == null ? '' : safeText(event.note);
    return WRAPPED_SAFE_TITLES.has(title) && (WRAPPED_SAFE_NOTES.has(note) || WRAPPED_SAFE_TITLES.has(note));
  }

  function formatPlaytime(ms) {
    var minutes = Math.floor(ms / 60000);
    if (!minutes) return 'Menos de 1 min';
    return minutes >= 60 ? Math.floor(minutes / 60) + ' h' + (minutes % 60 ? ' ' + minutes % 60 + ' min' : '') : minutes + ' min';
  }

  function gameModeTimes(modes) {
    modes = modes || {};
    var labels = { campaign: 'Campaña', multiplayer: 'Multijugador', unknown: 'Modo sin identificar' };
    var total = 0, parts = [];
    Object.keys(labels).forEach(function (mode) {
      var time = modes[mode];
      if (Number.isFinite(time) && time > 0) {
        total += time;
        parts.push(labels[mode] + ' ' + formatPlaytime(time));
      }
    });
    return { total: total, breakdown: parts.join(' · ') };
  }

  function wrappedGames(year) {
    return S.watch.filter(function (w) { return w.kind === 'juego'; }).map(function (w) {
      var played = gameModeTimes(w.discordPlaytime?.[year]);
      var watched = gameModeTimes(w.discordWatchtime?.[year]);
      var breakdown = [
        played.total ? 'Jugado · ' + played.breakdown : '',
        watched.total ? 'Visto por Discord · ' + watched.breakdown : ''
      ].filter(Boolean);
      return { title: w.title, time: played.total + watched.total, breakdown: breakdown };
    }).filter(function (game) { return game.time > 0; }).sort(function (a, b) {
      return b.time - a.time || a.title.localeCompare(b.title);
    });
  }

  function wrappedSlides() {
    var r = wrappedRange();
    var events = S.events.filter(function (e) { return inISO(e.date, r) && safeWrappedActivity(e); })
      .sort(function (a, b) { return b.date.localeCompare(a.date); });
    var seen = S.watch.filter(function (w) { return w.status === 'terminado' && inISO(tsISO(w.finishedAt || w.createdAt), r); })
      .sort(function (a, b) { return (b.finishedAt || b.createdAt || 0) - (a.finishedAt || a.createdAt || 0); });
    var kinds = Object.keys(WRAPPED_KINDS).map(function (key) {
      return { label: WRAPPED_KINDS[key], count: seen.filter(function (w) { return w.kind === key; }).length };
    }).filter(function (kind) { return kind.count; }).sort(function (a, b) { return b.count - a.count; });
    var rated = seen.map(function (w) { return { w: w, avg: calcMetacritic(w).avg }; })
      .filter(function (x) { return Number.isFinite(x.avg); }).sort(function (a, b) { return b.avg - a.avg; }).slice(0, 3);
    var letters = S.letters.filter(function (l) { return inISO(tsISO(l.createdAt), r); });
    var mem = S.memories.filter(function (m) { return inISO(m.date || tsISO(m.createdAt), r); });
    var queue = S.watch.filter(function (w) {
      return !w.status || w.status === 'por-ver' || w.status === 'viendo';
    }).sort(function (a, b) {
      return Number(b.status === 'viendo') - Number(a.status === 'viendo') || (b.createdAt || 0) - (a.createdAt || 0);
    });
    var plansDone = S.plans.filter(function (p) { return p.status === 'hecha' && inISO(p.date || tsISO(p.createdAt), r); }).length;
    var names = nm('a') + ' y ' + nm('b');
    var yearTitle = 'Nuestro ' + r.y;
    var slides = [{
      type: 'cover', tone: 'rose', kicker: 'Nuestro Día', big: yearTitle, sub: names
    }];

    if (events.length) {
      slides.push({
        type: 'activities', tone: 'amber', kicker: 'Actividades', big: String(events.length),
        sub: pl(events.length, 'actividad en pareja', 'actividades en pareja'), events: events,
        extra: events.slice(0, 6).map(function (e) { return e.title; })
      });
    }
    if (seen.length) {
      slides.push({
        type: 'catalog', tone: 'violet', kicker: 'Catálogo', big: String(seen.length),
        sub: pl(seen.length, 'título terminado', 'títulos terminados'), titles: seen,
        covers: seen.filter(function (w) { return w.cover; }).slice(0, 6).map(function (w) { return w.cover; })
      });
    }
    if (letters.length) {
      var byA = letters.filter(function (l) { return l.from === 'a'; }).length;
      slides.push({ tone: 'rose', kicker: 'Cartitas', big: String(letters.length),
        sub: pl(letters.length, 'cartita escrita', 'cartitas escritas'),
        extra: [nm('a') + ': ' + byA + ' · ' + nm('b') + ': ' + (letters.length - byA)] });
    }
    if (mem.length) {
      slides.push({ tone: 'sky', kicker: 'Recuerdos', big: String(mem.length),
        sub: pl(mem.length, 'recuerdo guardado', 'recuerdos guardados'),
        covers: mem.filter(function (m) { return m.photo; }).slice(0, 6).map(function (m) { return m.photo; }) });
    }
    if (queue.length) {
      slides.push({
        type: 'pending', tone: 'gold', kicker: 'Pendientes',
        big: queue.length + pl(queue.length, ' título pendiente', ' títulos pendientes'),
        sub: 'Pendientes del catálogo', queue: queue
      });
    }
    if (plansDone) {
      slides.push({ tone: 'amber', kicker: 'Planes', big: String(plansDone), sub: pl(plansDone, 'plan hecho', 'planes hechos') + ' en pareja.' });
    }

    var games = wrappedGames(r.y);
    var playtime = games.reduce(function (sum, game) { return sum + game.time; }, 0);
    for (var offset = 0; offset < games.length; offset += 5) {
      var page = games.slice(offset, offset + 5);
      slides.push({
        type: 'games', tone: 'sky', kicker: 'Videojuegos',
        big: formatPlaytime(playtime), sub: 'Tiempo jugando o viendo juegos juntos por Discord',
        games: page, extra: page.map(function (game) { return game.title + ' · ' + formatPlaytime(game.time) + ' · ' + game.breakdown.join(' / '); })
      });
    }

    var featured = rated.map(function (x) { return x.w; }).concat(seen);
    var covers = Array.from(new Set(featured.map(function (w) { return w.cover; }).filter(Boolean))).slice(0, 3);
    var top = kinds.length ? kinds.filter(function (kind) { return kind.count === kinds[0].count; }) : [];
    var most = top.length ? top.map(function (kind) { return kind.label; }).join(' · ') : 'Sin títulos terminados';
    var count = top.length > 1 ? top[0].count + ' por tipo' : top.length ? top[0].count + ' de ' + seen.length : '';
    slides.push({
      type: 'recap', tone: 'violet', kicker: 'Nuestro Día', big: yearTitle, covers: covers, rated: rated, kinds: kinds,
      mostLabel: !top.length ? 'Catálogo' : top.some(function (kind) { return kind.label === 'Videojuegos'; })
        ? 'Lo que más disfrutamos' : 'Lo que más vimos',
      most: most, mostCount: count, totalTitles: seen.length, eventCount: events.length, memories: mem.length
    });
    return slides;
  }

  function wrappedPoster(w) {
    var img = w.cover && h('img', { src: w.cover, alt: '', loading: 'lazy', onerror: function () { this.remove(); } });
    return h('div', { class: 'wr-poster', 'aria-hidden': 'true' }, icon('tv'), img);
  }

  function renderWrappedList(title, rows) {
    return h('section', { class: 'wr-list' }, h('h3', { text: title }), h('ul', {}, rows));
  }

  function wrappedRecapFooter(sl) {
    return sl.eventCount + pl(sl.eventCount, ' actividad', ' actividades') + ' · ' +
      sl.memories + pl(sl.memories, ' recuerdo', ' recuerdos');
  }

  function renderWrappedSlide(sl) {
    if (sl.type === 'recap') {
      return [
        h('h2', { class: 'wr-recap-title', text: sl.big }),
        h('div', { class: 'wr-collage' }, sl.covers.map(function (cover) { return wrappedPoster({ cover: cover }); }),
          sl.covers.length ? null : icon('heart')),
        h('div', { class: 'wr-rankings' },
          renderWrappedList('Mejor calificados', sl.rated.length ? sl.rated.map(function (x, i) {
            return h('li', {}, h('span', { text: (i + 1) + ' ' + x.w.title }), h('span', { text: x.avg + '/100' }));
          }) : h('li', { text: 'Sin calificaciones' })),
          renderWrappedList('Títulos por tipo', sl.kinds.length ? sl.kinds.map(function (kind) {
            return h('li', {}, h('span', { text: kind.label }), h('span', { text: kind.count }));
          }) : h('li', { text: 'Sin títulos' }))),
        h('div', { class: 'wr-spotlight' }, h('span', { class: 'wr-k', text: sl.mostLabel }),
          h('strong', { text: sl.most }), h('span', { class: 'wr-spotlight-count', text: sl.mostCount })),
        h('p', { class: 'wr-recap-meta', text: wrappedRecapFooter(sl) })
      ];
    }

    var kids = [h('p', { class: 'wr-k', text: sl.kicker })];
    if (sl.type === 'pending') {
      kids.push(h('p', { class: 'wr-pending-lead', text: 'Todavía tenemos' }),
        h('h2', { class: 'wr-pending-title', text: sl.big }),
        renderWrappedList('Del catálogo', sl.queue.map(function (w) {
          return h('li', { class: 'wr-queue' }, wrappedPoster(w),
            h('div', {}, h('strong', { text: w.title }), h('small', { text: KINDS[w.kind] || '' })),
            h('span', { class: 'wr-status' + (w.status === 'viendo' ? ' in-progress' : ''), text: w.status === 'viendo' ? 'En curso' : 'Por ver' }));
        })));
      return kids;
    }

    if (sl.type === 'games') {
      kids.push(h('h2', { class: 'wr-stat' }, h('strong', { text: sl.big }), h('span', { text: sl.sub })),
        renderWrappedList('Juegos del año', sl.games.map(function (game) {
          return h('li', {}, h('div', {}, h('strong', { text: game.title }), game.breakdown.map(function (line) { return h('small', { text: line }); })),
            h('span', { text: formatPlaytime(game.time) }));
        })));
      return kids;
    }
    if (sl.type === 'activities' || sl.type === 'catalog') {
      kids.push(h('h2', { class: 'wr-stat' }, h('strong', { text: sl.big }), h('span', { text: sl.sub })));
      if (sl.type === 'activities') {
        kids.push(renderWrappedList('Momentos del año', sl.events.map(function (event) {
          return h('li', {}, h('strong', { text: event.title }),
            h('small', { text: CATS[event.cat] ? CATS[event.cat].l : 'Actividad' }));
        })));
      } else {
        kids.push(h('ul', { class: 'wr-catalog' }, sl.titles.map(function (w) {
          return h('li', {}, wrappedPoster(w), h('strong', { text: w.title }), h('small', { text: KINDS[w.kind] || '' }));
        })));
      }
      return kids;
    }

    kids.push(h('h2', { class: 'wr-big', text: sl.big }), h('p', { class: 'wr-sub', text: sl.sub }));
    if (sl.covers && sl.covers.length) {
      kids.push(h('div', { class: 'wr-covers n' + sl.covers.length }, sl.covers.map(function (src) {
        return h('img', { src: src, alt: '', onerror: function () { this.remove(); } });
      })));
    }
    (sl.extra || []).forEach(function (t) { kids.push(h('p', { class: 'wr-x', text: t })); });
    if (sl.type === 'cover') kids.push(h('p', { class: 'wr-hint', text: 'Toca a la derecha para avanzar o a la izquierda para volver.' }));
    return kids;
  }

  function closeWrapped() {
    if (wrappedEl) {
      wrappedEl.close();
      wrappedEl.remove();
      wrappedEl = null;
    }
  }

  function openWrapped() {
    closeWrapped();
    var slides = wrappedSlides(), idx = 0, year = wrappedRange().y;
    var bars = slides.map(function (sl, i) {
      return h('button', { type: 'button', 'aria-label': 'Historia ' + (i + 1) + ': ' + sl.kicker,
        onclick: function () { go(i); } });
    });
    var press = null;
    var stage = h('div', { class: 'wr-stage', tabindex: '0', 'aria-label': 'Historia actual', 'aria-live': 'polite',
      onpointerdown: function (e) {
        press = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY, scroll: stage.scrollTop } : null;
      },
      onpointercancel: function () { press = null; },
      onclick: function (e) {
        var start = press;
        press = null;
        var selection = window.getSelection();
        if (!start || !e.detail || stage.scrollTop !== start.scroll ||
            Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10 || (selection && !selection.isCollapsed)) return;
        var x = e.clientX - stage.getBoundingClientRect().left;
        if (x < 0 || x >= stage.clientWidth) return;
        go(idx + (x < stage.clientWidth / 2 ? -1 : 1));
      }
    });
    var share = h('button', { type: 'button', class: 'wr-share', onclick: function () { shareSlides([slides[idx]], year, 'share'); } }, 'Compartir');
    var saveAll = h('button', { type: 'button', class: 'wr-secondary', onclick: function () { shareSlides(slides, year, 'save'); } }, 'Guardar todas');
    var save = h('button', { type: 'button', class: 'wr-secondary', onclick: function () { shareSlides([slides[idx]], year, 'save'); } }, 'Guardar imagen');
    wrappedEl = h('dialog', { class: 'wrapped', 'aria-label': 'Nuestro Wrapped',
        oncancel: function (e) { e.preventDefault(); closeWrapped(); },
        onkeydown: function (e) {
          if (e.key === 'ArrowRight') { e.preventDefault(); go(idx + 1); }
          if (e.key === 'ArrowLeft') { e.preventDefault(); go(idx - 1); }
        } },
      h('div', { class: 'wr-header' }, h('div', { class: 'wr-bars', role: 'group', 'aria-label': 'Historias del Wrapped' }, bars),
        h('button', { type: 'button', class: 'wr-close', 'aria-label': 'Cerrar', onclick: closeWrapped }, '×')),
      stage,
      h('div', { class: 'wr-footer' }, share,
        h('div', { class: 'wr-controls' }, save, saveAll)));
    function go(n) {
      if (n < 0 || n >= slides.length) return;
      idx = n;
      var sl = slides[n];
      wrappedEl.className = 'wrapped wr-' + (sl.type || 'story');
      stage.className = 'wr-stage tone-' + sl.tone;
      stage.replaceChildren.apply(stage, renderWrappedSlide(sl).filter(Boolean));
      stage.scrollTop = 0;
      bars.forEach(function (b, i) {
        b.classList.toggle('on', i <= n);
        if (i === n) b.setAttribute('aria-current', 'step');
        else b.removeAttribute('aria-current');
      });
      share.hidden = sl.type !== 'recap';
      saveAll.hidden = share.hidden;
    }
    document.body.append(wrappedEl);
    go(0);
    wrappedEl.showModal();
  }

  function wrappedReady() {
    return WRAPPED_COLLECTIONS.every(function (col) { return wrappedReads[col] === true; });
  }

  function refreshWrapped() {
    var btn = $('#btn-wrapped'), r = wrappedRange();
    btn.hidden = !S.uid || !r.visible;
    btn.classList.toggle('locked', !r.ready);
    btn.classList.toggle('hot', r.ready);
    btn.textContent = r.ready ? '🎁 Ver nuestro Wrapped ' + r.y
      : '🎁 Sorpresa cada año · ' + (r.daysLeft === 1 ? 'se abre mañana' : 'se abre en ' + r.daysLeft + ' días');
  }

  function setupWrapped() {
    $('#btn-wrapped').addEventListener('click', function () {
      var r = wrappedRange();
      if (!S.uid || !r.visible) return;
      if (!r.ready) { toast('Es una sorpresa 🎁 Se abre el 2 de diciembre.'); return; }
      if (!wrappedReady()) {
        toast(WRAPPED_COLLECTIONS.some(function (col) { return wrappedReads[col] === false; })
          ? 'No se pudieron cargar los datos del Wrapped.' : 'Todavía se están cargando los datos del Wrapped.');
        return;
      }
      openWrapped();
    });
    refreshWrapped();
  }

  /* ---------- Wrapped como imagen (guardar / compartir) ---------- */
  var TONES = { rose: '#e09aad', amber: '#e0aa70', violet: '#b891dc', sage: '#86bc9f', sky: '#93a9dc', gold: '#d3b27f' };

  function loadImg(src) {
    function decode(url) {
      return new Promise(function (resolve) {
        var im = new Image();
        im.onload = function () { resolve(im); };
        im.onerror = function () { resolve(null); };
        im.src = url;
      });
    }
    var url;
    try { url = new URL(src, location.href); } catch (e) { return Promise.resolve(null); }
    if (url.protocol === 'data:' || url.origin === location.origin) return decode(url.href);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return Promise.resolve(null);

    // Some poster CDNs omit Vary: Origin even when only CORS responses carry the export permission.
    return fetch(url.href, { mode: 'cors', credentials: 'omit', cache: 'no-store' }).then(function (res) {
      if (!res.ok) return null;
      return res.blob().then(function (blob) {
        var imageUrl = URL.createObjectURL(blob);
        return decode(imageUrl).finally(function () { URL.revokeObjectURL(imageUrl); });
      });
    }).catch(function () { return null; });
  }
  function wrapText(ctx, text, maxW) {
    var words = String(text).split(/\s+/), lines = [], cur = '';
    words.forEach(function (w) {
      var t = cur ? cur + ' ' + w : w;
      if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t;
    });
    if (cur) lines.push(cur);
    return lines;
  }

  function paintWrappedRecap(ctx, sl, images) {
    var ink = '#22122f', light = '#fff4de', lavender = '#d7c6ff', lime = '#e7fb7d';
    var family = "'Hanken Grotesk',system-ui,sans-serif";
    function box(x, y, w, h, color, radius) {
      ctx.fillStyle = color;
      if (!radius || !ctx.roundRect) { ctx.fillRect(x, y, w, h); return; }
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, radius);
      ctx.fill();
    }
    function line(value, x, y, size, color, maxWidth, align) {
      ctx.textAlign = align || 'left';
      ctx.fillStyle = color;
      ctx.font = '700 ' + size + 'px ' + family;
      var text = String(value);
      if (ctx.measureText(text).width > maxWidth) {
        var letters = Array.from(text);
        while (letters.length && ctx.measureText(letters.join('') + '…').width > maxWidth) letters.pop();
        text = letters.join('') + '…';
      }
      ctx.fillText(text, x, y);
    }
    box(0, 0, 1080, 1920, ink);
    box(0, 0, 1080, 415, '#301b46');
    line('RESUMEN ANUAL', 70, 94, 36, lavender, 920);
    line(sl.big, 65, 241, 132, light, 950);
    box(64, 309, 952, 508, '#582cc0', 44);
    ctx.fillStyle = '#845be4';
    for (var i = 0; i < 29; i++) {
      for (var j = 0; j < 14; j++) {
        ctx.beginPath();
        ctx.arc(89 + i * 34, 343 + j * 34, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (!images.length) line('♡', 540, 665, 286, '#ff84b4', 820, 'center');
    var positions = images.length === 3 ? [1, 0, 2] : images.map(function (_, i) { return i; });
    positions.forEach(function (imgIndex, i) {
      var im = images[imgIndex], featured = imgIndex === 0;
      var w = featured ? 310 : 253, h = featured ? 444 : 370;
      var x = 540 + (i - (positions.length - 1) / 2) * 275 - w / 2, y = 562 - h / 2;
      box(x - 6, y - 6, w + 12, h + 12, ink, 20);
      if (!im) { box(x, y, w, h, '#372353', 14); line('♡', x + w / 2, y + h * .6, 82, lavender, w, 'center'); return; }
      ctx.save();
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, w, h, 14); else ctx.rect(x, y, w, h);
      ctx.clip();
      var scale = Math.max(w / im.width, h / im.height);
      var iw = im.width * scale, ih = im.height * scale;
      ctx.drawImage(im, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
      ctx.restore();
    });
    ctx.beginPath();
    ctx.moveTo(66, 758);
    ctx.bezierCurveTo(303, 620, 379, 858, 603, 732);
    ctx.bezierCurveTo(770, 641, 865, 834, 1007, 734);
    ctx.strokeStyle = '#ff84b4';
    ctx.lineWidth = 12;
    ctx.stroke();

    line('Mejor calificados', 70, 920, 39, light, 450);
    line('Títulos por tipo', 630, 920, 39, light, 380);
    box(71, 948, 938, 2, '#71598a');
    box(585, 891, 2, 330, '#71598a');
    if (!sl.rated.length) line('Sin calificaciones', 70, 1008, 33, lavender, 485);
    if (!sl.kinds.length) line('Sin títulos', 630, 1008, 33, lavender, 370);
    sl.rated.forEach(function (entry, i) {
      var y = 1008 + 66 * i;
      line((i + 1) + '  ' + entry.w.title, 70, y, 35, light, 365);
      line(entry.avg + '/100', 548, y, 28, lavender, 103, 'right');
    });
    sl.kinds.forEach(function (entry, i) {
      var y = 1008 + 66 * i;
      line(entry.label, 630, y, 35, light, 275);
      line(entry.count, 1008, y, 35, lavender, 75, 'right');
    });
    box(65, 1270, 950, 341, lime, 32);
    line(sl.mostLabel.toUpperCase(), 104, 1351, 35, ink, 850);
    var mostSize = sl.most.length > 23 ? 54 : sl.most.length > 13 ? 78 : 135;
    var mostLines = sl.most.split(' · ');
    if (mostLines.length > 1) {
      line(mostLines.slice(0, 2).join(' · '), 104, 1440, 48, ink, 857);
      if (mostLines.length > 2) line(mostLines.slice(2).join(' · '), 104, 1512, 48, ink, 857);
    } else {
      line(sl.most, 102, 1483, mostSize, ink, 857);
    }
    if (sl.mostCount) line(sl.mostCount, 964, 1561, 39, ink, 370, 'right');

    box(70, 1720, 940, 2, '#71598a');
    line(sl.totalTitles + pl(sl.totalTitles, ' título terminado', ' títulos terminados'), 70, 1790, 36, light, 460);
    line(wrappedRecapFooter(sl), 1010, 1790, 33, lavender, 470, 'right');
    line('NUESTRO DÍA', 70, 1859, 31, lavender, 940);
  }

  function slideToBlob(sl, year) {
    var W = 1080, H = 1920, c = document.createElement('canvas');
    c.width = W; c.height = H;
    var ctx = c.getContext('2d'), col = TONES[sl.tone] || TONES.rose;
    var ready = (document.fonts && document.fonts.ready) ? document.fonts.ready : Promise.resolve();
    return ready.then(function () {
      return Promise.all((sl.covers || []).slice(0, 6).map(loadImg));
    }).then(function (imgs) {
      if (sl.type === 'recap') {
        paintWrappedRecap(ctx, sl, imgs);
        return;
      }
      imgs = imgs.filter(Boolean);
      ctx.fillStyle = '#130f17'; ctx.fillRect(0, 0, W, H);
      var g = ctx.createRadialGradient(W * 0.85, 0, 0, W * 0.85, 0, 1100);
      g.addColorStop(0, 'rgba(224,154,173,.22)'); g.addColorStop(1, 'rgba(224,154,173,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      var serif = "'Instrument Serif','Iowan Old Style',Georgia,serif", sans = "'Hanken Grotesk',system-ui,sans-serif";

      // bloque de texto: se calcula la altura para centrarlo
      var big = sl.small ? 120 : (String(sl.big).length > 4 ? 150 : 360);
      ctx.font = '400 ' + big + 'px ' + serif;
      var bigLines = wrapText(ctx, sl.big, W - 160);
      ctx.font = 'italic 400 64px ' + serif;
      var subLines = wrapText(ctx, sl.sub, W - 200);
      var covH = imgs.length ? (imgs.length === 1 ? 560 : imgs.length <= 3 ? 400 : 300) + 40 : 0;
      ctx.font = '400 44px ' + sans;
      var extras = (sl.extra || []).filter(Boolean).flatMap(function (line) { return wrapText(ctx, line, W - 140); });
      var total = 50 + 60 + bigLines.length * big * 1.05 + 40 + subLines.length * 78 + covH + extras.length * 62;
      var y = Math.max(220, (H - total) / 2);

      ctx.fillStyle = col; ctx.font = '500 40px ' + sans;
      if (ctx.letterSpacing !== undefined) ctx.letterSpacing = '8px';
      ctx.fillText(String(sl.kicker).toUpperCase(), W / 2, y + 40);
      if (ctx.letterSpacing !== undefined) ctx.letterSpacing = '0px';
      y += 50 + 60;
      ctx.font = '400 ' + big + 'px ' + serif; ctx.fillStyle = col;
      bigLines.forEach(function (ln) { y += big * 1.0; ctx.fillText(ln, W / 2, y); y += big * 0.05; });
      y += 40;
      ctx.font = 'italic 400 64px ' + serif; ctx.fillStyle = '#f1e8ec';
      subLines.forEach(function (ln) { y += 78; ctx.fillText(ln, W / 2, y - 14); });
      if (imgs.length) {
        y += 40;
        var h2 = covH - 40, w2 = Math.round(h2 * 2 / 3), gap = 24;
        var perRow = imgs.length <= 3 ? imgs.length : 3;
        var rows = Math.ceil(imgs.length / perRow);
        if (rows === 2) { h2 = Math.round((covH - 40 - gap) / 2); w2 = Math.round(h2 * 2 / 3); }
        imgs.forEach(function (im, i) {
          var r = Math.floor(i / perRow), k = i % perRow, inRow = Math.min(perRow, imgs.length - r * perRow);
          var x = (W - (inRow * w2 + (inRow - 1) * gap)) / 2 + k * (w2 + gap);
          var yy = y + r * (h2 + gap);
          ctx.save();
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(x, yy, w2, h2, 20); else ctx.rect(x, yy, w2, h2);
          ctx.clip();
          var ar = im.width / im.height, tw = w2, th = w2 / ar;
          if (th < h2) { th = h2; tw = h2 * ar; }
          ctx.drawImage(im, x + (w2 - tw) / 2, yy + (h2 - th) / 2, tw, th);
          ctx.restore();
        });
        y += covH - 40;
      }
      ctx.font = '400 44px ' + sans; ctx.fillStyle = '#b9a8b3';
      extras.forEach(function (t) { y += 62; ctx.fillText(t, W / 2, y); });

      ctx.font = '400 38px ' + sans; ctx.fillStyle = '#85747f';
      ctx.fillText('Nuestro Día · ' + nm('a') + ' y ' + nm('b') + ' · ' + year, W / 2, H - 110);
    }).then(function () {
      return new Promise(function (resolve, reject) {
        c.toBlob(function (b) { b ? resolve(b) : reject(new Error('blob')); }, 'image/png');
      });
    });
  }
  function downloadBlob(blob, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }
  function shareSlides(list, year, mode) {
    toast('Preparando imagen…');
    return Promise.all(list.map(function (sl) { return slideToBlob(sl, year); })).then(function (blobs) {
      var files = blobs.map(function (b, i) { return new File([b], 'nuestro-wrapped-' + year + '-' + (i + 1) + '.png', { type: 'image/png' }); });
      function saveFiles() {
        files.forEach(function (f, i) { setTimeout(function () { downloadBlob(f, f.name); }, i * 400); });
        toast(mode === 'share' ? 'Se descargó la imagen para compartir.' : 'Imagen guardada.');
      }
      if (mode === 'share' && navigator.canShare && navigator.canShare({ files: files })) {
        return navigator.share({ files: files, title: 'Nuestro Wrapped ' + year }).catch(function (e) {
          if (e && e.name === 'AbortError') return;
          saveFiles();
        });
      }
      saveFiles();
    }).catch(function () { toast('No se pudo crear la imagen.'); });
  }
  function renderAll() {
    renderRibbon();
    renderHoy();
    renderWatch();
    renderPlans();
    renderTodos();
    renderLetters();
    renderCountdowns();
    renderPolls();
    renderMemories();
    refreshWrapped();
  }

  document.addEventListener('DOMContentLoaded', function () {
    $('#today').textContent = fmtLong(new Date());
    $('#ic-pencil').append(icon('pencil'));
    $$('[data-ic]').forEach(function (el) {
      el.append(icon(el.dataset.ic));
    });

    $('#p-date').value = todayISO();
    $('#m-date').value = todayISO();
    $('#cd-date').value = todayISO();

    buildCats();
    buildIdeas();
    buildWho();
    setupAutocomplete();

    $('#btn-names').addEventListener('click', function () {
      var box = $('#names');
      var open = box.hidden;
      box.hidden = !open;
      this.setAttribute('aria-expanded', String(open));
      if (open) {
        $('#name-a').value = S.settings.nameA;
        $('#name-b').value = S.settings.nameB;
        $('#who-am-i').value = S.me;
      }
    });

    $('#f-names').addEventListener('submit', function (e) {
      e.preventDefault();
      var na = $('#name-a').value.trim() || 'Gary';
      var nb = $('#name-b').value.trim() || 'Yumi';
      var me = $('#who-am-i').value;
      S.me = me;
      try { localStorage.setItem('nd-me', me); } catch (err) {}
      run(function () {
        return setDoc(doc(db, 'settings', 'config'), { nameA: na, nameB: nb }, { merge: true });
      }).then(function (ok) {
        if (ok) {
          $('#names').hidden = true;
          $('#btn-names').setAttribute('aria-expanded', 'false');
          toast('¡Nombres guardados!');
        }
      });
    });

    $$('.tab').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var t = this.dataset.tab;
        S.tab = t;
        $$('.tab').forEach(function (b) {
          b.setAttribute('aria-selected', String(b.dataset.tab === t));
        });
        $$('.panel').forEach(function (p) {
          p.hidden = p.id !== 'tab-' + t;
        });
      });
    });

    $$('.subtabs .chip').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var s = this.dataset.sub;
        S.sub = s;
        $$('.subtabs .chip').forEach(function (b) {
          b.classList.toggle('on', b.dataset.sub === s);
        });
        ['cartas', 'recuerdos', 'cuenta', 'votos'].forEach(function (k) {
          $('#sub-' + k).hidden = k !== s;
        });
      });
    });

    $('#day-prev').addEventListener('click', function () { S.day = addDays(S.day, -1); renderHoy(); });
    $('#day-next').addEventListener('click', function () { S.day = addDays(S.day, 1); renderHoy(); });
    $('#day-today').addEventListener('click', function () { S.day = todayISO(); renderHoy(); });

    $('#f-ev').addEventListener('submit', function (e) {
      e.preventDefault();
      var title = $('#ev-title').value.trim();
      var time = $('#ev-time').value;
      var note = $('#ev-note').value.trim();
      if (!title) return;
      run(function () {
        return add('events', { title: title, date: S.day, time: time, cat: S.evCat, note: note, done: false });
      }).then(function (ok) {
        if (ok) {
          $('#ev-title').value = '';
          $('#ev-note').value = '';
          toast('¡Actividad agregada!');
        }
      });
    });

    $('#f-watch').addEventListener('submit', function (e) {
      e.preventDefault();
      var title = $('#w-title').value.trim();
      var kindVal = $('#w-kind').value;
      var cover = $('#w-cover').value.trim();
      var platform = $('#w-plat').value.trim();
      if (!title) return;
      var btn = $('#f-watch button[type="submit"]');

      // Si no elegiste una sugerencia, se busca el título y se toma lo del mejor resultado:
      // categoría, portada y, si coincide exacto con algún nombre (romaji, inglés, español),
      // el título oficial.
      var prep = Promise.resolve({ title: title, kind: kindVal === 'auto' ? 'serie' : kindVal, cover: cover, platform: platform });
      if (kindVal === 'auto' || !cover) {
        btn.disabled = true;
        prep = fetchAllMatches(title, kindVal === 'auto' ? null : kindVal).then(function (items) {
          var best = items[0], sc = best ? matchScore(best, title) : 3;
          var kind = kindVal === 'auto' ? (best && sc <= 2 ? best.kind : 'serie') : kindVal;
          if (best && sc === 0) {
            return {
              title: best.title, kind: kind,
              cover: cover || best.img || '',
              platform: platform || (best.plats && best.plats[0]) || ''
            };
          }
          return { title: title, kind: kind, cover: cover, platform: platform };
        });
      }

      prep.then(function (info) {
        return run(function () {
          return add('watch', {
            title: info.title, kind: info.kind, cover: info.cover, platform: info.platform,
            status: 'por-ver', season: 1, ep: 0, rating: 0,
            scoreA: null, scoreB: null, revA: '', revB: ''
          });
        }).then(function (ok) { return { ok: ok, kind: info.kind, title: info.title }; });
      }).then(function (res) {
        btn.disabled = false;
        if (res.ok) {
          $('#w-title').value = '';
          $('#w-cover').value = '';
          $('#w-plat').value = '';
          $('#w-kind').value = 'auto';
          kindAuto = false;
          $('#detected-plats-box').hidden = true;
          $('#autocomplete-list').hidden = true;
          toast('¡' + res.title + ' agregado como ' + (KINDS[res.kind] || 'serie').toLowerCase() + '!');
        }
      });
    });

    $('#btn-pick').addEventListener('click', pickRandom);

    $('#pick-go').addEventListener('click', function () {
      if (!S.pickId) return;
      run(function () { return upd('watch', S.pickId, { status: 'viendo' }); }).then(function (ok) {
        if (ok) {
          $('#pick').hidden = true;
          toast('¡Marcado como En curso!');
        }
      });
    });
    $('#pick-again').addEventListener('click', pickRandom);

    $('#f-plan').addEventListener('submit', function (e) {
      e.preventDefault();
      var title = $('#p-title').value.trim();
      var place = $('#p-place').value.trim();
      var date = $('#p-date').value;
      if (!title) return;
      run(function () {
        return add('plans', { title: title, place: place, date: date, status: date ? 'agendada' : 'idea' });
      }).then(function (ok) {
        if (ok) {
          $('#p-title').value = '';
          $('#p-place').value = '';
          toast('¡Plan guardado!');
        }
      });
    });

    $('#f-todo').addEventListener('submit', function (e) {
      e.preventDefault();
      var title = $('#td-title').value.trim();
      var who = $('#td-who').value;
      if (!title) return;
      run(function () {
        return add('todos', { title: title, who: who, done: false });
      }).then(function (ok) {
        if (ok) {
          $('#td-title').value = '';
          toast('¡Pendiente agregado!');
        }
      });
    });

    $('#lt-pin').addEventListener('click', function () {
      S.pinLetter = !S.pinLetter;
      this.setAttribute('aria-pressed', String(S.pinLetter));
      this.classList.toggle('on', S.pinLetter);
    });
    $('#lt-pin').classList.add('on');

    $('#f-letter').addEventListener('submit', function (e) {
      e.preventDefault();
      var body = $('#lt-body').value.trim();
      if (!body) return;
      var willPin = S.pinLetter;
      var p = Promise.resolve();
      if (willPin) {
        S.letters.forEach(function (x) {
          if (x.pinned) p = p.then(function () { return upd('letters', x.id, { pinned: false }); });
        });
      }
      p.then(function () {
        return run(function () {
          return add('letters', { body: body, from: S.me, pinned: willPin });
        });
      }).then(function (ok) {
        if (ok) {
          $('#lt-body').value = '';
          toast('¡Cartita enviada!');
        }
      });
    });

    $('#cd-yearly').addEventListener('click', function () {
      S.yearly = !S.yearly;
      this.setAttribute('aria-pressed', String(S.yearly));
      this.classList.toggle('on', S.yearly);
    });

    $('#f-cd').addEventListener('submit', function (e) {
      e.preventDefault();
      var title = $('#cd-title').value.trim();
      var date = $('#cd-date').value;
      if (!title || !date) return;
      run(function () {
        return add('countdowns', { title: title, date: date, yearly: S.yearly });
      }).then(function (ok) {
        if (ok) {
          $('#cd-title').value = '';
          toast('¡Cuenta regresiva creada!');
        }
      });
    });

    $('#f-poll').addEventListener('submit', function (e) {
      e.preventDefault();
      var q = $('#v-q').value.trim();
      var a = $('#v-a').value.trim();
      var b = $('#v-b').value.trim();
      if (!q || !a || !b) return;
      run(function () {
        return add('polls', { q: q, a: a, b: b, votes: {} });
      }).then(function (ok) {
        if (ok) {
          $('#v-q').value = '';
          $('#v-a').value = '';
          $('#v-b').value = '';
          toast('¡Votación creada!');
        }
      });
    });

    $('#f-mem').addEventListener('submit', function (e) {
      e.preventDefault();
      var title = $('#m-title').value.trim();
      var date = $('#m-date').value;
      var note = $('#m-note').value.trim();
      var fileInput = $('#m-photo');
      var file = fileInput.files && fileInput.files[0];
      if (!title) return;

      compressImage(file).then(function (dataUrl) {
        return run(function () {
          return add('memories', { title: title, date: date, note: note, photo: dataUrl });
        });
      }).then(function (ok) {
        if (ok) {
          $('#m-title').value = '';
          $('#m-note').value = '';
          fileInput.value = '';
          toast('¡Recuerdo guardado!');
        }
      }).catch(function () {
        toast('No se pudo procesar la imagen.');
      });
    });

    setupSoloView();
    setupInstall();
    setupActivity();
    setupDeepLink();
    setupWrapped();

    try {
      var app = initializeApp(firebaseConfig);
      auth = getAuth(app);
      db = getFirestore(app);

      $('#btn-google').addEventListener('click', function () {
        signInWithPopup(auth, new GoogleAuthProvider()).catch(function (e) {
          $('#lg-msg').textContent = e.message || 'No se pudo iniciar sesión.';
        });
      });

      $('#btn-out').addEventListener('click', async function () {
        var btn = this;
        btn.disabled = true;
        try {
          // Quita la suscripción antes de cerrar la sesión de Firebase.
          await stopWebPush(S.uid).catch(function () {});
          await signOut(auth);
        } finally { btn.disabled = false; }
      });

      onAuthStateChanged(auth, function (user) {
        closeWrapped();
        wrappedReads = {};
        S.uid = user ? user.uid : null;
        pushConfig = null;
        pushDevice = null;
        resetActivity(S.uid);
        if (user) {
              $('#login').hidden = true;
          $('#shell').hidden = false;
          $('#btn-names').hidden = false;
          loadData();
        } else {
          $('#login').hidden = false;
          $('#shell').hidden = true;
          $('#btn-names').hidden = true;
          unsubs.forEach(function (fn) { fn(); });
          unsubs = [];
        }
        refreshWrapped();
      });
    } catch (e) {
      $('#offline').hidden = false;
    }
  });

  function loadData() {
    unsubs.forEach(function (fn) { fn(); });
    unsubs = [];

    var cols = ['events', 'watch', 'plans', 'todos', 'memories', 'countdowns', 'polls', 'letters'];
    cols.forEach(function (col) {
      var unsub = onSnapshot(collection(db, col), { includeMetadataChanges: true }, function (snap) {
        if (!snap.metadata.fromCache && WRAPPED_COLLECTIONS.includes(col)) wrappedReads[col] = true;
        S[col] = snap.docs.map(function (d) {
          var data = d.data();
          data.id = d.id;
          return data;
        });
        S.loaded[col] = true;
        renderAll();
      }, function () {
        if (WRAPPED_COLLECTIONS.includes(col)) wrappedReads[col] = false;
        S.loaded[col] = true;
        renderAll();
      });
      unsubs.push(unsub);
    });

    var unsubSettings = onSnapshot(doc(db, 'settings', 'config'), function (d) {
      if (d.exists()) {
        var data = d.data();
        if (data.nameA) S.settings.nameA = data.nameA;
        if (data.nameB) S.settings.nameB = data.nameB;
        S.settings.sagaModes = data.sagaModes || {};
        S.settings.sagaMeta = data.sagaMeta || {};
        buildWho();
        renderAll();
      }
    }, function () {});
    var uid = S.uid;
    loadWebPush(uid).catch(function () {});
    unsubs.push(unsubSettings, loadActivity(uid));
  }
})();
