(function () {
  "use strict";

  function shuffleSolvable(size) {
    var arr = [];
    for (var i = 1; i < size * size; i++) arr.push(i);
    arr.push(0);
    do {
      for (var i = arr.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var t = arr[i];
        arr[i] = arr[j];
        arr[j] = t;
      }
    } while (!isSolvable(arr, size));
    return arr;
  }

  function isSolvable(nums, size) {
    var inv = 0;
    var flat = nums.filter(function (n) {
      return n !== 0;
    });
    for (var i = 0; i < flat.length; i++) {
      for (var j = i + 1; j < flat.length; j++) {
        if (flat[i] > flat[j]) inv++;
      }
    }
    if (size % 2 === 1) return inv % 2 === 0;
    var blankRow = Math.floor(nums.indexOf(0) / size);
    var rowFromBottom = size - blankRow;
    return (inv + rowFromBottom) % 2 === 1;
  }

  function mount(root, theme, onWin) {
    var size = 3;
    var state = shuffleSolvable(size);
    var labels = (theme.tiles || []).slice(0, size * size - 1);

    function labelFor(n) {
      if (n === 0) return "";
      return labels[n - 1] || String(n);
    }

    function render() {
      board.innerHTML = "";
      state.forEach(function (n, idx) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "tile" + (n === 0 ? " empty" : "");
        btn.textContent = labelFor(n);
        btn.addEventListener("click", function () {
          move(idx);
        });
        board.appendChild(btn);
      });
      if (isSolved(state)) {
        status.textContent = "Puzzle solved!";
        if (onWin) onWin("slide");
      }
    }

    function isSolved(nums) {
      for (var i = 0; i < nums.length - 1; i++) {
        if (nums[i] !== i + 1) return false;
      }
      return nums[nums.length - 1] === 0;
    }

    function move(idx) {
      var empty = state.indexOf(0);
      var er = Math.floor(empty / size);
      var ec = empty % size;
      var r = Math.floor(idx / size);
      var c = idx % size;
      if (Math.abs(er - r) + Math.abs(ec - c) !== 1) return;
      var next = state.slice();
      next[empty] = next[idx];
      next[idx] = 0;
      state = next;
      render();
    }

    root.innerHTML = "";
    var status = document.createElement("p");
    status.className = "muted";
    status.textContent = "Slide tiles into order. Tap next to the open spot.";
    root.appendChild(status);
    var board = document.createElement("div");
    board.className = "board cols-3";
    root.appendChild(board);
    render();
  }

  window.KidsGamesSlide = { mount: mount };
})();
