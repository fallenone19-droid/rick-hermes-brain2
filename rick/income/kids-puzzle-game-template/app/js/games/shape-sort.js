(function () {
  "use strict";

  function svgShape(id) {
    if (id === "circle") {
      return '<svg class="shape-piece" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="18" fill="var(--color-primary)"/></svg>';
    }
    if (id === "square") {
      return '<svg class="shape-piece" viewBox="0 0 48 48" aria-hidden="true"><rect x="8" y="8" width="32" height="32" rx="4" fill="var(--color-accent)"/></svg>';
    }
    if (id === "triangle") {
      return '<svg class="shape-piece" viewBox="0 0 48 48" aria-hidden="true"><polygon points="24,6 42,42 6,42" fill="var(--color-success)"/></svg>';
    }
    return '<svg class="shape-piece" viewBox="0 0 48 48" aria-hidden="true"><polygon points="24,4 29,18 44,18 32,28 36,42 24,34 12,42 16,28 4,18 19,18" fill="var(--color-primary)"/></svg>';
  }

  function mount(root, theme, onWin) {
    var shapes = theme.shapes || [
      { id: "circle", label: "Round" },
      { id: "square", label: "Square" },
      { id: "triangle", label: "Pointy" },
      { id: "star", label: "Star" },
    ];
    var placed = {};
    var dragId = null;

    root.innerHTML = "";
    var intro = document.createElement("p");
    intro.className = "muted";
    intro.textContent = "Drag each shape to the bin with the same name.";
    root.appendChild(intro);

    var pool = document.createElement("div");
    pool.className = "shape-bin";
    pool.setAttribute("aria-label", "Shapes to sort");
    root.appendChild(pool);

    shapes.forEach(function (s) {
      var wrap = document.createElement("div");
      wrap.innerHTML = svgShape(s.id);
      var el = wrap.firstElementChild;
      el.draggable = true;
      el.dataset.shapeId = s.id;
      el.addEventListener("dragstart", function (ev) {
        dragId = s.id;
        if (ev.dataTransfer) ev.dataTransfer.setData("text/plain", s.id);
      });
      el.addEventListener("touchstart", function () {
        dragId = s.id;
      }, { passive: true });
      pool.appendChild(el);
    });

    shapes.forEach(function (s) {
      var bin = document.createElement("div");
      bin.className = "shape-bin";
      bin.dataset.accept = s.id;
      var title = document.createElement("p");
      title.className = "muted";
      title.textContent = s.label;
      bin.appendChild(title);

      function tryDrop(shapeId) {
        if (shapeId !== s.id) return;
        placed[s.id] = true;
        var piece = pool.querySelector('[data-shape-id="' + shapeId + '"]');
        if (piece) {
          piece.remove();
          bin.appendChild(piece);
        }
        if (Object.keys(placed).length === shapes.length) {
          intro.textContent = "All shapes sorted!";
          if (onWin) onWin("shape-sort");
        }
      }

      bin.addEventListener("dragover", function (ev) {
        ev.preventDefault();
      });
      bin.addEventListener("drop", function (ev) {
        ev.preventDefault();
        var id = (ev.dataTransfer && ev.dataTransfer.getData("text/plain")) || dragId;
        tryDrop(id);
        dragId = null;
      });
      bin.addEventListener("click", function () {
        if (dragId) tryDrop(dragId);
        dragId = null;
      });
      root.appendChild(bin);
    });
  }

  window.KidsGamesShapeSort = { mount: mount };
})();
