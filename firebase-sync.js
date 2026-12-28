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
  user: 'M12 4a4 4 0 100 8 4 4 0 000-8zM4 21c0-4 4-6 8-6s8 2 8 6z',
  swap: 'M7 4L3 8l4 4M3 8h14M17 12l4 4-4 4M21 16H7',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6',
  out: 'M14 4H5v16h9M10 12h11M17 8l4 4-4 4',
  ok: 'M12 3a9 9 0 100 18 9 9 0 000-18zM8 12l3 3 5-6',
  cam: 'M4 8h4l2-3h4l2 3h4v11H4zM12 10a3 3 0 100 6 3 3 0 000-6z',
  mail: 'M4 6h16v12H4zM4 7l8 6 8-6',
  sun: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19',
  moon: 'M20 14A8 8 0 1110 4a7 7 0 0010 10z',
  pen: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4'
});
document.head.append(el('style', { textContent: `
.set{display:grid;gap:16px;grid-template-columns:repeat(2,minmax(0,1fr))}
.set .card{margin:0}.set .wide{grid-column:1/-1}
.set h3,.gask h3{display:flex;gap:8px;align-items:center;margin:0 0 14px}
.set h3 .ic{color:var(--pri)}
.set p{margin:0;color:var(--mute)}
.set .set-btn{display:inline-flex;gap:8px;align-items:center;justify-content:center;border-radius:99px;padding:10px 24px}
.set-pic{display:flex;gap:16px;align-items:center;justify-content:space-between}
.set-pic>div{display:grid;gap:8px;justify-items:start}
.set-av{position:relative;border:0;background:none;padding:0;cursor:pointer;flex:none}
.set-av .avatar{width:100px;height:100px;font-size:2.4rem}
.set-av i{position:absolute;bottom:0;inset-inline-start:0;width:32px;height:32px;border-radius:50%;background:var(--pri);color:#fff;display:grid;place-items:center}
.set-name{display:grid;gap:10px;justify-items:center}
.set-name input{width:100%;border-radius:99px}
.set-two{display:flex;flex-wrap:wrap;gap:10px}.set-two>*{flex:1 1 130px}
.set .mail{flex:2 1 180px;background:var(--soft);color:var(--ink);border-radius:99px;padding:10px 18px;overflow-wrap:anywhere}
.set-line{display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between}
.set .danger{background:color-mix(in srgb,var(--bad) 10%,var(--card));border:1px solid color-mix(in srgb,var(--bad) 30%,transparent)}
.set .danger h3,.set .danger h3 .ic,.gask h3{color:var(--bad)}
.set .solid,.gask .solid{background:var(--bad);border:1px solid var(--bad);color:#fff}
.set .outline{background:none;border:1px solid var(--bad);color:var(--bad)}
.gask{border:0;border-radius:18px;padding:22px;max-width:min(400px,90vw);background:var(--card);color:var(--ink)}
.gask::backdrop{background:#0008}
.gask div{display:flex;gap:10px;margin-top:18px}.gask button{flex:1;border-radius:99px;padding:10px}
@media(max-width:720px){.set{grid-template-columns:minmax(0,1fr)}}` }));

/* رسالة التأكيد */
function ask(title, text, yes) {
  return new Promise(done => {
    const d = el('dialog', { className: 'gask' });
    const no = btn('إلغاء', () => d.close(), 'ghost');
    d.append(txt('h3', title), txt('p', text), div('', no, btn(yes, () => d.close('yes'), 'solid')));
    d.onclose = () => { d.remove(); done(d.returnValue === 'yes') };
    document.body.append(d); d.showModal(); no.focus();
  });
}
const title = (text, icon) => el('h3', {}, ic(icon), text);

pages.settings = v => {
  const name = el('input', { value: pref.name || '', required: true, ariaLabel: 'الاسم' });
  const file = el('input', { type: 'file', accept: 'image/*', hidden: true, onchange: () => setPhoto(file.files[0]) });
  const pic = el('span', { className: 'avatar' });
  showPhoto(pic);
  const mode = (value, label, icon) => btn(label, () => { pref.theme = value; savePref(); render() },
    'set-btn' + ((pref.theme === 'dark') === (value === 'dark') ? ' go' : ''), icon);
  v.append(head(t('settings'), ''), div('set',
    div('card', title('الصورة الشخصية', 'user'), div('set-pic',
      div('', btn('تغيير الصورة', () => file.click(), 'set-btn'),
        pref.photo ? btn('حذف الصورة', () => { delete pref.photo; savePref(); render() }, 'ghost') : txt('small', 'يمكنك إضافة صورة شخصية')),
      el('button', { type: 'button', className: 'set-av', ariaLabel: 'تغيير الصورة الشخصية', onclick: () => file.click() }, pic, el('i', {}, ic('cam'))),
      file)),
    div('card', title('الاسم', 'user'), el('form', { className: 'set-name', onsubmit: e => {
        e.preventDefault(); if (!name.value.trim()) return;
        pref.name = name.value.trim(); savePref(); render();
      } }, name, el('button', { className: 'go set-btn' }, ic('ok'), 'حفظ التغييرات'))),
    div('card', title('المظهر', 'moon'), div('set-two', mode('light', 'الوضع الفاتح', 'sun'), mode('dark', 'الوضع الداكن', 'moon'))),
    div('card', title('البريد الإلكتروني', 'mail'), div('gmail')),
    div('gacc wide set')));
  inSettings();
};

/* البريد وكروت الحساب: بيتحدثوا لوحدهم لما حالة الدخول تتغير */
function inSettings() {
  const mail = document.querySelector('#v .gmail'), acc = document.querySelector('#v .gacc');
  if (!mail || !acc) return;
  mail.replaceChildren(div('set-two',
      content('span', user ? user.email : 'مش مسجل دخول', 'mail'),
      btn(user ? 'تغيير الإيميل' : 'دخول بـ Google', user ? switchAccount : signIn, 'set-btn go', 'swap')),
    txt('small', user ? status : ''));
  const card = (cls, name, icon, note, label, action, style) => div('card wide ' + cls, div('set-line',
    div('', title(name, icon), txt('p', note)), btn(label, action, 'set-btn ' + style, icon)));
  acc.replaceChildren(...(user ? [
    card('danger', 'مسح البيانات', 'trash', 'سيتم حذف جميع بياناتك (المواد، التقدم، والإعدادات) بشكل نهائي ولا يمكن التراجع عن هذا الإجراء.', 'مسح البيانات', wipe, 'solid'),
    card('', 'تسجيل الخروج', 'out', 'الخروج من حسابك الحالي على التطبيق', 'تسجيل الخروج', signOut, 'outline')
  ] : []));
}

/* مسح كل بيانات الطالب من حسابه ومن الجهاز */
async function wipe() {
  if (!await ask('مسح البيانات؟', 'هيتمسح كل تقدمك واسمك وصورتك من حسابك ومن الجهاز، ومش هينفع ترجعهم.', 'أيوه، امسح')) return;
  if (!navigator.onLine) { alert('مفيش نت. اتصل بالإنترنت وجرب تاني.'); return }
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
