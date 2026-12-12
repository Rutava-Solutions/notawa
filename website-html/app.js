(() => {
  const root = document.documentElement;
  const themeBtn = document.getElementById("theme-toggle");

  function setTheme(theme) {
    root.setAttribute("data-theme", theme);
    if (themeBtn) {
      const label = theme === "light" ? "Switch to dark theme" : "Switch to light theme";
      themeBtn.setAttribute("aria-label", label);
      themeBtn.setAttribute("title", label);
    }
    try {
      localStorage.setItem("notawa_web_theme", theme);
    } catch {
      // ignore storage failure
    }
  }

  const savedTheme = (() => {
    try {
      return localStorage.getItem("notawa_web_theme");
    } catch {
      return null;
    }
  })();
  setTheme(savedTheme === "light" ? "light" : "dark");

  themeBtn?.addEventListener("click", () => {
    const next = root.getAttribute("data-theme") === "light" ? "dark" : "light";
    setTheme(next);
  });

  // Hero interactive desktop tab preview
  const tabs = Array.from(document.querySelectorAll(".editor-tab"));
  const previewImg = document.getElementById("hero-preview-img");
  const statusFile = document.getElementById("status-file");
  const statusMode = document.getElementById("status-mode");

  function activateTab(tab) {
    tabs.forEach((t) => t.setAttribute("aria-selected", t === tab ? "true" : "false"));
    const src = tab.getAttribute("data-src");
    const alt = tab.getAttribute("data-alt");
    const file = tab.getAttribute("data-file");
    const mode = tab.getAttribute("data-mode");
    if (previewImg && src) {
      previewImg.setAttribute("src", src);
      if (alt) previewImg.setAttribute("alt", alt);
    }
    if (statusFile && file) statusFile.textContent = file;
    if (statusMode && mode) statusMode.textContent = mode;
  }

  tabs.forEach((tab, idx) => {
    tab.addEventListener("click", () => activateTab(tab));
    tab.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight") {
        e.preventDefault();
        const next = tabs[(idx + 1) % tabs.length];
        activateTab(next);
        next.focus();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        const prev = tabs[(idx - 1 + tabs.length) % tabs.length];
        activateTab(prev);
        prev.focus();
      }
    });
  });

  // Screenshot lightbox
  const lightbox = document.getElementById("screenshot-lightbox");
  const lightboxImg = document.getElementById("lightbox-img");
  const lightboxTitle = document.getElementById("lightbox-title");
  const lightboxClose = document.getElementById("lightbox-close");
  let lastTrigger = null;

  function openLightbox(src, title, trigger) {
    if (!lightbox || !lightboxImg || !lightboxTitle) return;
    lastTrigger = trigger || null;
    lightboxImg.setAttribute("src", src);
    lightboxImg.setAttribute("alt", title);
    lightboxTitle.textContent = title;
    lightbox.showModal();
  }

  previewImg?.addEventListener("click", () => {
    openLightbox(
      previewImg.getAttribute("src") || "",
      previewImg.getAttribute("alt") || "Notawa screenshot",
      previewImg
    );
  });

  document.querySelectorAll(".gallery-trigger").forEach((btn) => {
    btn.addEventListener("click", () => {
      const img = btn.querySelector("img");
      if (!img) return;
      openLightbox(img.getAttribute("src") || "", img.getAttribute("alt") || "", btn);
    });
  });

  lightboxClose?.addEventListener("click", () => lightbox?.close());
  lightbox?.addEventListener("click", (e) => {
    if (e.target === lightbox) lightbox.close();
  });
  lightbox?.addEventListener("close", () => {
    lastTrigger?.focus?.();
  });

  // Copy command snippet buttons
  document.querySelectorAll("[data-copy-target]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const targetId = btn.getAttribute("data-copy-target");
      const el = targetId ? document.getElementById(targetId) : null;
      if (!el) return;
      try {
        await navigator.clipboard.writeText(el.textContent?.trim() || "");
        const prev = btn.textContent;
        btn.textContent = "Copied";
        setTimeout(() => {
          btn.textContent = prev || "Copy";
        }, 1400);
      } catch {
        // ignore clipboard errors
      }
    });
  });
})();
