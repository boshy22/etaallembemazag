/* تسجيل Google + حفظ تقدم كل طالب في Firestore (users/{uid}) */
(() => {
const cfg = window.FIREBASE_CONFIG;
if (!cfg || !window.firebase) return;            // من غيرهم الموقع يشتغل زي الأول
firebase.initializeApp(cfg);
const auth = firebase.auth(), db = firebase.firestore();
const LOCAL = ['oopq', 'oopq-pref', 'rt-extra', 'um-done', 'um-exams'];
const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d } catch (e) { return d } };
const put = (k, v) => localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
const snapshot = () => ({ st, pref, ex, done: get('um-done', []), exams: get('um-exams', []) });

let user = null, ready = false, timer = null, chain = Promise.resolve(), status = '';

function merge(cloud, local) {
  const s = Object.assign({}, local.st, cloud.st);
  for (const k in local.st) if ((local.st[k]?.p || 0) > (s[k]?.p || 0)) s[k] = local.st[k];
  s._days = [...new Set([...(cloud.st?._days || []), ...(local.st._days || [])])].sort();
  s._log = Object.assign({}, cloud.st?._log);
  for (const d in local.st._log || {}) s._log[d] = Math.max(s._log[d] || 0, local.st._log[d]);
  const uniq = (a, b) => [...new Map([...(a || []), ...(b || [])].map(x => [JSON.stringify(x), x])).values()];
  return {
    st: s,
    pref: Object.assign({}, local.pref, cloud.pref),
    ex: Object.assign({}, local.ex, cloud.ex, {
      exams: uniq(cloud.ex?.exams, local.ex.exams), tasks: uniq(cloud.ex?.tasks, local.ex.tasks),
      pages: Object.assign({}, local.ex.pages, cloud.ex?.pages)
    }),
    done: uniq(cloud.done, local.done),
    exams: uniq(cloud.exams, local.exams)
  };
}

function apply(d) {
  st = d.st || {};
  pref = Object.assign({ name: '', theme: 'light', lang: 'ar' }, d.pref);
  ex = Object.assign({ exams: [], tasks: [], quiz: [], recent: [], pages: {} }, d.ex);
  put('oopq', st); put('oopq-pref', pref); put('rt-extra', ex);
  put('um-done', d.done || []); put('um-exams', d.exams || []);
  if (pref.name) document.querySelectorAll('dialog.um-d').forEach(x => x.remove());
  render();
}

function push() {
  clearTimeout(timer);
  const who = user;
  chain = chain.then(async () => {
    if (!who || who !== user) return;
    const stamp = Date.now();
    put('fb-dirty', '0');
    try {
      await db.collection('users').doc(who.uid).set({ t: stamp, data: JSON.stringify(snapshot()) });
      put('fb-time', String(stamp)); setStatus('تقدمك محفوظ ✓');
    } catch (e) { put('fb-dirty', '1'); setStatus('الحفظ فشل، هنحاول تاني'); console.warn(e) }
  });
  return chain;
}

window.cloudSave = () => {
  put('fb-dirty', '1');
  if (user && ready) { clearTimeout(timer); timer = setTimeout(push, 800) }
};

async function load(u) {
  const snap = await db.collection('users').doc(u.uid).get({ source: 'server' });
  if (u !== user) return;
  const owner = localStorage.getItem('fb-uid');
  const cloud = snap.exists ? JSON.parse(snap.data().data) : null;
  const t = snap.exists ? snap.data().t : 0;
  const dirty = localStorage.getItem('fb-dirty') === '1';
  const newer = t > +(localStorage.getItem('fb-time') || 0);
  put('fb-uid', u.uid);
  if (owner && owner !== u.uid) apply(cloud || { st: {}, pref: {}, ex: {} });   // طالب تاني على نفس الجهاز
  else if (cloud && (!owner || (dirty && newer))) apply(merge(cloud, snapshot()));
  else if (cloud && !dirty) apply(cloud);
  if (!pref.name && u.displayName) { pref.name = u.displayName.split(' ')[0]; put('oopq-pref', pref) }
  if (cloud) put('fb-time', String(t));
  ready = true; await push();
}

async function signIn() {
  if (/; wv\)/.test(navigator.userAgent)) { alert('Google بيمنع تسجيل الدخول من جوه التطبيق. افتح الموقع من Chrome.'); return }
  try { await auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()) }
  catch (e) { if (e.code !== 'auth/popup-closed-by-user') alert('تسجيل الدخول فشل: ' + (e.code || e.message)) }
}

async function signOut() {
  if (!confirm('هتسجل خروج ويتمسح تقدمك من الجهاز ده (هيفضل محفوظ في حسابك). تكمل؟')) return;
  await push();
  if (localStorage.getItem('fb-dirty') === '1') { alert('تقدمك لسه ماتحفظش. اتأكد من النت وجرب تاني.'); return }
  user = null;
  [...LOCAL, 'fb-uid', 'fb-time', 'fb-dirty', 'rt-synced'].forEach(k => localStorage.removeItem(k));
  await auth.signOut(); location.reload();
}

const b = document.createElement('button');
b.type = 'button'; b.className = 'btn'; b.id = 'gauth';
document.querySelector('header.top').append(b);
function paint() {
  b.textContent = 'دخول بـ Google';
  b.title = 'احفظ تقدمك على حسابك';
  b.style.display = user ? 'none' : '';      // بعد الدخول: الخروج من الإعدادات بس
  inDialog();
  inSettings();
}
/* كارت الحساب في صفحة الإعدادات */
function inSettings() {
  const v = document.querySelector('#v');
  if (!v || !location.hash.startsWith('#settings')) return;
  v.querySelector('.gacc')?.remove();
  const card = document.createElement('div'); card.className = 'card box gacc';
  const title = document.createElement('h3'); title.textContent = 'الحساب';
  const info = document.createElement('p'); info.dir = 'auto';
  info.textContent = user ? user.email + (status ? ' · ' + status : '') : 'سجّل دخول عشان تقدمك يتحفظ على حسابك';
  const act = document.createElement('button'); act.type = 'button'; act.className = 'btn';
  act.textContent = user ? 'تسجيل خروج' : 'دخول بـ Google';
  act.onclick = () => user ? signOut() : signIn();
  card.append(title, info, act); v.append(card);
}
const settingsPage = pages.settings;
pages.settings = (...args) => { settingsPage(...args); inSettings() };

/* نفس الزرار جوه نافذة الترحيب (النافذة بتغطي الشريط اللي فوق) */
function inDialog() {
  const form = document.querySelector('dialog.um-d form');
  if (!form) return;
  let g = form.querySelector('.gauth-d');
  if (!g) {
    g = document.createElement('button');
    g.type = 'button'; g.className = 'um-b gauth-d';
    g.onclick = () => { if (!user) signIn() };
    form.append(g);
  }
  g.textContent = user ? '✓ دخلت بـ ' + user.email + '، كمّل بياناتك' : 'دخول بـ Google';
  const first = form.querySelector('input');
  if (user && first && !first.value) first.value = (user.displayName || '').split(' ')[0];
}
const setStatus = s => { status = s; paint() };
b.onclick = signIn;
paint();
new MutationObserver(inDialog).observe(document.body, { childList: true });

auth.onAuthStateChanged(u => {
  user = u; ready = false; paint();
  if (u) load(u).catch(e => { console.warn(e); setStatus('تعذر تحميل تقدمك') ; alert('تعذر تحميل تقدمك: ' + (e.code || e.message)) });
});
addEventListener('online', () => { if (user) ready ? push() : load(user).catch(console.warn) });
})();
