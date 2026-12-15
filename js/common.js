/* 共用資料與即時同步層（主持端 index.html 與手機端 play.html 共用） */
(function () {
  const DIMS = [
    { icon: '🏃', name: '身體',   color: '#D97736', q: '這週累積運動或流汗超過 30 分鐘' },
    { icon: '🧠', name: '心智',   color: '#3E7CB1', q: '學了一個新東西、讀完一篇文章' },
    { icon: '✨', name: '靈性',   color: '#8A6BBE', q: '有一段時間純粹放空、靜心或接觸大自然' },
    { icon: '🛠️', name: '生產性', color: '#5E9B4F', q: '完成了工作、報告或家務，覺得「有做到事」' },
    { icon: '🤝', name: '社交',   color: '#D0566C', q: '和朋友家人聊天超過 1 小時，而且不是談公事' }
  ];

  const MISSIONS = [
    { cat: '🏃 身體活動', title: '鏡子伸展', color: '#D97736',
      desc: 'A 做一個伸展動作，B 當鏡子同步模仿；15 秒後交換。',
      elder: '長輩版：坐姿抬手、轉肩、踮腳尖' },
    { cat: '🧠 心智活動', title: '水果接龍', color: '#3E7CB1',
      desc: '兩人輪流說出一種水果，卡住超過 3 秒的人，換題目「紅色的東西」。',
      elder: '長輩版：改成「台灣小吃」或「以前的老歌」' },
    { cat: '✨ 靈性活動', title: '還好有它', color: '#8A6BBE',
      desc: '輪流告訴對方：這一週讓你覺得「還好有它」的一件小事。',
      elder: '長輩版：「這禮拜最歡喜的一件事」' },
    { cat: '🛠️ 生產性活動', title: '我的拿手絕活', color: '#5E9B4F',
      desc: '用 30 秒教對方一個你最拿手的生活技巧：一道菜、收納法、省錢撇步都可以。',
      elder: '長輩最愛：教年輕人醃菜、摺衣服' },
    { cat: '🤝 社交活動', title: '找共同點', color: '#D0566C',
      desc: '30 秒內找出你們兩人的 3 個共同點！越意外越好。',
      elder: '長輩版：同一年代的回憶、同一個故鄉' }
  ];

  const VOTES = [
    { title: '五類活動自評小工具', icon: '🙌', pose: '雙手高舉過頭' },
    { title: '靈性活動具象化指南', icon: '🧘', pose: '雙手抱胸深呼吸' },
    { title: '跨世代共學工作坊',   icon: '🙏', pose: '轉身和隔壁擊掌' }
  ];

  const SPIN_MS = 3900;
  const TASK_SEC = 30;

  function param(k) { return new URLSearchParams(location.search).get(k); }

  function joinUrl(room) {
    const u = new URL('play.html', location.href);
    u.search = '?room=' + encodeURIComponent(room);
    u.hash = '';
    return u.href;
  }

  function renderQR(el, text, size) {
    el.innerHTML = '';
    if (window.qrcode) {
      try {
        const q = qrcode(0, 'M'); q.addData(text); q.make();
        const n = q.getModuleCount() + 4, cell = Math.max(1, Math.floor(size / n));
        el.innerHTML = q.createSvgTag(cell, cell * 2);
        const svg = el.querySelector('svg');
        if (svg) { svg.setAttribute('width', size); svg.setAttribute('height', size);
          svg.setAttribute('viewBox', '0 0 ' + (n * cell) + ' ' + (n * cell)); }
        return;
      } catch (e) { /* fall through */ }
    }
    el.textContent = 'QR 未載入';
    el.style.fontSize = '11px';
  }

  /* ---------- Store: Firebase（正式）或 localStorage（排練） ---------- */
  function createStore() {
    const cfg = window.FIREBASE_CONFIG;
    if (cfg && cfg.databaseURL && window.firebase && firebase.database) {
      try { return firebaseStore(cfg); } catch (e) { console.error('Firebase 初始化失敗，改用排練模式', e); }
    }
    return localStore();
  }

  function firebaseStore(cfg) {
    if (!firebase.apps.length) firebase.initializeApp(cfg);
    const db = firebase.database();
    let offset = 0;
    db.ref('.info/serverTimeOffset').on('value', s => { offset = s.val() || 0; });
    const fail = err => {
      console.error('Firebase 錯誤', err);
      window.dispatchEvent(new CustomEvent('fa-error', { detail: (err && (err.code || err.message)) || String(err) }));
    };
    const w = pr => { if (pr && pr.catch) pr.catch(fail); return pr; };
    return {
      kind: 'firebase',
      set: (p, v) => w(db.ref(p).set(v)),
      update: (p, v) => w(db.ref(p).update(v)),
      push: (p, v) => w(db.ref(p).push(v)),
      remove: p => w(db.ref(p).remove()),
      on: (p, cb) => {
        const r = db.ref(p);
        const h = s => cb(s.val());
        r.on('value', h, fail);
        return () => r.off('value', h);
      },
      onConnected: cb => db.ref('.info/connected').on('value', s => cb(!!s.val())),
      // 在線名單：關掉網頁或斷線時自動移除，重新連上時自動補回
      presence: (p, v) => {
        const r = db.ref(p);
        db.ref('.info/connected').on('value', s => {
          if (!s.val()) return;
          r.onDisconnect().remove().catch(fail);
          w(r.set(Object.assign({}, v, { at: Date.now() + offset })));
        });
      },
      now: () => Date.now() + offset
    };
  }

  function localStore() {
    const KEY = 'jj5d_store';
    const listeners = [];
    const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
    const parts = p => p.split('/').filter(Boolean);
    const getAt = (tree, p) => {
      let n = tree;
      for (const k of parts(p)) { if (n == null || typeof n !== 'object') return null; n = n[k]; }
      return n === undefined ? null : n;
    };
    const setAt = (tree, p, v) => {
      const ks = parts(p); let n = tree;
      for (let i = 0; i < ks.length - 1; i++) {
        if (typeof n[ks[i]] !== 'object' || n[ks[i]] === null) n[ks[i]] = {};
        n = n[ks[i]];
      }
      const last = ks[ks.length - 1];
      if (v === null || v === undefined) delete n[last]; else n[last] = JSON.parse(JSON.stringify(v));
    };
    const notify = () => {
      const t = read();
      listeners.forEach(l => {
        const v = getAt(t, l.p); const s = JSON.stringify(v);
        if (s !== l.last) { l.last = s; l.cb(v); }
      });
    };
    const write = fn => {
      const t = read(); fn(t);
      try { localStorage.setItem(KEY, JSON.stringify(t)); } catch (e) {}
      notify();
      return Promise.resolve();
    };
    window.addEventListener('storage', e => { if (e.key === KEY) notify(); });
    return {
      kind: 'local',
      set: (p, v) => write(t => setAt(t, p, v)),
      update: (p, obj) => write(t => { for (const k in obj) setAt(t, p + '/' + k, obj[k]); }),
      push: (p, v) => write(t => setAt(t, p + '/k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), v)),
      remove: p => write(t => setAt(t, p, null)),
      on: (p, cb) => {
        const l = { p, cb, last: undefined };
        listeners.push(l);
        const v = getAt(read(), p);
        l.last = JSON.stringify(v);
        setTimeout(() => cb(v), 0);
        return () => { const i = listeners.indexOf(l); if (i >= 0) listeners.splice(i, 1); };
      },
      onConnected: cb => setTimeout(() => cb(true), 0),
      presence: (p, v) => write(t => setAt(t, p, v)),
      now: () => Date.now()
    };
  }

  window.FA = { DIMS, MISSIONS, VOTES, SPIN_MS, TASK_SEC, param, joinUrl, renderQR, createStore };
})();
