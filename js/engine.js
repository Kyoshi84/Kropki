/*
 * Kropki — silnik gry (czysta logika, bez grafiki).
 *
 * Plansza to siatka W x H punktów (skrzyżowań linii w zeszycie).
 * owner[i]  – 0 pusto, 1 lub 2 – czyja kropka stoi w punkcie
 * cap[i]    – 0 lub numer gracza, który "złapał" tę kropkę
 * terr[i]   – 0 lub numer gracza, do którego należy pusty punkt wewnątrz zamkniętego obszaru
 *
 * Zasada otaczania: aktywne (niezłapane) kropki gracza P tworzą "mur".
 * Kropki muru łączą się tylko z najbliższymi sąsiadami (8 kierunków).
 * Każdy obszar wolnych punktów, z którego nie da się dojść do krawędzi planszy
 * (ruchem w 4 kierunkach, bez przechodzenia przez mur), jest otoczony.
 * Jeżeli w takim obszarze jest choć jedna aktywna kropka przeciwnika – P ją łapie.
 */
(function (root) {
  'use strict';

  function createState(W, H) {
    return {
      W, H,
      owner: new Int8Array(W * H),
      cap: new Int8Array(W * H),
      terr: new Int8Array(W * H),
      captures: [],          // { p, edges:[x1,y1,x2,y2,...], polys:[[x,y,...]], cx, cy, n, t }
      turn: 1,
      last: -1,
      moves: 0,
    };
  }

  function cloneState(s) {
    return {
      W: s.W, H: s.H,
      owner: s.owner.slice(), cap: s.cap.slice(), terr: s.terr.slice(),
      captures: s.captures.slice(),
      turn: s.turn, last: s.last, moves: s.moves,
    };
  }

  function isLegal(s, i) {
    return i >= 0 && i < s.W * s.H && s.owner[i] === 0 && s.terr[i] === 0;
  }

  function hasLegalMove(s) {
    for (let i = 0; i < s.W * s.H; i++) if (isLegal(s, i)) return true;
    return false;
  }

  function score(s, p) {
    let n = 0;
    for (let i = 0; i < s.cap.length; i++) if (s.cap[i] === p) n++;
    return n;
  }

  // Szuka i wykonuje wszystkie otoczenia gracza P. Zwraca liczbę nowo złapanych kropek.
  function resolveCaptures(s, P, withGeometry) {
    const { W, H, owner, cap, terr } = s;
    const O = 3 - P;
    const N = W * H;
    const wall = new Uint8Array(N);
    for (let i = 0; i < N; i++) wall[i] = (owner[i] === P && cap[i] === 0) ? 1 : 0;

    const mark = new Int32Array(N); // 0 = nieodwiedzony, -1 = zewnątrz, k>0 = obszar k
    const queue = new Int32Array(N);
    let head = 0, tail = 0;

    const pushOut = (i) => { if (!wall[i] && mark[i] === 0) { mark[i] = -1; queue[tail++] = i; } };
    for (let x = 0; x < W; x++) { pushOut(x); pushOut((H - 1) * W + x); }
    for (let y = 0; y < H; y++) { pushOut(y * W); pushOut(y * W + W - 1); }
    while (head < tail) {
      const i = queue[head++], x = i % W, y = (i / W) | 0;
      if (x > 0) pushOut(i - 1);
      if (x < W - 1) pushOut(i + 1);
      if (y > 0) pushOut(i - W);
      if (y < H - 1) pushOut(i + W);
    }

    let gained = 0, rid = 0;
    for (let start = 0; start < N; start++) {
      if (wall[start] || mark[start] !== 0) continue;
      rid++;
      head = tail = 0;
      mark[start] = rid; queue[tail++] = start;
      let enemy = false;
      while (head < tail) {
        const i = queue[head++], x = i % W, y = (i / W) | 0;
        if (owner[i] === O && cap[i] === 0) enemy = true;
        const nb = [];
        if (x > 0) nb.push(i - 1);
        if (x < W - 1) nb.push(i + 1);
        if (y > 0) nb.push(i - W);
        if (y < H - 1) nb.push(i + W);
        for (const j of nb) if (!wall[j] && mark[j] === 0) { mark[j] = rid; queue[tail++] = j; }
      }
      if (!enemy) continue; // pusty "domek" – nic nie łapiemy (ale przeciwnik nie może tam bezkarnie wejść)

      const cells = Array.from(queue.subarray(0, tail));
      let n = 0;
      for (const i of cells) {
        if (owner[i] === O && cap[i] === 0) { cap[i] = P; n++; }
        else if (owner[i] === P && cap[i] === O) { cap[i] = 0; }   // odbicie własnych jeńców
        else if (owner[i] === 0) { terr[i] = P; }
      }
      gained += n;
      if (withGeometry) {
        const g = buildGeometry(s, cells, mark, rid, wall);
        g.p = P; g.n = n;
        s.captures = s.captures.concat([g]);
      }
    }
    return gained;
  }

  // Wylicza odcinki obrysu i wielokąty wypełnienia dla zamkniętego obszaru.
  function buildGeometry(s, cells, mark, rid, wall) {
    const { W, H } = s;
    const inB = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
    const inR = (x, y) => inB(x, y) && mark[y * W + x] === rid;
    const isW = (x, y) => inB(x, y) && wall[y * W + x] === 1;
    let minx = W, miny = H, maxx = 0, maxy = 0, sx = 0, sy = 0;
    for (const i of cells) {
      const x = i % W, y = (i / W) | 0;
      if (x < minx) minx = x; if (x > maxx) maxx = x;
      if (y < miny) miny = y; if (y > maxy) maxy = y;
      sx += x; sy += y;
    }
    const edges = [];
    for (let y = miny - 1; y <= maxy + 1; y++) {
      for (let x = minx - 1; x <= maxx + 1; x++) {
        if (!isW(x, y)) continue;
        // poziomo
        if (isW(x + 1, y)) {
          const up = inR(x, y - 1) || inR(x + 1, y - 1);
          const dn = inR(x, y + 1) || inR(x + 1, y + 1);
          if (up !== dn) edges.push(x, y, x + 1, y);
        }
        // pionowo
        if (isW(x, y + 1)) {
          const lf = inR(x - 1, y) || inR(x - 1, y + 1);
          const rt = inR(x + 1, y) || inR(x + 1, y + 1);
          if (lf !== rt) edges.push(x, y, x, y + 1);
        }
        // ukośnie w prawo-dół
        if (isW(x + 1, y + 1)) {
          const a = [x + 1, y], b = [x, y + 1];
          if ((inR(...a) && !inR(...b) && !isW(...b)) || (inR(...b) && !inR(...a) && !isW(...a)))
            edges.push(x, y, x + 1, y + 1);
        }
        // ukośnie w lewo-dół
        if (isW(x - 1, y + 1)) {
          const a = [x - 1, y], b = [x, y + 1];
          if ((inR(...a) && !inR(...b) && !isW(...b)) || (inR(...b) && !inR(...a) && !isW(...a)))
            edges.push(x, y, x - 1, y + 1);
        }
      }
    }
    const polys = [];
    for (let y = miny - 1; y <= maxy; y++) {
      for (let x = minx - 1; x <= maxx; x++) {
        const c = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]];
        const inS = c.map(([a, b]) => inR(a, b) || isW(a, b));
        const anyR = c.some(([a, b]) => inR(a, b));
        const cnt = inS.filter(Boolean).length;
        if (!anyR || cnt < 3) continue;
        const poly = [];
        c.forEach(([a, b], k) => { if (inS[k]) poly.push(a, b); });
        polys.push(poly);
      }
    }
    return { edges, polys, cx: sx / cells.length, cy: sy / cells.length };
  }

  // Wykonuje ruch gracza P w punkcie i. Najpierw liczą się otoczenia gracza wykonującego ruch,
  // potem przeciwnika (np. gdy kropka została postawiona w jego "domku").
  function applyMove(s, i, P, withGeometry) {
    s.owner[i] = P;
    s.last = i;
    s.moves++;
    const gained = resolveCaptures(s, P, withGeometry);
    const lost = resolveCaptures(s, 3 - P, withGeometry);
    s.turn = 3 - P;
    return { gained, lost };
  }

  // ---------- Prosty przeciwnik komputerowy ----------
  function nearDots(s, i, dist) {
    const { W, H } = s, x = i % W, y = (i / W) | 0;
    for (let dy = -dist; dy <= dist; dy++) for (let dx = -dist; dx <= dist; dx++) {
      const X = x + dx, Y = y + dy;
      if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
      if (s.owner[Y * W + X] !== 0) return true;
    }
    return false;
  }

  function candidates(s, dist, around) {
    const out = [];
    const N = s.W * s.H;
    for (let i = 0; i < N; i++) {
      if (!isLegal(s, i)) continue;
      if (around != null) {
        const ax = around % s.W, ay = (around / s.W) | 0, x = i % s.W, y = (i / s.W) | 0;
        if (Math.max(Math.abs(ax - x), Math.abs(ay - y)) > dist) continue;
      } else if (!nearDots(s, i, dist)) continue;
      out.push(i);
    }
    return out;
  }

  function aiMoveBase(s, P, level) {
    const O = 3 - P, { W, H } = s;
    let cands = candidates(s, 2, null);
    if (cands.length === 0) {
      const c = ((H / 2) | 0) * W + ((W / 2) | 0);
      if (isLegal(s, c)) return c;
      for (let i = 0; i < W * H; i++) if (isLegal(s, i)) return i;
      return -1;
    }
    const scored = cands.map((c) => {
      // poziomy kampanii: 0 – duży szum (często przeocza zagrożenia), 0.5 – średni szum
      let sc = Math.random() * (level === 0 ? 140 : level === 0.5 ? 70 : 2.5);
      const a = cloneState(s);
      const r = applyMove(a, c, P, false);
      sc += r.gained * 100 - r.lost * 120;
      if (a.cap[c] !== 0) sc -= 160; // samobójczy ruch
      const b = cloneState(s);
      const r2 = applyMove(b, c, O, false);
      sc += r2.gained * 90; // blokowanie otoczenia przeciwnika
      const x = c % W, y = (c / W) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const X = x + dx, Y = y + dy;
        if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
        const o = s.owner[Y * W + X], cp = s.cap[Y * W + X];
        if (cp) continue;
        if (o === O) sc += (dx && dy) ? 2.5 : 4;
        if (o === P) sc += (dx && dy) ? 2 : 1;
      }
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) sc -= 3;
      return { c, sc, a };
    });
    if (level >= 2) {
      scored.sort((p, q) => q.sc - p.sc);
      for (const it of scored.slice(0, 14)) {
        const near = candidates(it.a, 2, it.c);
        let myBest = 0;
        for (const n of near) {
          const t = cloneState(it.a);
          const r = applyMove(t, n, P, false);
          if (r.gained > myBest) myBest = r.gained;
        }
        let oppBest = 0;
        for (const n of candidates(it.a, 2, null).slice(0, 220)) {
          const t = cloneState(it.a);
          const r = applyMove(t, n, O, false);
          if (r.gained > oppBest) oppBest = r.gained;
        }
        it.sc += myBest * 30 - oppBest * 55;
      }
    }
    scored.sort((p, q) => q.sc - p.sc);
    return scored[0].c;
  }

  // ---------- Poziom „niemożliwy” (level 3) ----------
  // Komputer liczy dla każdej grupy kropek, ile ruchów brakuje przeciwnikowi do jej otoczenia
  // (minimalny przekrój w grafie wolnych pól — max-flow z rozdzielaniem wierzchołków).
  // Dzięki temu widzi „worki” budowane długimi liniami (np. wzdłuż brzegu) i zamyka ich wyloty
  // swoimi kropkami, zanim przeciwnik je domknie. Dodatkowo blokuje przedłużenia linii przeciwnika.
  const INF = 1000;

  // Sieć przepływowa: atakujący A chce otoczyć kropki ofiary. Pole wolne kosztuje 1 ruch,
  // mur A jest nieprzechodni, kropki ofiary / zajęte terytoria – nie da się ich zablokować.
  let netBuf = null; // bufory współdzielone między wywołaniami (bez alokacji przy każdej ocenie)
  function buildNet(s, A) {
    const { W, H } = s, N = W * H;
    if (!netBuf || netBuf.N !== N) {
      const maxE = N * 14, M = 2 * N + 1;
      netBuf = { N, kind: new Int8Array(N), head: new Int32Array(M), nxt: new Int32Array(maxE), to: new Int32Array(maxE),
        cap0: new Int32Array(maxE), cap: new Int32Array(maxE), prev: new Int32Array(M), seen: new Int32Array(M),
        q: new Int32Array(M), stamp: 0, gid: new Int32Array(N) };
    }
    const net = netBuf;
    const { kind, head, nxt, to, cap0 } = net;
    for (let i = 0; i < N; i++) {
      if (s.owner[i] === A && s.cap[i] === 0) kind[i] = 0;
      else kind[i] = isLegal(s, i) ? 1 : 2;
    }
    head.fill(-1);
    let e = 0;
    const add = (u, v, c) => {
      to[e] = v; cap0[e] = c; nxt[e] = head[u]; head[u] = e++;
      to[e] = u; cap0[e] = 0; nxt[e] = head[v]; head[v] = e++;
    };
    const SINK = 2 * N;
    for (let i = 0; i < N; i++) {
      if (kind[i] === 0) continue;
      const x = i % W, y = (i / W) | 0;
      add(i, N + i, kind[i] === 1 ? 1 : INF);
      if (x > 0 && kind[i - 1]) add(N + i, i - 1, INF);
      if (x < W - 1 && kind[i + 1]) add(N + i, i + 1, INF);
      if (y > 0 && kind[i - W]) add(N + i, i - W, INF);
      if (y < H - 1 && kind[i + W]) add(N + i, i + W, INF);
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) add(N + i, SINK, INF);
    }
    net.s = s; net.A = A; net.E = e; net.SINK = SINK;
    return net;
  }

  // Grupy ofiary: spójne (4 kierunki) obszary pól „nieprzecinalnych” z co najmniej jedną aktywną kropką ofiary.
  function victimGroups(net) {
    const { s, N, kind } = net, V = 3 - net.A, W = s.W, H = s.H;
    const gid = net.gid.fill(-1), groups = [];
    for (let st = 0; st < N; st++) {
      if (kind[st] !== 2 || gid[st] !== -1) continue;
      const cells = [st]; gid[st] = groups.length;
      let dots = 0;
      for (let k = 0; k < cells.length; k++) {
        const i = cells[k], x = i % W, y = (i / W) | 0;
        if (s.owner[i] === V && s.cap[i] === 0) dots++;
        const nb = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1];
        for (const j of nb) if (j >= 0 && kind[j] === 2 && gid[j] === -1) { gid[j] = groups.length; cells.push(j); }
      }
      if (dots > 0) groups.push({ cells, dots });
      else for (const i of cells) gid[i] = -2;
    }
    return { gid, groups };
  }

  // Minimalna liczba ruchów atakującego potrzebna do otoczenia grupy (obcięta do limit+1),
  // ile kropek ofiary leży w najmniejszym takim worku i które pola go domykają.
  function groupCut(net, cells, limit) {
    const { N, head, nxt, to, cap, cap0, SINK, prev, seen, q, s } = net, V = 3 - net.A;
    cap.set(cap0.subarray(0, net.E));
    let flow = 0;
    const bfs = () => {
      const tag = ++net.stamp;
      let h = 0, t = 0;
      for (const i of cells) { seen[N + i] = tag; seen[i] = tag; prev[N + i] = -1; q[t++] = N + i; }
      while (h < t) {
        const u = q[h++];
        for (let e = head[u]; e !== -1; e = nxt[e]) {
          if (cap[e] <= 0) continue;
          const v = to[e];
          if (seen[v] === tag) continue;
          seen[v] = tag; prev[v] = e;
          if (v === SINK) return true;
          q[t++] = v;
        }
      }
      return false;
    };
    while (flow <= limit && bfs()) {
      let v = SINK;
      while (prev[v] !== -1) { const e = prev[v]; cap[e] -= 1; cap[e ^ 1] += 1; v = to[e ^ 1]; }
      flow++;
    }
    if (flow > limit) return { cut: flow, dots: 0, gap: [] };
    const tag = net.stamp; // ostatni BFS nie doszedł do ujścia → seen = strona źródła
    let dots = 0; const gap = [];
    for (let i = 0; i < N; i++) {
      if (seen[i] !== tag) continue;
      if (s.owner[i] === V && s.cap[i] === 0) dots++;
      if (net.kind[i] === 1 && seen[N + i] !== tag) gap.push(i);
    }
    return { cut: flow, dots, gap };
  }

  // Zagrożenia wszystkich grup ofiary (A – atakujący). only: zbiór pól – licz tylko grupy, które go dotykają.
  function threats(s, A, limit, only) {
    const net = buildNet(s, A);
    const { groups } = victimGroups(net);
    const out = [];
    for (const g of groups) {
      if (only && !g.cells.some((i) => only.has(i))) continue;
      const r = groupCut(net, g.cells, limit);
      if (r.cut <= limit) out.push({ cells: g.cells, cut: r.cut, dots: Math.max(r.dots, g.dots), gap: r.gap });
    }
    return out;
  }

  const DEF_W = [0, 95, 34, 10, 3];   // kara za własną grupę, którą przeciwnik zamknie w 1..4 ruchach
  const ATT_W = [0, 40, 9, 2.5];      // premia za grupę przeciwnika zamykaną w 1..3 ruchach

  // Najdłuższa linia przeciwnika przechodząca przez pole c (4 osie), np. ciąg kropek wzdłuż brzegu.
  function lineBlock(s, c, O) {
    const { W, H } = s, x = c % W, y = (c / W) | 0;
    let bonus = 0;
    const run = (dx, dy) => {
      let n = 0, X = x + dx, Y = y + dy;
      while (X >= 0 && Y >= 0 && X < W && Y < H && s.owner[Y * W + X] === O && s.cap[Y * W + X] === 0) { n++; X += dx; Y += dy; }
      return n;
    };
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      const a = run(dx, dy), b = run(-dx, -dy), L = a + b;
      if (L >= 2) bonus += 2.5 * L + (a && b ? 4 : 0); // przerwanie linii w środku jest jeszcze cenniejsze
    }
    return Math.min(bonus, 30);
  }

  // Ocena pozycji z punktu widzenia P (po ruchu przeciwnika, P ma ruch).
  function evalPos(s, P) {
    const O = 3 - P;
    let v = (score(s, P) - score(s, O)) * 100;
    for (const t of threats(s, O, 4, null)) v -= DEF_W[t.cut] * t.dots;
    for (const t of threats(s, P, 3, null)) v += ATT_W[t.cut] * t.dots;
    return v;
  }

  // Szybka ocena ruchu c gracza P (bez przepływów).
  function quickScore(s, c, P, gapCells) {
    const O = 3 - P, { W, H } = s;
    let sc = 0;
    const a = cloneState(s);
    const r = applyMove(a, c, P, false);
    sc += r.gained * 100 - r.lost * 120;
    if (a.cap[c] !== 0) sc -= 200;
    const b = cloneState(s);
    sc += applyMove(b, c, O, false).gained * 95;
    sc += lineBlock(s, c, O);
    const x = c % W, y = (c / W) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const X = x + dx, Y = y + dy;
      if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
      const k = Y * W + X;
      if (s.cap[k]) continue;
      if (s.owner[k] === O) sc += (dx && dy) ? 2 : 3;
      if (s.owner[k] === P) sc += (dx && dy) ? 1.5 : 1;
    }
    if (gapCells && gapCells.has(c)) sc += 8;
    return { c, sc, a };
  }

  function gapsOf(list, maxCut) {
    const g = new Set();
    for (const t of list) if (t.cut <= maxCut) t.gap.forEach((i) => g.add(i));
    return g;
  }

  function aiMoveImpossible(s, P) {
    const O = 3 - P;
    const cands = candidates(s, 2, null);
    if (cands.length === 0) return aiMoveBase(s, P, 2);

    // pola domykające worki (nasze i przeciwnika) – tam zwykle toczy się walka
    const gapCells = gapsOf(threats(s, O, 4, null), 4);
    gapsOf(threats(s, P, 3, null), 3).forEach((i) => gapCells.add(i));

    const pre = cands.map((c) => quickScore(s, c, P, gapCells));
    pre.sort((p, q) => q.sc - p.sc);
    const pick = pre.slice(0, 12);
    for (const it of pre.slice(12)) if (gapCells.has(it.c) && pick.length < 22) pick.push(it);

    const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const t0 = now(), BUDGET = 260; // ms – na słabszych telefonach komputer myśli płycej, ale nie zamraża gry
    const done = [];
    for (const it of pick) {
      if (done.length >= 3 && now() - t0 > BUDGET) break;
      done.push(it);
      const a = it.a;
      if (!hasLegalMove(a)) { it.val = (score(a, P) - score(a, O)) * 100; continue; }
      // najgroźniejsze odpowiedzi przeciwnika: domykanie naszych worków + jego najlepsze proste ruchy
      const myT = threats(a, O, 3, null);
      const replies = new Set(gapsOf(myT, 3));
      const oc = candidates(a, 2, null).map((c) => quickScore(a, c, O, replies));
      oc.sort((p, q) => q.sc - p.sc);
      for (const r of oc.slice(0, 7)) replies.add(r.c);
      let worst = Infinity;
      for (const c of replies) {
        if (!isLegal(a, c)) continue;
        const b = cloneState(a);
        applyMove(b, c, O, false);
        const v = evalPos(b, P);
        if (v < worst) worst = v;
      }
      if (worst === Infinity) worst = evalPos(a, P);
      it.val = worst + it.sc * 0.15 + Math.random() * 0.5;
    }
    done.sort((p, q) => q.val - p.val);
    return done[0].c;
  }

  function aiMove(s, P, level) { return level >= 3 ? aiMoveImpossible(s, P) : aiMoveBase(s, P, level); }

  const api ={ createState, cloneState, isLegal, hasLegalMove, score, applyMove, aiMove };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.KropkiEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
