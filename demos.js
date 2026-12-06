(() => {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  function easeOutQuart(t) {
    const clamped = Math.max(0, Math.min(1, t));
    return 1 - Math.pow(1 - clamped, 4);
  }

  function easeInOutCubic(t) {
    const c = Math.max(0, Math.min(1, t));
    return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function quadBezier(a, b, t, arcY = 0) {
    const u = 1 - t;
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2 + arcY;
    return {
      x: u * u * a.x + 2 * u * t * mx + t * t * b.x,
      y: u * u * a.y + 2 * u * t * my + t * t * b.y,
    };
  }

  function formatDollars(amount) {
    return "$" + Math.round(amount).toLocaleString("en-US");
  }

  const ICONS = {
    pause: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4 2.5v7M8 2.5v7"/></svg>',
    play: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3.5 2.3 9.5 6 3.5 9.7Z" fill="currentColor" stroke="none"/></svg>',
    replay: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M9.6 6a3.6 3.6 0 1 1-1.05-2.55M9.6 2.3v2.3H7.3"/></svg>',
  };

  /**
   * One-shot, scroll-revealed animation controller.
   * Waits until scrolled into view, plays once cleanly to its final state,
   * and provides Pause / Resume / Restart / Replay controls.
   */
  function createTimeline({ element, controls, label, duration, render, renderFinal, onRestart }) {
    const toggleBtn = controls?.querySelector('[data-action="toggle"]');
    const restartBtn = controls?.querySelector('[data-action="restart"]');

    let elapsed = 0;
    let lastTs = null;
    let rafId = null;
    let startTimer = null;
    let started = false;
    let paused = false;
    let finished = false;
    let visible = false;

    function shouldPlay() {
      return !reducedMotion.matches && started && !paused && !finished && visible && !document.hidden;
    }

    function snapToStart() {
      element.dataset.instant = "true";
      render(0);
      void element.offsetWidth;
      delete element.dataset.instant;
    }

    function updateControls() {
      if (!controls || !toggleBtn) return;
      controls.hidden = reducedMotion.matches;
      if (reducedMotion.matches) return;

      if (finished) {
        controls.dataset.state = "finished";
        toggleBtn.innerHTML = `${ICONS.replay}<span>Replay</span>`;
        toggleBtn.setAttribute("aria-label", `Replay ${label} animation`);
        toggleBtn.setAttribute("aria-pressed", "false");
        if (restartBtn) restartBtn.hidden = true;
      } else if (paused) {
        controls.dataset.state = "paused";
        toggleBtn.innerHTML = `${ICONS.play}<span>Resume</span>`;
        toggleBtn.setAttribute("aria-label", `Resume ${label} animation`);
        toggleBtn.setAttribute("aria-pressed", "true");
        if (restartBtn) {
          restartBtn.innerHTML = `${ICONS.replay}<span>Restart</span>`;
          restartBtn.setAttribute("aria-label", `Restart ${label} animation`);
          restartBtn.hidden = false;
        }
      } else {
        controls.dataset.state = "playing";
        toggleBtn.innerHTML = `${ICONS.pause}<span>Pause</span>`;
        toggleBtn.setAttribute("aria-label", `Pause ${label} animation`);
        toggleBtn.setAttribute("aria-pressed", "false");
        if (restartBtn) restartBtn.hidden = true;
      }
    }

    function stopLoop() {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      lastTs = null;
    }

    function step(ts) {
      if (!shouldPlay()) {
        stopLoop();
        return;
      }
      if (lastTs === null) lastTs = ts;
      const dt = Math.min(ts - lastTs, 80);
      lastTs = ts;
      elapsed += dt;

      if (elapsed >= duration) {
        elapsed = duration;
        finished = true;
        stopLoop();
        renderFinal();
        updateControls();
        return;
      }

      render(elapsed);
      rafId = requestAnimationFrame(step);
    }

    function sync() {
      updateControls();
      if (reducedMotion.matches) {
        clearTimeout(startTimer);
        stopLoop();
        renderFinal();
        return;
      }
      if (shouldPlay()) {
        if (rafId === null) {
          lastTs = null;
          rafId = requestAnimationFrame(step);
        }
      } else {
        stopLoop();
      }
    }

    function restart() {
      if (reducedMotion.matches) return;
      clearTimeout(startTimer);
      stopLoop();
      if (onRestart) onRestart();
      elapsed = 0;
      paused = false;
      finished = false;
      started = true;
      snapToStart();
      sync();
    }

    if (toggleBtn) {
      toggleBtn.addEventListener("click", () => {
        if (finished) {
          restart();
          return;
        }
        if (!started) {
          restart();
          return;
        }
        paused = !paused;
        sync();
      });
    }

    if (restartBtn) {
      restartBtn.addEventListener("click", restart);
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (visible && !started && !finished && !reducedMotion.matches) {
          clearTimeout(startTimer);
          // Let hero entrance or scroll-reveal glide settle before motion starts
          const delay = element.dataset.reveal ? 260 : 420;
          startTimer = setTimeout(() => {
            if (!visible || reducedMotion.matches) return;
            started = true;
            sync();
          }, delay);
        } else if (!visible && !started) {
          clearTimeout(startTimer);
        } else {
          sync();
        }
      },
      { threshold: 0.32, rootMargin: "0px 0px -6% 0px" }
    );
    observer.observe(element);

    document.addEventListener("visibilitychange", sync);
    reducedMotion.addEventListener("change", sync);

    // Initialize poised at frame 0 (or final state if reduced-motion)
    if (reducedMotion.matches) {
      renderFinal();
    } else {
      snapToStart();
    }
    updateControls();

    return {
      seek(ms) {
        if (reducedMotion.matches) return;
        elapsed = Math.max(0, Math.min(duration, ms));
        finished = elapsed >= duration;
        started = true;
        if (finished) {
          stopLoop();
          renderFinal();
        } else {
          render(elapsed);
        }
        updateControls();
      },
      pause() {
        if (!started || finished) return;
        paused = true;
        sync();
      },
    };
  }

  /* ─── 1. Editorial scroll reveals ──────────────────────────────────────── */
  function initScrollReveals() {
    if (reducedMotion.matches || !("IntersectionObserver" in window)) return;

    const groups = [
      ...document.querySelectorAll(".use-case .case-copy"),
      ...document.querySelectorAll(".use-case .request"),
      ...document.querySelectorAll(".use-case .permit-proof, .use-case .post-proof, .use-case .review-proof, .use-case .demo-controls--below"),
      ...document.querySelectorAll(".about-layout, .contact"),
    ];

    const fold = window.innerHeight * 0.94;
    const toObserve = [];

    groups.forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (rect.top < fold) return; // Already in view: never hide above-the-fold content

      if (el.classList.contains("request")) {
        el.dataset.reveal = "bubble";
      } else if (
        el.classList.contains("permit-proof") ||
        el.classList.contains("post-proof") ||
        el.classList.contains("review-proof") ||
        el.classList.contains("demo-controls--below")
      ) {
        el.dataset.reveal = "delayed";
      } else {
        el.dataset.reveal = "true";
      }
      toObserve.push(el);
    });

    if (!toObserve.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.dataset.revealed = "true";
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -4% 0px" }
    );

    toObserve.forEach((el) => observer.observe(el));
  }

  /* ─── 2. Permit renewals demo (#permits) ───────────────────────────────── */
  function initPermitDemo() {
    const root = document.querySelector('[data-demo="permits"]');
    if (!root) return;

    const camera = root.querySelector("[data-permit-camera]");
    const world = root.querySelector("[data-permit-world]");
    const urlEl = root.querySelector("[data-permit-url]");
    const statusText = root.querySelector("[data-permit-status-text]");
    const controls = document.querySelector('[data-controls-for="permits"]');
    const submitBtn = root.querySelector("[data-permit-submit]");

    const tabPermit = root.querySelector('[data-p-tab="permit"]');
    const tabInsurance = root.querySelector('[data-p-tab="insurance"]');
    const tabPortal = root.querySelector('[data-p-tab="portal"]');
    const tabPlus = root.querySelector('[data-target="tab-plus"]');

    const expiryPill = root.querySelector('[data-target="expires"]');
    const permitCard = root.querySelector('[data-target="permit-card"]');
    const insuranceCard = root.querySelector('[data-target="insurance-card"]');
    const fieldBusiness = root.querySelector('[data-p-field="business"]');
    const fieldPermit = root.querySelector('[data-p-field="permit"]');
    const slot0 = root.querySelector('[data-p-slot="0"]');
    const slot1 = root.querySelector('[data-p-slot="1"]');
    const slot0Box = slot0.querySelector(".p-slot-box");
    const slot1Box = slot1.querySelector(".p-slot-box");

    const marquee = root.querySelector("[data-p-marquee]");
    const carry0 = root.querySelector('[data-p-carry="0"]');
    const carry1 = root.querySelector('[data-p-carry="1"]');
    const ripple = root.querySelector("[data-p-ripple]");
    const cursor = root.querySelector("[data-p-cursor]");

    const URLS = {
      permit: "files.oakstreet.co/permit.pdf",
      insurance: "files.oakstreet.co/insurance.pdf",
      portal: "portal.cedarfalls.gov/renew",
    };

    const T = {
      flagStart: 850,
      drag1Prep: 1450,
      drag1Start: 1850,
      drag1End: 2500,
      flash1End: 2650,
      fly1End: 3150,
      toPlus1End: 3850,
      clickPlus1: 3920,
      drag2Prep: 4250,
      drag2Start: 4650,
      drag2End: 5300,
      flash2End: 5450,
      fly2End: 5950,
      toPlus2End: 6650,
      clickPlus2: 6720,
      fillBizStart: 7350,
      fillBizEnd: 7850,
      fillPermStart: 7900,
      fillPermEnd: 8400,
      toSlot0End: 9050,
      drop0Start: 9120,
      drop0End: 9580,
      toSlot1End: 10020,
      drop1Start: 10100,
      drop1End: 10560,
      readyStart: 10680,
      restEnd: 11250,
      duration: 11650,
    };

    function measure(el) {
      let x = 0;
      let y = 0;
      let cur = el;
      while (cur && cur !== world) {
        x += cur.offsetLeft;
        y += cur.offsetTop;
        cur = cur.offsetParent;
      }
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      return { left: x, top: y, width: w, height: h, cx: x + w / 2, cy: y + h / 2 };
    }

    let lastBurstKey = "";
    function triggerRipple(key, x, y) {
      if (key === lastBurstKey) return;
      lastBurstKey = key;
      ripple.style.left = x + "px";
      ripple.style.top = y + "px";
      ripple.dataset.burst = "false";
      void ripple.offsetWidth;
      ripple.dataset.burst = "true";
    }

    function setActiveTab(name, openInsurance, openPortal) {
      root.dataset.tab = name;
      urlEl.textContent = URLS[name];
      tabPermit.setAttribute("aria-selected", String(name === "permit"));
      tabInsurance.setAttribute("aria-selected", String(name === "insurance"));
      tabPortal.setAttribute("aria-selected", String(name === "portal"));
      tabPermit.dataset.open = "true";
      tabInsurance.dataset.open = openInsurance ? "true" : "false";
      tabPortal.dataset.open = openPortal ? "true" : "false";
    }

    function setCamera(scale, tx, ty) {
      camera.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${scale.toFixed(4)})`;
    }

    function placeCarry(el, x, y, scale, rot, opacity) {
      el.style.opacity = opacity.toFixed(3);
      el.style.transform = `translate3d(${(x - el.offsetWidth / 2).toFixed(1)}px, ${(y - el.offsetHeight / 2).toFixed(1)}px, 0) rotate(${rot.toFixed(1)}deg) scale(${scale.toFixed(3)})`;
    }

    let submitNoteTimer = null;
    let overrideStatus = null;

    function setStatus(text) {
      statusText.textContent = overrideStatus || text;
    }

    function renderFinal() {
      root.dataset.stage = "ready";
      root.dataset.resetting = "false";
      setActiveTab("portal", true, true);
      setCamera(1, 0, 0);
      expiryPill.dataset.flagged = "true";
      fieldBusiness.dataset.filled = "true";
      fieldBusiness.dataset.active = "false";
      fieldPermit.dataset.filled = "true";
      fieldPermit.dataset.active = "false";
      slot0.dataset.attached = "true";
      slot0.dataset.flash = "false";
      slot1.dataset.attached = "true";
      slot1.dataset.flash = "false";
      tabPlus.dataset.pressed = "false";
      marquee.dataset.on = "false";
      marquee.dataset.flash = "false";
      cursor.dataset.on = "false";
      cursor.dataset.pressed = "false";
      carry0.style.opacity = "0";
      carry1.style.opacity = "0";
      setStatus("Draft ready for your review");
    }

    function render(t) {
      if (t < 150) lastBurstKey = "";
      root.dataset.resetting = "false";

      const mExpires = measure(expiryPill);
      const mPermit = measure(permitCard);
      const mIns = measure(insuranceCard);
      const mBiz = measure(fieldBusiness);
      const mPermField = measure(fieldPermit);
      const mSlot0 = measure(slot0Box);
      const mSlot1 = measure(slot1Box);
      const mSubmit = measure(submitBtn);

      // Tabs & active view
      const insOpen = t >= T.clickPlus1;
      const portalOpen = t >= T.clickPlus2;
      const activeTab = portalOpen ? "portal" : insOpen ? "insurance" : "permit";
      setActiveTab(activeTab, insOpen, portalOpen);

      // Measure + button AFTER tab visibility is updated
      const mPlus = measure(tabPlus);

      // Camera choreography (gentle, calm framing)
      let camScale = 1;
      let camX = 0;
      let camY = 0;
      if (t < T.toPlus1End - 450) {
        const zIn = easeInOutCubic((t - 200) / 700);
        const zOut = t > T.fly1End - 250 ? easeInOutCubic((t - (T.fly1End - 250)) / 500) : 0;
        const z = Math.max(0, zIn - zOut);
        camScale = 1 + 0.065 * z;
        camX = -10 * z;
        camY = -12 * z;
      } else if (t >= T.drag2Prep - 150 && t < T.toPlus2End - 450) {
        const zIn = easeInOutCubic((t - (T.drag2Prep - 150)) / 500);
        const zOut = t > T.fly2End - 250 ? easeInOutCubic((t - (T.fly2End - 250)) / 500) : 0;
        const z = Math.max(0, zIn - zOut);
        camScale = 1 + 0.06 * z;
        camX = -10 * z;
        camY = -12 * z;
      }
      setCamera(camScale, camX, camY);

      // Key points
      const ptStart = { x: mPermit.left + mPermit.width * 0.72, y: mPermit.top + mPermit.height + 24 };
      const ptExpires = { x: mExpires.cx + 4, y: mExpires.cy + 2 };
      const ptP1Start = { x: mPermit.left - 4, y: mPermit.top - 4 };
      const ptP1End = { x: mPermit.left + mPermit.width + 4, y: mPermit.top + mPermit.height + 4 };
      const ptPlus = { x: mPlus.cx, y: mPlus.cy };
      const ptP2Start = { x: mIns.left - 4, y: mIns.top - 4 };
      const ptP2End = { x: mIns.left + mIns.width + 4, y: mIns.top + mIns.height + 4 };
      const ptBiz = { x: mBiz.cx, y: mBiz.cy };
      const ptPermF = { x: mPermField.cx, y: mPermField.cy };
      const ptSlot0 = { x: mSlot0.cx, y: mSlot0.cy };
      const ptSlot1 = { x: mSlot1.cx, y: mSlot1.cy };
      const ptRest = { x: Math.max(mSlot0.left + 14, mSubmit.left - 28), y: mSubmit.cy - 4 };

      // Cursor path & press state
      let pos = ptStart;
      let pressed = false;
      let plusPressed = false;

      if (t < T.flagStart) {
        pos = quadBezier(ptStart, ptExpires, easeInOutCubic(t / T.flagStart), -10);
      } else if (t < T.drag1Prep) {
        pos = ptExpires;
      } else if (t < T.drag1Start) {
        pos = quadBezier(ptExpires, ptP1Start, easeInOutCubic((t - T.drag1Prep) / (T.drag1Start - T.drag1Prep)), -12);
      } else if (t < T.drag1End) {
        const p = easeInOutCubic((t - T.drag1Start) / (T.drag1End - T.drag1Start));
        pos = { x: lerp(ptP1Start.x, ptP1End.x, p), y: lerp(ptP1Start.y, ptP1End.y, p) };
        pressed = true;
      } else if (t < T.fly1End) {
        pos = ptP1End;
      } else if (t < T.toPlus1End) {
        pos = quadBezier(ptP1End, ptPlus, easeInOutCubic((t - T.fly1End) / (T.toPlus1End - T.fly1End)), -18);
      } else if (t < T.drag2Prep) {
        pos = ptPlus;
        pressed = t >= T.toPlus1End && t < T.clickPlus1 + 120;
        plusPressed = pressed;
        if (t >= T.clickPlus1) triggerRipple("plus1", ptPlus.x, ptPlus.y);
      } else if (t < T.drag2Start) {
        pos = quadBezier(ptPlus, ptP2Start, easeInOutCubic((t - T.drag2Prep) / (T.drag2Start - T.drag2Prep)), 12);
      } else if (t < T.drag2End) {
        const p = easeInOutCubic((t - T.drag2Start) / (T.drag2End - T.drag2Start));
        pos = { x: lerp(ptP2Start.x, ptP2End.x, p), y: lerp(ptP2Start.y, ptP2End.y, p) };
        pressed = true;
      } else if (t < T.fly2End) {
        pos = ptP2End;
      } else if (t < T.toPlus2End) {
        pos = quadBezier(ptP2End, ptPlus, easeInOutCubic((t - T.fly2End) / (T.toPlus2End - T.fly2End)), -18);
      } else if (t < T.fillBizStart - 250) {
        pos = ptPlus;
        pressed = t >= T.toPlus2End && t < T.clickPlus2 + 120;
        plusPressed = pressed;
        if (t >= T.clickPlus2) triggerRipple("plus2", ptPlus.x, ptPlus.y);
      } else if (t < T.fillBizStart) {
        pos = quadBezier(ptPlus, ptBiz, easeInOutCubic((t - (T.fillBizStart - 250)) / 250), 10);
      } else if (t < T.fillPermStart) {
        const p = easeInOutCubic((t - T.fillBizEnd) / (T.fillPermStart - T.fillBizEnd));
        pos = t < T.fillBizEnd ? ptBiz : quadBezier(ptBiz, ptPermF, p, -8);
      } else if (t < T.fillPermEnd) {
        pos = ptPermF;
      } else if (t < T.toSlot0End) {
        pos = quadBezier(ptPermF, ptSlot0, easeInOutCubic((t - T.fillPermEnd) / (T.toSlot0End - T.fillPermEnd)), 10);
      } else if (t < T.drop0End) {
        pos = ptSlot0;
        pressed = t < T.drop0Start + 120;
        if (t >= T.drop0Start) triggerRipple("slot0", ptSlot0.x, ptSlot0.y);
      } else if (t < T.toSlot1End) {
        pos = quadBezier(ptSlot0, ptSlot1, easeInOutCubic((t - T.drop0End) / (T.toSlot1End - T.drop0End)), -12);
      } else if (t < T.drop1End) {
        pos = ptSlot1;
        pressed = t < T.drop1Start + 120;
        if (t >= T.drop1Start) triggerRipple("slot1", ptSlot1.x, ptSlot1.y);
      } else if (t < T.restEnd) {
        pos = quadBezier(ptSlot1, ptRest, easeInOutCubic((t - T.drop1End) / (T.restEnd - T.drop1End)), 10);
      } else {
        pos = ptRest;
      }

      cursor.dataset.on = "true";
      cursor.dataset.pressed = pressed ? "true" : "false";
      cursor.style.transform = `translate3d(${pos.x.toFixed(1)}px, ${pos.y.toFixed(1)}px, 0)`;
      tabPlus.dataset.pressed = plusPressed ? "true" : "false";

      // Expiry pill highlight
      expiryPill.dataset.flagged = t >= T.flagStart ? "true" : "false";

      // Selection marquee for Permit.pdf or Insurance.pdf
      if (t >= T.drag1Start && t < T.flash1End) {
        const p = Math.min(1, easeInOutCubic((t - T.drag1Start) / (T.drag1End - T.drag1Start)));
        marquee.dataset.on = "true";
        marquee.dataset.flash = t >= T.drag1End ? "true" : "false";
        marquee.style.left = ptP1Start.x + "px";
        marquee.style.top = ptP1Start.y + "px";
        marquee.style.width = Math.max(8, (ptP1End.x - ptP1Start.x) * p) + "px";
        marquee.style.height = Math.max(8, (ptP1End.y - ptP1Start.y) * p) + "px";
      } else if (t >= T.drag2Start && t < T.flash2End) {
        const p = Math.min(1, easeInOutCubic((t - T.drag2Start) / (T.drag2End - T.drag2Start)));
        marquee.dataset.on = "true";
        marquee.dataset.flash = t >= T.drag2End ? "true" : "false";
        marquee.style.left = ptP2Start.x + "px";
        marquee.style.top = ptP2Start.y + "px";
        marquee.style.width = Math.max(8, (ptP2End.x - ptP2Start.x) * p) + "px";
        marquee.style.height = Math.max(8, (ptP2End.y - ptP2Start.y) * p) + "px";
      } else {
        marquee.dataset.on = "false";
        marquee.dataset.flash = "false";
      }

      // Carried mini-card 0 (Permit.pdf)
      const carry0Anchor = { x: pos.x + 52, y: pos.y + 34 };
      if (t >= T.drag1End && t < T.fly1End) {
        const p = easeOutQuart((t - T.drag1End) / (T.fly1End - T.drag1End));
        const pt = quadBezier({ x: mPermit.cx, y: mPermit.cy }, carry0Anchor, p, -16);
        placeCarry(carry0, pt.x, pt.y, lerp(1.18, 0.92, p), lerp(0, -5, p), Math.min(1, p * 2.5));
      } else if (t >= T.fly1End && t < T.drop0Start) {
        placeCarry(carry0, carry0Anchor.x, carry0Anchor.y, 0.92, -5, 1);
      } else if (t >= T.drop0Start && t < T.drop0End) {
        const p = easeOutQuart((t - T.drop0Start) / (T.drop0End - T.drop0Start));
        const pt = quadBezier(carry0Anchor, ptSlot0, p, -14);
        placeCarry(carry0, pt.x, pt.y, lerp(0.92, 0.85, p), lerp(-5, 0, p), 1 - Math.max(0, (p - 0.65) / 0.35));
      } else {
        carry0.style.opacity = "0";
      }

      // Carried mini-card 1 (Insurance.pdf)
      const carry1Anchor = { x: pos.x + 60, y: pos.y + 44 };
      if (t >= T.drag2End && t < T.fly2End) {
        const p = easeOutQuart((t - T.drag2End) / (T.fly2End - T.drag2End));
        const pt = quadBezier({ x: mIns.cx, y: mIns.cy }, carry1Anchor, p, -16);
        placeCarry(carry1, pt.x, pt.y, lerp(1.18, 0.92, p), lerp(0, 4, p), Math.min(1, p * 2.5));
      } else if (t >= T.fly2End && t < T.drop1Start) {
        placeCarry(carry1, carry1Anchor.x, carry1Anchor.y, 0.92, 4, 1);
      } else if (t >= T.drop1Start && t < T.drop1End) {
        const p = easeOutQuart((t - T.drop1Start) / (T.drop1End - T.drop1Start));
        const pt = quadBezier(carry1Anchor, ptSlot1, p, -14);
        placeCarry(carry1, pt.x, pt.y, lerp(0.92, 0.85, p), lerp(4, 0, p), 1 - Math.max(0, (p - 0.65) / 0.35));
      } else {
        carry1.style.opacity = "0";
      }

      // Portal form fields & attachment slots
      fieldBusiness.dataset.filled = t >= T.fillBizStart + 120 ? "true" : "false";
      fieldBusiness.dataset.active = t >= T.fillBizStart && t < T.fillBizEnd ? "true" : "false";
      fieldPermit.dataset.filled = t >= T.fillPermStart + 120 ? "true" : "false";
      fieldPermit.dataset.active = t >= T.fillPermStart && t < T.fillPermEnd ? "true" : "false";

      slot0.dataset.attached = t >= T.drop0End - 120 ? "true" : "false";
      slot0.dataset.flash = t >= T.drop0End - 120 && t < T.drop0End + 420 ? "true" : "false";
      slot1.dataset.attached = t >= T.drop1End - 120 ? "true" : "false";
      slot1.dataset.flash = t >= T.drop1End - 120 && t < T.drop1End + 420 ? "true" : "false";

      // Stage & bottom HUD narration
      if (t >= T.readyStart) {
        root.dataset.stage = "ready";
        setStatus("Draft ready for your review");
      } else if (t >= T.drop0Start) {
        root.dataset.stage = "attaching";
        setStatus("Attaching documents…");
      } else if (t >= T.clickPlus2) {
        root.dataset.stage = "filling";
        setStatus("Pre-filling city portal draft…");
      } else if (t >= T.drag2Start) {
        root.dataset.stage = "collecting-insurance";
        setStatus("Collecting Insurance.pdf");
      } else if (t >= T.clickPlus1) {
        root.dataset.stage = "opening-insurance";
        setStatus("Opening Insurance.pdf");
      } else if (t >= T.drag1Prep) {
        root.dataset.stage = "collecting-permit";
        setStatus("Collecting Permit.pdf");
      } else if (t >= T.flagStart) {
        root.dataset.stage = "flagged";
        setStatus("Expires in 28 days");
      } else {
        root.dataset.stage = "checking";
        setStatus("Checking expiration…");
      }
    }

    const timeline = createTimeline({
      element: root,
      controls,
      label: "permit renewal",
      duration: T.duration,
      render,
      renderFinal,
      onRestart: () => {
        overrideStatus = null;
        clearTimeout(submitNoteTimer);
        lastBurstKey = "";
      },
    });

    // Interactive tabs: clicking any tab pauses the demo and shows that tab cleanly
    [tabPermit, tabInsurance, tabPortal].forEach((tabBtn) => {
      tabBtn.addEventListener("click", () => {
        const name = tabBtn.dataset.pTab;
        if (!reducedMotion.matches) timeline.pause();
        setActiveTab(name, true, true);
        setCamera(1, 0, 0);
        cursor.dataset.on = "false";
        marquee.dataset.on = "false";
        carry0.style.opacity = "0";
        carry1.style.opacity = "0";
      });
    });

    // Interactive "Review & submit" nod to human-in-the-loop control
    if (submitBtn) {
      submitBtn.addEventListener("click", () => {
        overrideStatus = "Example draft — you always approve before filing";
        setStatus(overrideStatus);
        clearTimeout(submitNoteTimer);
        submitNoteTimer = setTimeout(() => {
          overrideStatus = null;
          if (root.dataset.stage === "ready") setStatus("Draft ready for your review");
        }, 2600);
      });
    }
  }

  /* ─── 2. Social posts demo (#social) ───────────────────────────────────── */
  function initSocialDemo() {
    const root = document.querySelector('[data-demo="social"]');
    if (!root) return;

    const badge = root.querySelector("[data-social-badge]");
    const captionEl = root.querySelector("[data-social-caption]");
    const statusEl = root.querySelector("[data-social-status]");
    const approveBtn = root.querySelector("[data-social-approve]");
    const fbChip = root.querySelector('[data-channel="facebook"]');
    const igChip = root.querySelector('[data-channel="instagram"]');
    const controls = document.querySelector('[data-controls-for="social"]');

    const FULL_CAPTION =
      "A little later this Saturday. We’ll be open from 10 to 4, then back to our usual hours next week.";

    const T = {
      focus: 1050,
      roll: 1750,
      typeStart: 2650,
      typeEnd: 5250,
      review: 5350,
      approve: 6500,
      publish: 7000,
      fbDone: 7100,
      igDone: 7500,
      published: 7850,
      duration: 8250,
    };

    let lastCaptionLen = FULL_CAPTION.length;

    function setCaptionLength(len) {
      if (len === lastCaptionLen) return;
      lastCaptionLen = len;
      captionEl.textContent = FULL_CAPTION.slice(0, len);
    }

    function renderFinal() {
      root.dataset.stage = "published";
      root.dataset.hour = "10";
      root.dataset.typing = "false";
      root.dataset.resetting = "false";
      badge.textContent = "Updated";
      statusEl.textContent = "Draft ready";
      fbChip.dataset.sent = "true";
      igChip.dataset.sent = "true";
      setCaptionLength(FULL_CAPTION.length);
    }

    function render(t) {
      root.dataset.resetting = "false";

      if (t < T.focus) {
        root.dataset.stage = "reading";
        root.dataset.hour = "9";
        root.dataset.typing = "false";
        badge.textContent = "Usual hours";
        statusEl.textContent = "Reading your update…";
        fbChip.dataset.sent = "false";
        igChip.dataset.sent = "false";
        setCaptionLength(0);
        return;
      }

      if (t < T.roll) {
        root.dataset.stage = "focusing";
        root.dataset.hour = "9";
        root.dataset.typing = "false";
        badge.textContent = "Usual hours";
        statusEl.textContent = "Updating Saturday graphic…";
        setCaptionLength(0);
        return;
      }

      if (t < T.typeStart) {
        root.dataset.stage = "updating";
        root.dataset.hour = "10";
        root.dataset.typing = "false";
        badge.textContent = "Shifted +1 hr";
        statusEl.textContent = "Updating Saturday graphic…";
        setCaptionLength(0);
        return;
      }

      if (t < T.review) {
        root.dataset.stage = "typing";
        root.dataset.hour = "10";
        root.dataset.typing = "true";
        badge.textContent = "Updated";
        statusEl.textContent = "Drafting caption…";
        const p = Math.min(1, (t - T.typeStart) / (T.typeEnd - T.typeStart));
        setCaptionLength(Math.round(p * FULL_CAPTION.length));
        return;
      }

      setCaptionLength(FULL_CAPTION.length);
      root.dataset.hour = "10";
      root.dataset.typing = "false";
      badge.textContent = "Updated";

      if (t < T.approve) {
        root.dataset.stage = "review";
        statusEl.textContent = "Ready for your approval";
        fbChip.dataset.sent = "false";
        igChip.dataset.sent = "false";
        return;
      }

      if (t < T.publish) {
        root.dataset.stage = "approving";
        statusEl.textContent = "Approved";
        fbChip.dataset.sent = "false";
        igChip.dataset.sent = "false";
        return;
      }

      root.dataset.stage = t >= T.published ? "published" : "publishing";
      fbChip.dataset.sent = t >= T.fbDone ? "true" : "false";
      igChip.dataset.sent = t >= T.igDone ? "true" : "false";
    }

    const timeline = createTimeline({
      element: root,
      controls,
      label: "social post",
      duration: T.duration,
      render,
      renderFinal,
    });

    if (approveBtn) {
      approveBtn.addEventListener("click", () => {
        if (root.dataset.stage === "review") {
          timeline.seek(T.approve);
        }
      });
    }
  }

  /* ─── 3. Tax review demo (#expenses) ───────────────────────────────────── */
  function initExpensesDemo() {
    const root = document.querySelector('[data-demo="expenses"]');
    if (!root) return;

    const statusLabel = root.querySelector(".audit-status-label");
    const sumEl = root.querySelector("[data-audit-sum]");
    const row0 = root.querySelector('[data-audit-row="0"]');
    const row1 = root.querySelector('[data-audit-row="1"]');
    const bankPill = root.querySelector('[data-source="bank"]');
    const receiptsPill = root.querySelector('[data-source="receipts"]');
    const filingPill = root.querySelector('[data-source="filing"]');
    const controls = document.querySelector('[data-controls-for="expenses"]');

    const T = {
      find1: 1550,
      count1End: 2350,
      check2: 3450,
      find2: 4300,
      count2End: 5000,
      complete: 5550,
      duration: 5950,
    };

    let lastSumText = "$3,260";
    function setSum(value) {
      const next = formatDollars(value);
      if (next !== lastSumText) {
        lastSumText = next;
        sumEl.textContent = next;
      }
      root.dataset.sumZero = value === 0 ? "true" : "false";
    }

    function renderFinal() {
      root.dataset.stage = "complete";
      root.dataset.scanning = "false";
      root.dataset.resetting = "false";
      root.dataset.sumBump = "false";
      root.style.setProperty("--audit-progress", "1");
      statusLabel.textContent = "Ready for accountant";
      bankPill.dataset.state = "done";
      receiptsPill.dataset.state = "done";
      filingPill.dataset.state = "done";
      row0.dataset.found = "true";
      row0.dataset.flash = "false";
      row1.dataset.found = "true";
      row1.dataset.flash = "false";
      setSum(3260);
    }

    function render(t) {
      root.dataset.resetting = "false";

      // Hairline progress bar smoothly sweeps across 0 -> T.complete
      const scanning = t < T.complete;
      root.dataset.scanning = scanning ? "true" : "false";
      const progress = Math.min(1, t / T.complete);
      root.style.setProperty("--audit-progress", progress.toFixed(4));

      if (t < T.find1) {
        root.dataset.stage = "scanning";
        root.dataset.sumBump = "false";
        statusLabel.textContent = "Checking bank statements…";
        bankPill.dataset.state = "active";
        receiptsPill.dataset.state = "idle";
        filingPill.dataset.state = "active";
        row0.dataset.found = "false";
        row0.dataset.flash = "false";
        row1.dataset.found = "false";
        row1.dataset.flash = "false";
        setSum(0);
        return;
      }

      if (t < T.check2) {
        const countP = easeOutQuart((t - T.find1) / (T.count1End - T.find1));
        root.dataset.stage = "found-1";
        root.dataset.sumBump = t < T.find1 + 360 ? "true" : "false";
        statusLabel.textContent = "1 missed deduction found";
        bankPill.dataset.state = "done";
        receiptsPill.dataset.state = "idle";
        filingPill.dataset.state = "active";
        row0.dataset.found = "true";
        row0.dataset.flash = t < T.find1 + 950 ? "true" : "false";
        row1.dataset.found = "false";
        row1.dataset.flash = "false";
        setSum(2400 * countP);
        return;
      }

      if (t < T.find2) {
        root.dataset.stage = "checking-2";
        root.dataset.sumBump = "false";
        statusLabel.textContent = "Checking vendor receipts…";
        bankPill.dataset.state = "done";
        receiptsPill.dataset.state = "active";
        filingPill.dataset.state = "active";
        row0.dataset.found = "true";
        row0.dataset.flash = "false";
        row1.dataset.found = "false";
        row1.dataset.flash = "false";
        setSum(2400);
        return;
      }

      if (t < T.complete) {
        const countP = easeOutQuart((t - T.find2) / (T.count2End - T.find2));
        root.dataset.stage = "found-2";
        root.dataset.sumBump = t < T.find2 + 360 ? "true" : "false";
        statusLabel.textContent = "2 missed deductions found";
        bankPill.dataset.state = "done";
        receiptsPill.dataset.state = "done";
        filingPill.dataset.state = "active";
        row0.dataset.found = "true";
        row0.dataset.flash = "false";
        row1.dataset.found = "true";
        row1.dataset.flash = t < T.find2 + 950 ? "true" : "false";
        setSum(2400 + 860 * countP);
        return;
      }

      // Complete hold
      root.dataset.stage = "complete";
      root.dataset.sumBump = "false";
      statusLabel.textContent = "Ready for accountant";
      bankPill.dataset.state = "done";
      receiptsPill.dataset.state = "done";
      filingPill.dataset.state = "done";
      row0.dataset.found = "true";
      row0.dataset.flash = "false";
      row1.dataset.found = "true";
      row1.dataset.flash = "false";
      setSum(3260);
    }

    createTimeline({
      element: root,
      controls,
      label: "expense review",
      duration: T.duration,
      render,
      renderFinal,
    });

    // Subtle source cross-highlighting when hovering a matched deduction row
    [row0, row1].forEach((row) => {
      const ref = row.dataset.sourceRef;
      const pill = root.querySelector(`[data-source="${ref}"]`);
      if (!pill) return;
      row.addEventListener("mouseenter", () => {
        if (row.dataset.found === "true") pill.dataset.highlight = "true";
      });
      row.addEventListener("mouseleave", () => {
        pill.dataset.highlight = "false";
      });
    });
  }

  initScrollReveals();
  initPermitDemo();
  initSocialDemo();
  initExpensesDemo();
})();
