/**
 * Don't Fuck With Scroll — Main World Protection Engine
 * Runs at document_start in the page's JavaScript context (world: "MAIN")
 * before scroll-jacking libraries can attach listeners or lock native scrolling.
 */
(() => {
  'use strict';

  if (window.__DFWS_INSTALLED__) return;
  window.__DFWS_INSTALLED__ = true;

  const CACHE_KEY = '__dfws_cfg_v1__';
  const STYLE_ID = '__dfws_style__';
  const EVENT_CONFIG = 'dfws:config';
  const EVENT_STATS = 'dfws:stats';
  const EVENT_READY = 'dfws:ready';

  const WHEEL_EVENTS = new Set(['wheel', 'mousewheel', 'DOMMouseScroll']);
  const SCROLL_KEYS = new Set([
    'ArrowUp',
    'ArrowDown',
    'PageUp',
    'PageDown',
    'Home',
    'End',
    ' ',
    'Spacebar',
  ]);

  const INTERACTIVE_SELECTOR = [
    'canvas',
    'input[type="number"]',
    'select',
    '.mapboxgl-canvas',
    '.mapboxgl-map',
    '.leaflet-container',
    '.gm-style',
    '.ol-viewport',
    '.cesium-viewer',
    '.monaco-editor',
    '.CodeMirror',
    '.cm-editor',
    '[role="application"]',
    '[data-dfws-allow]',
  ].join(',');

  const EDITABLE_SELECTOR = [
    'input',
    'textarea',
    'select',
    'button',
    'a[href]',
    '[contenteditable=""]',
    '[contenteditable="true"]',
    '[contenteditable="plaintext-only"]',
    '[role="textbox"]',
    '[role="combobox"]',
    '[role="listbox"]',
    '[role="menu"]',
    '[role="menubar"]',
    '[role="slider"]',
    '[role="spinbutton"]',
    '[role="tab"]',
    '[role="tablist"]',
    '[role="tree"]',
    '[role="grid"]',
    '[role="application"]',
    '[role="dialog"]',
  ].join(',');

  const defaultConfig = {
    enabled: true,
    blockWheel: true,
    blockProgrammatic: true,
    blockCss: true,
    blockKeyboard: true,
    respectInteractive: true,
  };

  let config = loadCachedConfig();

  const stats = {
    total: 0,
    wheel: 0,
    programmatic: 0,
    keyboard: 0,
    css: 0,
  };

  let statsTimer = null;
  let lastUserScrollTs = -Infinity;
  let lastUserClickTs = -Infinity;

  function loadCachedConfig() {
    try {
      const raw = window.sessionStorage.getItem(CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return { ...defaultConfig, ...parsed };
      }
    } catch {
      // Sandboxed frames or disabled storage
    }
    return { ...defaultConfig };
  }

  function saveCachedConfig(cfg) {
    try {
      window.sessionStorage.setItem(CACHE_KEY, JSON.stringify(cfg));
    } catch {
      // Ignore storage errors
    }
  }

  function scheduleStatsEmit() {
    if (statsTimer !== null) return;
    statsTimer = window.setTimeout(() => {
      statsTimer = null;
      try {
        document.dispatchEvent(
          new CustomEvent(EVENT_STATS, {
            detail: JSON.stringify(stats),
          })
        );
      } catch {
        // Ignore if document unavailable
      }
    }, 200);
  }

  function recordBlock(category) {
    stats.total += 1;
    if (category in stats) {
      stats[category] += 1;
    }
    scheduleStatsEmit();
  }

  function isGlobalTarget(target) {
    return (
      target === window ||
      target === document ||
      target === document.documentElement ||
      target === document.body
    );
  }

  function isInteractiveTarget(target) {
    if (!target || target === window || target === document) return false;
    const el = target instanceof Element ? target : target.parentElement;
    if (!el || typeof el.closest !== 'function') return false;
    return Boolean(el.closest(INTERACTIVE_SELECTOR));
  }

  function isEditableTarget(target) {
    const active = document.activeElement;
    const candidates = [target, active];
    for (const node of candidates) {
      if (!node || node === window || node === document || node === document.body || node === document.documentElement) {
        continue;
      }
      const el = node instanceof Element ? node : node.parentElement;
      if (el && typeof el.closest === 'function' && el.closest(EDITABLE_SELECTOR)) {
        return true;
      }
    }
    return false;
  }

  // ---------------------------------------------------------------------------
  // 1. Track genuine user scroll & click intent (using original addEventListener)
  // ---------------------------------------------------------------------------
  const origAddEventListener = EventTarget.prototype.addEventListener;
  const origPreventDefault = Event.prototype.preventDefault;

  origAddEventListener.call(
    window,
    'wheel',
    () => {
      lastUserScrollTs = performance.now();
    },
    { capture: true, passive: true }
  );

  origAddEventListener.call(
    window,
    'touchmove',
    () => {
      lastUserScrollTs = performance.now();
    },
    { capture: true, passive: true }
  );

  const markUserClick = () => {
    lastUserClickTs = performance.now();
  };
  origAddEventListener.call(window, 'pointerdown', markUserClick, { capture: true, passive: true });
  origAddEventListener.call(window, 'click', markUserClick, { capture: true, passive: true });
  origAddEventListener.call(window, 'hashchange', markUserClick, { capture: true, passive: true });

  // ---------------------------------------------------------------------------
  // 2. Patch EventTarget.prototype.addEventListener to force passive wheel listeners
  // ---------------------------------------------------------------------------
  EventTarget.prototype.addEventListener = function patchedAddEventListener(type, listener, options) {
    if (config.enabled && config.blockWheel && WHEEL_EVENTS.has(type)) {
      const allowInteractive = config.respectInteractive && isInteractiveTarget(this);
      if (!allowInteractive) {
        let wantsNonPassive = false;
        let nextOptions;

        if (typeof options === 'boolean') {
          nextOptions = { capture: options, passive: true };
          wantsNonPassive = false;
        } else if (options && typeof options === 'object') {
          wantsNonPassive = options.passive === false;
          nextOptions = { ...options, passive: true };
        } else {
          nextOptions = { passive: true };
        }

        if (wantsNonPassive) {
          recordBlock('wheel');
        }
        return origAddEventListener.call(this, type, listener, nextOptions);
      }
    }

    return origAddEventListener.call(this, type, listener, options);
  };

  // ---------------------------------------------------------------------------
  // 3. Patch Event.prototype.preventDefault to stop wheel/keyboard hijacking
  // ---------------------------------------------------------------------------
  Event.prototype.preventDefault = function patchedPreventDefault() {
    if (!config.enabled) {
      return origPreventDefault.call(this);
    }

    // Wheel / mousewheel hijacking (including inline onwheel handlers)
    if (config.blockWheel && WHEEL_EVENTS.has(this.type)) {
      // Preserve pinch-to-zoom and Ctrl/Cmd + wheel zoom
      if (this.ctrlKey || this.metaKey) {
        return origPreventDefault.call(this);
      }
      if (config.respectInteractive && isInteractiveTarget(this.target)) {
        return origPreventDefault.call(this);
      }
      recordBlock('wheel');
      return undefined;
    }

    // Keyboard scroll hijacking
    if (config.blockKeyboard && this.type === 'keydown') {
      if (
        SCROLL_KEYS.has(this.key) &&
        !this.ctrlKey &&
        !this.metaKey &&
        !this.altKey &&
        !isEditableTarget(this.target)
      ) {
        recordBlock('keyboard');
        return undefined;
      }
    }

    return origPreventDefault.call(this);
  };

  // ---------------------------------------------------------------------------
  // 4. Patch programmatic scroll APIs (fight smooth-scroll rAF loops & behavior:smooth)
  // ---------------------------------------------------------------------------
  function shouldBlockProgrammaticScroll(target) {
    if (!config.enabled || !config.blockProgrammatic) return false;
    const isRootScroller =
      target === window ||
      target === document.scrollingElement ||
      target === document.documentElement ||
      target === document.body;

    if (!isRootScroller) return false;

    const now = performance.now();
    const recentlyScrolled = now - lastUserScrollTs < 250;
    const recentlyClicked = now - lastUserClickTs < 350;
    return recentlyScrolled && !recentlyClicked;
  }

  function sanitizeScrollArgs(args) {
    if (!config.enabled || !config.blockCss) return args;
    if (args.length === 1 && args[0] && typeof args[0] === 'object' && args[0].behavior === 'smooth') {
      recordBlock('css');
      return [{ ...args[0], behavior: 'auto' }];
    }
    return args;
  }

  function wrapWindowScrollMethod(name) {
    const orig = window[name];
    if (typeof orig !== 'function') return;
    window[name] = function patchedWindowScroll(...args) {
      if (shouldBlockProgrammaticScroll(window)) {
        recordBlock('programmatic');
        return undefined;
      }
      return orig.apply(this, sanitizeScrollArgs(args));
    };
  }

  wrapWindowScrollMethod('scrollTo');
  wrapWindowScrollMethod('scroll');
  wrapWindowScrollMethod('scrollBy');

  function wrapElementScrollMethod(name) {
    const orig = Element.prototype[name];
    if (typeof orig !== 'function') return;
    Element.prototype[name] = function patchedElementScroll(...args) {
      if (shouldBlockProgrammaticScroll(this)) {
        recordBlock('programmatic');
        return undefined;
      }
      return orig.apply(this, sanitizeScrollArgs(args));
    };
  }

  wrapElementScrollMethod('scrollTo');
  wrapElementScrollMethod('scroll');
  wrapElementScrollMethod('scrollBy');

  const origScrollIntoView = Element.prototype.scrollIntoView;
  if (typeof origScrollIntoView === 'function') {
    Element.prototype.scrollIntoView = function patchedScrollIntoView(arg) {
      if (config.enabled && config.blockCss && arg && typeof arg === 'object' && arg.behavior === 'smooth') {
        recordBlock('css');
        return origScrollIntoView.call(this, { ...arg, behavior: 'auto' });
      }
      return origScrollIntoView.call(this, arg);
    };
  }

  // ---------------------------------------------------------------------------
  // 5. CSS Override Engine (scroll-behavior, scroll-snap-type, smooth-scroll locks)
  // ---------------------------------------------------------------------------
  const CSS_RULES = `
html, body, * {
  scroll-behavior: auto !important;
  scroll-snap-type: none !important;
}
html.lenis,
html.lenis-smooth,
html.lenis-stopped,
html.has-scroll-smooth,
html.has-scroll-smooth body,
body.lenis-smooth {
  overflow-y: auto !important;
  height: auto !important;
  overscroll-behavior: auto !important;
}
`.trim();

  function syncCssOverrides() {
    const existing = document.getElementById(STYLE_ID);
    if (config.enabled && config.blockCss) {
      if (!existing) {
        const style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = CSS_RULES;
        const root = document.head || document.documentElement;
        if (root) {
          root.appendChild(style);
        } else {
          origAddEventListener.call(
            document,
            'DOMContentLoaded',
            () => {
              if (config.enabled && config.blockCss && !document.getElementById(STYLE_ID)) {
                (document.head || document.documentElement)?.appendChild(style);
              }
            },
            { once: true }
          );
        }
      }
    } else if (existing) {
      existing.remove();
    }
  }

  // ---------------------------------------------------------------------------
  // 6. Bridge communication (receive live config updates from isolated world)
  // ---------------------------------------------------------------------------
  origAddEventListener.call(document, EVENT_CONFIG, (event) => {
    try {
      const next = typeof event.detail === 'string' ? JSON.parse(event.detail) : event.detail;
      if (next && typeof next === 'object') {
        config = { ...defaultConfig, ...next };
        saveCachedConfig(config);
        syncCssOverrides();
      }
    } catch {
      // Ignore malformed payloads
    }
  });

  // Apply CSS immediately at document_start if enabled
  syncCssOverrides();

  // Notify bridge we are ready to receive authoritative settings
  try {
    document.dispatchEvent(new CustomEvent(EVENT_READY));
  } catch {
    // Ignore
  }
})();
