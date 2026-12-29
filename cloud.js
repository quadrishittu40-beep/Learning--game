/* Optional Google sign-in, cloud save and the public leaderboard.
   Loaded only when the player opens sign-in or the leaderboard, or when they were signed in before.
   The game works fully without it. */
(function () {
  "use strict";
  var FIREBASE = {
    apiKey: "AIzaSyDiq6xB2SkB3qIktxuDNg56kaAauBN0igk",
    authDomain: "maknazul-irfan-game-puzz-57a90.firebaseapp.com",
    projectId: "maknazul-irfan-game-puzz-57a90",
    storageBucket: "maknazul-irfan-game-puzz-57a90.firebasestorage.app",
    messagingSenderId: "99901772852",
    appId: "1:99901772852:web:18b64db53aa4aa37776661"
  };
  var SDK = "https://www.gstatic.com/firebasejs/10.12.2/";
  var FLAG = "mk:authed";
  var mk = window.mk;
  var sheet = document.getElementById("sheet");

  var fbP = null, user = null, uid = null, started = false, applying = false, pushTimer = null, status = "", say = "";

  function flag(v) { try { if (v) localStorage.setItem(FLAG, "1"); else localStorage.removeItem(FLAG); } catch (e) {} }
  function load() {
    if (!fbP) {
      fbP = (async function () {
        var Ap = await import(SDK + "firebase-app.js");
        var A = await import(SDK + "firebase-auth.js");
        var F = await import(SDK + "firebase-firestore.js");
        var app = Ap.initializeApp(FIREBASE);
        return { A: A, F: F, auth: A.getAuth(app), db: F.getFirestore(app) };
      })();
      fbP.catch(function () { fbP = null; });
    }
    return fbP;
  }

  /* ---------- sync ---------- */
  async function pushPublic(f, data) {
    var pr = mk.getProfile();
    if (!pr.show || !pr.name) return;
    var s = mk.streakInfo() || {};
    await f.F.setDoc(f.F.doc(f.db, "mkpub", uid), {
      name: pr.name, score: mk.score(data), streak: mk.streakNow() ? (s.count || 0) : 0, streakLast: s.last || "", updated: Date.now()
    });
  }
  async function pushNow() {
    if (!uid) return;
    try {
      var f = await load(), data = mk.gather();
      await f.F.setDoc(f.F.doc(f.db, "mkplayers", uid), { blob: JSON.stringify(data), updated: Date.now(), name: (user && user.displayName) || "", email: (user && user.email) || "" });
      await pushPublic(f, data);
      setStatus("Saved");
    } catch (e) { setStatus("Not saved"); }
  }
  function dirty() {
    if (!uid || applying) return;
    clearTimeout(pushTimer); pushTimer = setTimeout(pushNow, 2000);
  }
  function setStatus(t) { status = t; if (!sheet.hidden) render(); }

  async function onUser(u) {
    user = u;
    if (!u) { uid = null; flag(false); mk.setAccountLabel("Sign in"); if (!sheet.hidden) render(); return; }
    flag(true);
    mk.setAccountLabel((u.displayName || "Player").split(" ")[0]);
    status = "Syncing"; if (!sheet.hidden) render();
    try {
      var f = await load();
      var snap = await f.F.getDoc(f.F.doc(f.db, "mkplayers", u.uid)), remote = {};
      if (snap.exists()) { try { remote = JSON.parse(snap.data().blob) || {}; } catch (e) {} }
      applying = true; mk.apply(mk.merge(mk.gather(), remote)); applying = false;
      uid = u.uid;
      await pushNow();
    } catch (e) { uid = u.uid; setStatus("Offline"); }
    if (!sheet.hidden) render();
  }
  async function start() {
    if (started) return;
    started = true;
    var f = await load();
    f.A.onAuthStateChanged(f.auth, onUser);
    try { await f.A.getRedirectResult(f.auth); } catch (e) {}
  }

  async function signIn() {
    say = ""; var f = await load(); await start();
    var provider = new f.A.GoogleAuthProvider();
    try { await f.A.signInWithPopup(f.auth, provider); }
    catch (e) {
      var c = (e && e.code) || "";
      if (c === "auth/popup-blocked" || c === "auth/operation-not-supported-in-this-environment") {
        try { await f.A.signInWithRedirect(f.auth, provider); return; } catch (e2) { say = "Sign-in failed. You can keep playing as a guest."; }
      } else if (c === "auth/unauthorized-domain") say = "Sign-in is not switched on for this web address yet. You can keep playing as a guest.";
      else if (c === "auth/popup-closed-by-user" || c === "auth/cancelled-popup-request") say = "Sign-in was cancelled.";
      else say = "Sign-in failed. You can keep playing as a guest.";
      render();
    }
  }
  async function signOut() {
    var f = await load(); uid = null; flag(false);
    try { await f.A.signOut(f.auth); } catch (e) {}
    say = "You are signed out. Your progress is still saved on this device.";
    render();
  }

  async function deleteAccount() {
    if (!user) return;
    if (!window.confirm("Delete your account and all your cloud data (progress backup, name and leaderboard entry)? Progress saved on this device stays. This cannot be undone.")) return;
    say = "Deleting..."; render();
    try {
      var f = await load(), u = user;
      try { await f.F.deleteDoc(f.F.doc(f.db, "mkpub", u.uid)); } catch (e) {}
      await f.F.deleteDoc(f.F.doc(f.db, "mkplayers", u.uid));
      await f.A.deleteUser(u);
      uid = null; flag(false);
      say = "Your account and cloud data were deleted. Progress on this device is kept.";
    } catch (e) {
      say = e && e.code === "auth/requires-recent-login"
        ? "For safety, please sign out, sign in again, then tap Delete my account straight away."
        : "Could not delete right now. Check your connection and try again.";
    }
    render();
  }

  /* ---------- leaderboard ---------- */
  async function board() {
    var f = await load(), F = f.F;
    var snap = await F.getDocs(F.query(F.collection(f.db, "mkpub"), F.orderBy("score", "desc"), F.limit(25)));
    var out = [];
    snap.forEach(function (d) {
      var v = d.data(), sk = 0;
      if (v.streakLast && window.MkLogic) sk = window.MkLogic.streakNow({ count: Number(v.streak) || 0, last: String(v.streakLast) });
      out.push({ id: d.id, name: String(v.name || "Player").slice(0, 20), score: Number(v.score) || 0, streak: sk });
    });
    return out;
  }
  async function saveProfile(nameRaw, show) {
    var f = await load(), pr = mk.getProfile();
    if (show) {
      var name = mk.cleanName(nameRaw);
      if (!name) { say = "Pick a display name of 2 to 20 letters or numbers. No links or symbols."; render(); return; }
      mk.setProfile({ name: name, show: true });
      say = "Saving..."; render();
      await pushNow();
      say = status === "Saved" ? "You are on the leaderboard as " + name + "." : "Could not save. Check your connection and try again.";
    } else {
      mk.setProfile({ name: mk.cleanName(nameRaw) || pr.name || "", show: false });
      try { await f.F.deleteDoc(f.F.doc(f.db, "mkpub", uid)); say = "You are no longer on the leaderboard."; }
      catch (e) { say = "Could not update the leaderboard. Try again."; }
    }
    render();
  }

  /* ---------- sheet ---------- */
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function btn(label, cls, fn) { var b = el("button", cls, label); b.type = "button"; b.addEventListener("click", fn); return b; }
  function render() {
    sheet.textContent = "";
    var p = el("div", "panel");
    if (!user) {
      p.appendChild(el("h2", "", "Sign in (optional)"));
      p.appendChild(el("p", "muted", "You can play everything as a guest. Sign in with Google to keep your progress on every device and to join the public leaderboard. Your Google name and email are saved privately with your progress so the game's administrators can support you. They are never shown publicly."));
      var g = btn("", "gbtn", signIn);
      g.innerHTML = '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><use href="#g"></use></svg>';
      g.appendChild(document.createTextNode("Sign in with Google"));
      p.appendChild(g);
      p.appendChild(el("p", "msg", say));
      p.appendChild(btn("Keep playing as a guest", "btn", close));
    } else {
      var pr = mk.getProfile();
      p.appendChild(el("h2", "", "Your account"));
      p.appendChild(el("p", "muted", "Signed in as " + ((user.displayName || "Player").split(" ")[0]) + ". Progress: " + (status || "Syncing") + "."));
      p.appendChild(el("h2", "", "Leaderboard"));
      p.appendChild(el("p", "muted", "Pick a display name to appear on the public leaderboard. Your Google name and email are never shown."));
      var fld = el("label", "field"); fld.appendChild(el("span", "label", "Display name"));
      var inp = document.createElement("input"); inp.type = "text"; inp.maxLength = 20; inp.autocomplete = "off"; inp.value = pr.name || "";
      inp.placeholder = "For example: Amina"; fld.appendChild(inp); p.appendChild(fld);
      var chk = el("label", "check"); var cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = !!pr.show;
      chk.appendChild(cb); chk.appendChild(el("span", "", "Show me on the public leaderboard")); p.appendChild(chk);
      p.appendChild(btn("Save", "btn primary", function () { saveProfile(inp.value, cb.checked); }));
      p.appendChild(el("p", "msg", say));
      p.appendChild(btn("Sign out", "btn", signOut));
      p.appendChild(btn("Delete my account", "btn", deleteAccount));
      p.appendChild(btn("Close", "btn", close));
    }
    var pl = el("p", "muted"); var pa = document.createElement("a"); pa.href = "privacy.html"; pa.textContent = "Privacy policy"; pa.target = "_blank"; pa.rel = "noopener"; pl.appendChild(pa); p.appendChild(pl);
    sheet.appendChild(p);
  }
  function open() {
    say = ""; sheet.hidden = false; mk.syncInert(); render(); start().catch(function () { say = "Could not reach sign-in. Check your connection."; render(); });
    var f = sheet.querySelector("button"); if (f) try { f.focus(); } catch (e) {}
  }
  function close() { sheet.hidden = true; mk.syncInert(); }

  window.mkCloud = { open: open, close: close, dirty: dirty, board: board, start: start, uid: function () { return uid; } };
})();
