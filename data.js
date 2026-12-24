// Data layer. Real mode talks to Firebase. Demo mode (?demo=1) keeps everything in this browser only, for testing.
export var firebaseConfig = {
  apiKey: "AIzaSyDkxvTflheIY_egFkwPdPbz_dDbw3tOanE",
  authDomain: "dazzling-and-lame-58840.firebaseapp.com",
  projectId: "dazzling-and-lame-58840",
  appId: "1:207417610639:web:59097188252d9ad069fbfa"
};
export var ADMIN_EMAIL = "larteyenoch50@gmail.com";
export var P = 'v2_'; // every collection of this site starts with v2_ so the old site is untouched

export var DEL = { __del: true };
function uid() { return Math.random().toString(36).slice(2, 12) + Date.now().toString(36).slice(-4); }

async function firebase() {
  var B = 'https://www.gstatic.com/firebasejs/10.14.1/';
  var A = await import(B + 'firebase-app.js'), F = await import(B + 'firebase-firestore.js'), U = await import(B + 'firebase-auth.js');
  var app = A.initializeApp(firebaseConfig), fs = F.getFirestore(app), auth = U.getAuth(app);
  return {
    demo: false,
    onAuth: function (cb) { return U.onAuthStateChanged(auth, function (u) { cb(u ? { email: String(u.email || '').toLowerCase() } : null); }); },
    signIn: function (e, p) { return U.signInWithEmailAndPassword(auth, e, p); },
    signUp: function (e, p) { return U.createUserWithEmailAndPassword(auth, e, p); },
    reset: function (e) { return U.sendPasswordResetEmail(auth, e); },
    signOut: function () { return U.signOut(auth); },
    sub: function (coll, cb, err) {
      return F.onSnapshot(F.collection(fs, P + coll), function (s) { cb(s.docs.map(function (d) { var o = d.data(); o.id = d.id; return o; })); }, err);
    },
    subWhere: function (coll, field, val, cb, err) {
      return F.onSnapshot(F.query(F.collection(fs, P + coll), F.where(field, '==', val)), function (s) { cb(s.docs.map(function (d) { var o = d.data(); o.id = d.id; return o; })); }, err);
    },
    subDoc: function (path, cb, err) {
      return F.onSnapshot(F.doc(fs, P + path), function (s) { cb(s.exists() ? s.data() : null); }, err);
    },
    set: function (path, data, merge) {
      var d = {}; Object.keys(data).forEach(function (k) { d[k] = data[k] && data[k].__del ? F.deleteField() : data[k]; });
      return F.setDoc(F.doc(fs, P + path), d, merge ? { merge: true } : {});
    },
    add: async function (coll, data) { var r = await F.addDoc(F.collection(fs, P + coll), data); return r.id; },
    del: function (path) { return F.deleteDoc(F.doc(fs, P + path)); },
    get: async function (path) { var s = await F.getDoc(F.doc(fs, P + path)); return s.exists() ? s.data() : null; }
  };
}

function demo() {
  var KEY = 'dl2-demo', listeners = [], authCb = null;
  var q = new URLSearchParams(location.search), who = q.get('as') || 'admin';
  var store = {};
  try { store = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) {}
  if (q.get('reset')) store = {};
  var save = function () { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) {} listeners.forEach(function (l) { l(); }); };
  var part = function (path) { var i = path.indexOf('/'); return [path.slice(0, i), path.slice(i + 1)]; };
  var user = { email: who === 'admin' ? ADMIN_EMAIL : who + '@demo.test' };
  return {
    demo: true,
    onAuth: function (cb) { authCb = cb; setTimeout(function () { cb(user); }, 0); return function () {}; },
    signIn: async function () {}, signUp: async function () {}, reset: async function () {},
    signOut: async function () { user = null; authCb && authCb(null); },
    sub: function (coll, cb) {
      var run = function () { var c = store[coll] || {}; cb(Object.keys(c).map(function (k) { var o = JSON.parse(JSON.stringify(c[k])); o.id = k; return o; })); };
      listeners.push(run); setTimeout(run, 0); return function () { listeners = listeners.filter(function (l) { return l !== run; }); };
    },
    subWhere: function (coll, field, val, cb) {
      var run = function () { var c = store[coll] || {}; cb(Object.keys(c).filter(function (k) { return c[k][field] === val; }).map(function (k) { var o = JSON.parse(JSON.stringify(c[k])); o.id = k; return o; })); };
      listeners.push(run); setTimeout(run, 0); return function () { listeners = listeners.filter(function (l) { return l !== run; }); };
    },
    subDoc: function (path, cb) {
      var p = part(path), run = function () { var d = (store[p[0]] || {})[p[1]]; cb(d ? JSON.parse(JSON.stringify(d)) : null); };
      listeners.push(run); setTimeout(run, 0); return function () { listeners = listeners.filter(function (l) { return l !== run; }); };
    },
    set: async function (path, data, merge) {
      var p = part(path); store[p[0]] = store[p[0]] || {};
      var cur = merge ? Object.assign({}, store[p[0]][p[1]] || {}) : {};
      Object.keys(data).forEach(function (k) { if (data[k] && data[k].__del) delete cur[k]; else cur[k] = JSON.parse(JSON.stringify(data[k])); });
      store[p[0]][p[1]] = cur; save();
    },
    add: async function (coll, data) { var id = uid(); store[coll] = store[coll] || {}; store[coll][id] = JSON.parse(JSON.stringify(data)); save(); return id; },
    del: async function (path) { var p = part(path); if (store[p[0]]) delete store[p[0]][p[1]]; save(); },
    get: async function (path) { var p = part(path); return (store[p[0]] || {})[p[1]] || null; }
  };
}

export async function connect() {
  if (new URLSearchParams(location.search).get('demo')) return demo();
  return firebase();
}
