export interface ElementMotion {
  preset: string;
  duration: string;
  delay: string;
  easing: string;
  trigger: string;
}

export const MOTION_PRESET_OPTIONS = [
  { value: "", label: "Tidak ada" },
  { value: "fade-in", label: "Fade In" },
  { value: "fade-up", label: "Fade Up" },
  { value: "fade-down", label: "Fade Down" },
  { value: "slide-left", label: "Slide Left" },
  { value: "slide-right", label: "Slide Right" },
  { value: "scale-in", label: "Zoom / Scale In" },
  { value: "blur-in", label: "Blur Reveal" },
  { value: "spring-up", label: "Spring Up" },
  { value: "spring-down", label: "Spring Down" },
  { value: "spring-scale", label: "Spring Pop" },
  { value: "clip-up", label: "Clip Wipe Up" },
  { value: "clip-left", label: "Clip Wipe Left" },
  { value: "marquee", label: "Marquee Ticker (Loop)" },
  { value: "parallax", label: "Parallax Scroll" },
  { value: "float", label: "Float (Loop)" },
  { value: "pulse", label: "Pulse (Loop)" },
  { value: "spin", label: "Spin (Loop)" },
] as const;

export const MOTION_TRIGGER_OPTIONS = [
  { value: "scroll", label: "Saat terlihat (Scroll)" },
  { value: "load", label: "Saat halaman dimuat" },
  { value: "hover", label: "Saat hover" },
] as const;

export const MOTION_EASING_OPTIONS = [
  { value: "cubic-bezier(0.22, 1, 0.36, 1)", label: "Smooth Ease Out" },
  { value: "cubic-bezier(0.22, 1.28, 0.36, 1)", label: "Spring Overshoot" },
  { value: "cubic-bezier(0.16, 1, 0.3, 1)", label: "Framer Expo Out" },
  { value: "ease-out", label: "Ease Out" },
  { value: "ease-in-out", label: "Ease In-Out" },
  { value: "linear", label: "Linear" },
] as const;

