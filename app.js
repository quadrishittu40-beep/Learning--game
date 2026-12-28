(function () {
  "use strict";
  var L = window.MkLogic, P = L.P, SITE = "Maknaz Learning Games";

  /* Eight levels. Each has three sections (Stage 1, 2, 3) with 4, 6 and 8 pairs per round. Every section is played in 50 rounds. */
  var LEVELS = [
    { name: "Level 1", title: "Foundations" }, { name: "Level 2", title: "Practice" },
    { name: "Level 3", title: "Sentences" }, { name: "Level 4", title: "Mastery" },
    { name: "Level 5", title: "Scholarship" }, { name: "Level 6", title: "Specialisation" },
    { name: "Level 7", title: "Expertise" }, { name: "Level 8", title: "Mastery of Arabic" },
    { name: "Level 9", title: "Worship in Detail" }, { name: "Level 10", title: "Words for Life" }
  ];
  LEVELS.forEach(function (Lv, li) {
    Lv.topics = LEVEL_DATA[li]; Lv.stages = 0;
    Lv.topics.forEach(function (t, si) {
      t.per = [4, 6, 8][si];
      t.pairs = t.rows.map(function (r) { return { ar: r[0], tr: r[1], en: r[2], note: r[3] }; });
      t.rounds = Math.floor(t.pairs.length / t.per);
      t.first = Lv.stages; Lv.stages += t.rounds;
    });
  });
  function stagesOf(l) { return LEVELS[l].stages; }
  function secOf(l, s) {
    var T = LEVELS[l].topics;
    for (var i = 0; i < T.length; i++) { if (s < T[i].first + T[i].rounds) return { t: T[i], sec: i, r: s - T[i].first }; }
    return { t: T[T.length - 1], sec: T.length - 1, r: 0 };
  }
  function pairsAt(l, s) { return secOf(l, s).t.per; }
  function tier(l, s) { return "Stage " + (secOf(l, s).sec + 1); }

  function $(id) { return document.getElementById(id); }
  var els = {
    app: $("app"), levels: $("levels"), stages: $("stages"), grid: $("stage-grid"), stageWrap: $("stage-wrap"),
    sMain: $("s-main"), sTopic: $("s-topic"), sDone: $("s-done"), blurb: $("blurb"),
    board: $("board"), moves: $("moves"), time: $("time"), found: $("found"), best: $("best"),
    recap: $("recap"), coinN: $("coin-n"), coinBox: $("coins"), peek: $("peek"), hint: $("hint"), note: $("note"),
    win: $("win"), winText: $("win-text"), again: $("again"), next: $("next"), restart: $("restart"), shareBtn: $("share-btn"),
    streakN: $("streak-n"), streakU: $("streak-u"), streakS: $("streak-s"),
    dailyT: $("daily-t"), dailyS: $("daily-s"), dailyPlay: $("daily-play"),
    modebar: $("modebar"), modebarT: $("modebar-t"), modebarBack: $("modebar-back"),
    acct: $("acct-btn"), about: $("about-btn"), lb: $("lb"), lbBody: $("lb-body"),
    welcome: $("welcome"), sheet: $("sheet"), share: $("share"), toastEl: $("toast"), cert: $("cert"), certBtn: $("cert-btn")
  };

  var levelIndex = 0, stageIndex = 0, mode = "stage", dayKey = "";
  var cards = [], faceUp = [], locked = false;
  var moves = 0, found = 0, seconds = 0, total = 4;
  var timer = null, started = false, gameId = 0, lastResult = null;
  var mem = {}, applying = false;
  var PEEK_COST = 20, HINT_COST = 30, DAILY_BONUS = 25, DAILY_PAIRS = 8, usedBoost = false;

  /* ---------- storage ---------- */
  function store(key, fallback) {
    if (mem[key] !== undefined && mem[key] !== null) return mem[key];
    try {
      var v = localStorage.getItem(key);
      if (v) { mem[key] = JSON.parse(v); return mem[key]; }
    } catch (e) {}
    return fallback;
  }
  function save(key, value) {
    mem[key] = value;
    try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
    if (!applying && window.mkCloud && key.indexOf(P) === 0) window.mkCloud.dirty();
  }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  function doneList(level) { return store(P + "done:" + level, []); }
  function isDone(level, stage) { return doneList(level).indexOf(stage) !== -1; }
  function markDone(level, stage) {
    var d = doneList(level).slice();
    if (d.indexOf(stage) === -1) { d.push(stage); save(P + "done:" + level, d); }
  }
  /* Locking: a round opens when the round before it is done, and a level opens when the level before it is finished.
     Rounds already finished stay open, and so do levels that already have progress (older saves and synced devices). */
  function levelComplete(l) {
    var seen = {}, n = 0;
    doneList(l).forEach(function (x) { if (!seen[x]) { seen[x] = 1; n++; } });
    return n >= LEVELS[l].stages;
  }
  function levelOpen(l) { return l === 0 || levelComplete(l - 1) || doneList(l).length > 0; }
  function roundOpen(l, s) {
    if (!levelOpen(l)) return false;
    return s === 0 || isDone(l, s) || isDone(l, s - 1);
  }
  function firstOpenIn(l) {
    for (var s = 0; s < stagesOf(l); s++) if (roundOpen(l, s) && !isDone(l, s)) return s;
    return 0;
  }
  function firstOpen() {
    for (var l = 0; l < LEVELS.length; l++) {
      if (!levelOpen(l) || levelComplete(l)) continue;
      return { l: l, s: firstOpenIn(l) };
    }
    return { l: LEVELS.length - 1, s: 0 };
  }

  /* Certificates: one for every finished stage (a section of 50 rounds) in a level. */
  function secDone(l, si) {
    var t = LEVELS[l].topics[si];
    for (var s = t.first; s < t.first + t.rounds; s++) if (!isDone(l, s)) return false;
    return true;
  }
  function certKey(l, si) { return P + "cert:" + l + ":" + si; }

  /* Balance = earned - spent. Both only grow, so syncing devices can never bring spent coins back. */
  function earned() { return store(P + "earned", 0); }
  function spent() { return store(P + "spent", 0); }
  function coins() { return Math.max(0, earned() - spent()); }
  function refreshCoins(bump) {
    els.coinN.textContent = coins();
    if (bump) { els.coinBox.classList.remove("bump"); void els.coinBox.offsetWidth; els.coinBox.classList.add("bump"); }
    updateBoosts();
    refreshShop();
  }
  function earn(n) { save(P + "earned", earned() + n); refreshCoins(true); }
  function spend(n) { save(P + "spent", spent() + n); refreshCoins(false); }
  function updateBoosts() {
    var live = !locked && found < total;
    els.peek.disabled = !live || coins() < PEEK_COST;
    els.hint.disabled = !live || coins() < HINT_COST;
  }
  function reward(level, mv, pairs) {
    var r = pairs * 2 + level * 4;
    if (!usedBoost) { if (mv <= pairs + 2) r += 10; else if (mv <= Math.ceil(pairs * 1.5)) r += 5; }
    return r;
  }
  function bestKey() { return P + "best:" + levelIndex + ":" + stageIndex; }

  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  var fmt = L.fmtTime;

  /* ---------- words ---------- */
  function topicOf(stage, level) { return secOf(level === undefined ? levelIndex : level, stage).t; }
  function stagePairs(level, stage) {
    var o = secOf(level, stage), start = o.r * o.t.per;
    return o.t.pairs.slice(start, start + o.t.per);
  }
  var poolCache = null;
  function pool() {
    if (!poolCache) {
      poolCache = [];
      LEVELS.forEach(function (Lv) { Lv.topics.forEach(function (t) { t.pairs.forEach(function (p) { if (plainLen(p.ar) <= 12 && p.en.length <= 28) poolCache.push(p); }); }); });
    }
    return poolCache;
  }
  function pairsNow() {
    return mode === "daily" ? L.dailyPairs(pool(), dayKey, DAILY_PAIRS) : stagePairs(levelIndex, stageIndex);
  }

  /* ---------- streak and daily challenge ---------- */
  function streakInfo() { return store(P + "streak", null); }
  function dailyRec() { return store(P + "daily", {}); }
  function touchStreak() {
    var n = L.streakTouch(streakInfo());
    save(P + "streak", n);
    renderStreak();
    return n.count;
  }
  function renderStreak() {
    var s = streakInfo(), n = L.streakNow(s), msg;
    els.streakN.textContent = n;
    els.streakU.textContent = n === 1 ? "day" : "days";
    if (!s || !s.last) msg = "Finish any round to start your streak.";
    else if (s.last === L.dayKey()) msg = "You played today. Come back tomorrow.";
    else if (n > 0) msg = "Play today to keep your streak alive.";
    else msg = "Your streak ended. Play today to start a new one.";
    if (s && s.best > 1) msg += " Best: " + s.best + ".";
    els.streakS.textContent = msg;
  }
  function renderDaily() {
    var d = new Date(), rec = dailyRec()[L.dayKey(d)];
    els.dailyT.textContent = d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
    if (rec) { els.dailyS.textContent = "Done: " + rec.moves + " moves, " + fmt(rec.secs) + "."; els.dailyPlay.textContent = "Play again"; }
    else { els.dailyS.textContent = DAILY_PAIRS + " pairs from every topic. +" + DAILY_BONUS + " coins for your first win."; els.dailyPlay.textContent = "Play"; }
  }

  /* ---------- timer and stats ---------- */
  function startTimer() {
    started = true;
    timer = setInterval(function () { seconds++; els.time.textContent = fmt(seconds); }, 1000);
  }
  function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }
  function updateStats() {
    els.moves.textContent = moves;
    els.time.textContent = fmt(seconds);
    els.found.textContent = found + "/" + total;
    var b = mode === "daily" ? dailyRec()[dayKey] : store(bestKey(), null);
    els.best.textContent = b ? b.moves + " moves, " + fmt(b.secs) : "None yet";
  }

  /* ---------- rendering ---------- */
  function plainLen(text) { return text.replace(/[\u064B-\u0652\u0670]/g, "").length; }
  function lenCls(text) { var n = plainLen(text); return n > 24 ? " xxl" : n > 15 ? " xl" : n > 9 ? " long" : ""; }
  function enCls(text) { return text.length > 44 ? " xl" : text.length > 26 ? " long" : ""; }
  function renderNote(p) {
    els.note.textContent = "";
    if (!p) {
      els.note.className = "note idle";
      var t = document.createElement("p");
      t.textContent = "Flip two cards to match an Arabic word with its English meaning. Each match shows how to say it.";
      els.note.appendChild(t);
      return;
    }
    els.note.className = "note";
    var ar = document.createElement("span");
    ar.className = "note-ar" + lenCls(p.ar); ar.lang = "ar"; ar.dir = "rtl"; ar.textContent = p.ar;
    var body = document.createElement("div");
    var h = document.createElement("p"); h.className = "note-tr"; h.textContent = p.tr + " · " + p.en;
    var d = document.createElement("p"); d.className = "note-d"; d.textContent = p.note || "";
    body.appendChild(h); if (p.note) body.appendChild(d);
    els.note.appendChild(ar); els.note.appendChild(body);
  }

  function cardEl(i) { return els.board.children[i]; }
  function cardText(c) { return c.side === "ar" ? c.p.ar + " (" + c.p.tr + ")" : c.p.en; }
  function setFace(i, up) {
    var el = cardEl(i);
    el.classList.toggle("is-flipped", up);
    el.setAttribute("aria-label", up ? "Card " + (i + 1) + ": " + cardText(cards[i]) : "Card " + (i + 1) + ", face down");
  }
  function makeCard(c, i) {
    var b = document.createElement("button");
    b.type = "button"; b.className = "card";
    b.setAttribute("aria-label", "Card " + (i + 1) + ", face down");
    var inner = document.createElement("span"); inner.className = "inner";
    var back = document.createElement("span"); back.className = "face back";
    back.style.containerType = "inline-size";
    back.innerHTML = '<span aria-hidden="true" style="position:relative;font:700 0.8rem/1 var(--font-display);font-size:clamp(0.6rem,15cqw,1.3rem);letter-spacing:0.04em;white-space:nowrap">MAKNAZ</span>';
    var front = document.createElement("span"); front.className = "face front " + c.side;
    front.setAttribute("aria-hidden", "true");
    var t = document.createElement("span");
    if (c.side === "ar") { t.className = "ar" + lenCls(c.p.ar); t.lang = "ar"; t.dir = "rtl"; t.textContent = c.p.ar; }
    else { t.className = "en" + enCls(c.p.en); t.textContent = c.p.en; }
    front.appendChild(t);
    inner.appendChild(back); inner.appendChild(front); b.appendChild(inner);
    b.addEventListener("click", function () { flip(i); });
    return b;
  }

  function renderLevels() {
    els.levels.textContent = "";
    LEVELS.forEach(function (l, i) {
      var b = document.createElement("button");
      b.type = "button";
      b.setAttribute("aria-pressed", mode === "stage" && i === levelIndex ? "true" : "false");
      b.innerHTML = '<span class="lv">' + l.name + '</span><span class="lv-s">' + doneList(i).length + "/" + l.stages + "</span>";
      if (!levelOpen(i)) {
        b.disabled = true;
        b.title = "Finish " + LEVELS[i - 1].name + " to open this level";
        b.setAttribute("aria-label", l.name + ", locked. Finish " + LEVELS[i - 1].name + " first.");
        b.querySelector(".lv-s").textContent = "\uD83D\uDD12";
      }
      b.addEventListener("click", function () { if (!levelOpen(i)) return; mode = "stage"; levelIndex = i; stageIndex = firstOpenIn(i); newGame(); });
      els.levels.appendChild(b);
    });
  }
  function renderStages() {
    els.grid.textContent = "";
    var lockHint = document.createElement("p"); lockHint.className = "grp hint";
    lockHint.textContent = "Finish a round to open the next one.";
    els.grid.appendChild(lockHint);
    for (var s = 0; s < stagesOf(levelIndex); s++) {
      var o = secOf(levelIndex, s);
      if (o.r === 0) {
        var g = document.createElement("p"); g.className = "grp";
        g.textContent = "Stage " + (o.sec + 1) + " \u00b7 " + o.t.name + " \u00b7 " + o.t.per + " pairs \u00b7 " + o.t.rounds + " rounds";
        els.grid.appendChild(g);
      }
      (function (s, o) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "st" + (isDone(levelIndex, s) ? " done" : "") + (s === stageIndex ? " current" : "");
        b.textContent = o.r + 1;
        var open = roundOpen(levelIndex, s);
        b.setAttribute("aria-label", "Stage " + (o.sec + 1) + ", round " + (o.r + 1) + ", " + o.t.name + (isDone(levelIndex, s) ? ", done" : open ? "" : ", locked"));
        if (!open) { b.disabled = true; b.classList.add("locked"); b.title = "Finish the round before this one first"; }
        if (s === stageIndex) b.setAttribute("aria-current", "true");
        b.addEventListener("click", function () { if (!roundOpen(levelIndex, s)) return; stageIndex = s; els.stages.open = false; newGame(); });
        els.grid.appendChild(b);
      })(s, o);
    }
    var cur = secOf(levelIndex, stageIndex);
    els.sMain.textContent = "Stage " + (cur.sec + 1) + " \u00b7 Round " + (cur.r + 1) + " of " + cur.t.rounds;
    els.sTopic.textContent = cur.t.name;
    els.sDone.textContent = doneList(levelIndex).length + " done";
    els.blurb.textContent = cur.t.blurb;
  }
  function renderRecap() {
    els.recap.textContent = "";
    pairsNow().forEach(function (p, i) {
      var li = document.createElement("li");
      li.className = "rc" + (i % 8);
      var ar = document.createElement("span");
      ar.className = "ra"; ar.lang = "ar"; ar.dir = "rtl"; ar.textContent = p.ar;
      var sp = document.createElement("span"); sp.textContent = " - " + p.en;
      li.appendChild(ar); li.appendChild(sp);
      els.recap.appendChild(li);
    });
  }
  function renderMode() {
    var daily = mode === "daily";
    els.stageWrap.hidden = daily;
    els.stageWrap.style.display = daily ? "none" : "flex";
    els.modebar.hidden = !daily;
    if (daily) els.modebarT.textContent = "Daily challenge · " + new Date().toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  }
  function renderAll() {
    refreshCoins(false); renderLevels(); renderStages(); updateStats(); renderStreak(); renderDaily(); applyBack(); renderCerts();
  }

  /* ---------- game ---------- */
  function newGame() {
    gameId++;
    stopTimer();
    started = false; seconds = 0; moves = 0; found = 0; faceUp = []; locked = false; usedBoost = false;
    if (mode === "daily") dayKey = L.dayKey();
    var pairs = pairsNow();
    total = pairs.length;
    cards = [];
    pairs.forEach(function (p, i) {
      cards.push({ pid: i, side: "ar", p: p, up: false, done: false });
      cards.push({ pid: i, side: "en", p: p, up: false, done: false });
    });
    shuffle(cards);
    els.win.hidden = true;
    els.board.className = "board cols-" + (total === 6 ? 3 : 4);
    els.board.textContent = "";
    cards.forEach(function (c, i) { els.board.appendChild(makeCard(c, i)); });
    if (mode === "stage") save(P + "pos", { l: levelIndex, s: stageIndex });
    renderMode(); renderLevels(); renderStages(); renderRecap(); updateStats(); renderNote(null); refreshCoins(false);
  }

  function flip(i) {
    var c = cards[i];
    if (locked || c.up || c.done) return;
    if (!started) startTimer();
    c.up = true; setFace(i, true); faceUp.push(i);
    if (faceUp.length < 2) return;
    moves++;
    var a = faceUp[0], b = faceUp[1];
    if (cards[a].pid === cards[b].pid) {
      [a, b].forEach(function (k) {
        cards[k].done = true;
        cardEl(k).classList.add("is-matched");
        cardEl(k).setAttribute("aria-disabled", "true");
      });
      found++; faceUp = [];
      updateStats(); renderNote(cards[a].p);
      if (found === total) win();
    } else {
      locked = true; updateBoosts();
      cardEl(a).classList.add("is-miss"); cardEl(b).classList.add("is-miss");
      updateStats();
      var gid = gameId;
      setTimeout(function () {
        if (gid !== gameId) return;
        [a, b].forEach(function (k) { cards[k].up = false; setFace(k, false); cardEl(k).classList.remove("is-miss"); });
        faceUp = []; locked = false; updateBoosts();
      }, 900);
    }
  }

  function winStage() {
    var prev = store(bestKey(), null), cur = { moves: moves, secs: seconds };
    var better = !prev || L.isBetter(prev, cur);
    if (better) save(bestKey(), cur);
    var wasLevelDone = doneList(levelIndex).length >= stagesOf(levelIndex);
    var csec = secOf(levelIndex, stageIndex).sec, wasSecDone = secDone(levelIndex, csec);
    markDone(levelIndex, stageIndex);
    var certNew = !wasSecDone && secDone(levelIndex, csec) ? { l: levelIndex, s: csec } : null;
    if (certNew && !store(certKey(certNew.l, certNew.s), null)) save(certKey(certNew.l, certNew.s), L.dayKey());
    var ek = P + "earn:" + levelIndex + ":" + stageIndex, rw = reward(levelIndex, moves, total);
    var gain = Math.max(0, rw - store(ek, 0));
    if (gain) { save(ek, rw); earn(gain); } else { updateBoosts(); }
    var streak = touchStreak();
    var levelDone = doneList(levelIndex).length >= stagesOf(levelIndex);
    renderLevels(); renderStages(); updateStats();
    var topic = topicOf(stageIndex), first = pairsNow()[0];
    return {
      kind: levelDone && !wasLevelDone ? "level" : "stage",
      levelName: LEVELS[levelIndex].name, stages: stagesOf(levelIndex), stage: stageIndex + 1,
      moves: moves, secs: seconds, streak: streak, gain: gain, better: better, word: first,
      tier: tier(levelIndex, stageIndex), topic: topic.name,
      lastStage: stageIndex === stagesOf(levelIndex) - 1, cert: certNew
    };
  }
  function winDaily() {
    var rec = dailyRec(), prev = rec[dayKey], cur = { moves: moves, secs: seconds };
    var first = !prev, better = first || L.isBetter(prev, cur);
    if (better) {
      var nr = {}; Object.keys(rec).forEach(function (k) { nr[k] = rec[k]; });
      nr[dayKey] = cur; save(P + "daily", L.pruneDaily(nr));
    }
    var gain = 0;
    if (first) { gain = DAILY_BONUS; earn(gain); } else updateBoosts();
    var streak = touchStreak();
    renderDaily(); updateStats();
    return {
      kind: "daily", levelName: "", moves: moves, secs: seconds, streak: streak, gain: gain, better: better,
      word: pairsNow()[0], tier: "", topic: new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" })
    };
  }
  function tagEl(text) {
    var t = document.createElement("span"); t.className = "tag"; t.textContent = text; return t;
  }
  function win() {
    stopTimer();
    var r = mode === "daily" ? winDaily() : winStage();
    lastResult = r;
    els.winText.textContent = r.kind === "daily"
      ? "Daily challenge complete in " + r.moves + " moves and " + fmt(r.secs) + "."
      : "Round " + (secOf(levelIndex, stageIndex).r + 1) + " complete in " + r.moves + " moves and " + fmt(r.secs) + ".";
    els.winText.appendChild(tagEl(r.gain ? "+" + r.gain + " coins" : "No new coins"));
    if (r.better) els.winText.appendChild(tagEl("New best"));
    if (r.streak > 1) els.winText.appendChild(tagEl(r.streak + "-day streak"));
    if (r.kind === "level") els.winText.appendChild(document.createTextNode(" You finished " + r.levelName + "!"));
    else if (r.lastStage && levelIndex >= LEVELS.length - 1 && mode === "stage") els.winText.appendChild(document.createTextNode(" You finished every level."));
    els.certBtn.hidden = !r.cert;
    if (r.cert) {
      els.winText.appendChild(document.createTextNode(" You finished Stage " + (r.cert.s + 1) + " of " + LEVELS[r.cert.l].name + "! Your certificate is ready."));
      els.certBtn.onclick = function () { openCert(r.cert.l, r.cert.s); };
    }
    renderCerts();
    els.next.textContent = mode === "daily" ? "Back to stages" : (r.lastStage && levelIndex < LEVELS.length - 1 ? "Next level" : "Next round");
    els.win.hidden = false;
    var calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    els.win.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
  }

  els.peek.addEventListener("click", function () {
    if (locked || found >= total || coins() < PEEK_COST) return;
    spend(PEEK_COST); usedBoost = true;
    locked = true; updateBoosts();
    var gid = gameId;
    cards.forEach(function (c, i) { if (!c.done && !c.up) cardEl(i).classList.add("is-flipped"); });
    setTimeout(function () {
      if (gid !== gameId) return;
      cards.forEach(function (c, i) { if (!c.done && !c.up) cardEl(i).classList.remove("is-flipped"); });
      locked = false; updateBoosts();
    }, 2000);
  });
  els.hint.addEventListener("click", function () {
    if (locked || found >= total || coins() < HINT_COST) return;
    var pid = faceUp.length === 1 ? cards[faceUp[0]].pid : -1;
    if (pid < 0) { for (var i = 0; i < cards.length; i++) { if (!cards[i].done) { pid = cards[i].pid; break; } } }
    spend(HINT_COST); usedBoost = true;
    cards.forEach(function (c, i) {
      if (c.pid !== pid) return;
      c.done = true; c.up = true;
      cardEl(i).classList.add("is-flipped", "is-matched");
      cardEl(i).setAttribute("aria-disabled", "true");
      cardEl(i).setAttribute("aria-label", "Card " + (i + 1) + ": " + cardText(c));
    });
    faceUp = []; found++;
    updateStats(); renderNote(cards.filter(function (c) { return c.pid === pid; })[0].p);
    if (found === total) win(); else updateBoosts();
  });
  els.restart.addEventListener("click", newGame);
  els.again.addEventListener("click", newGame);
  function advance() {
    if (mode === "daily") { mode = "stage"; newGame(); return; }
    if (stageIndex === stagesOf(levelIndex) - 1) {
      if (levelIndex < LEVELS.length - 1 && levelOpen(levelIndex + 1)) { levelIndex++; stageIndex = 0; }
    } else if (roundOpen(levelIndex, stageIndex + 1)) { stageIndex++; }
    newGame();
  }
  els.next.addEventListener("click", advance);
  els.dailyPlay.addEventListener("click", function () {
    mode = "daily"; newGame();
    els.board.scrollIntoView({ block: "start", behavior: "smooth" });
  });
  els.modebarBack.addEventListener("click", function () { mode = "stage"; newGame(); });

  /* ---------- coin shop ---------- */
  var BACKS = [
    { id: "emerald", name: "Emerald", cost: 0 },
    { id: "royal", name: "Royal blue", cost: 100, bg: "#12306B", fg: "#F0D58A" },
    { id: "ruby", name: "Ruby", cost: 100, bg: "#6B1426", fg: "#F2D27A" },
    { id: "midnight", name: "Midnight", cost: 150, bg: "#15151C", fg: "#E0B65C" }
  ];
  var SKIP_COST = 60, shopBody = null, shopSum = null, shopMsg = null;
  function owns(id) { return id === "emerald" || store(P + "own:" + id, false) === true; }
  function applyBack() {
    var t = store(P + "theme", "emerald");
    if (!owns(t)) t = "emerald";
    document.documentElement.setAttribute("data-cardback", t);
  }
  function shopSay(t) { if (shopMsg) shopMsg.textContent = t || ""; }
  function shopRow(title, desc, label, enabled, fn, current) {
    var r = document.createElement("div"); r.className = "shop-row";
    var tx = document.createElement("div"); tx.className = "shop-tx";
    var b1 = document.createElement("b"); b1.textContent = title;
    var s1 = document.createElement("span"); s1.textContent = desc;
    tx.appendChild(b1); tx.appendChild(s1);
    var bt = document.createElement("button"); bt.type = "button"; bt.className = "shop-btn";
    bt.textContent = label; bt.disabled = !enabled;
    if (current) bt.setAttribute("aria-pressed", "true");
    bt.addEventListener("click", fn);
    r.appendChild(tx); r.appendChild(bt);
    return r;
  }
  function refreshShop() {
    if (!shopBody) return;
    applyBack();
    shopSum.textContent = "Coin shop · " + coins() + " coins";
    shopBody.textContent = "";
    var cur = store(P + "theme", "emerald");
    BACKS.forEach(function (bk) {
      var have = owns(bk.id), on = have && cur === bk.id;
      shopBody.appendChild(shopRow(
        "Card back: " + bk.name,
        have ? "Owned. Yours to keep." : "Changes the back of every card. Yours forever.",
        on ? "In use" : have ? "Use" : bk.cost + " coins",
        !on && (have || coins() >= bk.cost),
        function () {
          if (!have) {
            if (coins() < bk.cost) return;
            spend(bk.cost); save(P + "own:" + bk.id, true);
            shopSay("You bought the " + bk.name + " card back.");
          }
          save(P + "theme", bk.id); applyBack(); refreshShop();
        }, on));
    });
    var doneNow = mode === "stage" && isDone(levelIndex, stageIndex);
    shopBody.appendChild(shopRow(
      "Skip this round",
      mode === "daily" ? "Not available in the daily challenge." : doneNow ? "This stage is already complete." : "Stuck? Mark it done and go to the next stage. No coins are earned for it.",
      SKIP_COST + " coins",
      mode === "stage" && !doneNow && coins() >= SKIP_COST,
      function () {
        if (mode !== "stage" || isDone(levelIndex, stageIndex) || coins() < SKIP_COST) return;
        if (!confirm("Skip round " + (secOf(levelIndex, stageIndex).r + 1) + " for " + SKIP_COST + " coins?")) return;
        spend(SKIP_COST); markDone(levelIndex, stageIndex);
        shopSay("Round skipped.");
        advance();
      }, false));
  }
  function buildShop() {
    var shop = document.createElement("details"); shop.className = "shop"; shop.id = "shop";
    shopSum = document.createElement("summary");
    var wrap = document.createElement("div"); wrap.className = "shop-body";
    shopBody = document.createElement("div"); shopBody.className = "shop-body"; shopBody.style.padding = "0";
    shopMsg = document.createElement("p"); shopMsg.className = "shop-msg"; shopMsg.setAttribute("role", "status");
    BACKS.forEach(function (bk) {
      if (bk.bg) {
        var st = document.createElement("style");
        st.textContent = 'html[data-cardback="' + bk.id + '"] .back{background:' + bk.bg + ";color:" + bk.fg + "}";
        document.head.appendChild(st);
      }
    });
    wrap.appendChild(shopBody); wrap.appendChild(shopMsg);
    shop.appendChild(shopSum); shop.appendChild(wrap);
    var anchor = document.querySelector(".boosts");
    anchor.parentNode.insertBefore(shop, anchor.nextSibling);
    applyBack(); refreshShop();
  }

  /* ---------- overlays, toast ---------- */
  function syncInert() {
    var open = [els.welcome, els.sheet, els.share, els.cert].some(function (e) { return e && !e.hidden; });
    els.app.inert = open;
  }
  var toastTimer = null;
  function toast(msg) {
    els.toastEl.textContent = msg; els.toastEl.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { els.toastEl.hidden = true; }, 3500);
  }
  function openWelcome() {
    els.welcome.hidden = false; syncInert();
    try { $("welcome-go").focus(); } catch (e) {}
  }
  function closeWelcome() { els.welcome.hidden = true; lsSet("mk:welcomed", "1"); syncInert(); }
  $("welcome-go").addEventListener("click", closeWelcome);
  $("welcome-signin").addEventListener("click", function () { closeWelcome(); openAccount(); });
  els.about.addEventListener("click", openWelcome);

  /* ---------- optional account (Firebase is only loaded when asked for) ---------- */
  var cloudP = null;
  function ensureCloud() {
    if (!cloudP) {
      cloudP = import("./cloud.js").then(function () { return window.mkCloud; });
      cloudP.catch(function () { cloudP = null; });
    }
    return cloudP;
  }
  function openAccount() {
    ensureCloud().then(function (c) { c.open(); }, function () { toast("Could not reach sign-in. Check your connection. You can keep playing."); });
  }
  els.acct.addEventListener("click", openAccount);

  /* ---------- leaderboard ---------- */
  var lbBusy = false;
  function lbMsg(text, withJoin) {
    els.lbBody.textContent = "";
    var p = document.createElement("p"); p.className = "muted"; p.textContent = text; els.lbBody.appendChild(p);
    if (withJoin) els.lbBody.appendChild(joinButton());
  }
  function joinButton() {
    var b = document.createElement("button"); b.type = "button"; b.className = "btn sm";
    b.textContent = "Join the leaderboard"; b.addEventListener("click", openAccount); return b;
  }
  function renderBoard(list, me) {
    if (!list.length) { lbMsg("No players yet. Be the first to join.", true); return; }
    els.lbBody.textContent = "";
    var ol = document.createElement("ol"); ol.className = "lb-list";
    list.forEach(function (e, i) {
      var li = document.createElement("li"); if (e.id === me) li.className = "me";
      var rk = document.createElement("span"); rk.className = "rk"; rk.textContent = i + 1;
      var nm = document.createElement("span"); nm.className = "nm"; nm.textContent = e.name;
      var sc = document.createElement("span"); sc.className = "sc"; sc.textContent = e.score + " done";
      var sk = document.createElement("span"); sk.className = "sk"; sk.textContent = e.streak > 0 ? "🔥 " + e.streak : "";
      li.appendChild(rk); li.appendChild(nm); li.appendChild(sc); li.appendChild(sk); ol.appendChild(li);
    });
    els.lbBody.appendChild(ol);
    var note = document.createElement("p"); note.className = "muted";
    note.textContent = "Ranked by stages and daily challenges finished. Joining is optional and needs a Google sign-in.";
    els.lbBody.appendChild(note); els.lbBody.appendChild(joinButton());
  }
  function loadBoard() {
    if (lbBusy) return; lbBusy = true;
    lbMsg("Loading...");
    ensureCloud().then(function (c) { return c.board().then(function (list) { renderBoard(list, c.uid()); }); })
      .then(null, function () { lbMsg("The leaderboard is not available right now. You can still play and share your results."); })
      .then(function () { lbBusy = false; });
  }
  els.lb.addEventListener("toggle", function () { if (els.lb.open) loadBoard(); });

  /* ---------- share card ---------- */
  var shareUrl = "", shareBlobUrl = "";
  function fontsReady() {
    var f = document.fonts;
    if (!f || !f.load) return Promise.resolve();
    function one(spec, txt) { return f.load(spec, txt).catch(function () {}); }
    return Promise.race([
      Promise.all([one('700 100px Amiri', "ع"), one('700 40px "Reem Kufi"', "M"), one('500 40px "Hanken Grotesk"', "M")]),
      new Promise(function (r) { setTimeout(r, 1500); })
    ]);
  }
  function loadLogo() {
    return new Promise(function (res) {
      var img = new Image(); img.onload = function () { res(img); }; img.onerror = function () { res(null); }; img.src = "logo.svg";
    });
  }
  function rr(x, px, py, w, h, r) {
    x.beginPath(); x.moveTo(px + r, py); x.arcTo(px + w, py, px + w, py + h, r); x.arcTo(px + w, py + h, px, py + h, r);
    x.arcTo(px, py + h, px, py, r); x.arcTo(px, py, px + w, py, r); x.closePath();
  }
  function fit(x, text, font, maxW, startPx, minPx) {
    var px = startPx;
    for (; px > minPx; px -= 2) { x.font = font.replace("{px}", px); if (x.measureText(text).width <= maxW) break; }
    x.font = font.replace("{px}", px);
  }
  function drawCard(r, logo) {
    var W = 1080, c = document.createElement("canvas"); c.width = W; c.height = W;
    var x = c.getContext("2d");
    x.fillStyle = "#0B2A5B"; x.fillRect(0, 0, W, W);
    x.save(); x.translate(W / 2, W / 2 + 30); x.strokeStyle = "rgba(212,169,55,0.10)"; x.lineWidth = 6;
    for (var k = 0; k < 2; k++) { x.save(); x.rotate(k * Math.PI / 4); x.strokeRect(-420, -420, 840, 840); x.restore(); }
    x.restore();
    rr(x, 36, 36, W - 72, W - 72, 34); x.strokeStyle = "#D4A937"; x.lineWidth = 5; x.stroke();
    if (logo) { rr(x, W / 2 - 65, 66, 130, 130, 28); x.save(); x.clip(); x.drawImage(logo, W / 2 - 65, 66, 130, 130); x.restore(); }
    x.textAlign = "center"; x.textBaseline = "alphabetic"; x.direction = "ltr";
    x.fillStyle = "#D4A937"; x.font = '700 38px "Reem Kufi","Hanken Grotesk",sans-serif';
    x.fillText("MAKNAZ LEARNING GAMES", W / 2, 252);
    x.fillStyle = "#FFFFFF"; fit(x, L.headline(r), '700 {px}px "Reem Kufi","Hanken Grotesk",sans-serif', 900, 92, 52);
    x.fillText(L.headline(r), W / 2, 362);
    var sub = r.kind === "level" ? "All " + r.stages + " stages complete" : r.kind === "daily" ? r.topic : r.tier + " · " + r.topic;
    x.fillStyle = "#F2D27A"; fit(x, sub, '700 {px}px "Hanken Grotesk",sans-serif', 880, 40, 26);
    x.fillText(sub, W / 2, 428);
    x.fillStyle = "rgba(255,255,255,0.08)"; rr(x, 90, 475, W - 180, 225, 28); x.fill();
    if (r.word) {
      x.fillStyle = "#FFFFFF"; x.direction = "rtl";
      fit(x, r.word.ar, '700 {px}px Amiri,"Noto Naskh Arabic",serif', 780, 120, 50);
      x.fillText(r.word.ar, W / 2, 607); x.direction = "ltr";
      x.fillStyle = "#C9D8F2"; x.font = '500 34px "Hanken Grotesk",sans-serif';
      var line = r.word.tr + " · " + r.word.en; fit(x, line, '500 {px}px "Hanken Grotesk",sans-serif', 780, 34, 22);
      x.fillText(line, W / 2, 664);
    }
    var cols = [[W / 2 - 300, "MOVES", String(r.moves)], [W / 2, "TIME", fmt(r.secs)], [W / 2 + 300, "STREAK", (r.streak || 1) + (r.streak === 1 ? " day" : " days")]];
    cols.forEach(function (cl) {
      x.fillStyle = "#FFFFFF"; x.font = '700 64px "Reem Kufi","Hanken Grotesk",sans-serif'; x.fillText(cl[2], cl[0], 800);
      x.fillStyle = "#D4A937"; x.font = '700 28px "Hanken Grotesk",sans-serif'; x.fillText(cl[1], cl[0], 846);
    });
    x.fillStyle = "#C9D8F2"; x.font = '500 34px "Hanken Grotesk",sans-serif'; x.fillText("Can you beat me? Play free at", W / 2, 932);
    x.fillStyle = "#D4A937"; fit(x, location.host, '700 {px}px "Hanken Grotesk",sans-serif', 880, 46, 26); x.fillText(location.host, W / 2, 990);
    return c;
  }
  function closeShare() {
    els.share.hidden = true; syncInert();
    if (shareBlobUrl) { try { URL.revokeObjectURL(shareBlobUrl); } catch (e) {} shareBlobUrl = ""; }
    $("share-img").hidden = true;
  }
  function openShare(r) {
    if (!r) return;
    var img = $("share-img"), msg = $("share-msg"), nat = $("share-native"), wa = $("share-wa"), sv = $("share-save");
    img.hidden = true; nat.hidden = true; wa.hidden = true; sv.hidden = true;
    msg.textContent = "Making your card..."; els.share.hidden = false; syncInert();
    try { $("share-close").focus(); } catch (e) {}
    shareUrl = location.origin + "/?ref=share";
    var text = L.shareText(r, shareUrl, SITE);
    Promise.all([fontsReady(), loadLogo()]).then(function (v) {
      function done(blob) {
        if (!blob) { msg.textContent = "Could not make the image. You can still send the text."; showButtons(null); return; }
        shareBlobUrl = URL.createObjectURL(blob);
        img.src = shareBlobUrl; img.hidden = false;
        msg.textContent = "Your result card is ready.";
        showButtons(blob);
      }
      function make(logo, retry) {
        try {
          drawCard(r, logo).toBlob(function (blob) { if (!blob && retry) make(null, false); else done(blob); }, "image/png");
        } catch (e) { if (retry) make(null, false); else done(null); }
      }
      make(v[1], true);
    }).then(null, function () { msg.textContent = "Could not make the image. You can still send the text."; showButtons(null); });
    function showButtons(blob) {
      wa.href = "https://wa.me/?text=" + encodeURIComponent(text); wa.hidden = false;
      if (blob) {
        sv.hidden = false;
        sv.onclick = function () {
          var a = document.createElement("a"); a.href = shareBlobUrl; a.download = "maknaz-result.png";
          document.body.appendChild(a); a.click(); a.remove();
        };
      }
      if (navigator.share) {
        nat.hidden = false;
        nat.onclick = function () {
          var file = null;
          try { if (blob) file = new File([blob], "maknaz-result.png", { type: "image/png" }); } catch (e) {}
          var data = { text: text };
          if (file && navigator.canShare && navigator.canShare({ files: [file] })) data.files = [file];
          navigator.share(data).catch(function () {});
        };
      }
    }
  }
  els.shareBtn.addEventListener("click", function () { openShare(lastResult); });
  $("share-close").addEventListener("click", closeShare);
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    if (!els.cert.hidden) closeCert();
    else if (!els.share.hidden) closeShare();
    else if (!els.sheet.hidden && window.mkCloud) window.mkCloud.close();
    else if (!els.welcome.hidden) closeWelcome();
  });

  /* ---------- certificates ---------- */
  var certBlobUrl = "", certCur = null;
  function certList() {
    var out = [];
    LEVELS.forEach(function (Lv, l) { Lv.topics.forEach(function (t, si) { if (secDone(l, si)) out.push({ l: l, s: si }); }); });
    return out;
  }
  function certDate(l, si) {
    var k = store(certKey(l, si), null), m = k && /^(\d{4})-(\d{2})-(\d{2})$/.exec(k);
    var d = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date();
    return d.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
  }
  function certLabel(l, si) { return LEVELS[l].name + " \u00b7 Stage " + (si + 1) + " \u00b7 " + LEVELS[l].topics[si].name; }
  function renderCerts() {
    var body = $("certs-body"), list = certList();
    $("certs-sum").textContent = "My certificates" + (list.length ? " (" + list.length + ")" : "");
    body.textContent = "";
    if (!list.length) {
      var p = document.createElement("p"); p.className = "muted";
      p.textContent = "Finish all 50 rounds of a stage to earn its certificate. Each level has three stages.";
      body.appendChild(p); return;
    }
    list.forEach(function (c) {
      var row = document.createElement("div"); row.className = "cert-row";
      var sp = document.createElement("span"); sp.textContent = LEVELS[c.l].name + " \u00b7 Stage " + (c.s + 1);
      var sm = document.createElement("small"); sm.textContent = LEVELS[c.l].topics[c.s].name; sp.appendChild(sm);
      var b = document.createElement("button"); b.type = "button"; b.className = "btn sm"; b.textContent = "View";
      b.addEventListener("click", function () { openCert(c.l, c.s); });
      row.appendChild(sp); row.appendChild(b); body.appendChild(row);
    });
  }
  function drawCert(name, l, si, logo) {
    var W = 1600, H = 1130, c = document.createElement("canvas"); c.width = W; c.height = H;
    var x = c.getContext("2d"), t = LEVELS[l].topics[si];
    x.fillStyle = "#0B2A5B"; x.fillRect(0, 0, W, H);
    x.save(); x.translate(W / 2, H / 2); x.strokeStyle = "rgba(212,169,55,0.07)"; x.lineWidth = 8;
    for (var k = 0; k < 2; k++) { x.save(); x.rotate(k * Math.PI / 4); x.strokeRect(-380, -380, 760, 760); x.restore(); }
    x.restore();
    rr(x, 40, 40, W - 80, H - 80, 24); x.strokeStyle = "#D4A937"; x.lineWidth = 6; x.stroke();
    rr(x, 62, 62, W - 124, H - 124, 16); x.lineWidth = 2; x.stroke();
    x.textAlign = "center"; x.textBaseline = "alphabetic"; x.direction = "ltr";
    var top = 120;
    if (logo) { rr(x, W / 2 - 50, 96, 100, 100, 22); x.save(); x.clip(); x.drawImage(logo, W / 2 - 50, 96, 100, 100); x.restore(); top = 236; }
    x.fillStyle = "#D4A937"; x.font = '700 30px "Reem Kufi","Hanken Grotesk",sans-serif';
    x.fillText("MAKNAZ LEARNING GAMES", W / 2, top);
    x.fillStyle = "#FFFFFF"; x.font = '700 88px "Reem Kufi","Hanken Grotesk",serif';
    x.fillText("Certificate of Completion", W / 2, top + 105);
    x.fillStyle = "#C9D8F2"; x.font = '500 34px "Hanken Grotesk",sans-serif';
    x.fillText("This certificate is proudly presented to", W / 2, top + 190);
    x.fillStyle = "#F2D27A"; x.direction = /[\u0600-\u06FF]/.test(name) ? "rtl" : "ltr";
    fit(x, name, '700 {px}px "Reem Kufi","Amiri","Hanken Grotesk",serif', 1200, 104, 48);
    x.fillText(name, W / 2, top + 305); x.direction = "ltr";
    x.strokeStyle = "#D4A937"; x.lineWidth = 2; x.beginPath(); x.moveTo(W / 2 - 360, top + 335); x.lineTo(W / 2 + 360, top + 335); x.stroke();
    x.fillStyle = "#C9D8F2"; x.font = '500 34px "Hanken Grotesk",sans-serif';
    x.fillText("for finishing every round of", W / 2, top + 395);
    x.fillStyle = "#FFFFFF"; x.font = '700 64px "Reem Kufi","Hanken Grotesk",sans-serif';
    x.fillText(LEVELS[l].name + " \u00b7 Stage " + (si + 1), W / 2, top + 475);
    x.fillStyle = "#F2D27A"; fit(x, t.name, '700 {px}px "Hanken Grotesk",sans-serif', 1100, 44, 26);
    x.fillText(t.name, W / 2, top + 535);
    x.fillStyle = "#C9D8F2"; x.font = '500 30px "Hanken Grotesk",sans-serif';
    x.fillText(t.rounds + " rounds \u00b7 " + (t.rounds * t.per) + " Arabic words and meanings", W / 2, top + 585);
    x.fillStyle = "#C9D8F2"; x.font = '500 30px "Hanken Grotesk",sans-serif';
    x.fillText("Awarded on " + certDate(l, si), W / 2, H - 130);
    x.fillStyle = "#D4A937"; x.font = '700 26px "Hanken Grotesk",sans-serif';
    x.fillText(location.host, W / 2, H - 90);
    return c;
  }
  function closeCert() {
    els.cert.hidden = true; syncInert();
    if (certBlobUrl) { try { URL.revokeObjectURL(certBlobUrl); } catch (e) {} certBlobUrl = ""; }
    $("cert-img").hidden = true;
  }
  function openCert(l, si) {
    certCur = { l: l, s: si };
    var nameEl = $("cert-name"), msg = $("cert-msg");
    var prof = window.mk && window.mk.getProfile ? window.mk.getProfile() : null;
    nameEl.value = lsGet("mk:certname") || (prof && prof.name) || "";
    $("cert-for").textContent = certLabel(l, si);
    $("cert-img").hidden = true; ["cert-native", "cert-wa", "cert-save"].forEach(function (i) { $(i).hidden = true; });
    msg.textContent = nameEl.value ? "" : "Type your name, then make your certificate.";
    els.cert.hidden = false; syncInert();
    try { nameEl.focus(); } catch (e) {}
    if (nameEl.value.trim().length >= 2) makeCert();
  }
  function makeCert() {
    var nameEl = $("cert-name"), msg = $("cert-msg"), name = nameEl.value.replace(/\s+/g, " ").trim();
    if (name.length < 2 || name.length > 40) { msg.textContent = "Please enter a name of 2 to 40 characters."; return; }
    lsSet("mk:certname", name);
    var l = certCur.l, si = certCur.s;
    msg.textContent = "Making your certificate...";
    ["cert-native", "cert-wa", "cert-save"].forEach(function (i) { $(i).hidden = true; });
    Promise.all([fontsReady(), loadLogo()]).then(function (v) {
      function done(blob) {
        if (!blob) { msg.textContent = "Could not make the image. Please try again."; return; }
        if (certBlobUrl) { try { URL.revokeObjectURL(certBlobUrl); } catch (e) {} }
        certBlobUrl = URL.createObjectURL(blob);
        var img = $("cert-img"); img.src = certBlobUrl; img.hidden = false;
        msg.textContent = "Your certificate is ready.";
        var text = "I finished " + LEVELS[l].name + " Stage " + (si + 1) + " (" + LEVELS[l].topics[si].name + ") on " + SITE + "! Can you? " + location.origin + "/?ref=cert";
        var wa = $("cert-wa"); wa.href = "https://wa.me/?text=" + encodeURIComponent(text); wa.hidden = false;
        var sv = $("cert-save"); sv.hidden = false;
        sv.onclick = function () {
          var a = document.createElement("a"); a.href = certBlobUrl; a.download = "maknaz-certificate-L" + (l + 1) + "-S" + (si + 1) + ".png";
          document.body.appendChild(a); a.click(); a.remove();
        };
        if (navigator.share) {
          var nat = $("cert-native"); nat.hidden = false;
          nat.onclick = function () {
            var file = null; try { file = new File([blob], "maknaz-certificate.png", { type: "image/png" }); } catch (e) {}
            var data = { text: text };
            if (file && navigator.canShare && navigator.canShare({ files: [file] })) data.files = [file];
            navigator.share(data).catch(function () {});
          };
        }
      }
      function make(logo, retry) {
        try { drawCert(name, l, si, logo).toBlob(function (blob) { if (!blob && retry) make(null, false); else done(blob); }, "image/png"); }
        catch (e) { if (retry) make(null, false); else done(null); }
      }
      make(v[1], true);
    }).then(null, function () { msg.textContent = "Could not make the image. Please try again."; });
  }
  $("cert-make").addEventListener("click", makeCert);
  $("cert-name").addEventListener("keydown", function (e) { if (e.key === "Enter") makeCert(); });
  $("cert-close").addEventListener("click", closeCert);

  /* ---------- install, offline ---------- */
  var deferredInstall = null;
  window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); deferredInstall = e; $("install").hidden = false; });
  $("install").addEventListener("click", function () {
    if (!deferredInstall) return;
    deferredInstall.prompt();
    deferredInstall.userChoice.then(function () {}, function () {}).then(function () { deferredInstall = null; $("install").hidden = true; });
  });
  window.addEventListener("appinstalled", function () { $("install").hidden = true; });
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () {}); });
  }
  document.addEventListener("visibilitychange", function () { if (!document.hidden) { renderStreak(); renderDaily(); } });

  /* ---------- API used by cloud.js ---------- */
  function gather() {
    var out = {};
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k.indexOf(P) === 0) { try { out[k] = JSON.parse(localStorage.getItem(k)); } catch (e) {} }
      }
    } catch (e) {}
    Object.keys(mem).forEach(function (k) { if (k.indexOf(P) === 0 && mem[k] !== null && mem[k] !== undefined) out[k] = mem[k]; });
    Object.keys(out).forEach(function (k) { if (out[k] === null) delete out[k]; });
    return out;
  }
  function apply(data) {
    applying = true;
    Object.keys(data).forEach(function (k) { if (k.indexOf(P) === 0) save(k, data[k]); });
    applying = false;
    if (mode === "stage" && !roundOpen(levelIndex, stageIndex)) { var fo2 = firstOpen(); levelIndex = fo2.l; stageIndex = fo2.s; newGame(); return; }
    renderAll();
  }
  window.mk = {
    P: P, gather: gather, apply: apply, merge: L.merge, score: L.score, cleanName: L.cleanName,
    streakInfo: streakInfo, streakNow: function () { return L.streakNow(streakInfo()); },
    getProfile: function () { return store(P + "profile", { name: "", show: false }); },
    setProfile: function (p) { save(P + "profile", p); },
    setAccountLabel: function (t) { els.acct.textContent = t || "Sign in"; },
    syncInert: syncInert, toast: toast
  };

  /* ---------- start ---------- */
  (function () {
    var pos = store(P + "pos", null);
    if (pos && pos.l >= 0 && pos.l < LEVELS.length && pos.s >= 0 && pos.s < stagesOf(pos.l) && roundOpen(pos.l, pos.s)) { levelIndex = pos.l; stageIndex = pos.s; }
    else { var fo = firstOpen(); levelIndex = fo.l; stageIndex = fo.s; }
    buildShop();
    newGame();
    renderStreak(); renderDaily(); renderCerts();
    if (lsGet("mk:authed") === "1") {
      ensureCloud().then(function (c) { c.start(); }, function () {});
    }
    if (lsGet("mk:welcomed") !== "1") openWelcome();
  })();
})();
