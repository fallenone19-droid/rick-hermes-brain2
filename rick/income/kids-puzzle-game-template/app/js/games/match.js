(function () {
  "use strict";

  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i];
      a[i] = a[j];
      a[j] = t;
    }
    return a;
  }

  function mount(root, theme, onWin) {
    var tiles = (theme.tiles || []).slice(0, 6);
    var deck = shuffle(tiles.concat(tiles));
    var first = null;
    var matched = 0;
    var busy = false;

    root.innerHTML = "";
    var toolbar = document.createElement("div");
    toolbar.className = "toolbar";
    var status = document.createElement("span");
    status.className = "status-pill";
    status.textContent = "Find matching pairs";
    toolbar.appendChild(status);
    root.appendChild(toolbar);

    var board = document.createElement("div");
    board.className = "board cols-3";
    root.appendChild(board);

    deck.forEach(function (symbol, idx) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tile";
      btn.dataset.idx = String(idx);
      btn.textContent = "?";
      btn.setAttribute("aria-label", "Card");
      btn.addEventListener("click", function () {
        if (busy || btn.classList.contains("matched") || btn.classList.contains("flipped")) return;
        btn.classList.add("flipped");
        btn.textContent = symbol;
        if (!first) {
          first = { btn: btn, symbol: symbol };
          return;
        }
        if (first.symbol === symbol) {
          btn.classList.add("matched");
          first.btn.classList.add("matched");
          first = null;
          matched += 1;
          if (matched === tiles.length) {
            status.textContent = "You did it!";
            if (onWin) onWin("match");
          }
        } else {
          busy = true;
          setTimeout(function () {
            btn.classList.remove("flipped");
            btn.textContent = "?";
            first.btn.classList.remove("flipped");
            first.btn.textContent = "?";
            first = null;
            busy = false;
          }, 700);
        }
      });
      board.appendChild(btn);
    });
  }

  window.KidsGamesMatch = { mount: mount };
})();