export const MOTION_BASE_CSS = `
@keyframes veMotionFadeIn { from { opacity: 0; } to { opacity: 1; } }
@keyframes veMotionFadeUp { from { opacity: 0; transform: translate3d(0, 28px, 0); } to { opacity: 1; transform: translate3d(0, 0, 0); } }
@keyframes veMotionFadeDown { from { opacity: 0; transform: translate3d(0, -28px, 0); } to { opacity: 1; transform: translate3d(0, 0, 0); } }
@keyframes veMotionSlideLeft { from { opacity: 0; transform: translate3d(36px, 0, 0); } to { opacity: 1; transform: translate3d(0, 0, 0); } }
@keyframes veMotionSlideRight { from { opacity: 0; transform: translate3d(-36px, 0, 0); } to { opacity: 1; transform: translate3d(0, 0, 0); } }
@keyframes veMotionScaleIn { from { opacity: 0; transform: scale(0.92); } to { opacity: 1; transform: scale(1); } }
@keyframes veMotionBlurIn { from { opacity: 0; filter: blur(12px); transform: translate3d(0, 14px, 0); } to { opacity: 1; filter: blur(0px); transform: translate3d(0, 0, 0); } }
@keyframes veMotionSpringUp { 0% { opacity: 0; transform: translate3d(0, 44px, 0) scale(0.97); } 65% { opacity: 1; transform: translate3d(0, -5px, 0) scale(1.01); } 100% { opacity: 1; transform: translate3d(0, 0, 0) scale(1); } }
@keyframes veMotionSpringDown { 0% { opacity: 0; transform: translate3d(0, -44px, 0) scale(0.97); } 65% { opacity: 1; transform: translate3d(0, 5px, 0) scale(1.01); } 100% { opacity: 1; transform: translate3d(0, 0, 0) scale(1); } }
@keyframes veMotionSpringScale { 0% { opacity: 0; transform: scale(0.84); } 65% { opacity: 1; transform: scale(1.03); } 100% { opacity: 1; transform: scale(1); } }
@keyframes veMotionClipUp { from { opacity: 0; clip-path: inset(100% 0 0 0); transform: translate3d(0, 18px, 0); } to { opacity: 1; clip-path: inset(0 0 0 0); transform: translate3d(0, 0, 0); } }
@keyframes veMotionClipLeft { from { opacity: 0; clip-path: inset(0 0 0 100%); transform: translate3d(18px, 0, 0); } to { opacity: 1; clip-path: inset(0 0 0 0); transform: translate3d(0, 0, 0); } }
@keyframes veMotionFloat { 0%, 100% { transform: translate3d(0, 0, 0); } 50% { transform: translate3d(0, -10px, 0); } }
@keyframes veMotionPulse { 0%, 100% { transform: scale(1); opacity: 1; } 50% { transform: scale(1.04); opacity: 0.85; } }
@keyframes veMotionSpin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }

html[data-ve-mode="editing"] [data-motion]:not(.ve-motion-replaying) {
  opacity: 1 !important;
  filter: none !important;
  clip-path: none !important;
}

html:not([data-ve-mode="editing"]) [data-motion="fade-in"]:not([data-motion-trigger="hover"]):not([data-motion-state="visible"]) { opacity: 0 !important; }
html:not([data-ve-mode="editing"]) [data-motion="fade-up"]:not([data-motion-trigger="hover"]):not([data-motion-state="visible"]) { opacity: 0 !important; transform: translate3d(0, 28px, 0) !important; }
html:not([data-ve-mode="editing"]) [data-motion="fade-down"]:not([data-motion-trigger="hover"]):not([data-motion-state="visible"]) { opacity: 0 !important; transform: translate3d(0, -28px, 0) !important; }
html:not([data-ve-mode="editing"]) [data-motion="slide-left"]:not([data-motion-trigger="hover"]):not([data-motion-state="visible"]) { opacity: 0 !important; transform: translate3d(36px, 0, 0) !important; }
html:not([data-ve-mode="editing"]) [data-motion="slide-right"]:not([data-motion-trigger="hover"]):not([data-motion-state="visible"]) { opacity: 0 !important; transform: translate3d(-36px, 0, 0) !important; }
html:not([data-ve-mode="editing"]) [data-motion="scale-in"]:not([data-motion-trigger="hover"]):not([data-motion-state="visible"]) { opacity: 0 !important; transform: scale(0.92) !important; }
html:not([data-ve-mode="editing"]) [data-motion="blur-in"]:not([data-motion-trigger="hover"]):not([data-motion-state="visible"]) { opacity: 0 !important; filter: blur(12px) !important; transform: translate3d(0, 14px, 0) !important; }
html:not([data-ve-mode="editing"]) [data-motion="spring-up"]:not([data-motion-trigger="hover"]):not([data-motion-state="visible"]) { opacity: 0 !important; transform: translate3d(0, 44px, 0) scale(0.97) !important; }
html:not([data-ve-mode="editing"]) [data-motion="spring-down"]:not([data-motion-trigger="hover"]):not([data-motion-state="visible"]) { opacity: 0 !important; transform: translate3d(0, -44px, 0) scale(0.97) !important; }
html:not([data-ve-mode="editing"]) [data-motion="spring-scale"]:not([data-motion-trigger="hover"]):not([data-motion-state="visible"]) { opacity: 0 !important; transform: scale(0.84) !important; }
html:not([data-ve-mode="editing"]) [data-motion="clip-up"]:not([data-motion-trigger="hover"]):not([data-motion-state="visible"]) { opacity: 0 !important; clip-path: inset(100% 0 0 0) !important; transform: translate3d(0, 18px, 0) !important; }
html:not([data-ve-mode="editing"]) [data-motion="clip-left"]:not([data-motion-trigger="hover"]):not([data-motion-state="visible"]) { opacity: 0 !important; clip-path: inset(0 0 0 100%) !important; transform: translate3d(18px, 0, 0) !important; }

html:not([data-ve-mode="editing"]) [data-motion][data-motion-state="visible"]:not([data-motion-trigger="hover"]):not([data-motion="marquee"]):not([data-motion="parallax"]) {
  transition-property: opacity, transform, filter, clip-path;
  transition-duration: var(--ve-motion-duration, 650ms);
  transition-delay: var(--ve-motion-delay, 0ms);
  transition-timing-function: var(--ve-motion-easing, cubic-bezier(0.22, 1, 0.36, 1));
}
html:not([data-ve-mode="editing"]) [data-motion="spring-up"][data-motion-state="visible"]:not([data-motion-trigger="hover"]),
html:not([data-ve-mode="editing"]) [data-motion="spring-down"][data-motion-state="visible"]:not([data-motion-trigger="hover"]),
html:not([data-ve-mode="editing"]) [data-motion="spring-scale"][data-motion-state="visible"]:not([data-motion-trigger="hover"]) {
  transition-timing-function: var(--ve-motion-easing, cubic-bezier(0.22, 1.28, 0.36, 1));
}

[data-motion][data-motion-trigger="hover"] {
  transition: transform var(--ve-motion-duration, 350ms) var(--ve-motion-easing, cubic-bezier(0.22, 1, 0.36, 1)) var(--ve-motion-delay, 0ms),
              opacity var(--ve-motion-duration, 350ms) var(--ve-motion-easing, cubic-bezier(0.22, 1, 0.36, 1)) var(--ve-motion-delay, 0ms),
              filter var(--ve-motion-duration, 350ms) var(--ve-motion-easing, cubic-bezier(0.22, 1, 0.36, 1)) var(--ve-motion-delay, 0ms);
}
[data-motion="fade-up"][data-motion-trigger="hover"]:hover,
[data-motion="spring-up"][data-motion-trigger="hover"]:hover { transform: translate3d(0, -6px, 0); }
[data-motion="fade-down"][data-motion-trigger="hover"]:hover,
[data-motion="spring-down"][data-motion-trigger="hover"]:hover { transform: translate3d(0, 6px, 0); }
[data-motion="slide-left"][data-motion-trigger="hover"]:hover { transform: translate3d(-8px, 0, 0); }
[data-motion="slide-right"][data-motion-trigger="hover"]:hover { transform: translate3d(8px, 0, 0); }
[data-motion="scale-in"][data-motion-trigger="hover"]:hover,
[data-motion="spring-scale"][data-motion-trigger="hover"]:hover { transform: scale(1.04); }
[data-motion="fade-in"][data-motion-trigger="hover"]:hover { opacity: 0.85; }
[data-motion="blur-in"][data-motion-trigger="hover"]:hover { filter: blur(2px); opacity: 0.92; }

html:not([data-ve-mode="editing"]) [data-motion="float"] { animation: veMotionFloat var(--ve-motion-duration, 3200ms) ease-in-out var(--ve-motion-delay, 0ms) infinite; }
html:not([data-ve-mode="editing"]) [data-motion="pulse"] { animation: veMotionPulse var(--ve-motion-duration, 2400ms) ease-in-out var(--ve-motion-delay, 0ms) infinite; }
html:not([data-ve-mode="editing"]) [data-motion="spin"] { animation: veMotionSpin var(--ve-motion-duration, 4000ms) linear var(--ve-motion-delay, 0ms) infinite; }

.ve-motion-replaying[data-motion="fade-in"] { animation: veMotionFadeIn var(--ve-motion-duration, 650ms) var(--ve-motion-easing, cubic-bezier(0.22, 1, 0.36, 1)) var(--ve-motion-delay, 0ms) 1 both !important; }
.ve-motion-replaying[data-motion="fade-up"] { animation: veMotionFadeUp var(--ve-motion-duration, 650ms) var(--ve-motion-easing, cubic-bezier(0.22, 1, 0.36, 1)) var(--ve-motion-delay, 0ms) 1 both !important; }
.ve-motion-replaying[data-motion="fade-down"] { animation: veMotionFadeDown var(--ve-motion-duration, 650ms) var(--ve-motion-easing, cubic-bezier(0.22, 1, 0.36, 1)) var(--ve-motion-delay, 0ms) 1 both !important; }
.ve-motion-replaying[data-motion="slide-left"] { animation: veMotionSlideLeft var(--ve-motion-duration, 650ms) var(--ve-motion-easing, cubic-bezier(0.22, 1, 0.36, 1)) var(--ve-motion-delay, 0ms) 1 both !important; }
.ve-motion-replaying[data-motion="slide-right"] { animation: veMotionSlideRight var(--ve-motion-duration, 650ms) var(--ve-motion-easing, cubic-bezier(0.22, 1, 0.36, 1)) var(--ve-motion-delay, 0ms) 1 both !important; }
.ve-motion-replaying[data-motion="scale-in"] { animation: veMotionScaleIn var(--ve-motion-duration, 650ms) var(--ve-motion-easing, cubic-bezier(0.22, 1, 0.36, 1)) var(--ve-motion-delay, 0ms) 1 both !important; }
.ve-motion-replaying[data-motion="blur-in"] { animation: veMotionBlurIn var(--ve-motion-duration, 650ms) var(--ve-motion-easing, cubic-bezier(0.22, 1, 0.36, 1)) var(--ve-motion-delay, 0ms) 1 both !important; }
.ve-motion-replaying[data-motion="spring-up"] { animation: veMotionSpringUp var(--ve-motion-duration, 800ms) cubic-bezier(0.22, 1, 0.36, 1) var(--ve-motion-delay, 0ms) 1 both !important; }
.ve-motion-replaying[data-motion="spring-down"] { animation: veMotionSpringDown var(--ve-motion-duration, 800ms) cubic-bezier(0.22, 1, 0.36, 1) var(--ve-motion-delay, 0ms) 1 both !important; }
.ve-motion-replaying[data-motion="spring-scale"] { animation: veMotionSpringScale var(--ve-motion-duration, 700ms) cubic-bezier(0.22, 1, 0.36, 1) var(--ve-motion-delay, 0ms) 1 both !important; }
.ve-motion-replaying[data-motion="clip-up"] { animation: veMotionClipUp var(--ve-motion-duration, 700ms) var(--ve-motion-easing, cubic-bezier(0.22, 1, 0.36, 1)) var(--ve-motion-delay, 0ms) 1 both !important; }
.ve-motion-replaying[data-motion="clip-left"] { animation: veMotionClipLeft var(--ve-motion-duration, 700ms) var(--ve-motion-easing, cubic-bezier(0.22, 1, 0.36, 1)) var(--ve-motion-delay, 0ms) 1 both !important; }
.ve-motion-replaying[data-motion="float"] { animation: veMotionFloat var(--ve-motion-duration, 1800ms) ease-in-out var(--ve-motion-delay, 0ms) 1 both !important; }
.ve-motion-replaying[data-motion="pulse"] { animation: veMotionPulse var(--ve-motion-duration, 1200ms) ease-in-out var(--ve-motion-delay, 0ms) 1 both !important; }
.ve-motion-replaying[data-motion="spin"] { animation: veMotionSpin var(--ve-motion-duration, 1400ms) linear var(--ve-motion-delay, 0ms) 1 both !important; }

[data-ve-dd-open="true"] > .w-dropdown-list {
  display: block !important;
  opacity: 1 !important;
  visibility: visible !important;
}
.w-nav-menu[data-ve-nav-open="true"] {
  display: block !important;
  opacity: 1 !important;
  visibility: visible !important;
}
`.trim();

