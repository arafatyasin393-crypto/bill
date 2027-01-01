/* হিসাব-কিতাব: Firebase লগইন + প্রতি-আইডি আলাদা প্রোফাইল ও হিসাব (head-এ লোড হয়) */
window.__billFirebaseLayer = true;
(function () {
'use strict';

const CFG = {
  apiKey: "AIzaSyABxTRUDnp75Z5yDY1UOkWSHp_C1SVvi64",
  authDomain: "akram-bill.firebaseapp.com",
  projectId: "akram-bill",
  storageBucket: "akram-bill.firebasestorage.app",
  messagingSenderId: "787400364596",
  appId: "1:787400364596:web:c1f6bcf83a042dfe1d3061"
};
const KEYS = ['products', 'moves', 'entries', 'memos', 'contacts', 'running', 'cash'];
/* পুরোনো (ownerUid ছাড়া) সব হিসাব এই আইডির — প্রথম লগইনে ট্যাগ করে নেওয়া হয় */
const LEGACY_UID = 'S3BozCPzWIRzUT0NRzzRUVtGhW03';
const LEGACY_PROFILE = {
  shopName: 'আকরাম বাণিজ্য ভাণ্ডার',
  proprietor: 'মোঃ আব্দুর রাজ্জাক',
  tagline: 'যাবতীয় কাঁচা ও পাকা মালের আড়ৎ।',
  address: 'চৌগাছা পাইকারি কাঁচা বাজার, চৌগাছা, যশোর।',
  phones: ['০১৭৯৮-৯২-৭০১৩', '০১৭২৫-৬৬৩২৩৮'],
  phoneLabels: ['রাজ্জাক', 'আকরাম'],
  type: 'own', active: true, expiryDate: null
};
const V = '10.12.2', BASE = 'https://www.gstatic.com/firebasejs/' + V + '/';

const $ = s => document.querySelector(s);
const clean = d => JSON.parse(JSON.stringify(d));
const domReady = new Promise(r => {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', r); else r();
});
const toast = (m, bad) => {
  const e = document.createElement('div'); e.textContent = m;
  e.style.cssText = 'position:fixed;left:12px;right:12px;bottom:90px;z-index:400;color:#fff;padding:12px 14px;border-radius:10px;text-align:center;font-weight:600;background:' + (bad ? '#c0392b' : '#1d5a40');
  document.body.appendChild(e); setTimeout(() => e.remove(), 5000);
};
const loadJs = u => new Promise((ok, no) => {
  const s = document.createElement('script'); s.src = u; s.onload = ok;
  s.onerror = () => no(new Error('SDK লোড হয়নি')); document.head.appendChild(s);
});

let FS = null, AUTH = null, ME = null, PROFILE = null;
const SESSION_KEY = 'billInstantSession';
const readSession = () => { try { const x = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); return x && x.uid && x.profile && x.profile.shopName ? x : null; } catch (e) { return null; } };
const saveSession = () => { try { if (ME && PROFILE && !PROFILE.__provisional) localStorage.setItem(SESSION_KEY, JSON.stringify({ uid: ME.uid, email: ME.email || '', profile: PROFILE })); } catch (e) {} };
const clearSession = () => { try { const x=readSession(); if(x)localStorage.removeItem('billDataCache:'+x.uid); localStorage.removeItem(SESSION_KEY); localStorage.removeItem('billImgCache'); } catch (e) {} };
const cachedSession = readSession();
const hasSavedLogin = !!cachedSession || (() => { try { return !!localStorage.getItem('akramEmail'); } catch (e) { return false; } })();

const sdk = (async () => {
  await loadJs(BASE + 'firebase-app-compat.js');
  await Promise.all([loadJs(BASE + 'firebase-auth-compat.js'), loadJs(BASE + 'firebase-firestore-compat.js')]);
  firebase.initializeApp(CFG);
  AUTH = firebase.auth(); FS = firebase.firestore();
  try { await Promise.race([FS.enablePersistence({ synchronizeTabs: true }).catch(() => {}), new Promise(r => setTimeout(r, 300))]); } catch (e) {}
})();

const mine = d => !!ME && !!d && (d.ownerUid === ME.uid || (!d.ownerUid && ME.uid === LEGACY_UID));
const stamp = d => Object.assign(clean(d || {}), { ownerUid: ME.uid });

function profileBlocked(p) {
  if (!ME || ME.uid === LEGACY_UID || !p) return '';
  if (p.active === false) return 'এই আইডিটি এখন বন্ধ আছে। চালু করতে মালিকের সঙ্গে যোগাযোগ করুন। আপনার হিসাব মুছে যায়নি।';
  if (p.expiryDate) {
    const t = Date.parse(p.expiryDate);
    if (!isNaN(t) && t < Date.now()) return 'এই আইডির মেয়াদ শেষ হয়ে গেছে। মেয়াদ বাড়াতে মালিকের সঙ্গে যোগাযোগ করুন। আপনার হিসাব মুছে যায়নি।';
  }
  return '';
}

async function loadProfile(user) {
  const ref = FS.collection('profiles').doc(user.uid);
  const snap = await ref.get();
  if (snap.exists) return snap.data() || {};
  if (user.uid === LEGACY_UID) {
    const p = clean(LEGACY_PROFILE);
    try {
      const s = await FS.collection('settings').doc('arot').get();
      const d = s.exists ? (s.data() || {}) : {};
      if (Array.isArray(d.phones) && d.phones.some(Boolean)) p.phones = d.phones.slice(0, 2);
      else if (d.phone) p.phones = [d.phone, ''];
    } catch (e) {}
    p.email = user.email || ''; p.createdAt = Date.now();
    try { await ref.set(p); } catch (e) {}
    return p;
  }
  return null; /* নতুন ঘর: সেটআপ ফর্ম দেখানো হবে */
}

let setGate = () => {}, gateMsg = () => {};
let resolveReady;
const ready = new Promise(res => { resolveReady = res; });
let started = false;
async function startApp(user, profile) {
  const blocked = profileBlocked(profile);
  if (blocked) { gateMsg(blocked); setGate('blocked'); return; }
  ME = user; PROFILE = profile; window.__billUid = user.uid;
  window.shopProfile = profile;
  saveSession();
  setGate('off');
  window.dispatchEvent(new Event('shopprofile'));
  if (!started) { started = true; resolveReady(user); }
}
/* আগের লগইন থাকলে লিংকে চাপ দিলেই খাতা খুলবে; Firebase পেছনে যাচাই/সিঙ্ক করবে। */
if (cachedSession) startApp({ uid: cachedSession.uid, email: cachedSession.email || '' }, cachedSession.profile);

Promise.all([sdk, domReady]).then(() => {
  AUTH.onAuthStateChanged(async u => {
    if (!u) {
      if (cachedSession) { clearSession(); location.reload(); }
      else if (!started) setGate('form');
      return;
    }
    if (cachedSession && u.uid !== cachedSession.uid) { clearSession(); location.reload(); return; }
    if (!started) {
      ME = u;
      await startApp(u, cachedSession && cachedSession.uid === u.uid ? cachedSession.profile : (u.uid === LEGACY_UID ? clean(LEGACY_PROFILE) : { shopName: 'হিসাব-কিতাব', __provisional: true }));
    }
    try {
      const p = await loadProfile(u);
      if (p) { ME = u; await startApp(u, p); }
      else { ME = u; setGate('setup'); }
    } catch (e) {
      if (!started) { gateMsg('তথ্য লোড হয়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।'); setGate('err'); }
    }
  });
}).catch(() => {
  domReady.then(() => { gateMsg('ইন্টারনেট সংযোগ দেখুন। Firebase লোড হয়নি।'); setGate('err'); });
});

const css = document.createElement('style');
css.textContent = `
#gate{position:fixed;inset:0;z-index:300;display:flex;align-items:center;justify-content:center;padding:20px;background:linear-gradient(135deg,#073a3d 0%,#0a6259 55%,#198a68 100%);font-family:"Noto Sans Bengali","Hind Siliguri",system-ui,sans-serif;overflow:auto}
#gate[hidden],#gate [hidden]{display:none!important}
#gate .gc{width:100%;max-width:380px;background:#fff;color:#0e2629;border-radius:20px;padding:22px 18px 20px;box-shadow:0 12px 40px rgba(0,0,0,.35)}
#gate .gh{font-size:1.35rem;font-weight:700;color:#0b7a6b;text-align:center;line-height:1.3}
#gate .gs{text-align:center;color:#4c696c;font-size:.85rem;margin:2px 0 14px}
#gate .gm{text-align:center;color:#4c696c;margin:8px 0}
#gate input{background-image:none!important;padding-right:12px!important}
#gate input[type=checkbox]{min-height:22px;width:22px;padding:0!important}
#gate .gshow{display:flex;gap:8px;align-items:center;font-weight:500;margin-top:10px}
`;
document.head.appendChild(css);

const authMsg = c => ({
  'auth/invalid-credential': 'ইমেইল বা পাসওয়ার্ড ঠিক নয়।',
  'auth/wrong-password': 'পাসওয়ার্ড ঠিক নয়।',
  'auth/user-not-found': 'এই ইমেইলে কোনো ইউজার নেই।',
  'auth/invalid-email': 'ইমেইলটি সঠিক নয়।',
  'auth/too-many-requests': 'অনেকবার ভুল হয়েছে। কিছুক্ষণ পর চেষ্টা করুন।',
  'auth/network-request-failed': 'ইন্টারনেট নেই। নেট চালু করে আবার চেষ্টা করুন।',
  'auth/operation-not-allowed': 'Firebase-এ Email/Password লগইন চালু নেই।',
  'auth/unauthorized-domain': 'এই সাইটের ঠিকানা Firebase-এর Authorized domains-এ যোগ করুন।'
}[c] || 'লগইন হয়নি। আবার চেষ্টা করুন।');

const bg = p => { p.catch(e => { console.error(e); toast('সংরক্ষণ হয়নি: ' + (e.code || e.message), true); }); return Promise.resolve(); };
const sn = s => ({ docs: s.docs.map(d => ({ id: d.id, data: () => d.data() })) });
const dsn = d => ({ exists: d.exists, id: d.id, data: () => d.data() });
const noop = () => {};
/* settings/arot শুধু পুরোনো আইডির; অন্যের settings ডকুমেন্ট তার নিজের UID নামে */
const realId = (n, id) => (n === 'settings' && id === 'arot' && ME && ME.uid !== LEGACY_UID) ? ME.uid : id;
/* তাগাদা/হালখাতা/ঘর খরচ/লোগো: Firestore rules-এ এই collection গুলো নেই বলে
   permission-denied হচ্ছিল। অনুমোদিত 'cash' collection-এ __xcol চিহ্ন দিয়ে
   ownerUid-সহ সেভ হয় — গোপনীয়তা আগের মতোই, rules বদলাতে হয় না। */
const XCOL = { tagada: 'cash', halkhata: 'cash', ghor: 'cash', brand: 'cash', prints: 'cash' }; /* প্রিন্ট সেভ: প্রিন্ট করা স্লিপ ওয়েবসাইটেই জমা থাকবে */
const xdata = (n, d) => { const o = stamp(d); if (XCOL[n]) o.__xcol = n; return o; };
const xout = d => { const o = Object.assign({}, d || {}); delete o.__xcol; return o; };
function makeDB() {
  const docRef = (n, id) => {
    const rn = XCOL[n] || n;
    const rid = (n === 'brand' && id === 'main') ? 'brand__main' : realId(n, id);
    const r = FS.collection(rn).doc(rid);
    const okDoc = d => mine(d) && (XCOL[n] ? d.__xcol === n : !(n === 'cash' && d.__xcol));
    const guard = async () => {
      const s = await r.get();
      if (s.exists && !okDoc(s.data())) throw new Error('অন্যের হিসাব');
      return s;
    };
    const run = fn => XCOL[n] ? fn() : bg(fn());
    return {
      id,
      set: d => run(async () => { await guard(); await r.set(xdata(n, d)); }),
      delete: () => run(async () => { await guard(); await r.delete(); }),
      get: async () => { const s = await r.get(); return (s.exists && !okDoc(s.data())) ? { exists: false, id, data: () => undefined } : { exists: s.exists, id, data: () => xout(s.data()) }; },
      onSnapshot: (cb, er) => r.onSnapshot(s => cb((s.exists && !okDoc(s.data())) ? { exists: false, id, data: () => undefined } : { exists: s.exists, id, data: () => xout(s.data()) }), er || noop)
    };
  };
  const colRef = n => ({
    doc: id => docRef(n, id),
    add: async d => { const r = FS.collection(XCOL[n] || n).doc(); const w = r.set(xdata(n, d)); if (XCOL[n]) await w; else bg(w); return { id: r.id }; },
    onSnapshot: (cb, er) => {
      let q = FS.collection(XCOL[n] || n).where('ownerUid', '==', ME.uid);
      if (XCOL[n]) q = q.where('__xcol', '==', n);
      return q.onSnapshot(s => cb({ docs: s.docs.filter(d => n !== 'cash' || !d.data().__xcol).map(d => ({ id: d.id === 'brand__main' ? 'main' : d.id, data: () => xout(d.data()) })) }), er || noop);
    }
  });
  return { collection: colRef, doc: p => { const a = p.split('/'); return docRef(a[0], a[1]); } };
}

const imgs = {}, pend = {};
try { const c = JSON.parse(localStorage.getItem('billImgCache') || '{}'); for (const k in c) imgs[k] = c[k]; } catch (e) {}
let _imgSaveT = 0;
const saveImgs = () => { clearTimeout(_imgSaveT); _imgSaveT = setTimeout(() => { try { localStorage.setItem('billImgCache', JSON.stringify(imgs)); } catch (e) { try { const ks = Object.keys(imgs); ks.slice(0, Math.ceil(ks.length / 2)).forEach(k => delete imgs[k]); localStorage.setItem('billImgCache', JSON.stringify(imgs)); } catch (_) {} } }, 800); };
let imgT = 0;
function loadImg(id) {
  if (!id || imgs[id] || pend[id] || !FS || !ME) return;
  pend[id] = 1;
  FS.collection('images').doc(id).get().then(d => {
    if (d.exists && mine(d.data())) {
      imgs[id] = d.data().data; saveImgs();
      clearTimeout(imgT);
      imgT = setTimeout(() => window.dispatchEvent(new Event('imgloaded')), 200);
    }
  }).catch(() => { delete pend[id]; });
}
window.addEventListener('imgloaded', () => {
  try { if (typeof render === 'function' && typeof S !== 'undefined') render(); } catch (e) {}
});
const toDataURL = b => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(b); });
const assets = {
  upload: async b => {
    const data = await toDataURL(b);
    if (data.length > 900000) throw new Error('ছবি বেশি বড়');
    const r = FS.collection('images').doc();
    imgs[r.id] = data; saveImgs(); bg(r.set(stamp({ data })));
    return { id: r.id };
  }
};

