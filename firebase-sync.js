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
  if (signup) { Object.assign(pref, signup); signup = null; put('oopq-pref', pref) }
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


/* ===== صفحة تسجيل الدخول وإنشاء الحساب ===== */
document.head.append(el('style', { textContent: `
dialog.um-d{display:none}
.lg{position:fixed;inset:0;z-index:9999;overflow:auto;background:var(--bg);color:var(--ink);display:flex;padding:64px 16px 24px}
.lg-wrap{margin:auto;display:flex;flex-wrap:wrap;gap:28px;align-items:center;justify-content:center;width:min(1100px,100%)}
.lg-art{flex:1 1 380px;max-width:560px}.lg-art img{width:100%;display:block;border-radius:28px}
.lg-card{flex:0 1 460px;width:100%;background:var(--card);border-radius:28px;padding:28px;box-shadow:var(--shadow);display:grid;gap:12px;text-align:center}
.lg-card h1,.lg-card p{margin:0}
.lg,.lg *{box-sizing:border-box}
.lg-card{grid-template-columns:minmax(0,1fr);min-width:0}.lg-card>*{min-width:0;max-width:100%}
.lg .lg-f input,.lg .lg-f select{width:100%}
.lg-f{position:relative;display:flex;align-items:center;gap:10px;border:1px solid var(--line);border-radius:18px;padding:0 14px;text-align:start}
.lg-f:focus-within{border-color:var(--pri);box-shadow:0 0 0 2px var(--pri)}
.lg-f .ic{color:var(--pri);flex:none}
.lg-f input,.lg-f select{flex:1;min-width:0;border:0;background:var(--card);color:var(--ink);padding:14px 0;font:inherit;outline:0}
.lg button{font:inherit;cursor:pointer}
.lg-link{border:0;background:none;color:var(--pri);font-weight:700;padding:4px}
.lg-row{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px}
.lg-main,.lg-g{display:flex;gap:10px;justify-content:center;align-items:center;padding:13px;border-radius:99px;border:1px solid var(--pri)}
.lg-main{background:linear-gradient(135deg,var(--pri2),var(--deep));color:#fff;font-weight:700}
.lg-g{background:none;color:var(--ink)}
.lg button:disabled{opacity:.6}
.lg-msg{color:var(--bad);min-height:1.4em}
.lg-theme{position:fixed;top:calc(12px + env(safe-area-inset-top,0px));left:12px;width:44px;height:44px;border-radius:50%;border:1px solid var(--line);background:var(--card);color:var(--ink);display:grid;place-items:center}
@media(min-width:900px){.lg-art{order:1}}
.lg-g b{color:#4285f4;font-size:1.3rem}
@media(max-width:760px){
.lg{padding:calc(8px + env(safe-area-inset-top,0px)) 12px 12px}
.lg-wrap{gap:8px}
.lg-art{flex-basis:100%;display:flex;justify-content:center}.lg-art img{width:auto;height:clamp(90px,17vh,170px);border-radius:18px}
.lg-card{flex-basis:100%;padding:14px 16px;gap:8px;border-radius:22px}
.lg-card h1{font-size:1.3rem}.lg-card p{font-size:.9rem}
.lg-f{border-radius:14px}.lg .lg-f input,.lg .lg-f select{padding:9px 0;min-height:0;font-size:16px}
.lg .lg-main,.lg .lg-g{padding:9px;min-height:0}
.lg-msg:empty{display:none}
.lg-theme{width:38px;height:38px}}` }));
Object.assign(P_, {
  lock: 'M6 11h12v10H6zM8 11V8a4 4 0 018 0v3',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7zM12 9a3 3 0 100 6 3 3 0 000-6z',
  phone: 'M7 2h10v20H7zM11 18h2',
  cal: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5'
});

let gateEl = null, mode = 'in', signup = null;
const ERR = {
  'auth/invalid-credential': 'الإيميل أو كلمة المرور غلط.',
  'auth/wrong-password': 'الإيميل أو كلمة المرور غلط.',
  'auth/user-not-found': 'الإيميل أو كلمة المرور غلط.',
  'auth/invalid-email': 'الإيميل مكتوب غلط.',
  'auth/email-already-in-use': 'الإيميل ده ليه حساب بالفعل. سجّل دخول.',
  'auth/weak-password': 'كلمة المرور لازم تكون 6 حروف على الأقل.',
  'auth/too-many-requests': 'محاولات كتير، استنى شوية وجرب تاني.',
  'auth/network-request-failed': 'مفيش اتصال بالنت.',
  'auth/operation-not-allowed': 'الدخول بالإيميل لسه متفعلش في Firebase.'
};
const say = m => { const n = gateEl && gateEl.querySelector('.lg-msg'); if (n) n.textContent = m };
const fail = e => say(ERR[e.code] || 'حصلت مشكلة: ' + (e.code || e.message));
const keep = on => auth.setPersistence(on ? 'local' : 'session');

function field(icon, label, props) {
  const input = el('input', Object.assign({ placeholder: label, ariaLabel: label, required: true }, props));
  const box = el('label', { className: 'lg-f' }, ic(icon), input);
  if (props.type === 'password') box.append(el('button', { type: 'button', className: 'lg-link', ariaLabel: 'إظهار كلمة المرور',
    onclick: () => { input.type = input.type === 'password' ? 'text' : 'password' } }, ic('eye')));
  return { box, input };
}