export const MOTION_RUNTIME_SCRIPT = `
(function () {
  if (window.__kanvasMotionInit) return;
  window.__kanvasMotionInit = true;

  var activeMarquees = [];
  var parallaxHandler = null;
  var scrollObserver = null;
  var scrollFallbackHandler = null;

  function applyVars(el) {
    var dur = el.getAttribute("data-motion-duration");
    var delay = el.getAttribute("data-motion-delay");
    var easing = el.getAttribute("data-motion-easing");
    if (dur) {
      el.style.setProperty("--ve-motion-duration", /^\\d+$/.test(dur) ? dur + "ms" : dur);
    }
    if (delay) {
      el.style.setProperty("--ve-motion-delay", /^\\d+$/.test(delay) ? delay + "ms" : delay);
    }
    if (easing) {
      el.style.setProperty("--ve-motion-easing", easing);
    }
  }

  function stopMarquees() {
    while (activeMarquees.length > 0) {
      var anim = activeMarquees.pop();
      try { anim.cancel(); } catch (e) {}
    }
  }

  function stopParallax() {
    if (parallaxHandler) {
      window.removeEventListener("scroll", parallaxHandler);
      parallaxHandler = null;
    }
  }

  function stopScrollReveal() {
    if (scrollObserver) {
      try { scrollObserver.disconnect(); } catch (e) {}
      scrollObserver = null;
    }
    if (scrollFallbackHandler) {
      window.removeEventListener("scroll", scrollFallbackHandler);
      scrollFallbackHandler = null;
    }
  }

  function startMarquee(el, iterations) {
    if (typeof el.animate !== "function") return;
    var dur = parseInt(el.getAttribute("data-motion-duration") || "28000", 10);
    if (!Number.isFinite(dur) || dur < 1000) dur = 28000;
    var children = Array.prototype.slice.call(el.children || []);
    var distance = 0;
    if (children.length >= 2) {
      var half = Math.floor(children.length / 2);
      var firstRect = children[0].getBoundingClientRect();
      var halfRect = children[half].getBoundingClientRect();
      distance = Math.abs(halfRect.left - firstRect.left);
    }
    if (!distance || distance < 40) {
      distance = Math.max(240, Math.round((el.scrollWidth || 800) / 2));
    }
    var dir = el.getAttribute("data-motion-direction") === "reverse" ? 1 : -1;
    var anim = el.animate(
      [
        { transform: "translate3d(0px, 0px, 0px)" },
        { transform: "translate3d(" + (dir * distance) + "px, 0px, 0px)" }
      ],
      { duration: dur, iterations: iterations || Infinity, easing: "linear" }
    );
    activeMarquees.push(anim);
    return anim;
  }

  function playSpringKeyframes(el) {
    var raw = el.getAttribute("data-motion-spring");
    if (!raw || typeof el.animate !== "function") return false;
    try {
      var s = JSON.parse(raw);
      var x = typeof s.x === "number" ? s.x : 0;
      var y = typeof s.y === "number" ? s.y : 0;
      var sc = typeof s.scale === "number" ? s.scale : 1;
      var rot = typeof s.rotate === "number" ? s.rotate : 0;
      var op = typeof s.opacity === "number" ? s.opacity : 0;
      var dur = parseInt(el.getAttribute("data-motion-duration") || "750", 10) || 750;
      var delay = parseInt(el.getAttribute("data-motion-delay") || "0", 10) || 0;
      var startTransform = "translate3d(" + x + "px, " + y + "px, 0) scale(" + sc + ") rotate(" + rot + "deg)";
      var easing = el.getAttribute("data-motion-easing") || "cubic-bezier(0.22, 1.24, 0.36, 1)";
      el.animate(
        [
          { opacity: op, transform: startTransform },
          { opacity: 1, transform: "translate3d(0px, 0px, 0) scale(1) rotate(0deg)" }
        ],
        { duration: dur, delay: delay, easing: easing, fill: "both" }
      );
      return true;
    } catch (e) {
      return false;
    }
  }

  function startParallax(els) {
    if (!els.length) return;
    var ticking = false;
    function update() {
      ticking = false;
      if (document.documentElement.getAttribute("data-ve-mode") === "editing") return;
      var vh = window.innerHeight || 800;
      for (var i = 0; i < els.length; i++) {
        var el = els[i];
        if (!el.isConnected) continue;
        var speed = parseFloat(el.getAttribute("data-motion-speed") || "-0.15");
        if (!Number.isFinite(speed)) speed = -0.15;
        var rect = el.getBoundingClientRect();
        var centerOffset = (rect.top + rect.height * 0.5) - vh * 0.5;
        var shift = Math.max(-90, Math.min(90, Math.round(centerOffset * speed * 10) / 10));
        el.style.transform = "translate3d(0px, " + shift + "px, 0px)";
      }
    }
    parallaxHandler = function () {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    };
    window.addEventListener("scroll", parallaxHandler, { passive: true });
    update();
  }

  function applyStaggers() {
    var containers = Array.prototype.slice.call(document.querySelectorAll("[data-motion-stagger]"));
    containers.forEach(function (container) {
      var step = parseInt(container.getAttribute("data-motion-stagger") || "80", 10) || 80;
      var kids = Array.prototype.slice.call(container.querySelectorAll("[data-motion]"));
      kids.forEach(function (kid, idx) {
        if (!kid.getAttribute("data-motion-delay")) {
          kid.style.setProperty("--ve-motion-delay", (idx * step) + "ms");
        }
      });
    });
  }

  function initMotion() {
    var mode = document.documentElement.getAttribute("data-ve-mode");
    stopMarquees();
    stopParallax();
    stopScrollReveal();

    var els = Array.prototype.slice.call(document.querySelectorAll("[data-motion]"));
    els.forEach(applyVars);
    applyStaggers();

    if (mode === "editing") {
      els.forEach(function (el) {
        if (el.getAttribute("data-motion") === "parallax") {
          el.style.removeProperty("transform");
        }
      });
      return;
    }

    var vh = window.innerHeight || 800;
    var toObserve = [];
    var parallaxEls = [];

    els.forEach(function (el) {
      var preset = el.getAttribute("data-motion") || "";
      if (preset === "marquee") {
        el.setAttribute("data-motion-state", "visible");
        startMarquee(el, Infinity);
        return;
      }
      if (preset === "parallax") {
        el.setAttribute("data-motion-state", "visible");
        parallaxEls.push(el);
        return;
      }
      var trig = el.getAttribute("data-motion-trigger") || "scroll";
      if (trig === "hover") return;
      var rect = el.getBoundingClientRect();
      if (trig === "load" || (rect.top < vh * 0.98 && rect.bottom > 0)) {
        requestAnimationFrame(function () {
          requestAnimationFrame(function () {
            el.setAttribute("data-motion-state", "visible");
            playSpringKeyframes(el);
          });
        });
      } else {
        toObserve.push(el);
      }
    });

    if (parallaxEls.length > 0) {
      startParallax(parallaxEls);
    }

    function revealVisiblePending() {
      var curVh = window.innerHeight || 800;
      var remaining = [];
      for (var i = 0; i < toObserve.length; i++) {
        var el = toObserve[i];
        if (!el.isConnected) continue;
        var rect = el.getBoundingClientRect();
        if (rect.top < curVh * 0.96 && rect.bottom > -40) {
          el.setAttribute("data-motion-state", "visible");
          playSpringKeyframes(el);
        } else {
          remaining.push(el);
        }
      }
      toObserve = remaining;
      if (toObserve.length === 0) {
        stopScrollReveal();
      }
    }

    if (toObserve.length > 0 && "IntersectionObserver" in window) {
      scrollObserver = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              entry.target.setAttribute("data-motion-state", "visible");
              playSpringKeyframes(entry.target);
              if (scrollObserver) scrollObserver.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.01, rootMargin: "0px 0px -16px 0px" }
      );
      toObserve.forEach(function (el) { scrollObserver.observe(el); });
      scrollFallbackHandler = function () { revealVisiblePending(); };
      window.addEventListener("scroll", scrollFallbackHandler, { passive: true });
    } else {
      toObserve.forEach(function (el) {
        el.setAttribute("data-motion-state", "visible");
      });
    }
  }

  function replayAllMotion() {
    var els = Array.prototype.slice.call(document.querySelectorAll("[data-motion]"));
    var vh = window.innerHeight || 800;
    stopMarquees();
    els.forEach(function (el) {
      applyVars(el);
      var preset = el.getAttribute("data-motion") || "";
      if (preset === "marquee") {
        startMarquee(el, 1);
        return;
      }
      if (preset === "parallax") return;
      var rect = el.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > vh * 1.15) return;
      if (!playSpringKeyframes(el)) {
        el.classList.remove("ve-motion-replaying");
        void el.offsetWidth;
        el.classList.add("ve-motion-replaying");
        var dur = parseInt(el.getAttribute("data-motion-duration") || "650", 10) || 650;
        var delay = parseInt(el.getAttribute("data-motion-delay") || "0", 10) || 0;
        window.setTimeout(function () {
          if (el && el.isConnected) el.classList.remove("ve-motion-replaying");
        }, Math.min(8000, dur + delay + 180));
      }
    });
  }

  function initWidgets() {
    document.addEventListener("click", function (ev) {
      if (document.documentElement.getAttribute("data-ve-mode") === "editing") return;
      var target = ev.target && ev.target.closest ? ev.target : null;
      if (!target) return;

      var ddToggle = target.closest(".w-dropdown-toggle");
      if (ddToggle) {
        var dd = ddToggle.closest(".w-dropdown");
        if (dd) {
          ev.preventDefault();
          var open = dd.getAttribute("data-ve-dd-open") === "true";
          dd.setAttribute("data-ve-dd-open", open ? "false" : "true");
          ddToggle.classList.toggle("w--open", !open);
          var list = dd.querySelector(".w-dropdown-list");
          if (list) list.classList.toggle("w--open", !open);
          return;
        }
      }

      var tabLink = target.closest(".w-tab-link");
      if (tabLink) {
        var tabs = tabLink.closest(".w-tabs");
        if (tabs) {
          ev.preventDefault();
          var links = Array.prototype.slice.call(tabs.querySelectorAll(".w-tab-link"));
          var panes = Array.prototype.slice.call(tabs.querySelectorAll(".w-tab-pane"));
          var idx = links.indexOf(tabLink);
          if (idx >= 0) {
            links.forEach(function (l, i) { l.classList.toggle("w--current", i === idx); });
            panes.forEach(function (p, i) {
              p.classList.toggle("w--tab-active", i === idx);
              p.style.display = i === idx ? "block" : "none";
              if (i === idx) p.style.opacity = "1";
            });
          }
          return;
        }
      }

      var sliderBtn = target.closest(".w-slider-arrow-left, .w-slider-arrow-right, .w-slider-dot");
      if (sliderBtn) {
        var slider = sliderBtn.closest(".w-slider");
        if (slider) {
          ev.preventDefault();
          var slides = Array.prototype.slice.call(slider.querySelectorAll(".w-slide"));
          var dots = Array.prototype.slice.call(slider.querySelectorAll(".w-slider-dot"));
          if (slides.length > 0) {
            var cur = slides.findIndex(function (s) {
              return s.style.visibility === "visible" || (s.style.opacity === "1" && s.style.display !== "none");
            });
            if (cur < 0) cur = 0;
            var next = cur;
            if (sliderBtn.classList.contains("w-slider-dot")) {
              var dotIdx = dots.indexOf(sliderBtn);
              if (dotIdx >= 0) next = dotIdx;
            } else if (sliderBtn.classList.contains("w-slider-arrow-right")) {
              next = (cur + 1) % slides.length;
            } else {
              next = (cur - 1 + slides.length) % slides.length;
            }
            slides.forEach(function (s, i) {
              s.style.opacity = i === next ? "1" : "0";
              s.style.visibility = i === next ? "visible" : "hidden";
              s.style.display = i === next ? "inline-block" : "none";
              s.style.transform = "translateX(0px)";
            });
            dots.forEach(function (d, i) { d.classList.toggle("w-active", i === next); });
          }
          return;
        }
      }

      var navBtn = target.closest(".w-nav-button");
      if (navBtn) {
        var nav = navBtn.closest(".w-nav");
        if (nav) {
          ev.preventDefault();
          var menu = nav.querySelector(".w-nav-menu");
          if (menu) {
            var isOpen = menu.getAttribute("data-ve-nav-open") === "true";
            menu.setAttribute("data-ve-nav-open", isOpen ? "false" : "true");
            navBtn.classList.toggle("w--open", !isOpen);
          }
        }
      }
    });
  }

  window.__kanvasInitMotion = initMotion;
  window.__kanvasReplayAllMotion = replayAllMotion;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      initMotion();
      initWidgets();
    });
  } else {
    initMotion();
    initWidgets();
  }
})();
`.trim();

export function hasMotionFeatures(html: string): boolean {
  return /\b(?:data-motion|data-motion-widget|w-dropdown|w-tabs|w-slider|w-nav)\b/i.test(
    html,
  );
}
