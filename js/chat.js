/* =========================================================
   ОБЩИЙ ЧАТ
   Переиспользуемый текст-чат для кинотеатра и музыки.
   Сообщения хранятся в Firebase, приходят обоим сразу.
   ========================================================= */

(function () {
  'use strict';

  const KD = window.KD;
  const { make } = KD;

  // els: { list, form, input }  collection: имя раздела в базе
  KD.makeChat = function (els, collection) {
    let store = null;
    let unsub = null;
    let msgs = [];

    function render() {
      const atBottom = els.list.scrollHeight - els.list.scrollTop - els.list.clientHeight < 60;
      const frag = document.createDocumentFragment();
      if (!msgs.length) {
        frag.append(make('li', 'chat-empty', 'Напишите первое сообщение.'));
      }
      msgs.forEach((m) => {
        const mine = m.by === KD.app.role;
        const li = make('li', 'chat-msg' + (mine ? ' is-mine' : ''));
        const bubble = make('div', 'chat-bubble');
        // Имя показываем всегда, чтобы было видно, кто написал
        bubble.append(make('span', 'chat-author', KD.roleName(m.by) + (mine ? ' (ты)' : '')));
        bubble.append(make('span', 'chat-text', m.text));
        if (m.at) bubble.append(make('span', 'chat-time', m.at.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })));
        li.append(bubble);
        frag.append(li);
      });
      els.list.replaceChildren(frag);
      if (atBottom) els.list.scrollTop = els.list.scrollHeight;
    }

    els.form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = KD.cleanText(els.input.value).slice(0, 500);
      if (!text || !store) return;
      els.input.value = '';
      KD.run(store.add(collection, { by: KD.app.role, text, at: window.Store.SERVER_TIME }));
    });

    return {
      start(s) {
        this.stop();
        store = s;
        unsub = store.watch(collection, (list) => {
          msgs = list.sort((a, b) => (a.at || 0) - (b.at || 0)).slice(-100);
          render();
        }, KD.app.onStoreError, { orderBy: 'at', desc: false, limit: 100 });
      },
      stop() {
        if (unsub) unsub();
        unsub = null;
        msgs = [];
      }
    };
  };
})();
