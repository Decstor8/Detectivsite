/* =========================================================
   ЭФФЕКТЫ: 3D-конверт с открытием, вспышка искр,
   большое письмо в окне.
   Конверт собран из слоёв в CSS 3D (css/style.css → 3D-КОНВЕРТ):
   задняя стенка, письмо, передний карман, клапан и сургуч.
   ========================================================= */

(function () {
  'use strict';

  const KD = window.KD;
  const { make } = KD;

  const OPEN_MS = 1500; // клапан + письмо выезжает

  /**
   * Создаёт 3D-конверт.
   * opts.tone   — 'coral' | 'violet' | 'mint' | 'gold'
   * opts.seal   — знак на сургуче
   * opts.title  — крупная надпись на кармане
   * opts.sub    — мелкая надпись под ней
   * opts.letter — текст (или узел) на письме внутри
   * opts.open   — сразу открытый
   * opts.onClick — по нажатию (тогда конверт кликабелен)
   */
  function envelope(opts) {
    opts = opts || {};
    const root = make('div', 'env3d' + (opts.tone && opts.tone !== 'coral' ? ' is-' + opts.tone : ''));
    const tilt = make('div', 'env3d-tilt');
    const back = make('div', 'env3d-back');
    const letter = make('div', 'env3d-letter');
    const inner = make('div', 'env3d-letter-inner');
    setLetter(inner, opts.letter);
    letter.append(inner);
    const front = make('div', 'env3d-front');
    const flap = make('div', 'env3d-flap');
    const seal = make('span', 'env3d-seal', opts.seal || '♥');
    tilt.append(back, letter, front, flap, seal);

    if (opts.title || opts.sub) {
      const label = make('div', 'env3d-label');
      if (opts.title) label.append(make('b', '', opts.title));
      if (opts.sub) label.append(make('span', '', opts.sub));
      tilt.append(label);
    }
    root.append(tilt);
    root.setAttribute('aria-hidden', 'true');

    if (opts.open) root.classList.add('is-open');

    if (opts.onClick) {
      root.classList.add('can-open');
      root.removeAttribute('aria-hidden');
      root.setAttribute('role', 'button');
      root.tabIndex = 0;
      if (opts.label) root.setAttribute('aria-label', opts.label);
      root.addEventListener('click', opts.onClick);
      root.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); opts.onClick(e); }
      });
    }

    root.setLetter = (content) => setLetter(inner, content);

    // Открыть с анимацией; промис — когда письмо выехало
    root.open = function (content) {
      if (content !== undefined) setLetter(inner, content);
      root.classList.remove('can-open');
      if (root.classList.contains('is-open')) return Promise.resolve();
      root.classList.add('is-open');
      burst(root, ['#FF5A7A', '#6B4CF5', '#FFD46B', '#2FB38E', '#FFB79C']);
      KD.sound && KD.sound.tick && KD.sound.tick();
      return new Promise((r) => setTimeout(r, KD.reduceMotion ? 0 : OPEN_MS));
    };

    return root;
  }

  function setLetter(inner, content) {
    if (content == null) { inner.replaceChildren(); return; }
    if (content instanceof Node) inner.replaceChildren(content);
    else inner.textContent = String(content);
  }

  // Конфетти-вспышка из центра элемента
  function burst(host, colors) {
    if (KD.reduceMotion) return;
    const b = make('span', 'burst');
    for (let i = 0; i < 18; i++) {
      const p = make('i');
      const a = (i / 18) * Math.PI * 2 + Math.random() * 0.3;
      const d = 60 + Math.random() * 70;
      p.style.setProperty('--tx', Math.cos(a) * d + 'px');
      p.style.setProperty('--ty', Math.sin(a) * d - 30 + 'px');
      p.style.setProperty('--rot', Math.round(Math.random() * 540) + 'deg');
      p.style.setProperty('--c', colors[i % colors.length]);
      b.append(p);
    }
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    host.append(b);
    setTimeout(() => b.remove(), 1100);
  }

  /* ---------- Большое письмо в окне ---------- */

  const dlg = {
    root: document.getElementById('letterDialog'),
    stage: document.getElementById('letterStage'),
    paper: document.getElementById('letterPaper'),
    from: document.getElementById('letterFrom'),
    body: document.getElementById('letterBody'),
    meta: document.getElementById('letterMeta'),
    close: document.getElementById('letterClose')
  };

  if (dlg.root) {
    dlg.close.addEventListener('click', () => dlg.root.close());
    KD.closeOnBackdrop(dlg.root);
  }

  /**
   * Показать письмо: конверт раскрывается, потом бумага с текстом.
   * opts: { from, text, meta, tone, seal }
   */
  async function showLetter(opts) {
    if (!dlg.root) return;
    dlg.paper.hidden = true;
    dlg.stage.hidden = false;
    const env = envelope({ tone: opts.tone, seal: opts.seal || '♥', letter: '' });
    dlg.stage.replaceChildren(env);
    dlg.from.textContent = opts.from || '';
    dlg.body.textContent = opts.text || '';
    dlg.meta.textContent = opts.meta || '';
    if (!dlg.root.open) dlg.root.showModal();
    await new Promise((r) => setTimeout(r, KD.reduceMotion ? 0 : 350));
    await env.open();
    dlg.stage.hidden = true;
    dlg.paper.hidden = false;
  }

  KD.fx = { envelope, burst, showLetter };
})();
