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
  ready = true; render(); await push();
}

async function signIn() {
  if (/; wv\)/.test(navigator.userAgent)) { alert('Google بيمنع تسجيل الدخول من جوه التطبيق. افتح الموقع من Chrome.'); return }
  const google = new firebase.auth.GoogleAuthProvider();
  google.setCustomParameters({ prompt: 'select_account' });
  try { await auth.signInWithPopup(google) }
  catch (e) { if (e.code !== 'auth/popup-closed-by-user') alert('تسجيل الدخول فشل: ' + (e.code || e.message)) }
}

async function switchAccount() {
  if (localStorage.getItem('fb-dirty') === '1') {   // نحفظ الحساب الحالي الأول
    await push();
    alert(localStorage.getItem('fb-dirty') === '1' ? 'تقدمك لسه ماتحفظش. اتأكد من النت وجرب تاني.' : 'تقدمك اتحفظ. اضغط «تغيير الإيميل» تاني.');
    return;
  }
  signIn();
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
/* ===== صفحة الإعدادات ===== */
Object.assign(P_, {
  cam: 'M4 8h4l2-3h4l2 3h4v11H4zM12 10a3 3 0 100 6 3 3 0 000-6z',
  mail: 'M4 6h16v12H4zM4 7l8 6 8-6',
  sun: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19',
  moon: 'M20 14A8 8 0 1110 4a7 7 0 0010 10z',
  pen: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4'
});
document.head.append(el('style', { textContent: `
.set{display:grid;gap:14px}.set h3{margin:0 0 14px}
.set-row{display:flex;flex-wrap:wrap;gap:24px;align-items:center;justify-content:space-between}
.set-row>*{min-width:0}
.set-pic{display:flex;gap:14px;align-items:center;flex-wrap:wrap}
.set-av{position:relative;border:0;background:none;padding:0;cursor:pointer}
.set-av .avatar{width:80px;height:80px;font-size:2rem}
.set-av i{position:absolute;bottom:0;inset-inline-end:-4px;width:28px;height:28px;border-radius:50%;background:var(--card);border:1px solid var(--line);display:grid;place-items:center;color:var(--ink)}
.set-av i .ic{width:15px;height:15px}
.set-name{display:flex;gap:8px;align-items:end;flex:1 1 230px}.set-name label{flex:1;display:grid;gap:4px}
.set .set-btn{display:inline-flex;gap:8px;align-items:center;justify-content:center}
.set .red{color:#c62828;border-color:#c62828}
.set .tabs{margin:0}
.set h4{margin:0 0 8px}.set p{margin:0 0 8px}
html[dir=rtl] .set p{text-align:right}
.set-pic>div{display:flex;gap:8px;align-items:center;flex-wrap:wrap}` }));

pages.settings = v => {
  const name = el('input', { value: pref.name || '', required: true });
  const file = el('input', { type: 'file', accept: 'image/*', hidden: true, onchange: () => setPhoto(file.files[0]) });
  const pic = el('span', { className: 'avatar' });
  showPhoto(pic);
  const mode = (value, label, icon) => btn(label, () => { pref.theme = value; savePref(); render() },
    'set-btn' + ((pref.theme === 'dark') === (value === 'dark') ? ' go' : ''), icon);
  v.append(head(t('settings'), ''), div('set',
    div('card', txt('h3', 'الملف الشخصي'), div('set-row',
      div('set-pic',
        el('button', { type: 'button', className: 'set-av', ariaLabel: 'تغيير الصورة الشخصية', onclick: () => file.click() }, pic, el('i', {}, ic('pen'))),
        div('', btn('تغيير الصورة الشخصية', () => file.click(), 'set-btn', 'cam'),
          pref.photo ? btn('حذف الصورة', () => { delete pref.photo; savePref(); render() }, 'ghost') : txt('small', ' أضف صورتك الشخصية')),
        file),
      el('form', { className: 'set-name', onsubmit: e => {
          e.preventDefault(); if (!name.value.trim()) return;
          pref.name = name.value.trim(); savePref(); render();
        } }, el('label', {}, 'الاسم', name), el('button', { className: 'go', textContent: 'حفظ' })),
      div('gmail'))),
    div('card', txt('h3', 'المظهر واللغة'), div('set-row',
      div('', txt('h4', t('appearance')), div('tabs', mode('light', 'الوضع الفاتح', 'sun'), mode('dark', 'الوضع الغامق', 'moon'))),
      div('', txt('h4', t('language')), div('tabs', btn('العربية', () => setLang('ar'), lg() ? '' : 'go'), btn('English', () => setLang('en'), lg() ? 'go' : ''))))),
    div('card gacc')));
  inSettings();
};

/* البريد وكارت الحساب: بيتحدثوا لوحدهم لما حالة الدخول تتغير */
function inSettings() {
  const mail = document.querySelector('#v .gmail'), acc = document.querySelector('#v .gacc');
  if (!mail || !acc) return;
  mail.replaceChildren(txt('h4', 'البريد الإلكتروني'),
    content('p', user ? user.email : 'مش مسجل دخول'),
    btn(user ? 'تغيير البريد الإلكتروني' : 'دخول بـ Google', user ? switchAccount : signIn, 'set-btn', 'mail'));
  acc.replaceChildren(txt('h3', 'الحساب'),
    content('p', user ? user.email + (status ? ' · ' + status : '') : 'سجّل دخول عشان تقدمك يتحفظ على حسابك'),
    user ? div('tabs', btn('تسجيل الخروج', signOut, 'red'), btn('مسح بيانات حسابي', wipe, 'red'))
         : div('tabs', btn('دخول بـ Google', signIn)));
}

/* مسح كل بيانات الطالب من حسابه ومن الجهاز */
async function wipe() {
  if (!confirm('هتمسح كل تقدمك وبياناتك المحفوظة على حسابك، ومش هينفع ترجعها. تكمل؟')) return;
  if (!confirm('تأكيد أخير: امسح كل البيانات؟')) return;
  const who = user;
  clearTimeout(timer); user = null;              // نوقف أي حفظ لحد ما المسح يخلص
  try {
    await chain;
    // بنكتب نسخة فاضية بدل حذف المستند، عشان أجهزتك التانية ماترجعش البيانات القديمة
    await db.collection('users').doc(who.uid).set({ t: Date.now(), data: JSON.stringify({ st: {}, pref: {}, ex: {} }) });
  } catch (e) { user = who; alert('المسح فشل. اتأكد من النت وجرب تاني.'); return }
  [...LOCAL, 'fb-uid', 'fb-time', 'fb-dirty', 'rt-synced'].forEach(k => localStorage.removeItem(k));
  await auth.signOut(); location.reload();
}

/* الصورة الشخصية: بتتصغر لـ 160×160 وتتحفظ مع بيانات الطالب */
function showPhoto(node) {
  const ok = /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(pref.photo || '');
  node.textContent = ok ? '' : userName().trim()[0];
  node.style.backgroundImage = ok ? 'url(' + pref.photo + ')' : '';
  node.style.backgroundSize = 'cover';
}
function setPhoto(f) {
  if (!f) return;
  const img = new Image(), url = URL.createObjectURL(f);
  img.onload = () => {
    const c = document.createElement('canvas'), m = Math.min(img.width, img.height);
    c.width = c.height = 160;
    c.getContext('2d').drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, 160, 160);
    URL.revokeObjectURL(url);
    pref.photo = c.toDataURL('image/jpeg', 0.85); savePref(); render();
  };
  img.onerror = () => { URL.revokeObjectURL(url); alert('الصورة دي مش مدعومة، جرب صورة تانية.') };
  img.src = url;
}
const plainShell = shell;
shell = page => { plainShell(page); showPhoto(document.querySelector('#avatar')) };
render();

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
  clearTimeout(timer); user = u; ready = false; paint();
  if (u) load(u).catch(e => { console.warn(e); setStatus('تعذر تحميل تقدمك') ; alert('تعذر تحميل تقدمك: ' + (e.code || e.message)) });
});
addEventListener('online', () => { if (user) ready ? push() : load(user).catch(console.warn) });
})();
