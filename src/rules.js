/* 計分規則：純函式，不碰畫面。now 一律由外部傳入（毫秒）。 */
(function (root) {
  const TECH = [
    { k: 'punch', n: '正拳' },
    { k: 'body', n: '中段' },
    { k: 'head', n: '頭部' },
    { k: 'tbody', n: '轉身中段' },
    { k: 'thead', n: '轉身頭部' }
  ];
  const TIE = [4, 3, 2, 1, 0]; // 同分時依序比較的次數
  const DEF = {
    rounds: 3, dur: 120, rest: 30, gap: 0, maxW: 5, early: true,
    pts: [1, 2, 3, 2, 3],
    agree: 0, win: 1.5,            // agree 0 = 自動
    sEnd: true, sTen: true, sRest: true
  };
  const side = () => ({ t: [0, 0, 0, 0, 0], w: 0, a: 0 });
  const clone = o => JSON.parse(JSON.stringify(o));
  const other = s => (s === 'b' ? 'r' : 'b');

  function create(cfg, names, id) {
    const c = Object.assign(clone(DEF), cfg || {});
    return {
      id, names: Object.assign({ b: '', r: '', c: '' }, names || {}), cfg: c,
      phase: 'ready', round: 1, b: side(), r: side(), res: [], win: null, how: '',
      clk: { rem: c.dur * 1000, run: false, at: 0 }, stop: 0, back: 0, log: [], hist: []
    };
  }
  const score = (S, s) =>
    S[s].t.reduce((a, n, i) => a + n * S.cfg.pts[i], 0) + S[other(s)].w + S[s].a;
  const rem = (S, now) => Math.max(0, S.clk.run ? S.clk.rem - (now - S.clk.at) : S.clk.rem);
  const wins = (S, s) => S.res.filter(x => x.w === s).length;
  const open = S => S.phase === 'live' || S.phase === 'over';

  function halt(S, now) {
    if (S.clk.run) S.stop = now;
    S.clk = { rem: rem(S, now), run: false, at: now };
  }
  function start(S, now) {
    if (S.phase === 'ready') S.phase = 'live';
    if (S.phase !== 'live' || S.clk.run || S.clk.rem <= 0) return false;
    S.clk = { rem: S.clk.rem, run: true, at: now };
    return true;
  }
  function pause(S, now) {
    if (S.phase !== 'live' || !S.clk.run) return false;
    halt(S, now);
    return true;
  }
  function snap(S, now) {
    const { hist, ...x } = S;
    const y = clone(x);
    y.clk = { rem: rem(S, now), run: false, at: now };
    S.hist.push({ s: y, phase: false });
    if (S.hist.length > 60) S.hist.shift();
  }
  const mark = S => { S.hist[S.hist.length - 1].phase = true; };

  function decide(S) {
    const { maxW } = S.cfg;
    if (maxW) {
      if (S.b.w >= maxW && S.b.w > S.r.w) return { w: 'r', why: '警告達上限' };
      if (S.r.w >= maxW && S.r.w > S.b.w) return { w: 'b', why: '警告達上限' };
    }
    const b = score(S, 'b'), r = score(S, 'r');
    if (b !== r) return { w: b > r ? 'b' : 'r', why: '分數較高' };
    for (const i of TIE) if (S.b.t[i] !== S.r.t[i])
      return { w: S.b.t[i] > S.r.t[i] ? 'b' : 'r', why: '同分，' + TECH[i].n + '次數較多' };
    if (S.b.w !== S.r.w) return { w: S.b.w < S.r.w ? 'b' : 'r', why: '同分，警告較少' };
    return { w: null, why: '完全平手，請主審判定' };
  }
  function endRound(S, now) {
    if (S.phase !== 'live') return false;
    halt(S, now);
    S.phase = 'over';
    return true;
  }
  function limits(S, now) {
    if (S.phase !== 'live') return;
    const { gap, maxW } = S.cfg;
    if ((maxW && (S.b.w >= maxW || S.r.w >= maxW)) ||
        (gap && Math.abs(score(S, 'b') - score(S, 'r')) >= gap)) {
      endRound(S, now); mark(S);
    }
  }
  function note(S, s, txt, now, by) {
    S.log.push({ s, txt, by: by || '', r: S.round, c: rem(S, now) });
    if (S.log.length > 200) S.log.shift();
  }
  function hit(S, s, i, now, by) {
    if (!open(S)) return false;
    snap(S, now);
    S[s].t[i]++;
    note(S, s, TECH[i].n + ' +' + S.cfg.pts[i], now, by);
    limits(S, now);
    return true;
  }
  function warn(S, s, now) {
    if (!open(S)) return false;
    snap(S, now);
    S[s].w++;
    note(S, s, '警告，對方 +1', now);
    limits(S, now);
    return true;
  }
  function adjust(S, s, d, now) {
    if (!open(S) || score(S, s) + d < 0) return false;
    snap(S, now);
    S[s].a += d;
    note(S, s, '修正 ' + (d > 0 ? '+' : '−') + Math.abs(d), now);
    limits(S, now);
    return true;
  }
  function confirm(S, w, why, now) {
    if (S.phase !== 'over' || !w) return false;
    snap(S, now); mark(S);
    S.res.push({ b: score(S, 'b'), r: score(S, 'r'), w, why, tb: S.b.t.slice(), tr: S.r.t.slice(), wb: S.b.w, wr: S.r.w });
    const need = Math.floor(S.cfg.rounds / 2) + 1;
    if (S.res.length >= S.cfg.rounds || (S.cfg.early && Math.max(wins(S, 'b'), wins(S, 'r')) >= need)) {
      S.phase = 'done';
      S.win = wins(S, 'b') > wins(S, 'r') ? 'b' : 'r';
      S.how = '回合勝 ' + Math.max(wins(S, 'b'), wins(S, 'r')) + '：' + Math.min(wins(S, 'b'), wins(S, 'r'));
      S.clk = { rem: 0, run: false, at: now };
    } else {
      S.phase = 'rest';
      S.clk = { rem: S.cfg.rest * 1000, run: true, at: now };
    }
    return true;
  }
  function nextRound(S, now) {
    if (S.phase !== 'rest') return false;
    S.round++;
    S.b = side(); S.r = side(); S.hist = [];
    S.phase = 'ready';
    S.clk = { rem: S.cfg.dur * 1000, run: false, at: now };
    return true;
  }
  function award(S, w, now) {
    if (S.phase === 'done') return false;
    if (S.phase === 'injury') injuryEnd(S, now);
    snap(S, now); mark(S);
    halt(S, now);
    S.phase = 'done'; S.win = w; S.how = '棄權或失格';
    note(S, w, '直接判勝', now);
    return true;
  }
  function injury(S, now) {
    if (S.phase !== 'live') return false;
    halt(S, now);
    S.back = S.clk.rem; S.phase = 'injury';
    S.clk = { rem: 60000, run: true, at: now };
    return true;
  }
  function injuryEnd(S, now) {
    if (S.phase !== 'injury') return false;
    S.phase = 'live';
    S.clk = { rem: S.back, run: false, at: now };
    return true;
  }
  function resetRound(S, now) {
    if (!open(S) && S.phase !== 'ready') return false;
    snap(S, now); mark(S);
    S.b = side(); S.r = side(); S.phase = 'ready';
    S.clk = { rem: S.cfg.dur * 1000, run: false, at: now };
    return true;
  }
  function undo(S, now) {
    if (S.phase === 'injury') return false;
    const h = S.hist.pop();
    if (!h) return false;
    const keep = { clk: S.clk, phase: S.phase, stop: S.stop, names: S.names, cfg: S.cfg };
    Object.assign(S, h.s);
    S.names = keep.names; S.cfg = keep.cfg;
    if (!h.phase) { S.clk = keep.clk; S.phase = keep.phase; }
    S.stop = keep.stop;
    return true;
  }
  function shift(S, ms, now) {
    if (S.clk.run || (S.phase !== 'live' && S.phase !== 'ready')) return false;
    S.clk = { rem: Math.min(S.cfg.dur * 1000, Math.max(1000, S.clk.rem + ms)), run: false, at: now };
    return true;
  }
  /* 時間到時呼叫；回傳發生的事件名稱 */
  function tick(S, now) {
    if (!S.clk.run || rem(S, now) > 0) return '';
    if (S.phase === 'live') { endRound(S, now); return 'end'; }
    if (S.phase === 'rest') { nextRound(S, now); return 'rest'; }
    if (S.phase === 'injury') { injuryEnd(S, now); return 'injury'; }
    return '';
  }
  function setCfg(S, cfg, now) {
    const old = S.cfg.dur;
    S.cfg = Object.assign({}, S.cfg, cfg);
    if (S.phase === 'ready' && old !== S.cfg.dur) S.clk = { rem: S.cfg.dur * 1000, run: false, at: now };
  }

  /* 多位裁判合議：同一方、同一動作，在時間窗內有足夠裁判按下才計分 */
  function createPanel() {
    let G = [];
    return {
      clear() { G = []; },
      /* 回傳 'ok' 計分、'wait' 等其他裁判、'same' 已由其他裁判促成計分 */
      vote(seat, id, s, i, now, need, win) {
        G = G.filter(g => now - g.at <= win);
        let g = G.find(g => g.s === s && g.i === i && !g.v.some(x => x.seat === seat));
        if (!g) { g = { s, i, at: now, v: [], done: false }; G.push(g); }
        g.v.push({ seat, id });
        if (g.done) return { r: 'same', v: [{ seat, id }] };
        if (g.v.length >= need) { g.done = true; return { r: 'ok', v: g.v.slice() }; }
        return { r: 'wait', v: [{ seat, id }] };
      }
    };
  }
  const needed = (agree, seats) => Math.max(1, Math.min(agree || (seats >= 2 ? 2 : 1), Math.max(1, seats)));

  /* 按分是否仍有效：計時中，或剛喊停 2 秒內 */
  const accepts = (S, now) => S.phase === 'live' && S.clk.run ||
    (open(S) && S.stop > 0 && now - S.stop <= 2000);

  root.Rules = {
    TECH, DEF, create, score, rem, wins, open, start, pause, decide, endRound, hit, warn, adjust, confirm,
    nextRound, award, injury, injuryEnd, resetRound, undo, shift, tick, setCfg, createPanel, needed, accepts, other
  };
})(typeof window === 'undefined' ? globalThis : window);
