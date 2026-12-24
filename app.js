// Dazzling & Lame Treasury: vouchers (PVs), approval, cashbook, budget and summary.
// It shares the same Firebase data as the main site, so approved vouchers show on the main site's Finance page.
import { connect, ADMIN_EMAIL } from './data.js?v=1';

var MAIN_SITE = 'https://larteyenoch50-gif.github.io/DAZZLING-AND-LAME-2.0/';
var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
var THEMES = [
  { id: 'gold', label: 'Gold', accent: '#F2C230', bg: '#070707', deep: '#111111', card: '#15120a', line: '#2a2619', line2: '#3a3526', track: '#1b1810' },
  { id: 'emerald', label: 'Emerald', accent: '#3FC79B', bg: '#04100c', deep: '#0a1a14', card: '#0d2119', line: '#1e3d31', line2: '#2c5546', track: '#12281f' },
  { id: 'cyan', label: 'Cyan', accent: '#2FE3F0', bg: '#051218', deep: '#0a1b23', card: '#0c2029', line: '#1b3b48', line2: '#2a5668', track: '#11262f' },
  { id: 'magenta', label: 'Magenta', accent: '#FF4FD8', bg: '#12050f', deep: '#1b0a17', card: '#240c20', line: '#46193e', line2: '#66285b', track: '#2e1029' },
  { id: 'coral', label: 'Coral', accent: '#FF8A6B', bg: '#130806', deep: '#1d0f0b', card: '#28140f', line: '#4a2519', line2: '#6b3a29', track: '#33190f' },
  { id: 'violet', label: 'Violet', accent: '#A58BFF', bg: '#0a0814', deep: '#120e22', card: '#181330', line: '#2f2755', line2: '#453a7c', track: '#1f1a3c' },
  { id: 'cream', label: 'Cream', accent: '#F5EEE6', bg: '#14110d', deep: '#1c1812', card: '#231e16', line: '#3d3527', line2: '#564b37', track: '#2c261b' }
];
var KINDS = { payment: 'Payment voucher', budget: 'Budget / itinerary', income: 'Other income' };

var DB, user = null, allow = null, ready = false, subs = [], role = null, mailCfg = null, cfg = {}, allowAll = [];
var raw = { members: [], payments: [], fin: [], pv: [] };
var form = { email: '', pass: '' }, authMode = 'in', authMsg = '';
var ui = { filter: 'all', month: 'all', draft: null, draftFor: null, note: '', busy: false };
var rafId = 0, pendingRender = false, root = document.getElementById('app');

// ---------- helpers ----------
var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
var num = function (v) { var n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return isFinite(n) && n > 0 ? n : 0; };
var r2 = function (n) { return Math.round(n * 100) / 100; };
var money = function (n) { return '\u20b5' + r2(n).toLocaleString('en-US', { maximumFractionDigits: 2 }); };
var z2 = function (v) { return (v < 10 ? '0' : '') + v; };
var iso = function (d) { return d.getFullYear() + '-' + z2(d.getMonth() + 1) + '-' + z2(d.getDate()); };
var today = function () { return iso(new Date()); };
var fdate = function (s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? (+m[3]) + ' ' + MON[+m[2] - 1] + ' ' + m[1] : (s || ''); };
var pad = function (n) { return ('0000' + n).slice(-4); };
var isAdmin = function () { return !!user && user.email === ADMIN_EMAIL; };
var treasList = function () { if (!role) return []; if (role.people && role.people.length) return role.people; return role.email ? [{ email: String(role.email).toLowerCase(), mid: role.mid, name: role.name }] : []; };
var isTreas = function () { return !!user && treasList().some(function (p) { return String(p.email).toLowerCase() === user.email; }); };
var canWrite = function () { return isAdmin() || isTreas(); };
var nameOfMid = function (id) { var m = raw.members.filter(function (x) { return x.id === id; })[0]; return m ? m.name : ''; };
var myName = function () { return allow && nameOfMid(allow.mid) || (isAdmin() ? 'The President' : (user ? user.email : '')); };
var toast = function (t) { var el = document.getElementById('toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { el.hidden = true; }, 3500); };
var fail = function (e) { console.error(e); toast(/permission|insufficient/i.test(String(e && e.message || e)) ? 'You are not allowed to do that. Ask the President to check your role.' : 'Something went wrong. Try again.'); };
var emailKey = function (e) { return String(e || '').trim().toLowerCase(); };
var pvLabel = function (p) { return 'PV-' + pad(p.no || 0); };

function applyTheme(id) {
  var t = THEMES.filter(function (x) { return x.id === id; })[0] || THEMES[2], s = document.documentElement.style;
  s.setProperty('--accent', t.accent); s.setProperty('--bg', t.bg); s.setProperty('--deep', t.deep); s.setProperty('--card', t.card);
  s.setProperty('--line', t.line); s.setProperty('--line2', t.line2); s.setProperty('--track', t.track);
  try { localStorage.setItem('dlt-theme', t.id); } catch (e) {}
}
function themeId() { try { return localStorage.getItem('dlt-theme') || 'cyan'; } catch (e) { return 'cyan'; } }

// ---------- money from the main site ----------
function memberSet() { var o = {}; raw.members.forEach(function (m) { o[m.id] = m.name; }); return o; }
function ledger() {
  var names = memberSet(), rows = [];
  raw.payments.forEach(function (p) {
    if (!names[p.mid]) return;
    var d = /^\d{4}-\d{2}-\d{2}$/.test(p.ts || '') ? p.ts : iso(new Date(p.at || Date.now()));
    rows.push({ d: d, at: p.at || 0, kind: 'contribution', desc: 'Contribution from ' + names[p.mid] + (p.tid ? ' (ID ' + p.tid + ')' : ''), inn: num(p.amt), out: 0 });
  });
  raw.fin.forEach(function (e) {
    var d = /^\d{4}-\d{2}-\d{2}$/.test(e.ts || '') ? e.ts : iso(new Date(e.at || Date.now())), a = num(e.amt);
    if (e.type === 'income') rows.push({ d: d, at: e.at || 0, kind: 'income', desc: (e.note || 'Income'), inn: a, out: 0, pv: e.pv });
    else rows.push({ d: d, at: e.at || 0, kind: 'spend', desc: (e.note || e.cat || 'Spending') + (e.cat && e.note && e.note.indexOf(e.cat) < 0 ? ' [' + e.cat + ']' : ''), inn: 0, out: a, pv: e.pv, cat: e.cat });
  });
  rows.sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : (a.at - b.at); });
  var bal = 0; rows.forEach(function (r) { bal = r2(bal + r.inn - r.out); r.bal = bal; });
  return rows;
}
function totals(rows) {
  var t = { contrib: 0, income: 0, spent: 0 };
  rows.forEach(function (r) { if (r.kind === 'contribution') t.contrib += r.inn; else if (r.kind === 'income') t.income += r.inn; else t.spent += r.out; });
  t.balance = r2(t.contrib + t.income - t.spent); return t;
}
function pvs() { return raw.pv.slice().sort(function (a, b) { return (b.no || 0) - (a.no || 0); }); }
function byId(id) { return raw.pv.filter(function (p) { return p.id === id; })[0]; }

