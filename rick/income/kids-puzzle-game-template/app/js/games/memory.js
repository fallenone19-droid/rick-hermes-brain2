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
    var tiles = (theme.tiles || []).slice(0, 4);
    var deck = shuffle(tiles.concat(tiles));
    var revealed = {};
    var first = null;
    var matched = 0;
    var busy = false;

    root.innerHTML = "";
    var status = document.createElement("p");
    status.className = "muted";
    status.textContent = "Remember where each picture hides.";
    root.appendChild(status);

    var board = document.createElement("div");
    board.className = "board cols-4";
    root.appendChild(board);

    deck.forEach(function (symbol, idx) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tile";
      btn.textContent = "?";
      btn.addEventListener("click", function () {
        if (busy || revealed[idx]) return;
        btn.classList.add("flipped");
        btn.textContent = symbol;
        if (!first) {
          first = { idx: idx, symbol: symbol, btn: btn };
          return;
        }
        if (first.symbol === symbol && first.idx !== idx) {
          revealed[idx] = true;
          revealed[first.idx] = true;
          first.btn.classList.add("matched");
          btn.classList.add("matched");
          first = null;
          matched += 1;
          if (matched === tiles.length) {
            status.textContent = "Great memory!";
            if (onWin) onWin("memory");
          }
        } else {
          busy = true;
          var prev = first;
          first = null;
          setTimeout(function () {
            btn.classList.remove("flipped");
            btn.textContent = "?";
            prev.btn.classList.remove("flipped");
            prev.btn.textContent = "?";
            busy = false;
          }, 800);
        }
      });
      board.appendChild(btn);
    });
  }

  window.KidsGamesMemory = { mount: mount };
})();
