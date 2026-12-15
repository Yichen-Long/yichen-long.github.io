/* Lightweight blog interaction helpers: accessible copy buttons, anti-crawler email copy, sticky TOC tracking, and widget registry. */
(() => {
  const isZh = (document.documentElement.lang || '').toLowerCase().startsWith('zh');
  const COPY_OK = isZh ? '已复制' : 'Copied';
  const COPY_ERR = isZh ? '复制失败' : 'Copy failed';

  const feedbackTimers = new WeakMap();
  let lastLiveMessage = '';

  function announceCopy(button, ok) {
    const tip = button.nextElementSibling;
    clearTimeout(feedbackTimers.get(button));
    button.removeAttribute('data-copied');
    button.removeAttribute('data-failed');
    let msg = ok ? COPY_OK : COPY_ERR;
    if (msg === lastLiveMessage) msg += '\u00A0';
    lastLiveMessage = msg;
    if (tip) tip.textContent = '';
    void button.offsetWidth;
    button.setAttribute(ok ? 'data-copied' : 'data-failed', '');
    if (tip) requestAnimationFrame(() => { tip.textContent = msg; });
    feedbackTimers.set(button, setTimeout(() => {
      button.removeAttribute('data-copied');
      button.removeAttribute('data-failed');
      if (tip) tip.textContent = '';
    }, 2000));
  }

  async function writeClipboard(text) {
    if (!text) return false;
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }

  async function handleCopyTarget(button, target) {
    if (!target) return;
    const text = target.matches('input, textarea') ? target.value : target.innerText.trim();
    const ok = await writeClipboard(text);
    announceCopy(button, ok);
  }

  // Invoker Commands (Baseline 2025-12) with single-path fallback when unsupported
  if ('CommandEvent' in window) {
    document.addEventListener('command', (event) => {
      if (event.command === '--copy') {
        handleCopyTarget(event.source, event.target);
      }
    }, true);
  } else {
    document.addEventListener('click', (event) => {
      if (event.defaultPrevented) return;
      const button = event.target.closest('button[command="--copy"]');
      if (!button) return;
      const target = document.getElementById(button.getAttribute('commandfor') || '');
      if (target) handleCopyTarget(button, target);
    });
  }

  // Anti-crawler email copy (no literal @ in static HTML source)
  document.addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-email-u][data-email-d]');
    if (!button) return;
    const address = `${button.dataset.emailU}@${button.dataset.emailD}`;
    const display = button.closest('.contact-actions')?.querySelector('[data-email-display]');
    if (display) display.textContent = address;
    const ok = await writeClipboard(address);
    announceCopy(button, ok);
  });

  // Sticky TOC active section tracking
  const tocLinks = Array.from(document.querySelectorAll('.toc-rail .toc-list a[href^="#"]'));
  if (tocLinks.length && 'IntersectionObserver' in window) {
    const linkById = new Map(tocLinks.map(a => [a.getAttribute('href').slice(1), a]));
    const headings = Array.from(linkById.keys())
      .map(id => document.getElementById(id))
      .filter(Boolean);

    const setActive = (id) => {
      for (const a of tocLinks) {
        const active = a.getAttribute('href') === `#${id}`;
        a.classList.toggle('is-active', active);
        if (active) a.setAttribute('aria-current', 'location');
        else a.removeAttribute('aria-current');
      }
    };

    if (headings.length) {
      setActive(headings[0].id);
      const visible = new Set();
      const observer = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        if (visible.size) {
          const firstVisible = headings.find(h => visible.has(h.id));
          if (firstVisible) setActive(firstVisible.id);
        } else {
          // Pick the last heading above the top reading zone
          const above = headings.filter(h => h.getBoundingClientRect().top <= 120);
          if (above.length) setActive(above[above.length - 1].id);
        }
      }, { rootMargin: '-24px 0px -68% 0px', threshold: 0 });

      for (const h of headings) observer.observe(h);
    }
  }

  // Lightweight registry for post-specific interactive widgets (`:::widget <id>`)
  const registry = (window.BlogWidgets = window.BlogWidgets || {
    _handlers: new Map(),
    register(name, mountFn) {
      this._handlers.set(name, mountFn);
      for (const el of document.querySelectorAll(`.interactive-widget[data-widget="${CSS.escape(name)}"]`)) {
        if (!el.dataset.widgetMounted) {
          el.dataset.widgetMounted = '1';
          mountFn(el);
        }
      }
    }
  });

  for (const [name, mountFn] of registry._handlers.entries()) {
    for (const el of document.querySelectorAll(`.interactive-widget[data-widget="${CSS.escape(name)}"]`)) {
      if (!el.dataset.widgetMounted) {
        el.dataset.widgetMounted = '1';
        mountFn(el);
      }
    }
  }
})();
