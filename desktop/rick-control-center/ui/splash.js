(() => {
  const phaseEl = document.getElementById("phase");
  const updateEl = document.getElementById("update-status");
  const errorEl = document.getElementById("error");
  const errorMsg = document.getElementById("error-msg");
  const tech = document.getElementById("tech");
  const toggle = document.getElementById("toggle-tech");
  const copyBtn = document.getElementById("copy-diag");

  function showError(payload) {
    errorEl.classList.remove("hidden");
    errorMsg.textContent = payload.userMessage || payload.errorCode || "Something went wrong.";
    tech.textContent = payload.technicalDetails || payload.errorCode || "";
  }

  function showUpdateStatus(payload) {
    if (!updateEl) return;
    const label = payload.updateStatus || payload.update?.status;
    if (!label) return;
    updateEl.textContent = `Update: ${label}`;
    updateEl.dataset.status = label;
  }

  if (window.rickDesktop && typeof window.rickDesktop.onStatus === "function") {
    window.rickDesktop.onStatus((payload) => {
      if (!payload) return;
      if (payload.phase) phaseEl.textContent = payload.phase;
      showUpdateStatus(payload);
      if (payload.phase === "Error" || payload.errorCode) showError(payload);
    });
  }

  toggle.addEventListener("click", () => {
    const open = !tech.classList.contains("hidden");
    if (open) {
      tech.classList.add("hidden");
      toggle.textContent = "Show technical details";
    } else {
      tech.classList.remove("hidden");
      toggle.textContent = "Hide technical details";
    }
  });

  copyBtn.addEventListener("click", async () => {
    try {
      const text = await window.rickDesktop.copyDiagnostics();
      await navigator.clipboard.writeText(text);
      copyBtn.textContent = "Copied";
      setTimeout(() => (copyBtn.textContent = "Copy diagnostics"), 1200);
    } catch {
      copyBtn.textContent = "Copy failed";
    }
  });
})();
