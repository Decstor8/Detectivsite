/* =========================================================
   РЕЗЕРВНАЯ КОПИЯ
   Скачивает всё содержимое вашей пары (фильмы, оценки, фото,
   задания, награды, календарь) одним файлом .json на устройство
   и умеет вернуть данные из такого файла обратно в базу.
   Восстанавливается только то, чего в базе нет: существующие
   записи не перезаписываются.
   ========================================================= */

(function () {
  'use strict';

  const KD = window.KD;
  const SECTIONS = ['movies', 'photos', 'selfies', 'tasks', 'ideas', 'events', 'answers', 'moods', 'letters', 'cinemaLib', 'musicLib'];
  const KEY_LAST = 'kinokoleso:lastBackup';
  const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

  function revive(value) {
    if (typeof value === 'string' && ISO_RE.test(value)) return new Date(value);
    if (Array.isArray(value)) return value.map(revive);
    if (value && typeof value === 'object') {
      const out = {};
      Object.keys(value).forEach((k) => { out[k] = revive(value[k]); });
      return out;
    }
    return value;
  }

  async function exportAll(onProgress) {
    const store = KD.app.store;
    if (!store) throw new Error('Сначала войдите в квартиру');
    const data = {};
    const counts = {};
    for (const col of SECTIONS) {
      if (onProgress) onProgress('Собираем: ' + col + '…');
      data[col] = await store.getAll(col);
      counts[col] = data[col].length;
    }
    const backup = {
      app: 'kinodetektiv',
      version: 1,
      room: KD.app.room,
      exportedAt: new Date().toISOString(),
      counts,
      data
    };
    const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'kinodetektiv-backup-' + KD.dateKey(new Date()) + '.json';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    KD.saved.set(KEY_LAST, String(Date.now()));
    return counts;
  }

  async function importFile(file, onProgress) {
    const store = KD.app.store;
    if (!store) throw new Error('Сначала войдите в квартиру');
    let backup;
    try {
      backup = JSON.parse(await file.text());
    } catch (e) {
      throw new Error('Это не файл резервной копии');
    }
    if (!backup || backup.app !== 'kinodetektiv' || !backup.data) throw new Error('Это не файл резервной копии Кинодетектива');

    let added = 0;
    let skipped = 0;
    for (const col of SECTIONS) {
      const items = Array.isArray(backup.data[col]) ? backup.data[col] : [];
      if (!items.length) continue;
      const existing = new Set((await store.getAll(col)).map((x) => x.id));
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (!item || !item.id) continue;
        if (existing.has(item.id)) { skipped++; continue; }
        if (onProgress) onProgress('Восстанавливаем ' + col + ': ' + (i + 1) + ' из ' + items.length);
        const doc = revive(Object.assign({}, item));
        delete doc.id;
        await store.set(col, item.id, doc, false);
        added++;
      }
    }
    return { added, skipped };
  }

  function lastBackup() {
    const v = Number(KD.saved.get(KEY_LAST));
    return v ? new Date(v) : null;
  }

  KD.backup = { exportAll, importFile, lastBackup };
})();
