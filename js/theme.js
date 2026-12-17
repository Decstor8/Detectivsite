/* =========================================================
   ТЕМА: авто / светлая / тёмная
   «Авто» включает тёмную с 00:00 до 07:00 (по часам устройства),
   днём — светлую. Выбор хранится на этом устройстве.
   ========================================================= */

(function () {
  'use strict';

  const KD = window.KD;
  const KEY = 'kinokoleso:theme';
  const DARK_FROM = 0;   // с 00:00
  const DARK_TILL = 7;   // до 07:00
  const MODES = ['auto', 'light', 'dark'];
  const LABEL = { auto: 'Тема: авто — тёмная с 00:00 до 07:00', light: 'Тема: светлая', dark: 'Тема: тёмная' };
  const root = document.documentElement;
  const meta = document.querySelector('meta[name="theme-color"]');

  function mode() {
    const m = KD.saved.get(KEY);
    return MODES.includes(m) ? m : 'auto';
  }

  function isNight() {
    const h = new Date().getHours();
    return h >= DARK_FROM && h < DARK_TILL;
  }

  function apply() {
    const m = mode();
    const dark = m === 'dark' || (m === 'auto' && isNight());
    root.dataset.theme = dark ? 'dark' : 'light';
    root.dataset.themeMode = m;
    if (meta) meta.setAttribute('content', dark ? '#110D20' : '#EEEAF7');
    const btn = document.getElementById('themeBtn');
    if (btn) { btn.title = LABEL[m]; btn.setAttribute('aria-label', LABEL[m] + '. Нажмите, чтобы сменить'); }
    document.querySelectorAll('input[name="themeMode"]').forEach((r) => { r.checked = r.value === m; });
  }

  function set(m) {
    KD.saved.set(KEY, m);
    apply();
  }

  document.addEventListener('DOMContentLoaded', () => {
    const btn = document.getElementById('themeBtn');
    if (btn) {
      btn.addEventListener('click', () => {
        const next = MODES[(MODES.indexOf(mode()) + 1) % MODES.length];
        set(next);
        KD.toast(LABEL[next]);
      });
    }
    document.querySelectorAll('input[name="themeMode"]').forEach((r) => {
      r.addEventListener('change', () => { if (r.checked) set(r.value); });
    });
    apply();
  });

  // В режиме «Авто» тема сама меняется в 00:00 и 07:00
  setInterval(() => { if (mode() === 'auto') apply(); }, 30 * 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) apply(); });

  KD.theme = { apply, set, mode };
})();