// ---------- data ----------
function stopSubs() { subs.forEach(function (u) { try { u(); } catch (e) {} }); subs = []; }
function startSubs() {
  stopSubs();
  var bad = function (e) { console.error(e); };
  ['members', 'payments', 'fin', 'pv'].forEach(function (k) { subs.push(DB.sub(k, function (r) { raw[k] = r; sched(); }, bad)); });
  subs.push(DB.subDoc('config/group', function (d) { cfg = d || {}; sched(); }, bad));
  subs.push(DB.subDoc('roles/treasurer', function (d) { role = d; sched(); }, bad));
  subs.push(DB.subDoc('allow/' + user.email, function (d) { allow = d; ready = true; sched(); }, function (e) { console.error(e); ready = true; sched(); }));
  if (isAdmin()) subs.push(DB.subDoc('roles/mail', function (d) { mailCfg = d; sched(); }, bad));
  if (isAdmin()) subs.push(DB.sub('allow', function (r) { allowAll = r; sched(); }, bad));
}
async function boot() {
  root.innerHTML = '<p style="padding:40px;color:var(--fg3)">Loading...</p>';
  applyTheme(themeId());
  try { DB = await connect(); } catch (e) { root.innerHTML = '<div class="login"><h2>Could not start</h2><p>Check your internet and refresh.</p></div>'; return; }
  DB.onAuth(function (u) {
    stopSubs(); user = u; allow = null; ready = false; role = null;
    if (u) startSubs();
    sched();
  });
  window.addEventListener('hashchange', function () { ui.draft = null; ui.note = ''; sched(); });
}
function sched() { if (!rafId) rafId = requestAnimationFrame(render); }

