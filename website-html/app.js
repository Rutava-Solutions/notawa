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
      // ignore storage errors
    }
  }

  const savedTheme = (() => {
    try {
      return localStorage.getItem("notawa_web_theme");
    } catch {
      return null;
    }
  })();
  setTheme(savedTheme === "dark" ? "dark" : "light");

  themeBtn?.addEventListener("click", () => {
    const next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
    setTheme(next);
  });

  // Showcase tab switcher
  const tabs = Array.from(document.querySelectorAll(".showcase-tab"));
  const showcaseImg = document.getElementById("showcase-img");
  const showcaseCaption = document.getElementById("showcase-caption");

  function activateTab(tab) {
    tabs.forEach((t) => t.setAttribute("aria-selected", t === tab ? "true" : "false"));
    const src = tab.getAttribute("data-src");
    const alt = tab.getAttribute("data-alt");
    const caption = tab.getAttribute("data-caption");
    if (showcaseImg && src) {
      showcaseImg.setAttribute("src", src);
      if (alt) showcaseImg.setAttribute("alt", alt);
    }
    if (showcaseCaption && caption) {
      showcaseCaption.textContent = caption;
    }
  }

  tabs.forEach((tab, idx) => {
    tab.addEventListener("click", () => activateTab(tab));
    tab.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowRight") {
        e.preventDefault();
        const next = tabs[(idx + 1) % tabs.length];
        activateTab(next);
        next.focus();
      } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
        e.preventDefault();
        const prev = tabs[(idx - 1 + tabs.length) % tabs.length];
        activateTab(prev);
        prev.focus();
      }
    });
  });

  // Lightbox dialog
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

  document.querySelectorAll(".lightbox-trigger").forEach((img) => {
    img.addEventListener("click", () => {
      openLightbox(
        img.getAttribute("src") || "",
        img.getAttribute("alt") || "Notawa screenshot",
        img
      );
    });
  });

  lightboxClose?.addEventListener("click", () => lightbox?.close());
  lightbox?.addEventListener("click", (e) => {
    if (e.target === lightbox) lightbox.close();
  });
  lightbox?.addEventListener("close", () => {
    lastTrigger?.focus?.();
  });

  // Copy command snippet button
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
        // ignore clipboard failure
      }
    });
  });

  // Scroll-reveal observer for sections below the fold
  const revealEls = Array.from(document.querySelectorAll("[data-reveal]"));
  if ("IntersectionObserver" in window && revealEls.length > 0) {
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            io.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.08, rootMargin: "0px 0px -30px 0px" }
    );
    revealEls.forEach((el) => io.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add("is-visible"));
  }
})();
