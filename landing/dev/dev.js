(function () {
  'use strict';

  let cachedStats = null;

  function isEn() {
    return (document.documentElement.lang || '').toLowerCase().startsWith('en');
  }

  function formatStartDate(firstDate) {
    if (!firstDate) return '2026.09.10';
    return firstDate.replace(/-/g, '.');
  }

  function formatDuration(firstDate, lastDate) {
    if (!firstDate) return isEn() ? 'Active' : '持续演进';
    const start = new Date(firstDate);
    const end = lastDate ? new Date(lastDate) : new Date();
    const days = Math.max(1, Math.round((end - start) / 86400000));
    return isEn() ? `${days} days` : `已迭代 ${days} 天`;
  }

  function animateNumber(el, target, formatter) {
    if (!el || typeof target !== 'number' || Number.isNaN(target)) return;
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      el.textContent = formatter ? formatter(target) : String(target);
      return;
    }
    if (el._animRaf) cancelAnimationFrame(el._animRaf);
    const duration = 1800;
    const start = performance.now();
    function step(now) {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 4);
      const val = Math.round(target * eased);
      el.textContent = formatter ? formatter(val) : String(val);
      if (p < 1) {
        el._animRaf = requestAnimationFrame(step);
      } else {
        el._animRaf = 0;
      }
    }
    el._animRaf = requestAnimationFrame(step);
  }

  function bindStatHover(el, getTarget, formatter) {
    if (!el || el._hoverBound) return;
    const card = el.closest('.dev-stat');
    if (!card) return;
    el._hoverBound = true;
    card.addEventListener('mouseenter', () => {
      const val = getTarget();
      if (typeof val === 'number' && !Number.isNaN(val)) {
        animateNumber(el, val, formatter);
      }
    });
  }

  function renderStats(data) {
    if (!data) return;
    const tag = data.latestTag || `v${data.version || '3.10.5'}`;

    const periodEl = document.getElementById('stat-period');
    if (periodEl) periodEl.textContent = formatStartDate(data.firstCommitDate);

    const tagEl = document.getElementById('stat-latest-tag');
    if (tagEl) tagEl.textContent = tag;

    const commitsEl = document.getElementById('stat-commits');
    const releasesEl = document.getElementById('stat-releases');
    const featEl = document.getElementById('stat-feat');
    const fixEl = document.getElementById('stat-fix');

    animateNumber(commitsEl, Number(data.commits) || 0);
    animateNumber(releasesEl, Number(data.releases) || 0);
    animateNumber(featEl, Number(data.featCount) || 0);
    animateNumber(fixEl, Number(data.fixCount) || 0);

    bindStatHover(commitsEl, () => Number(cachedStats && cachedStats.commits) || 0);
    bindStatHover(releasesEl, () => Number(cachedStats && cachedStats.releases) || 0);
    bindStatHover(featEl, () => Number(cachedStats && cachedStats.featCount) || 0);
    bindStatHover(fixEl, () => Number(cachedStats && cachedStats.fixCount) || 0);

    const noteEl = document.getElementById('stat-period-note');
    if (noteEl && data.firstCommitDate) {
      const start = new Date(data.firstCommitDate);
      const end = data.lastCommitDate ? new Date(data.lastCommitDate) : new Date();
      const days = Math.max(1, Math.round((end - start) / 86400000));
      const fmtDays = (v) => (isEn() ? `${v} days` : `已迭代 ${v} 天`);
      animateNumber(noteEl, days, fmtDays);
      bindStatHover(noteEl, () => days, fmtDays);
    } else if (noteEl) {
      noteEl.textContent = formatDuration(data.firstCommitDate, data.lastCommitDate);
    }

    const dlBtn = document.getElementById('dev-dl-latest');
    if (dlBtn) {
      dlBtn.textContent = isEn() ? `Download ${tag}` : `下载最新版本 ${tag}`;
    }
  }

  async function loadStats() {
    try {
      const res = await fetch('./stats.json', { cache: 'no-store' });
      if (!res.ok) return;
      cachedStats = await res.json();
      renderStats(cachedStats);
    } catch {
      // 保持 HTML 内的兜底静态快照
    }
  }

  if ('MutationObserver' in window) {
    new MutationObserver(() => {
      if (cachedStats) renderStats(cachedStats);
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  }

  function setupHandDrawReveal() {
    const targets = Array.from(document.querySelectorAll('.hand-write, .hand-connector'));
    const svgs = Array.from(document.querySelectorAll('.hand-sketch svg'));

    function revealVisible() {
      const vh = window.innerHeight || document.documentElement.clientHeight;
      targets.forEach((el) => {
        if (el.classList.contains('is-drawn')) return;
        const rect = el.getBoundingClientRect();
        if (rect.top < vh * 0.96 && rect.bottom > 0) {
          el.classList.add('is-drawn');
        }
      });
      svgs.forEach((svg) => {
        if (svg.classList.contains('is-inview')) return;
        const rect = svg.getBoundingClientRect();
        if (rect.top < vh * 0.92 && rect.bottom > 0) {
          svg.classList.add('is-inview');
        }
      });
    }

    requestAnimationFrame(revealVisible);
    window.addEventListener('scroll', revealVisible, { passive: true });
    window.addEventListener('resize', revealVisible, { passive: true });

    if ('IntersectionObserver' in window) {
      const textObs = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add('is-drawn');
              textObs.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.01, rootMargin: '0px 0px 80px 0px' }
      );
      targets.forEach((el) => textObs.observe(el));

      const svgObs = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add('is-inview');
              svgObs.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.3 }
      );
      svgs.forEach((svg) => svgObs.observe(svg));
    }
  }

  function setupDemoModal() {
    const modal = document.getElementById('dev-modal');
    const openBtn = document.getElementById('open-demo-modal');
    const closeBtn = document.getElementById('close-demo-modal');
    const frame = document.getElementById('demo-frame');
    const cepFrame = document.getElementById('cep-frame');
    const tabs = Array.from(document.querySelectorAll('[data-demo-tab]'));
    if (!modal || !openBtn) return;

    function switchTab(mode) {
      tabs.forEach((t) => t.classList.toggle('is-active', t.getAttribute('data-demo-tab') === mode));
      if (frame) frame.hidden = mode !== 'desktop';
      if (cepFrame) cepFrame.hidden = mode !== 'cep';

      const host = window.location.hostname || '127.0.0.1';
      if (mode === 'desktop' && frame && !frame.getAttribute('src')) {
        frame.setAttribute('src', '../demo/');
      } else if (mode === 'cep' && cepFrame && !cepFrame.getAttribute('src')) {
        cepFrame.setAttribute('src', `http://${host}:8082/?mock=1`);
      }
    }

    function openModal() {
      modal.hidden = false;
      switchTab('desktop');
    }

    function closeModal() {
      modal.hidden = true;
    }

    openBtn.addEventListener('click', openModal);
    if (closeBtn) closeBtn.addEventListener('click', closeModal);
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !modal.hidden) closeModal();
    });
    tabs.forEach((t) => {
      t.addEventListener('click', () => switchTab(t.getAttribute('data-demo-tab')));
    });
  }

  function setupCloneCopy() {
    const btn = document.getElementById('dev-clone-copy');
    const cmd = document.getElementById('dev-clone-cmd');
    if (!btn || !cmd) return;
    btn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(cmd.textContent.trim());
        btn.textContent = isEn() ? 'Copied ✓' : '已复制 ✓';
        setTimeout(() => {
          btn.textContent = isEn() ? 'Copy' : '复制';
        }, 1600);
      } catch {
        // 忽略剪贴板权限受限
      }
    });
  }

  loadStats();
  setupHandDrawReveal();
  setupDemoModal();
  setupCloneCopy();
})();
