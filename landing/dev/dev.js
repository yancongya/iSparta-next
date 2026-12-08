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

  const START_FALLBACK = '2026-09-10';

  /** 文案统一走 i18n 词表（含 {days} / {tag} 占位）；词表未就绪时退回中文兜底。 */
  function t(key, fallback) {
    const api = window.LandingI18n;
    const value = api && typeof api.t === 'function' ? api.t(key) : null;
    return value == null ? fallback : value;
  }

  function periodStart() {
    const el = document.getElementById('stat-period-note');
    return (
      (cachedStats && cachedStats.firstCommitDate) ||
      (el && el.getAttribute('data-start')) ||
      START_FALLBACK
    );
  }

  /** 开发周期算「起始日 → 今天」：项目仍在推进，不该停在最后一次提交那天。 */
  function periodDays() {
    const start = new Date(periodStart());
    if (Number.isNaN(start.getTime())) return 0;
    return Math.max(1, Math.round((Date.now() - start.getTime()) / 86400000));
  }

  function periodNoteText(days) {
    return t('dev.sPeriodNote', '持续了 {days} 天').replace('{days}', String(days));
  }

  function renderPeriodNote(animate) {
    const el = document.getElementById('stat-period-note');
    if (!el) return;
    const days = periodDays();
    if (animate === false || !days) el.textContent = periodNoteText(days);
    else animateNumber(el, days, periodNoteText);
    bindStatHover(el, periodDays, periodNoteText);
  }

  function latestTag() {
    if (cachedStats) {
      if (cachedStats.latestTag) return cachedStats.latestTag;
      if (cachedStats.version) return 'v' + String(cachedStats.version).replace(/^v/i, '');
    }
    const btn = document.getElementById('dev-dl-latest');
    return (btn && btn.getAttribute('data-tag')) || '';
  }

  function renderDownloadButton() {
    const btn = document.getElementById('dev-dl-latest');
    if (!btn) return;
    btn.textContent = t('dev.dlLatest', '下载最新版本 {tag}')
      .replace('{tag}', latestTag())
      .trim();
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
    const tag =
      data.latestTag ||
      (data.version ? 'v' + String(data.version).replace(/^v/i, '') : latestTag());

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

    renderPeriodNote();
    renderDownloadButton();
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
      renderStats(cachedStats);
      // 语言切换时这两处文案是 JS 拼的（含天数 / 版本号），i18n 重写不到，必须自己重算。
      renderPeriodNote(false);
      renderDownloadButton();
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

    // 关窗时清掉兜底计时器，避免快速开关弹窗留下多个定时器
    let guideDone = false;
    let guideTimer = 0;

    /* 引导阶段：tab 栏先不出现，整个弹窗让给引导页（见 .is-guiding 样式）。
       引导走完 —— 点「开始使用」/「跳过」，demo 端回 isparta-demo-guide-done —— 才露出双 tab。 */
    function setGuiding(on) {
      guideDone = !on;
      modal.classList.toggle('is-guiding', on);
      tabs.forEach((t) => { t.disabled = on; });
      if (on) {
        tabs.forEach((t) => t.classList.toggle('is-active', t.getAttribute('data-demo-tab') === 'desktop'));
      }
      if (on) {
        // 兜底：旧产物 / 脚本异常收不到回信号时，别把 tab 永久锁死
        clearTimeout(guideTimer);
        guideTimer = setTimeout(() => { if (!guideDone) setGuiding(false); }, 25000);
      } else {
        clearTimeout(guideTimer);
      }
    }

    function demoUrl(base, params) {
      const lang = encodeURIComponent(document.documentElement.lang || 'zh-CN');
      // t= 时间戳：每次打开弹窗都从头走一遍引导，避免 iframe 复用上次的完成态
      const qs = new URLSearchParams(Object.assign({ embed: 'landing', lang, t: String(Date.now()) }, params));
      return `${base}?${qs.toString()}`;
    }

    function switchTab(mode) {
      tabs.forEach((t) => t.classList.toggle('is-active', t.getAttribute('data-demo-tab') === mode));
      if (frame) frame.hidden = mode !== 'desktop';
      if (cepFrame) cepFrame.hidden = mode !== 'cep';

      // 两端都走 landing/demo* 静态产物（与首页 hero / 04 区块同一份），
      // 不再依赖本地 8082 dev server —— 公网上那个端口不存在，CEP tab 会空白。
      // CEP 端不带 guide：引导只演一遍，切到 CEP 直接看面板。
      if (mode === 'desktop' && frame && !frame.getAttribute('src')) {
        frame.setAttribute('src', demoUrl('../demo/index.html', { guide: '1' }));
      } else if (mode === 'cep' && cepFrame && !cepFrame.getAttribute('src')) {
        cepFrame.setAttribute('src', demoUrl('../demo-cep/index.html', { mock: '1' }));
      }
    }

    function openModal() {
      setGuiding(true);
      // 每次打开都从引导开始：清掉 CEP 旧画面，desktop 重新加载并强制带 guide=1
      if (cepFrame) cepFrame.removeAttribute('src');
      if (frame) frame.setAttribute('src', demoUrl('../demo/index.html', { guide: '1' }));
      switchTab('desktop');
      modal.hidden = false;
    }

    /* 两个 iframe 都是真实应用：挂载后把当前语言/主题推给它们，避免面板自己猜成系统主题。
       主题固定推 dark —— /dev/ 是深色工程版式（dev.css 只有一套深色调色板），
       面板跟页面一致才对得上；语言仍跟随页面切换。 */
    function syncAppearance() {
      const payload = {
        type: 'isparta-demo-appearance',
        language: document.documentElement.lang,
        theme: 'dark'
      };
      [frame, cepFrame].forEach((f) => {
        if (!f || !f.getAttribute('src') || !f.contentWindow) return;
        f.contentWindow.postMessage(payload, '*');
      });
    }
    window.addEventListener('message', (event) => {
      if (event.data === 'isparta-demo-ready' || event.data === 'isparta-demo-cep-ready') syncAppearance();
      // demo 端引导结束（开始使用 / 跳过 / 关闭）→ 露出 Desktop / AE CEP
      if (event.data === 'isparta-demo-guide-done' && !guideDone) {
        setGuiding(false);
        syncAppearance();
      }
    });
    document.addEventListener('is:theme-change', syncAppearance);
    document.addEventListener('is:lang-applied', syncAppearance);

    function closeModal() {
      clearTimeout(guideTimer);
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

  renderPeriodNote();
  renderDownloadButton();
  loadStats();
  setupHandDrawReveal();
  setupDemoModal();
  setupCloneCopy();
})();
