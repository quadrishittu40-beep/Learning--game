/* Maknaz Learning Games: pure logic with no DOM, shared by the app and the tests. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MkLogic = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var P = "mkg:";

  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function dstr(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function addDays(d, n) { var x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; }
  function dayKey(d) { return dstr(d || new Date()); }
  function prevKey(d) { return dstr(addDays(d || new Date(), -1)); }
  function fmtTime(s) { return Math.floor(s / 60) + ":" + pad(s % 60); }

  /* Streak: consecutive local days with at least one finished stage or daily challenge. */
  function streakNow(s, now) {
    if (!s || !s.last) return 0;
    return (s.last === dayKey(now) || s.last === prevKey(now)) ? (s.count || 0) : 0;
  }
  function streakTouch(s, now) {
    s = s || { count: 0, best: 0, last: "" };
    var t = dayKey(now);
    if (s.last === t) return { count: s.count, best: Math.max(s.best || 0, s.count), last: t };
    var n = s.last === prevKey(now) ? (s.count || 0) + 1 : 1;
    return { count: n, best: Math.max(s.best || 0, n), last: t };
  }

  /* Daily challenge: the same 8 pairs for everyone on a given date key, from a seeded shuffle. */
  function hash(str) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  }
  function rng(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function dailyPairs(pool, key, n) {
    var arr = pool.slice(), r = rng(hash("maknaz-daily-" + key)), i, j, t;
    for (i = arr.length - 1; i > 0; i--) { j = Math.floor(r() * (i + 1)); t = arr[i]; arr[i] = arr[j]; arr[j] = t; }
    var out = [], seenAr = {}, seenEn = {};
    for (i = 0; i < arr.length && out.length < n; i++) {
      var ke = String(arr[i].en).toLowerCase();
      if (seenAr[arr[i].ar] || seenEn[ke]) continue;
      seenAr[arr[i].ar] = 1; seenEn[ke] = 1; out.push(arr[i]);
    }
    return out;
  }

  /* Merging progress from two devices. Nothing a player earned is ever lost. */
  function isBetter(prev, cur) { return cur.moves < prev.moves || (cur.moves === prev.moves && cur.secs < prev.secs); }
  function pruneDaily(d) {
    var keys = Object.keys(d).sort();
    var out = {};
    keys.slice(-60).forEach(function (k) { out[k] = d[k]; });
    return out;
  }
  function mergeStreak(x, y) {
    var w = x.last > y.last ? x : (y.last > x.last ? y : ((x.count || 0) >= (y.count || 0) ? x : y));
    return { count: w.count || 0, best: Math.max(x.best || 0, y.best || 0, w.count || 0), last: w.last || "" };
  }
  function mergeDaily(x, y) {
    var out = {};
    Object.keys(x).forEach(function (k) { out[k] = x[k]; });
    Object.keys(y).forEach(function (k) { if (!out[k] || isBetter(out[k], y[k])) out[k] = y[k]; });
    return pruneDaily(out);
  }
  function merge(a, b) {
    a = a || {}; b = b || {};
    var out = {}, keys = {};
    Object.keys(a).concat(Object.keys(b)).forEach(function (k) { keys[k] = 1; });
    Object.keys(keys).forEach(function (k) {
      var x = a[k], y = b[k];
      if (x === undefined || x === null) { out[k] = y; return; }
      if (y === undefined || y === null) { out[k] = x; return; }
      var n = k.indexOf(P) === 0 ? k.slice(P.length) : k;
      try {
        if (n === "earned" || n === "spent" || n.indexOf("earn:") === 0) out[k] = Math.max(x, y);
        else if (n.indexOf("done:") === 0) {
          var u = {}; x.concat(y).forEach(function (v) { u[v] = 1; });
          out[k] = Object.keys(u).map(Number).sort(function (p, q) { return p - q; });
        } else if (n.indexOf("best:") === 0) out[k] = isBetter(x, y) ? y : x;
        else if (n === "streak") out[k] = mergeStreak(x, y);
        else if (n === "daily") out[k] = mergeDaily(x, y);
        else if (n.indexOf("own:") === 0) out[k] = (x === true || y === true);
        else out[k] = x;
      } catch (e) { out[k] = x; }
    });
    return out;
  }

  /* Leaderboard score: stages finished plus daily challenges finished. */
  function score(data) {
    var n = 0;
    Object.keys(data || {}).forEach(function (k) {
      if (k.indexOf(P + "done:") === 0 && Array.isArray(data[k])) n += data[k].length;
    });
    var d = data && data[P + "daily"];
    if (d && typeof d === "object") n += Object.keys(d).length;
    return n;
  }

  /* Public display names: 2 to 20 characters, letters (Latin or Arabic), digits, spaces and . _ - ' */
  function cleanName(s) {
    s = String(s == null ? "" : s).replace(/\s+/g, " ").trim();
    if (s.length < 2 || s.length > 20) return null;
    if (!/^[A-Za-z0-9؀-ۿ][A-Za-z0-9؀-ۿ ._\-']*$/.test(s)) return null;
    if (/(https?|www|\.com|\.net|\.org)/i.test(s)) return null;
    return s;
  }

  /* Share card and message wording. */
  function headline(r) {
    if (r.kind === "level") return "I finished " + r.levelName + "!";
    if (r.kind === "daily") return "Daily Challenge complete!";
    return "Stage " + r.stage + " complete!";
  }
  function shareText(r, url, site) {
    var s;
    if (r.kind === "level") s = "I finished " + r.levelName + " on " + site + "!";
    else if (r.kind === "daily") s = "I completed today's Daily Challenge on " + site + "!";
    else s = "I completed Stage " + r.stage + " of " + r.levelName + " on " + site + "!";
    s += " " + r.moves + " moves, " + fmtTime(r.secs) + ".";
    if (r.streak > 1) s += " " + r.streak + "-day streak.";
    return s + " Can you beat me? " + url;
  }

  return {
    P: P, dayKey: dayKey, prevKey: prevKey, fmtTime: fmtTime,
    streakNow: streakNow, streakTouch: streakTouch,
    dailyPairs: dailyPairs, isBetter: isBetter, pruneDaily: pruneDaily,
    merge: merge, score: score, cleanName: cleanName,
    headline: headline, shareText: shareText
  };
});