// ---------- routing ----------
function route() {
  var h = (location.hash || '#/').replace(/^#\/?/, ''), p = h.split('/');
  return { r: p[0] || 'home', arg: p[1] ? decodeURIComponent(p[1]) : '' };
}

// ---------- shell ----------
function shell(inner, r) {
  var nav = [['home', 'Overview'], ['pv', 'Vouchers'], ['cashbook', 'Cashbook'], ['budget', 'Budget'], ['summary', 'Summary']];
  if (isAdmin()) nav.push(['roles', 'Roles']);
  var id = themeId();
  return '<header class="top"><a class="brand" href="#/"><img src="logo.png" alt=""><span><b>Dazzling &amp; Lame</b><small>Treasury</small></span></a>' +
    '<nav aria-label="Main">' + nav.map(function (n) { return '<a href="#/' + (n[0] === 'home' ? '' : n[0]) + '" class="' + (r === n[0] || (r === 'pv' && n[0] === 'pv') ? 'on' : '') + '">' + n[1] + '</a>'; }).join('') + '</nav>' +
    '<div class="tools" role="group" aria-label="Colour theme">' + THEMES.map(function (t) { return '<button type="button" class="dot" data-act="theme" data-v="' + t.id + '" aria-label="' + t.label + ' theme" title="' + t.label + '" style="background:' + t.accent + ';box-shadow:' + (t.id === id ? '0 0 0 2px var(--bg),0 0 0 4px var(--fg)' : 'none') + '"></button>'; }).join('') +
    '<a class="chip" href="' + MAIN_SITE + '" style="display:inline-flex;align-items:center">Main site</a><button type="button" class="chip" data-act="signout">Sign out</button></div></header>' +
    '<main>' + inner + '</main>';
}
function badge(s) { return '<span class="badge st-' + esc(s) + '">' + esc(s === 'pending' ? 'Awaiting approval' : s) + '</span>'; }

// ---------- pages ----------
function homePage() {
  var rows = ledger(), t = totals(rows), list = pvs(), pend = list.filter(function (p) { return p.status === 'pending'; });
  var pendSum = 0; pend.forEach(function (p) { if (p.kind === 'payment') pendSum += num(p.total); });
  var who = isAdmin() ? 'President' : isTreas() ? 'Treasurer' : 'Member';
  return '<div><h1>Treasury</h1><p class="sub">Signed in as ' + esc(myName()) + ' (' + who + '). Vouchers are written by the Treasurer and approved by the President. Approved payments are posted to the main site automatically.</p></div>' +
    '<div class="grid"><div class="card"><small>Contributions received</small><b>' + money(t.contrib) + '</b></div><div class="card"><small>Other income</small><b>' + money(t.income) + '</b></div><div class="card"><small>Spent</small><b>' + money(t.spent) + '</b></div><div class="card"><small>Balance now</small><b style="color:var(--accent)">' + money(t.balance) + '</b></div></div>' +
    '<div class="card"><div class="item"><h2>' + (isAdmin() ? 'Waiting for your approval' : 'Waiting for approval') + '</h2>' + (canWrite() ? '<a class="btn" href="#/pv/new">+ New voucher</a>' : '') + '</div>' +
    (pend.length ? '<p class="muted" style="margin:6px 0 12px">' + pend.length + ' voucher' + (pend.length > 1 ? 's' : '') + (pendSum ? ', ' + money(pendSum) + ' of payments if all approved' : '') + '.</p><div class="list">' + pend.map(pvRow).join('') + '</div>' : '<p class="muted" style="margin-top:8px">Nothing is waiting. All vouchers have been dealt with.</p>') + '</div>' +
    '<div class="card"><h2 style="margin-bottom:10px">Latest on the cashbook</h2>' + cashTable(rows.slice(-6).reverse(), true) + '<p style="margin-top:10px"><a class="link" href="#/cashbook">Open the full cashbook</a></p></div>';
}
function pvRow(p) {
  return '<a class="card item" href="#/pv/' + esc(p.id) + '" style="padding:14px 18px"><span><b class="cond" style="font-size:22px">' + pvLabel(p) + '</b> &nbsp;' + esc(p.title) + '<br><span class="muted">' + esc(KINDS[p.kind] || p.kind) + ' &middot; ' + esc(p.byName || '') + ' &middot; ' + fdate(p.date) + '</span></span><span style="display:flex;gap:14px;align-items:center"><b class="cond" style="font-size:26px">' + money(p.total) + '</b>' + badge(p.status) + '</span></a>';
}
function listPage() {
  var list = pvs(), f = ui.filter;
  var shown = list.filter(function (p) { return f === 'all' || p.status === f; });
  var chips = [['all', 'All'], ['pending', 'Awaiting approval'], ['approved', 'Approved'], ['rejected', 'Rejected'], ['reversed', 'Reversed']];
  return '<div class="item"><h1>Vouchers</h1>' + (canWrite() ? '<a class="btn" href="#/pv/new">+ New voucher</a>' : '') + '</div>' +
    '<div class="chips">' + chips.map(function (c) { return '<button class="chip' + (f === c[0] ? ' on' : '') + '" data-act="filter" data-v="' + c[0] + '">' + c[1] + ' (' + list.filter(function (p) { return c[0] === 'all' || p.status === c[0]; }).length + ')</button>'; }).join('') + '</div>' +
    (shown.length ? '<div class="list">' + shown.map(pvRow).join('') + '</div>' : '<p class="note">No vouchers here yet.' + (canWrite() ? ' Press New voucher to write the first one.' : '') + '</p>');
}

// ----- voucher form -----
function blankDraft() { return { kind: 'payment', title: '', cat: '', payee: '', needBy: '', notes: '', lines: [{ d: '', q: '1', u: '' }] }; }
function draftTotal() { var t = 0; ui.draft.lines.forEach(function (l) { t += num(l.q) * num(l.u); }); return r2(t); }
function formPage(editing) {
  var d = ui.draft, cats = budgetCats();
  var lab = d.kind === 'budget' ? ['Budget name', 'e.g. Year-end get-together', 'Programme / itinerary', 'Write the plan: what happens, when and where.'] : d.kind === 'income' ? ['What is the income for?', 'e.g. Donation from a well-wisher', 'Notes', 'Who gave it and why.'] : ['What is the payment for?', 'e.g. Hall booking for the meeting', 'Notes', 'Anything the President should know.'];
  return '<div><h1>' + (editing ? 'Edit ' + pvLabel(editing) : 'New voucher') + '</h1><p class="sub">Fill in the voucher and send it to the President for approval. You cannot post anything to the books until it is approved.</p></div>' +
    '<div class="card list" id="pvform">' +
    '<div class="row"><label>Type<select id="f_kind" data-f="kind">' + Object.keys(KINDS).map(function (k) { return '<option value="' + k + '"' + (d.kind === k ? ' selected' : '') + '>' + KINDS[k] + '</option>'; }).join('') + '</select></label>' +
    '<label>' + lab[0] + '<input id="f_title" data-f="title" value="' + esc(d.title) + '" placeholder="' + lab[1] + '"></label></div>' +
    '<div class="row"><label>' + (d.kind === 'budget' ? 'Budget category (shows on the main site)' : 'Category') + '<input id="f_cat" data-f="cat" list="cats" value="' + esc(d.cat) + '" placeholder="e.g. Events"></label><datalist id="cats">' + cats.map(function (c) { return '<option value="' + esc(c) + '">'; }).join('') + '</datalist>' +
    (d.kind === 'payment' ? '<label>Pay to (name or business)<input id="f_payee" data-f="payee" value="' + esc(d.payee) + '"></label>' : '') +
    '<label>Needed by<input id="f_needBy" data-f="needBy" type="date" value="' + esc(d.needBy) + '"></label></div>' +
    '<h2 style="margin-top:6px">' + (d.kind === 'budget' ? 'Budget lines' : d.kind === 'income' ? 'Amount lines' : 'Items') + '</h2>' +
    '<div class="tw"><table><thead><tr><th>Description</th><th class="n" style="width:90px">Qty</th><th class="n" style="width:130px">Unit cost (\u20b5)</th><th class="n" style="width:120px">Amount</th><th style="width:60px"></th></tr></thead><tbody>' +
    d.lines.map(function (l, i) { return '<tr><td><input id="l' + i + 'd" data-l="d" data-i="' + i + '" value="' + esc(l.d) + '" aria-label="Description"></td><td><input id="l' + i + 'q" data-l="q" data-i="' + i + '" inputmode="decimal" value="' + esc(l.q) + '" aria-label="Quantity"></td><td><input id="l' + i + 'u" data-l="u" data-i="' + i + '" inputmode="decimal" value="' + esc(l.u) + '" aria-label="Unit cost"></td><td class="n" id="la' + i + '">' + money(num(l.q) * num(l.u)) + '</td><td>' + (d.lines.length > 1 ? '<button class="link" data-act="delline" data-i="' + i + '">Remove</button>' : '') + '</td></tr>'; }).join('') +
    '</tbody><tfoot><tr><td colspan="3" style="text-align:right;font-weight:700">Total</td><td class="n" style="font:800 26px \'Barlow Condensed\',sans-serif" id="ptot">' + money(draftTotal()) + '</td><td></td></tr></tfoot></table></div>' +
    '<div><button class="btn ghost sm" data-act="addline">+ Add a line</button></div>' +
    '<label>' + lab[2] + '<textarea id="f_notes" data-f="notes" placeholder="' + lab[3] + '">' + esc(d.notes) + '</textarea></label>' +
    '<div class="item"><span class="muted">Prepared by ' + esc(myName()) + '</span><span style="display:flex;gap:10px;flex-wrap:wrap"><a class="btn ghost" href="#/pv' + (editing ? '/' + esc(editing.id) : '') + '">Cancel</a><button class="btn" data-act="submitpv"' + (ui.busy ? ' disabled' : '') + '>' + (editing ? 'Resubmit for approval' : 'Send for approval') + '</button></span></div></div>';
}
function budgetCats() {
  var o = {}, out = [];
  (cfg.finBudgets || []).forEach(function (b) { if (b && b.cat) o[String(b.cat).toLowerCase()] = b.cat; });
  if (cfg.evName) o[String(cfg.evName).toLowerCase()] = cfg.evName;
  raw.fin.forEach(function (e) { if (e.cat && e.type !== 'income') o[String(e.cat).toLowerCase()] = e.cat; });
  Object.keys(o).forEach(function (k) { out.push(o[k]); }); return out.sort();
}

// ----- voucher view -----
function detailPage(p) {
  var rows = p.lines || [], mine = canWrite(), admin = isAdmin();
  var sheet = '<div class="card list" id="sheet"><div class="item"><div><small class="muted" style="text-transform:uppercase;letter-spacing:.12em">' + esc(KINDS[p.kind] || '') + '</small><h1 style="font-size:clamp(34px,6vw,56px)">' + pvLabel(p) + '</h1></div><div style="text-align:right">' + badge(p.status) + '<div class="muted" style="margin-top:6px">Dated ' + fdate(p.date) + '</div></div></div>' +
    '<h2>' + esc(p.title) + '</h2>' +
    '<div class="grid"><div class="card" style="padding:12px 16px"><small>Category</small><b style="font-size:24px">' + esc(p.cat || 'General') + '</b></div>' + (p.payee ? '<div class="card" style="padding:12px 16px"><small>Pay to</small><b style="font-size:24px">' + esc(p.payee) + '</b></div>' : '') + (p.needBy ? '<div class="card" style="padding:12px 16px"><small>Needed by</small><b style="font-size:24px">' + fdate(p.needBy) + '</b></div>' : '') + '<div class="card" style="padding:12px 16px"><small>Total</small><b style="font-size:30px;color:var(--accent)">' + money(p.total) + '</b></div></div>' +
    '<div class="tw"><table><thead><tr><th>Description</th><th class="n">Qty</th><th class="n">Unit cost</th><th class="n">Amount</th></tr></thead><tbody>' +
    rows.map(function (l) { return '<tr><td>' + esc(l.d) + '</td><td class="n">' + esc(l.q) + '</td><td class="n">' + money(num(l.u)) + '</td><td class="n">' + money(num(l.q) * num(l.u)) + '</td></tr>'; }).join('') +
    '</tbody><tfoot><tr><td colspan="3" style="text-align:right;font-weight:700">Total</td><td class="n"><b>' + money(p.total) + '</b></td></tr></tfoot></table></div>' +
    (p.notes ? '<div><small class="muted" style="text-transform:uppercase;letter-spacing:.1em">' + (p.kind === 'budget' ? 'Programme / itinerary' : 'Notes') + '</small><p style="white-space:pre-wrap">' + esc(p.notes) + '</p></div>' : '') +
    (p.decision || p.decidedAt ? '<div class="note"><b>' + (p.status === 'rejected' ? 'Rejected' : p.status === 'reversed' ? 'Approval reversed' : 'Approved') + '</b>' + (p.decidedAt ? ' on ' + fdate(iso(new Date(p.decidedAt))) : '') + (p.decision ? ': ' + esc(p.decision) : '') + '</div>' : '') +
    (p.status === 'approved' && p.finId && !raw.fin.some(function (e) { return e.id === p.finId; }) ? '<div class="note warn">This entry was removed from the main site\'s Finance page after approval, so the books no longer include it.</div>' : '') +
    '<div class="sig"><div>Prepared by: ' + esc(p.byName || '') + ' (Treasurer)</div><div>Approved by: President</div></div></div>';
  var act = '<div class="noprint list">';
  if (admin && p.status === 'pending') act += '<div class="card list"><h2>Your decision</h2><label>Note (required if you reject)<textarea id="decNote" placeholder="Optional note to the Treasurer">' + esc(ui.note) + '</textarea></label><div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn" data-act="approve"' + (ui.busy ? ' disabled' : '') + '>Approve</button><button class="btn bad" data-act="reject"' + (ui.busy ? ' disabled' : '') + '>Reject</button></div>' + (p.kind === 'payment' ? '<p class="muted">Approving posts ' + money(p.total) + ' as spending on the main site.</p>' : p.kind === 'income' ? '<p class="muted">Approving posts ' + money(p.total) + ' as income on the main site.</p>' : '<p class="muted">Approving adds this budget to the main site\'s Finance page.</p>') + '</div>';
  if (admin && p.status === 'approved') act += '<div class="card list"><h2>Reverse approval</h2><p class="muted">Takes the money back out of the books and the main site. The voucher stays on record as reversed.</p><label>Reason<input id="decNote" value="' + esc(ui.note) + '"></label><div><button class="btn bad sm" data-act="reverse"' + (ui.busy ? ' disabled' : '') + '>Reverse this approval</button></div></div>';
  var own = mine && (admin || (isTreas() && (p.status === 'pending' || p.status === 'rejected')));
  act += '<div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn ghost" onclick="window.print()">Print voucher</button>' + (mine && (p.status === 'pending' || p.status === 'rejected') ? '<a class="btn ghost" href="#/pv/' + esc(p.id) + '/edit">' + (p.status === 'rejected' ? 'Edit and resubmit' : 'Edit') + '</a>' : '') + (own && (p.status === 'pending' || p.status === 'rejected') ? '<button class="btn ghost" data-act="delpv" data-id="' + esc(p.id) + '">Delete</button>' : '') + '<a class="btn ghost" href="#/pv">All vouchers</a></div>';
  var rec = p.receipts || [];
  act += '<div class="card list"><h2>Receipts and notes</h2>' + (rec.length ? rec.map(function (r) { return '<div class="note"><b>' + esc(r.by || '') + '</b> &middot; ' + fdate(iso(new Date(r.at || 0))) + '<br>' + esc(r.note) + (r.img ? '<br><a href="' + esc(r.img) + '" target="_blank" rel="noopener"><img src="' + esc(r.img) + '" alt="Receipt" style="max-height:220px;border-radius:8px;margin-top:8px"></a>' : '') + '</div>'; }).join('') : '<p class="muted">No receipts or notes yet.</p>') +
    (mine ? '<label>Add a note (for example: paid by MoMo, ref 123)<textarea id="recNote">' + '</textarea></label><div class="row"><label>Photo of the receipt (optional)<input id="recImg" type="file" accept="image/*"></label></div><div><button class="btn sm" data-act="addrec" data-id="' + esc(p.id) + '"' + (ui.busy ? ' disabled' : '') + '>Save note</button></div>' : '') + '</div></div>';
  return sheet + act;
}

// ----- cashbook, budget, summary -----
function cashTable(rows, compact) {
  if (!rows.length) return '<p class="muted">Nothing recorded yet.</p>';
  return '<div class="tw"><table><thead><tr><th>Date</th><th>Details</th><th class="n">Money in</th><th class="n">Money out</th>' + (compact ? '' : '<th class="n">Balance</th>') + '</tr></thead><tbody>' +
    rows.map(function (r) { return '<tr><td style="white-space:nowrap">' + fdate(r.d) + '</td><td>' + esc(r.desc) + (r.pv ? ' <a class="link" href="#/pv/' + esc(r.pv) + '">voucher</a>' : '') + '</td><td class="n" style="color:var(--ok)">' + (r.inn ? money(r.inn) : '') + '</td><td class="n" style="color:var(--bad)">' + (r.out ? money(r.out) : '') + '</td>' + (compact ? '' : '<td class="n"><b>' + money(r.bal) + '</b></td>') + '</tr>'; }).join('') + '</tbody></table></div>';
}
function cashbookPage() {
  var all = ledger(), months = []; all.forEach(function (r) { var m = r.d.slice(0, 7); if (months.indexOf(m) < 0) months.push(m); }); months.reverse();
  var sel = ui.month !== 'all' && months.indexOf(ui.month) >= 0 ? ui.month : 'all';
  var rows = sel === 'all' ? all : all.filter(function (r) { return r.d.slice(0, 7) === sel; });
  var open = 0; if (sel !== 'all' && rows.length) open = r2(rows[0].bal - rows[0].inn + rows[0].out);
  var tin = 0, tout = 0; rows.forEach(function (r) { tin += r.inn; tout += r.out; });
  var ml = function (m) { return MON[+m.slice(5) - 1] + ' ' + m.slice(0, 4); };
  return '<div class="item"><h1>Cashbook</h1><button class="btn ghost" data-act="csv">Download as spreadsheet</button></div><p class="sub">Every contribution, income and approved payment, with a running balance. The same figures appear on the main site.</p>' +
    '<label style="max-width:260px">Show<select id="monthSel" data-act="month"><option value="all">Everything</option>' + months.map(function (m) { return '<option value="' + m + '"' + (sel === m ? ' selected' : '') + '>' + ml(m) + '</option>'; }).join('') + '</select></label>' +
    '<div class="grid">' + (sel !== 'all' ? '<div class="card"><small>Opening balance</small><b>' + money(open) + '</b></div>' : '') + '<div class="card"><small>Money in</small><b style="color:var(--ok)">' + money(tin) + '</b></div><div class="card"><small>Money out</small><b style="color:var(--bad)">' + money(tout) + '</b></div><div class="card"><small>' + (sel === 'all' ? 'Balance' : 'Closing balance') + '</small><b style="color:var(--accent)">' + money(rows.length ? rows[rows.length - 1].bal : 0) + '</b></div></div>' +
    '<div class="card">' + cashTable(rows, false) + '</div>';
}
function budgetRows() {
  var spent = {}; raw.fin.forEach(function (e) { if (e.type !== 'income') { var k = String(e.cat || '').toLowerCase(); spent[k] = (spent[k] || 0) + num(e.amt); } });
  var pend = {}; raw.pv.forEach(function (p) { if (p.status === 'pending' && p.kind === 'payment') { var k = String(p.cat || '').toLowerCase(); pend[k] = (pend[k] || 0) + num(p.total); } });
  var list = []; if (cfg.evName) list.push({ cat: cfg.evName, amt: num(cfg.evBudget) });
  (cfg.finBudgets || []).forEach(function (b) { if (b && b.cat) list.push({ cat: b.cat, amt: num(b.amt) }); });
  return list.map(function (b) { var k = String(b.cat).toLowerCase(), s = spent[k] || 0; return { cat: b.cat, amt: b.amt, spent: s, left: b.amt - s, pend: pend[k] || 0 }; });
}
function budgetPage() {
  var rows = budgetRows(), tb = 0, ts = 0; rows.forEach(function (r) { tb += r.amt; ts += r.spent; });
  return '<div class="item"><h1>Budget</h1>' + (canWrite() ? '<a class="btn" href="#/pv/new">+ Propose a budget</a>' : '') + '</div><p class="sub">Approved budgets against what has really been spent. Budgets are proposed on a voucher and become active once the President approves.</p>' +
    '<div class="grid"><div class="card"><small>Total budgeted</small><b>' + money(tb) + '</b></div><div class="card"><small>Spent so far</small><b>' + money(ts) + '</b></div><div class="card"><small>Left</small><b style="color:' + (tb - ts < 0 ? 'var(--bad)' : 'var(--accent)') + '">' + money(tb - ts) + '</b></div></div>' +
    (rows.length ? '<div class="list">' + rows.map(function (r) { var pc = r.amt > 0 ? Math.min(100, r.spent / r.amt * 100) : 0; return '<div class="card list" style="gap:8px"><div class="item"><b class="cond" style="font-size:24px">' + esc(r.cat) + '</b><span>' + money(r.spent) + ' of ' + money(r.amt) + '</span></div><div class="bar' + (r.left < 0 ? ' over' : '') + '"><i style="width:' + pc.toFixed(1) + '%"></i></div><div class="muted">' + (r.left < 0 ? 'Over budget by ' + money(-r.left) : money(r.left) + ' left') + (r.pend ? ' &middot; ' + money(r.pend) + ' awaiting approval' : '') + '</div></div>'; }).join('') + '</div>' : '<p class="note">No budgets yet. The Treasurer can propose one with a Budget / itinerary voucher.</p>');
}
function summaryPage() {
  var rows = ledger(), t = totals(rows), by = {}, cats = {};
  rows.forEach(function (r) { var m = r.d.slice(0, 7); by[m] = by[m] || { i: 0, o: 0 }; by[m].i += r.inn; by[m].o += r.out; if (r.kind === 'spend') { var c = r.cat || 'General'; cats[c] = (cats[c] || 0) + r.out; } });
  var ms = Object.keys(by).sort().reverse(), cs = Object.keys(cats).sort(function (a, b) { return cats[b] - cats[a]; });
  return '<h1>Summary</h1><p class="sub">Income and spending by month and by category.</p>' +
    '<div class="grid"><div class="card"><small>Total income</small><b style="color:var(--ok)">' + money(t.contrib + t.income) + '</b></div><div class="card"><small>Total spent</small><b style="color:var(--bad)">' + money(t.spent) + '</b></div><div class="card"><small>Net</small><b style="color:var(--accent)">' + money(t.balance) + '</b></div></div>' +
    '<div class="card"><h2 style="margin-bottom:10px">By month</h2>' + (ms.length ? '<div class="tw"><table><thead><tr><th>Month</th><th class="n">Income</th><th class="n">Spent</th><th class="n">Net</th></tr></thead><tbody>' + ms.map(function (m) { var x = by[m]; return '<tr><td>' + MON[+m.slice(5) - 1] + ' ' + m.slice(0, 4) + '</td><td class="n">' + money(x.i) + '</td><td class="n">' + money(x.o) + '</td><td class="n"><b>' + money(x.i - x.o) + '</b></td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="muted">Nothing recorded yet.</p>') + '</div>' +
    '<div class="card"><h2 style="margin-bottom:10px">Spending by category</h2>' + (cs.length ? '<div class="tw"><table><thead><tr><th>Category</th><th class="n">Spent</th><th class="n">Share</th></tr></thead><tbody>' + cs.map(function (c) { return '<tr><td>' + esc(c) + '</td><td class="n">' + money(cats[c]) + '</td><td class="n">' + (t.spent ? Math.round(cats[c] / t.spent * 100) : 0) + '%</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="muted">No spending yet.</p>') + '</div>';
}
function rolesPage() {
  var mails = {}; allowAll.forEach(function (a) { if (a.mid) mails[a.mid] = a.id; });
  var list = treasList(), have = {}; list.forEach(function (p) { have[p.mid] = 1; });
  var pick = raw.members.filter(function (m) { return mails[m.id] && !have[m.id]; }).sort(function (a, b) { return String(a.name).localeCompare(b.name); });
  return '<h1>Roles</h1><p class="sub">The President (admin) approves vouchers. Add one or more Treasurers, who write vouchers and receipts. Only members who already have a login email can be picked.</p>' +
    '<div class="card list"><div class="note">President: <b>' + esc(ADMIN_EMAIL) + '</b></div>' +
    '<h2>Treasurers</h2>' + (list.length ? list.map(function (p) { return '<div class="note item"><span><b>' + esc(p.name || p.email) + '</b></span><button class="btn ghost sm" data-act="deltreas" data-v="' + esc(p.mid || '') + '">Remove</button></div>'; }).join('') : '<p class="muted">No Treasurer chosen yet.</p>') +
    '<label style="max-width:360px">Add a Treasurer<select id="trSel"><option value="">Select a member</option>' + pick.map(function (m) { return '<option value="' + esc(m.id) + '">' + esc(m.name) + '</option>'; }).join('') + '</select></label>' +
    '<div><button class="btn" data-act="addtreas">Add Treasurer</button></div>' +
    '<h2 style="margin-top:22px">Approval emails</h2><p class="muted">When you approve a voucher, the Treasurer who wrote it gets an email at her login address. Paste the three EmailJS details here (emailjs.com, free).</p>' +
    ((mailCfg || {}).svc && !ui.editMail ? '<div class="note item"><span><b>Emails are ON.</b> The settings are saved and hidden.</span><button class="btn ghost sm" data-act="editmail">Change</button></div>' :
    '<label style="max-width:360px">Service ID<input id="mSvc" value="' + esc((mailCfg || {}).svc || '') + '"></label>' +
    '<label style="max-width:360px">Template ID<input id="mTpl" value="' + esc((mailCfg || {}).tpl || '') + '"></label>' +
    '<label style="max-width:360px">Public Key<input id="mKey" value="' + esc((mailCfg || {}).key || '') + '"></label>' +
    '<div><button class="btn" data-act="savemail">Save email settings</button> <span class="muted">Emails are OFF</span></div>') +
    (raw.members.length && !pick.length && !list.length ? '<p class="muted">No member has a login email yet. Add emails on the main site\'s Members page first.</p>' : '') + '</div>';
}

// ---------- screens before sign-in ----------
function loginView() {
  var up = authMode === 'up', rs = authMode === 'reset';
  return '<div class="login"><a class="brand" href="#/"><img src="logo.png" alt=""><span><b>Dazzling &amp; Lame</b><small>Treasury</small></span></a>' +
    '<h1 style="font-size:48px">' + (up ? 'Create my account' : rs ? 'Reset password' : 'Sign in') + '</h1>' +
    '<p class="muted">' + (up ? 'Use the same email you use on the main site.' : rs ? 'We will email you a link to choose a new password.' : 'Members only. Use the same email and password as the main site.') + '</p>' +
    '<label>Email<input id="lgEmail" type="email" autocomplete="email" value="' + esc(form.email) + '" data-form="email"></label>' +
    (rs ? '' : '<label>Password<input id="lgPass" type="password" autocomplete="' + (up ? 'new-password' : 'current-password') + '" value="' + esc(form.pass) + '" data-form="pass"></label>') +
    '<div><button class="btn" data-act="auth">' + (up ? 'Create account' : rs ? 'Send reset link' : 'Sign in') + '</button></div>' +
    '<p style="color:var(--accent);font-weight:600;min-height:1.5em">' + esc(authMsg) + '</p>' +
    '<p class="muted">' + (up ? '<button class="link" data-act="mode" data-v="in">I already have an account</button>' : '<button class="link" data-act="mode" data-v="up">First time? Create my account</button> &nbsp; <button class="link" data-act="mode" data-v="reset">Forgot password</button>') + '</p></div>';
}
function blockedView() {
  return '<div class="login"><h1 style="font-size:44px">Not added yet</h1><p>Your email (' + esc(user.email) + ') has not been added to the group yet. Ask the President to add it on the main site, then press Check again.</p><div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn" data-act="recheck">Check again</button><button class="btn ghost" data-act="signout">Sign out</button></div></div>';
}
async function doAuth() {
  var email = emailKey(form.email), pass = form.pass;
  if (!email) { authMsg = 'Type your email.'; render(); return; }
  try {
    if (authMode === 'reset') { await DB.reset(email); authMsg = 'Done. Check your email for the reset link.'; }
    else if (!pass || pass.length < 6) authMsg = 'Type a password of at least 6 characters.';
    else if (authMode === 'up') { authMsg = ''; await DB.signUp(email, pass); }
    else { authMsg = ''; await DB.signIn(email, pass); }
  } catch (e) {
    var c = String(e && e.code || '');
    authMsg = /wrong-password|invalid-credential|user-not-found/.test(c) ? 'Wrong email or password. If this is your first time, press Create my account.' : /email-already/.test(c) ? 'That email already has an account. Press Sign in.' : /weak/.test(c) ? 'Choose a stronger password.' : /invalid-email/.test(c) ? 'That email does not look right.' : 'Something went wrong. Try again.';
  }
  render();
}

// ---------- render ----------
function render() {
  rafId = 0;
  if (!DB) return;
  var ae = document.activeElement;
  if (user && ae && root.contains(ae) && ae.tagName === 'INPUT' && (ae.type === 'date' || ae.type === 'file')) { pendingRender = true; return; }
  if (!user) { root.innerHTML = loginView(); return; }
  if (!ready) { root.innerHTML = '<p style="padding:40px;color:var(--fg3)">Loading...</p>'; return; }
  if (!isAdmin() && !allow) { root.innerHTML = blockedView(); return; }
  var rt = route(), html, keep = {}, foc = null;
  if (ae && root.contains(ae) && ae.id) foc = { id: ae.id, s: ae.selectionStart, e: ae.selectionEnd };
  Array.prototype.forEach.call(root.querySelectorAll('textarea[id],select[id]'), function (e) { keep[e.id] = e.value; });
  var sy = window.scrollY;
  try {
    if (rt.r === 'pv' && (rt.arg === 'new' || (rt.arg && location.hash.split('/')[3] === 'edit'))) {
      var ed = rt.arg === 'new' ? null : byId(rt.arg);
      if (!canWrite()) html = '<p class="note">Only the Treasurer can write vouchers.</p>';
      else if (rt.arg !== 'new' && !ed) html = '<p class="note">Voucher not found.</p>';
      else if (ed && ed.status !== 'pending' && ed.status !== 'rejected') html = '<p class="note">This voucher can no longer be edited.</p>';
      else {
        var key = rt.arg === 'new' ? 'new' : ed.id;
        if (!ui.draft || ui.draftFor !== key) { ui.draftFor = key; ui.draft = ed ? { kind: ed.kind, title: ed.title, cat: ed.cat || '', payee: ed.payee || '', needBy: ed.needBy || '', notes: ed.notes || '', lines: (ed.lines || []).map(function (l) { return { d: l.d, q: String(l.q), u: String(l.u) }; }) } : blankDraft(); }
        html = formPage(ed);
      }
    } else if (rt.r === 'pv' && rt.arg) { var p = byId(rt.arg); html = p ? detailPage(p) : (raw.pv.length || ready ? '<p class="note">Voucher not found. <a class="link" href="#/pv">Back to vouchers</a></p>' : ''); }
    else if (rt.r === 'pv') html = listPage();
    else if (rt.r === 'cashbook') html = cashbookPage();
    else if (rt.r === 'budget') html = budgetPage();
    else if (rt.r === 'summary') html = summaryPage();
    else if (rt.r === 'roles') html = isAdmin() ? rolesPage() : '<p class="note">Only the President can change roles.</p>';
    else html = homePage();
    root.innerHTML = shell(html, rt.r);
  } catch (e) { console.error(e); root.innerHTML = '<div class="login"><h2>Something went wrong</h2><p>' + esc(e.message) + '</p><a class="link" href="#/">Go to the overview</a></div>'; return; }
  Object.keys(keep).forEach(function (id) { var e = document.getElementById(id); if (e && id !== 'monthSel' && id !== 'trSel' && id !== 'f_kind' && id !== 'f_notes') e.value = keep[id]; });
  if (foc) { var f = document.getElementById(foc.id); if (f) { f.focus(); try { f.setSelectionRange(foc.s, foc.e); } catch (e) {} } }
  window.scrollTo(0, sy);
}

// ---------- actions ----------
function readImage(file) {
  return new Promise(function (res) {
    if (!file) return res('');
    var fr = new FileReader();
    fr.onload = function () { var im = new Image(); im.onload = function () { var k = Math.min(1, 900 / Math.max(im.width, im.height)), cv = document.createElement('canvas'); cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k); cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height); res(cv.toDataURL('image/jpeg', 0.7)); }; im.onerror = function () { res(''); }; im.src = fr.result; };
    fr.onerror = function () { res(''); }; fr.readAsDataURL(file);
  });
}
async function submitPv() {
  var d = ui.draft, rt = route(), ed = rt.arg === 'new' ? null : byId(rt.arg), total = draftTotal();
  var lines = d.lines.filter(function (l) { return String(l.d).trim() || num(l.q) * num(l.u) > 0; }).map(function (l) { return { d: String(l.d).trim(), q: String(num(l.q) || 1), u: String(num(l.u)) }; });
  if (!String(d.title).trim()) { toast('Give the voucher a title.'); return; }
  if (!lines.length || total <= 0) { toast('Add at least one line with an amount.'); return; }
  if (d.kind === 'budget' && !String(d.cat).trim()) { toast('Type the budget category.'); return; }
  ui.busy = true; render();
  try {
    var doc = { kind: d.kind, title: String(d.title).trim(), cat: String(d.cat).trim(), payee: String(d.payee || '').trim(), needBy: d.needBy || '', notes: String(d.notes || '').trim(), lines: lines, total: total, status: 'pending' };
    if (ed) {
      var Del = { __del: true };
      await DB.set('pv/' + ed.id, Object.assign(doc, { decision: Del, decidedAt: Del, decidedBy: Del }), true);
      toast('Resubmitted for approval.'); ui.draft = null; location.hash = '#/pv/' + ed.id;
    } else {
      var no = raw.pv.reduce(function (m, p) { return Math.max(m, p.no || 0); }, 0) + 1;
      var id = await DB.add('pv', Object.assign(doc, { no: no, date: today(), at: Date.now(), by: user.email, byName: myName(), receipts: [] }));
      toast('Sent to the President for approval.'); ui.draft = null; location.hash = '#/pv/' + id;
    }
  } catch (e) { fail(e); }
  ui.busy = false; sched();
}
function dstr() { var d = new Date(); return d.getDate() + ' ' + MON[d.getMonth()]; }
async function sendMail(p) {
  if (!mailCfg || !mailCfg.svc || !mailCfg.tpl || !mailCfg.key || !p.by) return 'no-config';
  var nm = p.byName || '';
  var r = await fetch('https://api.emailjs.com/api/v1.0/email/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ service_id: mailCfg.svc, template_id: mailCfg.tpl, user_id: mailCfg.key, template_params: { to_email: p.by, to_name: nm, pv_no: pvLabel(p), title: p.title, amount: money(p.total), decision: String(ui.note || '').trim() || 'No comment', site_link: location.origin + location.pathname + '#/pv/' + p.id } }) });
  return r.ok ? 'sent' : 'fail';
}

async function approve(p) {
  if (ui.busy) return; ui.busy = true; render();
  try {
    var finId = '';
    var label = pvLabel(p) + ': ' + p.title + (p.payee ? ' (' + p.payee + ')' : '');
    if (p.kind === 'payment') finId = await DB.add('fin', { type: 'spend', cat: p.cat || 'General', amt: String(p.total), note: label, t: dstr(), ts: today(), at: Date.now(), pv: p.id });
    else if (p.kind === 'income') finId = await DB.add('fin', { type: 'income', cat: 'Income', amt: String(p.total), note: label, t: dstr(), ts: today(), at: Date.now(), pv: p.id });
    else {
      var c = (await DB.get('config/group')) || {}, arr = (c.finBudgets || []).slice(), k = String(p.cat).toLowerCase(), hit = -1;
      arr.forEach(function (b, i) { if (String(b.cat).toLowerCase() === k) hit = i; });
      if (hit >= 0) arr[hit] = { cat: arr[hit].cat, amt: String(p.total) }; else arr.push({ cat: p.cat, amt: String(p.total) });
      await DB.set('config/group', { finBudgets: arr }, true);
    }
    await DB.set('pv/' + p.id, { status: 'approved', decidedAt: Date.now(), decidedBy: user.email, decision: String(ui.note || '').trim(), finId: finId }, true);
    var ms = 'no-config'; try { ms = await sendMail(p); } catch (e2) { ms = 'fail'; }
    toast((p.kind === 'budget' ? 'Approved. The budget is now on the main site.' : 'Approved and posted to the main site.') + (ms === 'sent' ? ' Email sent to ' + (p.byName || 'the Treasurer') + '.' : ms === 'fail' ? ' (The email could not be sent.)' : '')); ui.note = '';
  } catch (e) { fail(e); }
  ui.busy = false; sched();
}
async function reject(p) {
  var note = String(ui.note || '').trim();
  if (!note) { toast('Please type the reason for rejecting.'); return; }
  ui.busy = true; render();
  try { await DB.set('pv/' + p.id, { status: 'rejected', decidedAt: Date.now(), decidedBy: user.email, decision: note }, true); toast('Rejected. The Treasurer can edit and resubmit.'); ui.note = ''; } catch (e) { fail(e); }
  ui.busy = false; sched();
}
async function reverse(p) {
  var note = String(ui.note || '').trim();
  if (!note) { toast('Please type the reason for reversing.'); return; }
  ui.busy = true; render();
  try {
    if (p.finId) await DB.del('fin/' + p.finId);
    if (p.kind === 'budget') {
      var c = (await DB.get('config/group')) || {}, k = String(p.cat).toLowerCase();
      await DB.set('config/group', { finBudgets: (c.finBudgets || []).filter(function (b) { return String(b.cat).toLowerCase() !== k; }) }, true);
    }
    await DB.set('pv/' + p.id, { status: 'reversed', decidedAt: Date.now(), decidedBy: user.email, decision: note }, true);
    toast('Reversed. It has been taken out of the books.'); ui.note = '';
  } catch (e) { fail(e); }
  ui.busy = false; sched();
}
async function addReceipt(p) {
  var note = String((document.getElementById('recNote') || {}).value || '').trim(), fi = document.getElementById('recImg'), file = fi && fi.files && fi.files[0];
  if (!note && !file) { toast('Type a note or choose a photo.'); return; }
  ui.busy = true; render();
  try {
    var img = await readImage(file), r = { note: note || 'Receipt', at: Date.now(), by: myName() }; if (img) r.img = img;
    var arr = (p.receipts || []).concat([r]);
    if (JSON.stringify(arr).length > 900000) { toast('That is too much for one voucher. Use a smaller photo.'); }
    else { await DB.set('pv/' + p.id, { receipts: arr }, true); toast('Saved.'); }
  } catch (e) { fail(e); }
  ui.busy = false; sched();
}
function saveTreas(list, msg) {
  var p = list.length ? DB.set('roles/treasurer', { people: list, emails: list.map(function (x) { return x.email; }), email: { __del: true }, mid: { __del: true }, name: { __del: true }, at: Date.now() }, true) : DB.del('roles/treasurer');
  p.then(function () { toast(msg); }).catch(fail);
}
function csv() {
  var rows = ledger(), out = [['Date', 'Details', 'Money in', 'Money out', 'Balance']];
  rows.forEach(function (r) { out.push([r.d, r.desc, r.inn || '', r.out || '', r.bal]); });
  var txt = out.map(function (r) { return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(','); }).join('\n');
  var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + txt], { type: 'text/csv' })); a.download = 'dazzling-and-lame-cashbook.csv'; document.body.appendChild(a); a.click(); a.remove();
}

document.addEventListener('click', function (ev) {
  var b = ev.target.closest && ev.target.closest('[data-act]'); if (!b || b.tagName === 'SELECT') return;
  var a = b.getAttribute('data-act'), v = b.getAttribute('data-v'), rt = route(), p = rt.arg ? byId(rt.arg) : null;
  if (a === 'theme') { applyTheme(v); sched(); }
  else if (a === 'signout') DB.signOut();
  else if (a === 'recheck') { ready = false; stopSubs(); startSubs(); render(); }
  else if (a === 'mode') { authMode = v; authMsg = ''; render(); }
  else if (a === 'auth') doAuth();
  else if (a === 'filter') { ui.filter = v; sched(); }
  else if (a === 'addline') { ui.draft.lines.push({ d: '', q: '1', u: '' }); sched(); }
  else if (a === 'delline') { ui.draft.lines.splice(+b.getAttribute('data-i'), 1); sched(); }
  else if (a === 'submitpv') submitPv();
  else if (a === 'approve' && p) approve(p);
  else if (a === 'reject' && p) reject(p);
  else if (a === 'reverse' && p) reverse(p);
  else if (a === 'addrec' && p) addReceipt(p);
  else if (a === 'delpv') { if (b.getAttribute('data-confirm') !== '1') { b.setAttribute('data-confirm', '1'); b.textContent = 'Yes, delete it'; return; } DB.del('pv/' + b.getAttribute('data-id')).then(function () { toast('Deleted.'); location.hash = '#/pv'; }).catch(fail); }
  else if (a === 'csv') csv();
  else if (a === 'editmail') { ui.editMail = true; sched(); }
  else if (a === 'savemail') {
    var g = function (i) { return String((document.getElementById(i) || {}).value || '').trim(); };
    DB.set('roles/mail', { svc: g('mSvc'), tpl: g('mTpl'), key: g('mKey'), at: Date.now() }, true).then(function () { ui.editMail = false; toast('Email settings saved. Emails are ON.'); sched(); }).catch(fail);
  }
  else if (a === 'addtreas') {
    var id = (document.getElementById('trSel') || {}).value, email = '';
    allowAll.forEach(function (x) { if (x.mid === id) email = x.id; });
    if (!id || !email) { toast('Choose a member who has a login email.'); return; }
    saveTreas(treasList().concat([{ email: email.toLowerCase(), mid: id, name: nameOfMid(id) }]), nameOfMid(id) + ' is now a Treasurer.');
  }
  else if (a === 'deltreas') saveTreas(treasList().filter(function (p) { return p.mid !== v; }), 'Treasurer removed.');
});
document.addEventListener('change', function (ev) {
  var t = ev.target;
  if (t.id === 'monthSel') { ui.month = t.value; sched(); }
  else if (t.id === 'f_kind' && ui.draft) { ui.draft.kind = t.value; sched(); }
});
document.addEventListener('input', function (ev) {
  var t = ev.target, f = t.getAttribute && t.getAttribute('data-f'), l = t.getAttribute && t.getAttribute('data-l'), fm = t.getAttribute && t.getAttribute('data-form');
  if (fm) { form[fm] = t.value; return; }
  if (t.id === 'decNote') { ui.note = t.value; return; }
  if (!ui.draft) return;
  if (f && f !== 'kind') {
    if (f === 'needBy' && !t.value) return;
    ui.draft[f] = t.value;
  } else if (l) {
    var i = +t.getAttribute('data-i'); ui.draft.lines[i][l] = t.value;
    var ln = ui.draft.lines[i], cell = document.getElementById('la' + i), tot = document.getElementById('ptot');
    if (cell) cell.textContent = money(num(ln.q) * num(ln.u)); if (tot) tot.textContent = money(draftTotal());
  }
});
document.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' && ev.target.getAttribute && ev.target.getAttribute('data-form')) doAuth(); });
document.addEventListener('focusout', function () { if (pendingRender) setTimeout(function () { var ae = document.activeElement; if (!(ae && ae.tagName === 'INPUT' && (ae.type === 'date' || ae.type === 'file'))) { pendingRender = false; sched(); } }, 150); });

boot();
