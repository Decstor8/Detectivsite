/* =========================================================
   ХРАНИЛИЩЕ
   Все данные пары лежат в базе по пути rooms/{код пары}/{раздел}/{запись}:
     movies   — фильмы (как и раньше, старые записи не трогаем)
     members  — кто и когда был на сайте
     photos   — фотографии (в сжатом виде прямо в базе)
     tasks    — взятые и выполненные задания недели
     ideas    — тайные награды
     events   — календарь
     state    — общее состояние (сердце на странице «Для нас»)

   Два варианта с одинаковыми методами:
   • Firebase Firestore — общая онлайн-база, изменения приходят сразу;
   • демо — localStorage этого браузера (если Firebase не настроен).
   ========================================================= */

(function () {
  'use strict';

  const cfg = window.FIREBASE_CONFIG;
  const configMissing = !cfg;
  const hasFirebase = Boolean(cfg && cfg.apiKey && cfg.projectId);

  // Метка «поставь время сервера» — превращается в serverTimestamp()
  const SERVER_TIME = Object.freeze({ __serverTime: true });

  const isPlainObject = (v) =>
    v !== null && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;

  /* =================== Firebase =================== */

  let sdkPromise = null;

  function loadSdk() {
    if (sdkPromise) return sdkPromise;
    sdkPromise = (async () => {
      const base = 'https://www.gstatic.com/firebasejs/' + (window.FIREBASE_SDK_VERSION || '13.4.0') + '/';
      const [appSdk, fs] = await Promise.all([
        import(base + 'firebase-app.js'),
        import(base + 'firebase-firestore.js')
      ]);
      const app = appSdk.getApps()[0] || appSdk.initializeApp(cfg);
      let db;
      try {
        // Кэш на устройстве: фото и списки не скачиваются заново при каждом входе
        db = fs.initializeFirestore(app, {
          localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() })
        });
      } catch (e) {
        db = fs.getFirestore(app);
      }
      return { fs, db };
    })();
    sdkPromise.catch(() => { sdkPromise = null; });
    return sdkPromise;
  }

  function toFirestore(value, fs) {
    if (value === SERVER_TIME) return fs.serverTimestamp();
    if (Array.isArray(value)) return value.map((v) => toFirestore(v, fs));
    if (isPlainObject(value)) {
      const out = {};
      Object.keys(value).forEach((k) => {
        if (value[k] !== undefined) out[k] = toFirestore(value[k], fs);
      });
      return out;
    }
    return value;
  }

  function fromFirestore(value) {
    if (value && typeof value.toDate === 'function') return value.toDate();
    if (Array.isArray(value)) return value.map(fromFirestore);
    if (isPlainObject(value)) {
      const out = {};
      Object.keys(value).forEach((k) => { out[k] = fromFirestore(value[k]); });
      return out;
    }
    return value;
  }

  function createFirebaseStore(room) {
    let fs = null;
    let db = null;
    const unsubs = new Set();

    const colRef = (col) => fs.collection(db, 'rooms', room, col);
    const docRef = (col, id) => fs.doc(db, 'rooms', room, col, id);

    return {
      mode: 'firebase',

      async connect() {
        const sdk = await loadSdk();
        fs = sdk.fs;
        db = sdk.db;
      },

      // Подписка на раздел: onData получает массив записей при каждом изменении
      watch(col, onData, onError, opts) {
        opts = opts || {};
        let ref = colRef(col);
        if (opts.orderBy) {
          const parts = [fs.orderBy(opts.orderBy, opts.desc ? 'desc' : 'asc')];
          if (opts.limit) parts.push(fs.limit(opts.limit));
          ref = fs.query(ref, ...parts);
        }
        const unsub = fs.onSnapshot(
          ref,
          (snap) => {
            onData(snap.docs.map((d) => Object.assign(
              { id: d.id },
              fromFirestore(d.data({ serverTimestamps: 'estimate' }))
            )));
          },
          (err) => { if (onError) onError(err); }
        );
        unsubs.add(unsub);
        return () => { unsub(); unsubs.delete(unsub); };
      },

      async add(col, data) {
        const ref = fs.doc(colRef(col)); // новый документ со случайным id
        await fs.setDoc(ref, toFirestore(data, fs));
        return ref.id;
      },

      set(col, id, data, merge) {
        return fs.setDoc(docRef(col, id), toFirestore(data, fs), merge ? { merge: true } : undefined);
      },

      // patch может содержать пути через точку: { 'ratings.sherlock': 5 }
      update(col, id, patch) {
        return fs.updateDoc(docRef(col, id), toFirestore(patch, fs));
      },

      remove(col, id) {
        return fs.deleteDoc(docRef(col, id));
      },

      // Прочитать раздел целиком прямо с сервера (для резервной копии)
      async getAll(col) {
        const snap = await fs.getDocs(colRef(col));
        return snap.docs.map((d) => Object.assign({ id: d.id }, fromFirestore(d.data())));
      },

      // Создать запись, только если её ещё нет (кто первый взял задание)
      createIfAbsent(col, id, data) {
        const ref = docRef(col, id);
        return fs.runTransaction(db, async (tx) => {
          const snap = await tx.get(ref);
          if (snap.exists()) {
            const err = new Error('already exists');
            err.code = 'already-exists';
            throw err;
          }
          tx.set(ref, toFirestore(data, fs));
        });
      },

      disconnect() {
        unsubs.forEach((u) => u());
        unsubs.clear();
      }
    };
  }

  /* =================== Демо: localStorage =================== */

  const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

  function reviveLocal(value) {
    if (typeof value === 'string' && ISO_RE.test(value)) return new Date(value);
    if (Array.isArray(value)) return value.map(reviveLocal);
    if (isPlainObject(value)) {
      const out = {};
      Object.keys(value).forEach((k) => { out[k] = reviveLocal(value[k]); });
      return out;
    }
    return value;
  }

  function prepLocal(value) {
    if (value === SERVER_TIME) return new Date().toISOString();
    if (value instanceof Date) return value.toISOString();
    if (Array.isArray(value)) return value.map(prepLocal);
    if (isPlainObject(value)) {
      const out = {};
      Object.keys(value).forEach((k) => {
        if (value[k] !== undefined) out[k] = prepLocal(value[k]);
      });
      return out;
    }
    return value;
  }

  function deepMerge(target, source) {
    const out = Object.assign({}, target);
    Object.keys(source).forEach((k) => {
      out[k] = isPlainObject(source[k]) && isPlainObject(out[k]) ? deepMerge(out[k], source[k]) : source[k];
    });
    return out;
  }

  function createLocalStore(room) {
    const memory = {};
    const listeners = new Map(); // раздел → Set подписок

    // Фильмы лежат под старым ключом, чтобы демо-данные первой версии не пропали
    const keyFor = (col) => (col === 'movies' ? 'kinokoleso:demo:' + room : 'kinokoleso:demo:' + room + ':' + col);

    function read(col) {
      if (!(col in memory)) {
        let list = [];
        try {
          const raw = localStorage.getItem(keyFor(col));
          if (raw) list = JSON.parse(raw);
        } catch (e) { list = []; }
        memory[col] = Array.isArray(list) ? list : [];
      }
      return memory[col];
    }

    function write(col, list) {
      memory[col] = list;
      let quotaError = null;
      try {
        localStorage.setItem(keyFor(col), JSON.stringify(list));
      } catch (e) {
        quotaError = Object.assign(new Error('quota'), { code: 'quota' });
      }
      emit(col);
      if (quotaError) throw quotaError;
    }

    function snapshot(col, opts) {
      let list = read(col).map((item) => reviveLocal(item));
      if (opts && opts.orderBy) {
        const key = opts.orderBy;
        list.sort((a, b) => {
          const x = a[key] instanceof Date ? a[key].getTime() : a[key];
          const y = b[key] instanceof Date ? b[key].getTime() : b[key];
          return (x > y ? 1 : x < y ? -1 : 0) * (opts.desc ? -1 : 1);
        });
        if (opts.limit) list = list.slice(0, opts.limit);
      }
      return list;
    }

    function emit(col) {
      const set = listeners.get(col);
      if (!set) return;
      set.forEach((l) => l.onData(snapshot(col, l.opts)));
    }

    // Синхронизация между вкладками одного браузера
    function onStorage(e) {
      listeners.forEach((_, col) => {
        if (e.key === keyFor(col)) {
          delete memory[col];
          emit(col);
        }
      });
    }

    const makeId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

    function setPath(obj, path, value) {
      const parts = path.split('.');
      let cur = obj;
      for (let i = 0; i < parts.length - 1; i++) {
        if (!isPlainObject(cur[parts[i]])) cur[parts[i]] = {};
        cur = cur[parts[i]];
      }
      cur[parts[parts.length - 1]] = value;
    }

    return {
      mode: 'local',

      async connect() {
        window.addEventListener('storage', onStorage);
      },

      watch(col, onData, onError, opts) {
        const entry = { onData, opts: opts || {} };
        if (!listeners.has(col)) listeners.set(col, new Set());
        listeners.get(col).add(entry);
        queueMicrotask(() => onData(snapshot(col, entry.opts)));
        return () => listeners.get(col).delete(entry);
      },

      async add(col, data) {
        const id = makeId();
        write(col, read(col).concat([Object.assign({ id }, prepLocal(data))]));
        return id;
      },

      async set(col, id, data, merge) {
        const list = read(col).slice();
        const i = list.findIndex((x) => x.id === id);
        const prepared = prepLocal(data);
        if (i === -1) list.push(Object.assign({ id }, prepared));
        else list[i] = merge ? deepMerge(list[i], prepared) : Object.assign({ id }, prepared);
        write(col, list);
      },

      async update(col, id, patch) {
        const list = read(col).slice();
        const i = list.findIndex((x) => x.id === id);
        if (i === -1) throw Object.assign(new Error('not found'), { code: 'not-found' });
        const item = JSON.parse(JSON.stringify(list[i]));
        const prepared = prepLocal(patch);
        Object.keys(prepared).forEach((k) => setPath(item, k, prepared[k]));
        list[i] = item;
        write(col, list);
      },

      async remove(col, id) {
        write(col, read(col).filter((x) => x.id !== id));
      },

      async getAll(col) {
        return snapshot(col);
      },

      async createIfAbsent(col, id, data) {
        if (read(col).some((x) => x.id === id)) {
          throw Object.assign(new Error('already exists'), { code: 'already-exists' });
        }
        await this.set(col, id, data, false);
      },

      disconnect() {
        window.removeEventListener('storage', onStorage);
        listeners.clear();
      }
    };
  }

  window.Store = {
    hasFirebase,
    configMissing,
    SERVER_TIME,
    open(room) {
      return hasFirebase ? createFirebaseStore(room) : createLocalStore(room);
    }
  };
})();
