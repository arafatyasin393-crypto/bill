/* আকরাম বাণিজ্য ভাণ্ডার: Firebase লগইন + ক্লাউড ডেটা স্তর (head-এ লোড হয়) */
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

let FS = null, AUTH = null;

const sdk = (async () => {
  await loadJs(BASE + 'firebase-app-compat.js');
  await Promise.all([loadJs(BASE + 'firebase-auth-compat.js'), loadJs(BASE + 'firebase-firestore-compat.js')]);
  firebase.initializeApp(CFG);
  AUTH = firebase.auth(); FS = firebase.firestore();
  try { await FS.enablePersistence({ synchronizeTabs: true }); } catch (e) {}
})();

let setGate = () => {};
const ready = new Promise(res => {
  Promise.all([sdk, domReady]).then(() => {
    AUTH.onAuthStateChanged(u => { if (u) { setGate('off'); res(u); } else setGate('form'); });
  }).catch(() => {
    domReady.then(() => {
      $('#gerrt').textContent = 'ইন্টারনেট সংযোগ দেখুন। Firebase লোড হয়নি।';
      setGate('err');
    });
  });
});

const css = document.createElement('style');
css.textContent = `
#gate{position:fixed;inset:0;z-index:300;display:flex;align-items:center;justify-content:center;padding:20px;background:linear-gradient(135deg,#073a3d 0%,#0a6259 55%,#198a68 100%);font-family:"Noto Sans Bengali","Hind Siliguri",system-ui,sans-serif}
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
function makeDB() {
  const docRef = (n, id) => {
    const r = FS.collection(n).doc(id);
    return {
      id,
      set: d => bg(r.set(clean(d))),
      delete: () => bg(r.delete()),
      get: async () => dsn(await r.get()),
      onSnapshot: (cb, er) => r.onSnapshot(s => cb(dsn(s)), er || noop)
    };
  };
  const colRef = n => ({
    doc: id => docRef(n, id),
    add: async d => { const r = FS.collection(n).doc(); bg(r.set(clean(d))); return { id: r.id }; },
    onSnapshot: (cb, er) => FS.collection(n).onSnapshot(s => cb(sn(s)), er || noop)
  });
  return { collection: colRef, doc: p => { const a = p.split('/'); return docRef(a[0], a[1]); } };
}

const imgs = {}, pend = {};
let imgT = 0;
function loadImg(id) {
  if (!id || imgs[id] || pend[id] || !FS) return;
  pend[id] = 1;
  FS.collection('images').doc(id).get().then(d => {
    if (d.exists) {
      imgs[id] = d.data().data;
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
    imgs[r.id] = data; bg(r.set({ data }));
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
lock('claude', {
  use: async n => {
    await ready;
    return n === 'db' ? makeDB() : n === 'user' ? { isOwner: async () => true } : n === 'assets' ? assets : n === 'downloads' ? dl : null;
  }
});
lock('imgUrl', id => { if (!id) return ''; if (imgs[id]) return imgs[id]; loadImg(id); return ''; });
lock('photoBlob', async id => {
  let u = imgs[id];
  if (!u) { const d = await FS.collection('images').doc(id).get(); u = d.exists ? d.data().data : ''; }
  return (await fetch(u)).blob();
});

domReady.then(() => {
  const gate = document.createElement('div');
  gate.id = 'gate';
  gate.innerHTML = `<div class="gc">
    <div class="gh">আকরাম বাণিজ্য ভাণ্ডার</div>
    <div class="gs">যাবতীয় কাঁচা ও পাকা মালের আড়ৎ</div>
    <div id="gload" class="gm">লোড হচ্ছে...</div>
    <form id="gform" hidden autocomplete="on">
      <label for="gem">ইমেইল</label>
      <input id="gem" name="email" type="email" autocomplete="username" inputmode="email" required>
      <label for="gpw">পাসওয়ার্ড</label>
      <input id="gpw" name="password" type="password" autocomplete="current-password" required>
      <label class="gshow"><input type="checkbox" id="gsh">পাসওয়ার্ড দেখান</label>
      <button class="btn full" id="gbtn" type="submit">লগইন</button>
      <div class="msg" id="gmsg" role="status"></div>
    </form>
    <div id="gerr" hidden>
      <div class="msg err" id="gerrt"></div>
      <button type="button" class="btn full" id="gretry">আবার চেষ্টা করুন</button>
    </div>
  </div>`;
  document.body.appendChild(gate);
  setGate = m => {
    gate.hidden = m === 'off';
    $('#gload').hidden = m !== 'load';
    $('#gform').hidden = m !== 'form';
    $('#gerr').hidden = m !== 'err';
  };
  ['mousedown', 'click'].forEach(t => window.addEventListener(t, e => {
    if (e.target && e.target.matches && e.target.matches('#gate input')) e.stopPropagation();
  }, true));
  $('#gsh').onchange = e => { $('#gpw').type = e.target.checked ? 'text' : 'password'; };
  $('#gretry').onclick = () => location.reload();
  try { $('#gem').value = localStorage.getItem('akramEmail') || ''; } catch (e) {}
  $('#gform').addEventListener('submit', async e => {
    e.preventDefault();
    const em = $('#gem').value.trim(), pw = $('#gpw').value, msg = $('#gmsg'), btn = $('#gbtn');
    msg.className = 'msg'; msg.textContent = 'লগইন হচ্ছে...'; btn.disabled = true;
    try {
      await sdk;
      await AUTH.signInWithEmailAndPassword(em, pw);
      try { localStorage.setItem('akramEmail', em); } catch (x) {}
      $('#gpw').value = '';
    } catch (err) {
      msg.className = 'msg err'; msg.textContent = authMsg(err && err.code);
    }
    btn.disabled = false;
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
      if (!confirm('ক্লাউডের বর্তমান সব ডেটা (সব ডিভাইসের) মুছে ব্যাকআপের ডেটা বসানো হবে। চালিয়ে যাবেন?')) { rf.value = ''; return; }
      await ready;
      say('ফিরিয়ে আনা হচ্ছে, নেট চালু রাখুন...', '');
      const ops = [];
      for (const k of KEYS) {
        const snap = await FS.collection(k).get();
        snap.docs.forEach(d => ops.push(b => b.delete(d.ref)));
        (j.data[k] || []).forEach(d => {
          const r = Object.assign({}, d), id = r.id; delete r.id;
          ops.push(b => b.set(id ? FS.collection(k).doc(id) : FS.collection(k).doc(), clean(r)));
        });
      }
      for (const id of Object.keys(j.photos || {})) {
        const data = j.photos[id];
        ops.push(b => b.set(FS.collection('images').doc(id), { data }));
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
      try { await AUTH.signOut(); } catch (e) {}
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

ready.then(() => setTimeout(() => {
  const s = $('#stor');
  if (s) s.textContent = 'ডেটা ক্লাউডে (Firebase) জমা থাকে, সব ডিভাইসে একই খাতা দেখা যায়।';
}, 1500));
})();