let shareNext = false;
const dl = {
  save: async ({ filename, data }) => {
    const b = data instanceof Blob ? data : new Blob([data], { type: /\.html$/.test(filename) ? 'text/html' : 'text/plain' });
    if (shareNext) {
      shareNext = false;
      try {
        const f = new File([b], filename, { type: b.type || 'application/json' });
        if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: filename }); return; }
      } catch (e) { if (e && e.name === 'AbortError') throw { code: 'declined' }; }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = filename;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
};

const lock = (k, v) => { try { Object.defineProperty(window, k, { value: v, writable: false, configurable: false }); } catch (e) { window[k] = v; } };
window.__billClaude = {
  use: async n => {
    await ready;
    if (n === 'db' || n === 'assets') await sdk;
    return n === 'db' ? makeDB() : n === 'user' ? { isOwner: async () => true } : n === 'assets' ? assets : n === 'downloads' ? dl : null;
  }
};
window.__billImgUrl = id => { if (!id) return ''; if (imgs[id]) return imgs[id]; loadImg(id); return ''; };
window.__billPhotoBlob = async id => {
  let u = imgs[id];
  if (!u) { const d = await FS.collection('images').doc(id).get(); u = (d.exists && mine(d.data())) ? d.data().data : ''; }
  return (await fetch(u)).blob();
};
if (window.__billLayerResolve) window.__billLayerResolve();
/* সেটিংস থেকে নিজের প্রোফাইল বদলানো (type/active/expiryDate বদলানো যায় না) */
lock('saveShopProfile', async patch => {
  await ready;
  const keep = { type: PROFILE.type, active: PROFILE.active, expiryDate: PROFILE.expiryDate };
  const next = Object.assign({}, PROFILE, clean(patch || {}), keep, { email: ME.email || '' });
  await FS.collection('profiles').doc(ME.uid).set(next);
  PROFILE = next; window.shopProfile = next; saveSession();
  window.dispatchEvent(new Event('shopprofile'));
  return next;
});

