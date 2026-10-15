(function () {
  "use strict";

  /** Ships OFF — smoke tests enforce false. */
  var ADS_ENABLED = false;

  var STORAGE_KEY = "kids-puzzle-unlocked";

  /** @type {{ mode: string, priceHintUsd: number, freeGames: string[], lockedGames: string[] }} */
  var config = {
    mode: "paid",
    priceHintUsd: 1.99,
    freeGames: ["match", "slide", "memory", "shape-sort"],
    lockedGames: [],
  };

  function loadUnlock() {
    if (config.mode === "paid") return true;
    var v = window.KidsCompliance.safeLocalGet(STORAGE_KEY);
    return v === "1";
  }

  var unlocked = false;

  function init(monetizationConfig) {
    if (monetizationConfig) {
      config.mode = monetizationConfig.mode || config.mode;
      config.priceHintUsd = monetizationConfig.priceHintUsd ?? config.priceHintUsd;
      config.freeGames = monetizationConfig.freeGames || config.freeGames;
      config.lockedGames = monetizationConfig.lockedGames || config.lockedGames;
    }
    unlocked = loadUnlock();
  }

  function isGameLocked(gameId) {
    if (config.mode === "paid" || unlocked) return false;
    if (config.freeGames.indexOf(gameId) >= 0) return false;
    return config.lockedGames.indexOf(gameId) >= 0;
  }

  function describeMonetization() {
    if (config.mode === "paid") {
      return "Paid app (~$" + config.priceHintUsd.toFixed(2) + ")";
    }
    if (unlocked) return "One-time unlock (owned)";
    return "Free + unlock ~$" + config.priceHintUsd.toFixed(2);
  }

  /**
   * @returns {Promise<boolean>} true if game can proceed
   */
  function requestGameAccess(gameId) {
    if (!isGameLocked(gameId)) return Promise.resolve(true);
    return window.KidsParentGate.runParentGate().then(function (ok) {
      if (!ok) return false;
      unlocked = true;
      window.KidsCompliance.safeLocalSet(STORAGE_KEY, "1");
      return true;
    });
  }

  window.KidsMonetization = {
    ADS_ENABLED: ADS_ENABLED,
    init: init,
    isGameLocked: isGameLocked,
    requestGameAccess: requestGameAccess,
    describeMonetization: describeMonetization,
  };
})();