function drawGate() {
  const up = mode === 'up', dark = pref.theme === 'dark';
  const email = field('mail', 'البريد الإلكتروني', { type: 'email', autocomplete: 'email', dir: 'auto' });
  const pass = field('lock', 'كلمة المرور', { type: 'password', minLength: 6, autocomplete: up ? 'new-password' : 'current-password' });
  const remember = el('input', { type: 'checkbox', checked: true });
  const go = el('button', { className: 'lg-main' }, ic(up ? 'user' : 'out'), up ? 'إنشاء الحساب' : 'تسجيل الدخول');
  const link = (text, f) => el('button', { type: 'button', className: 'lg-link', onclick: f }, text);
  const to = m => () => { mode = m; drawGate() };
  const fields = [];
  let name, birth, year, phone;
  if (up) {
    const now = new Date().getFullYear();
    name = field('user', 'الاسم', { autocomplete: 'name' });
    birth = field('cal', 'مواليد سنة كام', { type: 'number', min: 1970, max: now - 14, inputMode: 'numeric' });
    year = el('select', { required: true, ariaLabel: 'الفرقة' },
      ...[['', 'دفعة كام؟'], ['1', 'أولى'], ['2', 'تانية'], ['3', 'تالتة'], ['4', 'رابعة']].map(([value, textContent]) => el('option', { value, textContent })));
    phone = field('phone', 'رقم الموبايل', { type: 'tel', pattern: '01[0125][0-9]{8}', title: '11 رقم يبدأ بـ 010 أو 011 أو 012 أو 015', autocomplete: 'tel', dir: 'auto' });
    fields.push(name.box, birth.box, el('label', { className: 'lg-f' }, ic('book'), year), email.box, phone.box, pass.box);
  } else fields.push(email.box, pass.box, div('lg-row',
    el('label', {}, remember, ' تذكرني'),
    link('نسيت كلمة المرور؟', async () => {
      if (!email.input.value || !email.input.checkValidity()) { say('اكتب إيميلك الأول.'); email.input.focus(); return }
      try { await auth.sendPasswordResetEmail(email.input.value.trim()); say('لو الإيميل مسجل، هيوصلك لينك تغيير كلمة المرور. بص في Spam كمان.') }
      catch (e) { fail(e) }
    })));

  const form = el('form', { className: 'lg-card', onsubmit: async e => {
      e.preventDefault(); go.disabled = true; say('');
      try {
        const mail = email.input.value.trim(), pw = pass.input.value;
        if (up) {
          if (!name.input.value.trim()) { say('اكتب اسمك.'); go.disabled = false; return }
          signup = { name: name.input.value.trim(), birth: birth.input.value, year: year.value, phone: phone.input.value };
          await keep(true); await auth.createUserWithEmailAndPassword(mail, pw);
        } else { await keep(remember.checked); await auth.signInWithEmailAndPassword(mail, pw) }
      } catch (err) { signup = null; go.disabled = false; fail(err) }
    } },
    el('h1', {}, up ? 'إنشاء حساب جديد' : 'تسجيل الدخول'),
    txt('p', up ? 'املا بياناتك وابدأ مذاكرة' : 'مرحباً بك مجدداً في اتعلم بمزاج'),
    ...fields, go, txt('p', '', 'lg-msg'),
    ...(up ? [] : [el('button', { type: 'button', className: 'lg-g', onclick: async () => { await keep(remember.checked); signIn() } },
      el('b', { textContent: 'G' }), 'الدخول باستخدام جوجل')]),
    div('', up ? 'عندك حساب؟ ' : 'ليس لديك حساب؟ ', link(up ? 'تسجيل الدخول' : 'إنشاء حساب جديد', to(up ? 'in' : 'up'))));
  form.querySelector('.lg-msg').setAttribute('role', 'alert');

  gateEl.replaceChildren(
    el('button', { type: 'button', className: 'lg-theme', ariaLabel: dark ? 'الوضع الفاتح' : 'الوضع الغامق',
      onclick: () => { pref.theme = dark ? 'light' : 'dark'; savePref(); render(); drawGate() } }, ic(dark ? 'sun' : 'moon')),
    div('lg-wrap', div('lg-art', el('img', { src: 'login-art.webp', alt: 'اتعلم بمزاج، معًا نصل لأعلى' })), form));
}

function gate(show) {
  const app = [...document.body.children].filter(n => n !== gateEl && n.tagName !== 'SCRIPT');
  app.forEach(n => { n.inert = show });
  if (!show) { gateEl?.remove(); gateEl = null; return }
  document.querySelectorAll('dialog.um-d').forEach(x => x.remove());
  if (!gateEl) { gateEl = el('div', { className: 'lg', dir: 'rtl' }); document.body.append(gateEl); mode = 'in'; drawGate() }
}
if (!localStorage.getItem('fb-uid')) gate(true);

auth.onAuthStateChanged(u => {
  clearTimeout(timer); user = u; ready = false; paint(); gate(!u);
  if (u) load(u).catch(e => { console.warn(e); setStatus('تعذر تحميل تقدمك') ; alert('تعذر تحميل تقدمك: ' + (e.code || e.message)) });
});
addEventListener('online', () => { if (user) ready ? push() : load(user).catch(console.warn) });
})();
