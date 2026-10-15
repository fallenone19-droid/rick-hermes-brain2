(function () {
  "use strict";

  /** @type {boolean} Local progress only; no PII. */
  var ALLOW_LOCAL_PROGRESS = true;

  /** @type {boolean} Must stay false unless Michael gate approves ads build. */
  var DATA_COLLECTION_ENABLED = false;

  function blockNetwork() {
    if (typeof window.fetch === "function") {
      var origFetch = window.fetch;
      window.fetch = function (input) {
        var url = typeof input === "string" ? input : input && input.url;
        if (url && !String(url).startsWith(location.origin) && !String(url).startsWith("/")) {
          console.warn("[compliance] blocked fetch:", url);
          return Promise.reject(new Error("Network disabled for kids template"));
        }
        return origFetch.apply(this, arguments);
      };
    }
    var OrigXHR = window.XMLHttpRequest;
    if (OrigXHR) {
      window.XMLHttpRequest = function () {
        var xhr = new OrigXHR();
        var open = xhr.open;
        xhr.open = function (method, url) {
          if (url && !String(url).startsWith(location.origin) && !String(url).startsWith("/")) {
            throw new Error("Network disabled for kids template");
          }
          return open.apply(xhr, arguments);
        };
        return xhr;
      };
    }
  }

  function safeLocalGet(key) {
    if (!ALLOW_LOCAL_PROGRESS) return null;
    try {
      return localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }

  function safeLocalSet(key, value) {
    if (!ALLOW_LOCAL_PROGRESS) return;
    try {
      localStorage.setItem(key, value);
    } catch (e) {
      /* ignore quota */
    }
  }

  blockNetwork();

  window.KidsCompliance = {
    ALLOW_LOCAL_PROGRESS: ALLOW_LOCAL_PROGRESS,
    DATA_COLLECTION_ENABLED: DATA_COLLECTION_ENABLED,
    safeLocalGet: safeLocalGet,
    safeLocalSet: safeLocalSet,
  };
})();
