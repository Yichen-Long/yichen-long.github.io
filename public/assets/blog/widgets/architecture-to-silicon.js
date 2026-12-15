/* Interactive widget for "architecture-to-silicon" (ZH & EN):
 * stack-3d-thermal: Conventional V-Cache on top vs AMD Ryzen 7 9800X3D flipped stack.
 */
(() => {
  const register = (name, fn) => {
    window.BlogWidgets = window.BlogWidgets || {
      _handlers: new Map(),
      register(k, h) {
        this._handlers.set(k, h);
      }
    };
    window.BlogWidgets.register(name, fn);
  };

  register('stack-3d-thermal', (root) => {
    const head = root.querySelector('.widget-head');
    const stage = root.querySelector('.widget-stage');
    if (!head || !stage) return;

    const isEn = (document.documentElement.lang || '').toLowerCase().startsWith('en');

    const COPY = isEn
      ? {
          groupAria: 'Switch 3D stacking order',
          svgAria: 'Cross-section diagram comparing 3D stacking thermal paths',
          btnClassic: 'Conventional (Cache on Top)',
          btnFlipped: '9800X3D Flipped (Cache Below)',
          ihs: 'Heatsink / Heat Spreader (IHS)',
          sub: 'Package Substrate',
          heat: 'Heat',
          mPathLabel: 'Primary Thermal Path',
          mFreqLabel: 'Frequency & Thermal Headroom',
          mSimLabel: 'Architecture Simulator View',
          modes: {
            classic: {
              topLayer: { label: '64 MB 3D V-Cache (+ Structural Silicon)', fill: '#eef4f8', stroke: '#416e91', text: '#234863' },
              botLayer: { label: 'Compute Cores (CCD, High Heat Flux)', fill: '#fdf5f3', stroke: '#a64935', text: '#8b3726' },
              heatArrowY1: 112,
              heatArrowY2: 40,
              pathText: 'Passes through cache silicon & bond interface',
              pathClass: 'is-warn',
              freqNote: 'Higher thermal resistance caps sustainable clock',
              freqClass: 'is-warn',
              simNote: 'By cache capacity alone: identical (64 MB)'
            },
            flipped: {
              topLayer: { label: 'Compute Cores (CCD, High Heat Flux)', fill: '#fdf5f3', stroke: '#a64935', text: '#8b3726' },
              botLayer: { label: '64 MB 3D V-Cache (Moved Underneath)', fill: '#eef4f8', stroke: '#416e91', text: '#234863' },
              heatArrowY1: 72,
              heatArrowY2: 40,
              pathText: 'Compute die sits flush against the IHS',
              pathClass: 'is-good',
              freqNote: 'Shorter heat path sustains higher frequencies',
              freqClass: 'is-good',
              simNote: 'By cache capacity alone: identical (64 MB)'
            }
          }
        }
      : {
          groupAria: '切换 3D 堆叠顺序',
          svgAria: '3D 堆叠剖面散热路径示意图',
          btnClassic: '传统堆叠（缓存压在核上）',
          btnFlipped: '9800X3D 翻转（缓存移至核下）',
          ihs: '散热器 / 散热顶盖（IHS）',
          sub: '封装基板（Package Substrate）',
          heat: '热流',
          mPathLabel: '主散热路径',
          mFreqLabel: '频率与热余量影响',
          mSimLabel: '传统架构模拟器视角',
          modes: {
            classic: {
              topLayer: { label: '64 MB 3D V-Cache（+ 隔热填充硅）', fill: '#eef4f8', stroke: '#416e91', text: '#234863' },
              botLayer: { label: '计算核心（CCD，高热流密度）', fill: '#fdf5f3', stroke: '#a64935', text: '#8b3726' },
              heatArrowY1: 112,
              heatArrowY2: 40,
              pathText: '需穿过缓存硅层与键合界面',
              pathClass: 'is-warn',
              freqNote: '核心热阻更高，热约束下频率受限',
              freqClass: 'is-warn',
              simNote: '仅看缓存容量：两方案完全相同（64 MB）'
            },
            flipped: {
              topLayer: { label: '计算核心（CCD，高热流密度）', fill: '#fdf5f3', stroke: '#a64935', text: '#8b3726' },
              botLayer: { label: '64 MB 3D V-Cache（移至底层）', fill: '#eef4f8', stroke: '#416e91', text: '#234863' },
              heatArrowY1: 72,
              heatArrowY2: 40,
              pathText: '计算核心紧贴散热顶盖（IHS）',
              pathClass: 'is-good',
              freqNote: '散热路径大幅缩短，可维持更高频率',
              freqClass: 'is-good',
              simNote: '仅看缓存容量：两方案完全相同（64 MB）'
            }
          }
        };

    const controls = document.createElement('div');
    controls.className = 'widget-controls';
    controls.setAttribute('role', 'group');
    controls.setAttribute('aria-label', COPY.groupAria);
    controls.innerHTML = [
      `<button type="button" class="widget-btn is-active" aria-pressed="true" data-stack="classic">${COPY.btnClassic}</button>`,
      `<button type="button" class="widget-btn" aria-pressed="false" data-stack="flipped">${COPY.btnFlipped}</button>`
    ].join('');
    head.append(controls);

    const render = (key) => {
      const m = COPY.modes[key] || COPY.modes.classic;
      stage.innerHTML = `
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px;align-items:center;">
          <svg viewBox="0 0 324 184" width="324" height="184" style="width:100%;max-width:344px;height:auto;display:block;margin:0 auto;" role="img" aria-label="${COPY.svgAria}">
            <defs>
              <marker id="heat-up-${key}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" fill="#a64935"/>
              </marker>
            </defs>
            <rect x="20" y="14" width="238" height="24" rx="4" fill="#e5ebf0" stroke="#7f91a0" stroke-width="1.2"/>
            <text x="139" y="30" text-anchor="middle" font-size="11" font-weight="600" fill="#32414d" font-family="sans-serif">${COPY.ihs}</text>

            <rect x="20" y="48" width="238" height="36" rx="5" fill="${m.topLayer.fill}" stroke="${m.topLayer.stroke}" stroke-width="1.4"/>
            <text x="139" y="70" text-anchor="middle" font-size="11" font-weight="600" fill="${m.topLayer.text}" font-family="sans-serif">${m.topLayer.label}</text>

            <line x1="30" y1="90" x2="248" y2="90" stroke="#9aa8b4" stroke-width="1" stroke-dasharray="3 3"/>

            <rect x="20" y="96" width="238" height="36" rx="5" fill="${m.botLayer.fill}" stroke="${m.botLayer.stroke}" stroke-width="1.4"/>
            <text x="139" y="118" text-anchor="middle" font-size="11" font-weight="600" fill="${m.botLayer.text}" font-family="sans-serif">${m.botLayer.label}</text>

            <rect x="20" y="144" width="238" height="24" rx="4" fill="#f2f4f6" stroke="#c3cdd5" stroke-width="1.2"/>
            <text x="139" y="160" text-anchor="middle" font-size="11" fill="#5d6a75" font-family="sans-serif">${COPY.sub}</text>

            <line x1="278" y1="${m.heatArrowY1}" x2="278" y2="${m.heatArrowY2}" stroke="#a64935" stroke-width="2.2" marker-end="url(#heat-up-${key})"/>
            <text x="288" y="${Math.round((m.heatArrowY1 + m.heatArrowY2) / 2) + 4}" font-size="11" font-weight="600" fill="#a64935" font-family="sans-serif">${COPY.heat}</text>
          </svg>
          <div class="widget-metrics" style="grid-template-columns:1fr;margin-top:0;">
            <div class="widget-metric">
              <span class="widget-metric-label">${COPY.mPathLabel}</span>
              <span class="widget-metric-value ${m.pathClass}" style="font-size:14.5px;">${m.pathText}</span>
            </div>
            <div class="widget-metric">
              <span class="widget-metric-label">${COPY.mFreqLabel}</span>
              <span class="widget-metric-value ${m.freqClass}" style="font-size:14.5px;">${m.freqNote}</span>
            </div>
            <div class="widget-metric">
              <span class="widget-metric-label">${COPY.mSimLabel}</span>
              <span class="widget-metric-value" style="font-size:13.5px;font-weight:500;color:#4f5c66;">${m.simNote}</span>
            </div>
          </div>
        </div>
      `;
    };

    render('classic');
    controls.addEventListener('click', (event) => {
      const btn = event.target.closest('button[data-stack]');
      if (!btn) return;
      controls.querySelectorAll('button').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      render(btn.dataset.stack);
    });
  });
})();
