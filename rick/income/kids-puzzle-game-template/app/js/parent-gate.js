(function () {
  "use strict";

  var dialog = null;
  var form = null;
  var promptEl = null;
  var answerEl = null;
  var cancelBtn = null;
  var challenge = { a: 0, b: 0 };

  function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function newChallenge() {
    challenge.a = randInt(6, 12);
    challenge.b = randInt(3, 9);
  }

  function ensureDom() {
    if (dialog) return;
    dialog = document.getElementById("parent-gate-dialog");
    form = document.getElementById("parent-gate-form");
    promptEl = document.getElementById("parent-gate-prompt");
    answerEl = document.getElementById("parent-gate-answer");
    cancelBtn = document.getElementById("parent-gate-cancel");
    if (!dialog || !form) return;
    cancelBtn.addEventListener("click", function () {
      dialog.close("cancel");
    });
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var expected = challenge.a * challenge.b;
      var given = Number(answerEl.value);
      if (given === expected) {
        dialog.close("ok");
      } else {
        answerEl.value = "";
        answerEl.focus();
      }
    });
  }

  /**
   * @returns {Promise<boolean>}
   */
  function runParentGate() {
    ensureDom();
    if (!dialog) return Promise.resolve(false);
    newChallenge();
    promptEl.textContent = "What is " + challenge.a + " × " + challenge.b + "?";
    answerEl.value = "";
    dialog.showModal();
    return new Promise(function (resolve) {
      dialog.addEventListener(
        "close",
        function () {
          resolve(dialog.returnValue === "ok");
        },
        { once: true },
      );
    });
  }

  window.KidsParentGate = { runParentGate: runParentGate };
})();
