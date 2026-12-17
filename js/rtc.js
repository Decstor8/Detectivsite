/* =========================================================
   ГОЛОСОВАЯ СВЯЗЬ (WebRTC, бесплатно)
   Звонок напрямую между двумя устройствами. Firebase нужен
   только для «рукопожатия» (обмен параметрами соединения).
   Шерлок всегда звонит, Ватсон отвечает — так нет путаницы.
   Если провайдер очень строгий, прямое соединение может не
   подняться (для таких случаев нужен платный TURN-сервер).
   ========================================================= */

(function () {
  'use strict';

  const KD = window.KD;
  const ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] };

  // kind: 'cinema' | 'music'; els: { btn, status, audio }
  KD.makeVoice = function (kind, els) {
    const sigCol = 'voice-' + kind;
    const iceCol = 'voice-' + kind + '-ice';
    let store = null;
    let pc = null;
    let localStream = null;
    let unsubSig = null;
    let unsubIce = null;
    let on = false;
    let session = null;
    const seenIce = new Set();
    const caller = () => KD.app.role === 'sherlock';

    function setStatus(text, cls) {
      els.status.textContent = text;
      els.status.className = 'voice-status' + (cls ? ' ' + cls : '');
    }

    function attach(store_) { store = store_; }

    async function enable() {
      if (on || !store) return;
      on = true;
      els.btn.classList.add('is-on');
      els.btn.setAttribute('aria-pressed', 'true');
      setStatus('Включаем микрофон…');
      try {
        localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      } catch (e) {
        setStatus('Микрофон не разрешён', 'is-error');
        on = false;
        els.btn.classList.remove('is-on');
        els.btn.setAttribute('aria-pressed', 'false');
        return;
      }
      session = caller() ? (Date.now().toString(36) + Math.random().toString(36).slice(2, 6)) : null;
      // Сообщаем, что готовы говорить
      await KD.run(store.set(sigCol, 'ready-' + KD.app.role, { at: window.Store.SERVER_TIME }, false));

      unsubSig = store.watch(sigCol, onSignal, KD.app.onStoreError);
      unsubIce = store.watch(iceCol, onIce, KD.app.onStoreError);
      setStatus('Ждём второго…');
    }

    function makePc() {
      pc = new RTCPeerConnection(ICE);
      localStream.getTracks().forEach((t) => pc.addTrack(t, localStream));
      pc.onicecandidate = (e) => {
        if (e.candidate && session) {
          store.add(iceCol, { by: KD.app.role, session, cand: JSON.stringify(e.candidate) }).catch(() => {});
        }
      };
      pc.ontrack = (e) => {
        els.audio.srcObject = e.streams[0];
        els.audio.play().catch(() => {});
        setStatus('На связи', 'is-live');
      };
      pc.onconnectionstatechange = () => {
        if (!pc) return;
        if (pc.connectionState === 'connected') setStatus('На связи', 'is-live');
        if (pc.connectionState === 'failed') setStatus('Не удалось соединиться напрямую', 'is-error');
        if (pc.connectionState === 'disconnected') setStatus('Связь прервалась', 'is-error');
      };
    }

    async function onSignal(list) {
      const byId = {};
      list.forEach((d) => { byId[d.id] = d; });
      const otherReady = byId['ready-' + KD.otherRole(KD.app.role)];

      // Звонящий (Шерлок): как только второй готов — шлём offer
      if (caller() && otherReady && !pc && session) {
        makePc();
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await KD.run(store.set(sigCol, 'offer', { sdp: offer.sdp, type: offer.type, by: KD.app.role, session }, false));
        setStatus('Звоним…');
      }

      // Звонящий получает ответ
      if (caller() && pc && byId.answer && byId.answer.session === session && !pc.currentRemoteDescription) {
        await pc.setRemoteDescription({ type: 'answer', sdp: byId.answer.sdp }).catch(() => {});
      }

      // Отвечающий (Ватсон): получил offer — отвечаем
      if (!caller() && byId.offer && (!pc || session !== byId.offer.session)) {
        session = byId.offer.session;
        seenIce.clear();
        makePc();
        await pc.setRemoteDescription({ type: 'offer', sdp: byId.offer.sdp }).catch(() => {});
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await KD.run(store.set(sigCol, 'answer', { sdp: answer.sdp, type: answer.type, by: KD.app.role, session }, false));
        setStatus('Отвечаем…');
      }
    }

    function onIce(list) {
      if (!pc || !session) return;
      list.forEach((d) => {
        if (d.by === KD.app.role || d.session !== session || seenIce.has(d.id)) return;
        seenIce.add(d.id);
        try { pc.addIceCandidate(JSON.parse(d.cand)); } catch (e) { /* ignore */ }
      });
    }

    async function disable() {
      if (!on) return;
      on = false;
      els.btn.classList.remove('is-on');
      els.btn.setAttribute('aria-pressed', 'false');
      setStatus('');
      if (unsubSig) unsubSig();
      if (unsubIce) unsubIce();
      unsubSig = unsubIce = null;
      if (pc) { try { pc.close(); } catch (e) {} pc = null; }
      if (localStream) { localStream.getTracks().forEach((t) => t.stop()); localStream = null; }
      els.audio.srcObject = null;
      seenIce.clear();
      session = null;
      if (store) {
        store.remove(sigCol, 'ready-' + KD.app.role).catch(() => {});
        if (caller()) store.remove(sigCol, 'offer').catch(() => {});
        else store.remove(sigCol, 'answer').catch(() => {});
      }
    }

    els.btn.addEventListener('click', () => { if (on) disable(); else enable(); });

    return {
      attach,
      stop() { disable(); store = null; }
    };
  };
})();
