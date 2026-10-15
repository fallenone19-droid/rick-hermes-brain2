(function () {
  "use strict";

  /** Injected at build time */
  var THEME = window.__KIDS_PUZZLE_THEME__ || {
    appTitle: "Kids Puzzle Template",
    tagline: "Offline puzzles",
    tiles: ["🐶", "🐱", "🐻", "🦊"],
    shapes: [],
    monetization: { mode: "paid", priceHintUsd: 1.99, freeGames: [], lockedGames: [] },
  };

  var GAMES = [
    { id: "match", title: "Match pairs", emoji: "🃏", blurb: "Flip cards to find twins." },
    { id: "slide", title: "Slide puzzle", emoji: "🧩", blurb: "Slide tiles into place." },
    { id: "memory", title: "Memory", emoji: "🧠", blurb: "Remember hiding spots." },
    { id: "shape-sort", title: "Shape sort", emoji: "⭐", blurb: "Sort shapes into bins." },
  ];

  var screenRoot = document.getElementById("screen-root");
  var btnHome = document.getElementById("btn-home");
  var btnParents = document.getElementById("btn-parents");
  var parentsDialog = document.getElementById("parents-dialog");

  function applyBindings() {
    document.querySelectorAll("[data-bind]").forEach(function (el) {
      var key = el.getAttribute("data-bind");
      if (key && THEME[key]) el.textContent = THEME[key];
    });
    document.title = THEME.appTitle || document.title;
  }

  function recordWin(gameId) {
    window.KidsCompliance.safeLocalSet("kids-last-win", gameId);
  }

  function showHome() {
    btnHome.hidden = true;
    screenRoot.innerHTML = "";
    var grid = document.createElement("div");
    grid.className = "game-grid";
    GAMES.forEach(function (g) {
      var card = document.createElement("button");
      card.type = "button";
      card.className = "game-card";
      var locked = window.KidsMonetization.isGameLocked(g.id);
      card.innerHTML =
        '<span class="emoji">' +
        g.emoji +
        "</span><div class=\"meta\"><h2>" +
        g.title +
        "</h2><p>" +
        g.blurb +
        "</p></div>" +
        (locked ? '<span class="lock-badge">Locked</span>' : "");
      card.addEventListener("click", function () {
        window.KidsMonetization.requestGameAccess(g.id).then(function (ok) {
          if (ok) showGame(g.id);
        });
      });
      grid.appendChild(card);
    });
    screenRoot.appendChild(grid);
    screenRoot.focus();
  }

  function showGame(id) {
    btnHome.hidden = false;
    screenRoot.innerHTML = "";
    var onWin = recordWin;
    if (id === "match") window.KidsGamesMatch.mount(screenRoot, THEME, onWin);
    else if (id === "slide") window.KidsGamesSlide.mount(screenRoot, THEME, onWin);
    else if (id === "memory") window.KidsGamesMemory.mount(screenRoot, THEME, onWin);
    else if (id === "shape-sort") window.KidsGamesShapeSort.mount(screenRoot, THEME, onWin);
    screenRoot.focus();
  }

  function openParents() {
    window.KidsParentGate.runParentGate().then(function (ok) {
      if (!ok) return;
      document.getElementById("parent-monetization").textContent =
        window.KidsMonetization.describeMonetization();
      document.getElementById("parent-ads").textContent = window.KidsMonetization.ADS_ENABLED ? "On" : "Off";
      document.getElementById("parent-data").textContent = window.KidsCompliance.DATA_COLLECTION_ENABLED
        ? "On"
        : "Off";
      parentsDialog.showModal();
    });
  }

  btnHome.addEventListener("click", showHome);
  btnParents.addEventListener("click", openParents);
  document.getElementById("parents-close").addEventListener("click", function () {
    parentsDialog.close();
  });

  window.KidsMonetization.init(THEME.monetization);
  applyBindings();
  showHome();
})();