domReady.then(() => {
  const gate = document.createElement('div');
  gate.id = 'gate';
  gate.innerHTML = `<div class="gc">
    <div class="gh">হিসাব-কিতাব</div>
    <form id="gform" autocomplete="on">
      <label for="gem">ইমেইল</label>
      <input id="gem" name="email" type="email" autocomplete="username" inputmode="email" required>
      <label for="gpw">পাসওয়ার্ড</label>
      <input id="gpw" name="password" type="password" autocomplete="current-password" required>
      <label class="gshow"><input type="checkbox" id="gsh">পাসওয়ার্ড দেখান</label>
      <button class="btn full" id="gbtn" type="submit">লগইন</button>
      <div class="msg" id="gmsg" role="status"></div>
    </form>
    <form id="gsetup" hidden autocomplete="off">
      <div class="gm">প্রথমবারের সেটআপ: আপনার আড়তের তথ্য দিন। পরে সেটিংস থেকে বদলাতে পারবেন।</div>
      <label for="gsn">আড়তের নাম *</label>
      <input id="gsn" maxlength="80" required>
      <label for="gso">প্রোপ্রাইটরের নাম</label>
      <input id="gso" maxlength="80">
      <label for="gst">ট্যাগলাইন</label>
      <input id="gst" maxlength="120" placeholder="যেমন: যাবতীয় কাঁচা ও পাকা মালের আড়ৎ।">
      <label for="gsa">ঠিকানা</label>
      <input id="gsa" maxlength="160">
      <label for="gsp1">ফোন নম্বর ১</label>
      <input id="gsp1" type="tel" inputmode="tel" maxlength="20">
      <label for="gsp2">ফোন নম্বর ২</label>
      <input id="gsp2" type="tel" inputmode="tel" maxlength="20">
      <button class="btn full" id="gsbtn" type="submit">সেভ করে শুরু করুন</button>
      <div class="msg" id="gsmsg" role="status"></div>
    </form>
    <div id="gblocked" hidden>
      <div class="msg err" id="gblockedt"></div>
      <button type="button" class="btn full" id="glogout">লগআউট</button>
    </div>
    <div id="gerr" hidden>
      <div class="msg err" id="gerrt"></div>
      <button type="button" class="btn full" id="gretry">আবার চেষ্টা করুন</button>
    </div>
  </div>`;
  document.body.appendChild(gate);
  gate.hidden = hasSavedLogin;
  gate.querySelector('#gform').hidden = hasSavedLogin;
  setGate = m => {
    gate.hidden = m === 'off';
    gate.querySelector('#gform').hidden = m !== 'form';
    gate.querySelector('#gsetup').hidden = m !== 'setup';
    gate.querySelector('#gblocked').hidden = m !== 'blocked';
    gate.querySelector('#gerr').hidden = m !== 'err';
  };
  gateMsg = t => { gate.querySelector('#gerrt').textContent = t; gate.querySelector('#gblockedt').textContent = t; };
  ['mousedown', 'click'].forEach(t => window.addEventListener(t, e => {
    if (e.target && e.target.matches && e.target.matches('#gate input')) e.stopPropagation();
  }, true));
  gate.querySelector('#gsh').onchange = e => { gate.querySelector('#gpw').type = e.target.checked ? 'text' : 'password'; };
  gate.querySelector('#gretry').onclick = () => location.reload();
  gate.querySelector('#glogout').onclick = async () => { clearSession(); try { await AUTH.signOut(); } catch (e) {} location.reload(); };
  try { gate.querySelector('#gem').value = localStorage.getItem('akramEmail') || ''; } catch (e) {}
  gate.querySelector('#gform').addEventListener('submit', async e => {
    e.preventDefault();
    const em = gate.querySelector('#gem').value.trim(), pw = gate.querySelector('#gpw').value, msg = gate.querySelector('#gmsg'), btn = gate.querySelector('#gbtn');
    msg.className = 'msg'; msg.textContent = 'লগইন হচ্ছে...'; btn.disabled = true;
    try {
      await Promise.race([sdk, new Promise((_, no) => setTimeout(() => no({ code: 'auth/network-request-failed' }), 20000))]);
      await Promise.race([AUTH.signInWithEmailAndPassword(em, pw), new Promise((_, no) => setTimeout(() => no({ code: 'auth/network-request-failed' }), 20000))]);
      try { localStorage.setItem('akramEmail', em); } catch (x) {}
      gate.querySelector('#gpw').value = '';
    } catch (err) {
      msg.className = 'msg err'; msg.textContent = authMsg(err && err.code);
    }
    btn.disabled = false;
  });
  gate.querySelector('#gsetup').addEventListener('submit', async e => {
    e.preventDefault();
    const msg = gate.querySelector('#gsmsg'), btn = gate.querySelector('#gsbtn');
    const shopName = gate.querySelector('#gsn').value.trim();
    if (!shopName) { msg.className = 'msg err'; msg.textContent = 'আড়তের নাম দিন।'; return; }
    btn.disabled = true; msg.className = 'msg'; msg.textContent = 'সেভ হচ্ছে...';
    const p = {
      shopName,
      proprietor: gate.querySelector('#gso').value.trim(),
      tagline: gate.querySelector('#gst').value.trim(),
      address: gate.querySelector('#gsa').value.trim(),
      phones: [gate.querySelector('#gsp1').value.trim(), gate.querySelector('#gsp2').value.trim()],
      phoneLabels: ['', ''],
      type: 'customer', active: true, expiryDate: null,
      email: ME.email || '', createdAt: Date.now()
    };
    try {
      await FS.collection('profiles').doc(ME.uid).set(p);
      await FS.collection('settings').doc(ME.uid).set(stamp({ phones: p.phones, phone: p.phones[0] || '' }));
      await startApp(ME, p);
    } catch (err) {
      msg.className = 'msg err'; msg.textContent = 'সেভ হয়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।';
      btn.disabled = false;
    }
  });

  const rb = $('#rsbtn'), rf = $('#rsfile'), msgEl = $('#bkmsg');
  const say = (t, c) => { if (msgEl) { msgEl.textContent = t; msgEl.className = 'msg ' + c; } };
  async function commit(ops) {
    for (let i = 0; i < ops.length; i += 400) {
      const b = FS.batch(); ops.slice(i, i + 400).forEach(o => o(b)); await b.commit();
    }
  }
  if (rb) rb.onclick = () => rf.click();
  if (rf) rf.onchange = async () => {
    const f = rf.files[0]; if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      if (!j || j.v !== 1 || !j.data) throw 0;
      if (!confirm('শুধু আপনার নিজের হিসাব মুছে ব্যাকআপের হিসাব বসানো হবে। অন্য কারও হিসাবে হাত পড়বে না। চালিয়ে যাবেন?')) { rf.value = ''; return; }
      await ready;
      say('ফিরিয়ে আনা হচ্ছে, নেট চালু রাখুন...', '');
      const ops = [];
      for (const k of KEYS) {
        const snap = await FS.collection(k).where('ownerUid', '==', ME.uid).get();
        snap.docs.filter(d => !(k === 'cash' && d.data().__xcol)).forEach(d => ops.push(b => b.delete(d.ref)));
        for (const d of (j.data[k] || [])) {
          const r = Object.assign({}, d), id = r.id; delete r.id; delete r.ownerUid;
          let ref = id ? FS.collection(k).doc(id) : FS.collection(k).doc();
          if (id) { const ex = await ref.get(); if (ex.exists && !mine(ex.data())) ref = FS.collection(k).doc(); }
          const data = stamp(r);
          ops.push(b => b.set(ref, data));
        }
      }
      for (const k of Object.keys(XCOL)) {
        const snap = await FS.collection('cash').where('ownerUid', '==', ME.uid).where('__xcol', '==', k).get();
        snap.docs.forEach(d => ops.push(b => b.delete(d.ref)));
        for (const d of (j.data[k] || [])) {
          const r0 = Object.assign({}, d), id0 = r0.id; delete r0.id; delete r0.ownerUid; delete r0.__xcol;
          let ref = id0 ? FS.collection('cash').doc(k === 'brand' && id0 === 'main' ? 'brand__main' : id0) : FS.collection('cash').doc();
          if (id0) { const ex = await ref.get(); if (ex.exists && !mine(ex.data())) ref = FS.collection('cash').doc(); }
          const data = stamp(r0); data.__xcol = k;
          ops.push(b => b.set(ref, data));
        }
      }
      const myImgs = await FS.collection('images').where('ownerUid', '==', ME.uid).get();
      myImgs.docs.forEach(d => ops.push(b => b.delete(d.ref)));
      for (const id of Object.keys(j.photos || {})) {
        let ref = FS.collection('images').doc(id);
        const ex = await ref.get();
        if (ex.exists && !mine(ex.data())) ref = FS.collection('images').doc();
        const data = stamp({ data: j.photos[id] });
        ops.push(b => b.set(ref, data));
      }
      await commit(ops);
      say('ডেটা ফিরে এসেছে। পেজ নতুন করে খুলছে...', 'ok');
      setTimeout(() => location.reload(), 800);
    } catch (e) {
      say('ব্যাকআপ ফাইলটি পড়া বা বসানো যায়নি।', 'err');
    }
    rf.value = '';
  };
  const sh = $('#shbtn');
  if (sh) sh.onclick = () => { shareNext = true; window.backupAll(); };

  const bkb = $('#bkbox');
  if (bkb) {
    const w = document.createElement('div');
    w.innerHTML = '<div class="note" id="who"></div><button type="button" class="lnk" id="lgbtn" style="width:100%;min-height:46px;margin-top:8px">🚪 লগআউট</button>';
    bkb.appendChild(w);
    $('#lgbtn').onclick = async () => {
      if (!confirm('এই ফোন থেকে লগআউট করবেন?')) return;
      clearSession(); try { await AUTH.signOut(); } catch (e) {}
      location.reload();
    };
  }
  const bo = $('#bkopen');
  if (bo) bo.onclick = () => {
    try { openSettings(); } catch (e) {}
    const s = $('#stor'); if (s) s.textContent = 'ডেটা ক্লাউডে (Firebase) জমা থাকে, সব ডিভাইসে একই খাতা দেখা যায়। নেট না থাকলেও কাজ চলে, নেট এলে নিজে সিঙ্ক হয়।';
    const bl = $('#bklast'); if (bl) bl.textContent = '';
    const w = $('#who'); if (w && AUTH && AUTH.currentUser) w.textContent = 'লগইন: ' + AUTH.currentUser.email;
  };
});

if ('serviceWorker' in navigator) window.addEventListener('load', () => {
  navigator.serviceWorker.getRegistrations().then(rs => rs.forEach(r => r.unregister())).catch(() => {});
  if (window.caches) caches.keys().then(ks => ks.forEach(k => caches.delete(k))).catch(() => {});
});
ready.then(() => setTimeout(() => {
  const s = $('#stor');
  if (s) s.textContent = 'ডেটা ক্লাউডে (Firebase) জমা থাকে, সব ডিভাইসে একই খাতা দেখা যায়।';
}, 1500));
})();
