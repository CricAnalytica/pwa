// CricAnalytica phone app: install, pair with the desktop app, then list the alerts it pushes.
(function () {
  const $ = (id) => document.getElementById(id);
  const ua = navigator.userAgent;
  const isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const canPush = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const PAIRED = 'cricanalytica-paired';
  const PHONE_ID = 'cricanalytica-phone-id';

  const show = (which) => ['install', 'pair', 'alerts'].forEach((s) => { $(s).hidden = s !== which; });
  const msg = (text, kind) => { const m = $('pairmsg'); m.textContent = text; m.className = 'msg' + (kind ? ' ' + kind : ''); };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const reg = canPush ? navigator.serviceWorker.register('sw.js') : null;

  async function paired() {
    if (!canPush || Notification.permission !== 'granted' || !localStorage.getItem(PAIRED)) return false;
    const r = await navigator.serviceWorker.ready;
    return !!(await r.pushManager.getSubscription());
  }

  async function route() {
    if (isIOS && !standalone) {
      show('install');
      $('oldios').hidden = canPush || !/OS (1[0-5]|16_[0-3])_/.test(ua);
      return;
    }
    if (!canPush) { show('pair'); msg('This browser cannot receive push notifications.', 'bad'); $('pairbtn').disabled = true; return; }
    if (await paired()) { show('alerts'); renderList(); } else show('pair');
  }

  // ---- pairing ----
  $('code').addEventListener('input', (e) => {
    const raw = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    e.target.value = raw.length > 4 ? raw.slice(0, 4) + '-' + raw.slice(4) : raw;
  });

  $('pairform').addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = CricPair.normalise($('code').value);
    if (!code) { msg('The code is 8 letters and numbers, like K7X2-QM9A.', 'bad'); return; }
    const btn = $('pairbtn');
    btn.disabled = true;
    try {
      // Ask straight away, inside the tap: iPhone only shows the prompt in response to one.
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        msg(isIOS ? 'Notifications are off for CricAnalytica. Turn them on in Settings → Notifications → CricAnalytica, then try again.'
          : 'Notifications are blocked for this site. Allow them in the browser settings, then try again.', 'bad');
        return;
      }
      msg('Finding your PC…');
      const hellos = await CricPair.read(code, 'hello');
      const hello = hellos[hellos.length - 1];
      if (!hello || !hello.vapid) { msg('No PC is waiting with that code. Check it, and that "Pair a phone" is open on the PC (a code lasts 15 minutes).', 'bad'); return; }

      const r = await navigator.serviceWorker.ready;
      const key = CricPair.unb64u(hello.vapid);
      let sub = await r.pushManager.getSubscription();
      if (sub) {
        const old = sub.options && sub.options.applicationServerKey ? new Uint8Array(sub.options.applicationServerKey) : null;
        if (!old || old.length !== key.length || old.some((b, i) => b !== key[i])) { await sub.unsubscribe(); sub = null; }
      }
      if (!sub) sub = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });

      let id = localStorage.getItem(PHONE_ID);
      if (!id) { id = CricPair.b64u(crypto.getRandomValues(new Uint8Array(9))); localStorage.setItem(PHONE_ID, id); }
      const name = /iPad/.test(ua) ? 'iPad' : isIOS ? 'iPhone' : /Android/.test(ua) ? 'Android phone' : 'Phone';
      msg('Connecting to your PC…');
      await CricPair.post(code, { t: 'sub', sub: sub.toJSON(), name, id });

      // The PC sends a first push and then confirms here; the push itself is the real proof.
      for (let i = 0; i < 15; i++) {
        await sleep(2000);
        const done = await CricPair.read(code, 'done').catch(() => []);
        if (done.length) break;
      }
      localStorage.setItem(PAIRED, String(Date.now()));
      $('code').value = '';
      msg('');
      show('alerts');
      renderList();
    } catch (err) {
      msg('Something went wrong: ' + (err && err.message ? err.message : err), 'bad');
    } finally {
      btn.disabled = false;
    }
  });

  // ---- alerts list ----
  const when = (t) => {
    const d = new Date(t), now = new Date();
    const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    return d.toDateString() === now.toDateString() ? time : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ' ' + time;
  };

  let openId = new URLSearchParams(location.search).get('a');

  async function renderList() {
    const items = await CricDB.list().catch(() => []);
    const ul = $('list');
    ul.textContent = '';
    $('none').hidden = items.length > 0;
    for (const a of items) {
      const li = document.createElement('li');
      li.className = 'alert' + (a.read ? '' : ' unread') + (a.id === openId ? ' open' : '');
      const top = document.createElement('div'); top.className = 'top';
      const t = document.createElement('b'); t.textContent = a.title || 'Alert';
      const w = document.createElement('time'); w.textContent = when(a.at);
      top.append(t, w);
      const body = document.createElement('p'); body.textContent = a.body || '';
      li.append(top, body);
      li.addEventListener('click', () => { openId = openId === a.id ? null : a.id; CricDB.markRead(a.id); renderList(); });
      ul.append(li);
      if (a.id === openId) { CricDB.markRead(a.id); setTimeout(() => li.scrollIntoView({ block: 'center' }), 50); }
    }
    if ('clearAppBadge' in navigator) navigator.clearAppBadge().catch(() => undefined);
  }

  if (canPush) navigator.serviceWorker.addEventListener('message', (e) => {
    if (!e.data) return;
    if (e.data.type === 'open') openId = e.data.id;
    if (!$('alerts').hidden) renderList();
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('alerts').hidden) renderList(); });

  $('clear').addEventListener('click', async () => { await CricDB.clear(); renderList(); });
  $('unpair').addEventListener('click', async () => {
    if (!confirm('Stop alerts on this phone? You can pair it again any time.')) return;
    const r = await navigator.serviceWorker.ready;
    const sub = await r.pushManager.getSubscription();
    if (sub) await sub.unsubscribe();
    localStorage.removeItem(PAIRED);
    show('pair');
  });

  (reg ? reg.then(route, route) : route());
})();
