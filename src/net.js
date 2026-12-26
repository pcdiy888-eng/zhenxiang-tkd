/* 房間連線：主控台是房主，大螢幕與裁判用代碼連進來（WebRTC，經 PeerJS 公用伺服器配對）。 */
window.TKDNet = (() => {
  const CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', PRE = 'zhenxiang-tkd-';
  const rnd = n => [...crypto.getRandomValues(new Uint32Array(n))].map(x => CHARS[x % CHARS.length]).join('');
  const me = rnd(12), opt = window.TKD_PEER || {};
  const HB = 1000, CLIENT_LOST = 3500, HOST_LOST = 8000, MAX = 8;
  let mode = 'off', code = '', peer = null, up = false, gen = 0, timers = [], hub = null, lastHear = 0;
  let mine = {}, conns = new Map(), P = new Map(), queued = false;
  const onP = [], onC = [], onS = [];
  const self = () => ({ peer: me, sameTab: true, presence: mine });
  const fire = () => { if (queued) return; queued = true; setTimeout(() => { queued = false; onP.forEach(f => f({ peers: api.peers() })); }, 16); };
  const link = v => { if (v !== up) { up = v; onC.forEach(f => f(v)); } };
  const status = s => onS.forEach(f => f(s));
  const later = (f, ms) => { const g = gen, t = setTimeout(() => g === gen && f(), ms); timers.push(t); };
  const send = (c, m) => { try { if (c.open) c.send(m); } catch {} };
  const cast = (m, except) => { for (const [k, c] of conns) if (k !== except) send(c, m); };

  function stop() {
    gen++; timers.forEach(clearTimeout); timers = [];
    const p = peer; peer = null; hub = null; conns.clear(); P.clear();
    try { p?.destroy(); } catch {}
    link(false);
  }
  /* 裁判與大螢幕只能送出自己的角色、位置與按鍵 */
  function tidy(d) {
    const x = d && typeof d === 'object' ? d : {};
    if (x.r !== 'judge') return { r: 'screen', court: 1 };
    const taps = Array.isArray(x.taps) ? x.taps.slice(-8).filter(t => Array.isArray(t) && Number.isInteger(t[0]) && (t[1] === 'b' || t[1] === 'r') && Number.isInteger(t[2]) && t[2] >= 0 && t[2] < 5).map(t => [t[0], t[1], t[2]]) : [];
    return { r: 'judge', court: 1, seat: [1, 2, 3].includes(x.seat) ? x.seat : 0, t: Number.isFinite(x.t) ? x.t : 0, taps };
  }
  function host() {
    const g = gen;
    peer = new Peer(PRE + code, opt);
    peer.on('open', () => { if (g === gen) { link(true); status('on'); } });
    peer.on('disconnected', () => { if (g === gen) { status('broker'); later(() => { try { peer.reconnect(); } catch {} }, 2000); } });
    peer.on('error', e => {
      if (g !== gen || e.type === 'peer-unavailable') return;
      if (up && !peer.destroyed) return;
      status(e.type === 'unavailable-id' ? 'busy' : 'offline');
      try { peer.destroy(); } catch {}
      later(host, 3000);
    });
    peer.on('connection', c => {
      let id = '', heard = Date.now();
      const bye = () => { if (id && conns.get(id) === c) { conns.delete(id); P.delete(id); cast({ del: id }); fire(); } };
      c.on('data', m => {
        if (g !== gen || !m || typeof m !== 'object') return;
        heard = Date.now();
        if (m.hello) {
          id = String(m.hello).slice(0, 24);
          if (id === me || (!conns.has(id) && conns.size >= MAX)) { send(c, { full: 1 }); return setTimeout(() => c.close(), 300); }
          const old = conns.get(id); conns.set(id, c); if (old && old !== c) old.close();
          send(c, { all: [[me, mine], ...[...P].filter(x => x[0] !== id)] });
        } else if (m.set && conns.get(id) === c) {
          const v = tidy(m.set); P.set(id, v); cast({ set: [id, v] }, id); fire();
        }
      });
      c.on('close', bye); c.on('error', bye);
      const t = setInterval(() => {
        if (g !== gen || !c.peerConnection || Date.now() - heard > HOST_LOST) { clearInterval(t); bye(); try { c.close(); } catch {} return; }
        send(c, { hb: 1 });
      }, HB);
    });
  }
  function join() {
    const g = gen;
    let done = false;
    const again = (s, ms = 1500) => {
      if (done || g !== gen) return; done = true;
      link(false); status(s); P.clear(); fire(); hub = null;
      try { p.destroy(); } catch {}
      later(join, ms);
    };
    const p = peer = new Peer(opt);
    later(() => { if (!up && !done && peer === p) again('slow', 500); }, 15000);
    p.on('error', e => again(e.type === 'peer-unavailable' ? 'nohost' : 'offline', 2500));
    p.on('open', () => {
      if (g !== gen || done) return;
      const c = hub = p.connect(PRE + code, { reliable: true, serialization: 'json' });
      c.on('open', () => { lastHear = Date.now(); send(c, { hello: me }); });
      c.on('data', m => {
        if (g !== gen || done || !m || typeof m !== 'object') return;
        lastHear = Date.now();
        if (m.full) return again('full', 5000);
        if (m.all) { P = new Map(m.all); status('on'); link(true); }
        if (m.set) P.set(m.set[0], m.set[1]);
        if (m.del) P.delete(m.del);
        if (m.hb) send(c, { hb: 1 }); else fire();
      });
      c.on('close', () => again('lost'));
      c.on('error', () => again('lost'));
    });
    const t = setInterval(() => {
      if (done || g !== gen) return clearInterval(t);
      if (up && Date.now() - lastHear > CLIENT_LOST) again('lost', 300);
    }, 500);
  }
  addEventListener('pagehide', () => { try { peer?.destroy(); } catch {} });
  addEventListener('pageshow', e => { if (e.persisted && mode !== 'off') { const m = mode; api.open('off'); api.open(m, code); } });

  const api = {
    newCode: () => rnd(5),
    cleanCode: s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5),
    open(m, c) {
      if (m === mode && c === code) return;
      stop(); mode = m; code = c || ''; mine = {};
      if (m === 'host') host(); else if (m === 'join') join();
      fire();
    },
    onStatus: f => onS.push(f),
    peers: () => [self(), ...[...P].map(([k, v]) => ({ peer: k, sameTab: false, presence: v }))],
    presence(p) {
      const n = { ...mine, ...p };
      for (const k in n) if (n[k] === null) delete n[k];
      mine = JSON.parse(JSON.stringify(n));
      if (mode === 'host') cast({ set: [me, mine] }); else if (hub && up) send(hub, { set: mine });
      fire();
      return Promise.resolve();
    },
    onPeers: f => { onP.push(f); },
    onConnection: f => { onC.push(f); if (up) f(true); }
  };
  return api;
})();
