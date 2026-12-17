/* =========================================================
   ДОМ — то, ради чего хочется заходить каждый день
   • Вопрос дня: ответ второго виден, только когда ответишь сам(а).
   • Серия: сколько дней подряд вы оба отвечаете — жалко прерывать.
   • Письмо дня: каждый день новый конверт, внутри сюрприз
     (обычный, редкий или легендарный — никогда не знаешь заранее).
   • Настроение: одним нажатием, второй сразу видит.
   • Письма в будущее: запечатаны до выбранного дня, виден отсчёт.

   Данные в базе (новые разделы, старые не трогаем):
     answers  — {день}_{роль}: { day, by, text, at }
     moods    — {день}_{роль}: { day, by, mood, at }
     letters  — { by, to, text, openAt, at, openedAt }
   ========================================================= */

(function () {
  'use strict';

  const KD = window.KD;
  const { $, make, saved } = KD;
  const SERVER = () => window.Store.SERVER_TIME;
  const MET = new Date(2025, 8, 7); // 7 сентября 2025 — день знакомства

  /* ---------- Вопросы дня ---------- */
  const QUESTIONS = [
    'Какой момент со мной ты вспоминаешь чаще всего?',
    'Если бы мы завтра проснулись в другой стране, какую бы ты выбрал(а)?',
    'Что во мне тебя удивило, когда мы только познакомились?',
    'Какая песня у тебя ассоциируется с нами?',
    'Что бы ты хотел(а), чтобы мы попробовали вместе в этом месяце?',
    'Какой фильм ты бы пересмотрел(а) именно со мной?',
    'Опиши наш идеальный выходной в трёх словах.',
    'За что ты сегодня благодарен(на)?',
    'Какая моя привычка тебя смешит?',
    'Что тебя успокаивает, когда день тяжёлый?',
    'Какое блюдо мы обязаны приготовить вместе?',
    'Если бы у нас был свой праздник, как бы он назывался?',
    'Чему ты научился(ась) у меня?',
    'Какой подарок ты помнишь до сих пор?',
    'Где бы ты хотел(а) встретить с нами рассвет?',
    'Какая твоя самая смешная детская история?',
    'Что для тебя значит «дом»?',
    'Какое приключение ты бы хотел(а) с нами через год?',
    'Что я делаю такого, от чего тебе становится тепло?',
    'Какую суперспособность ты бы подарил(а) мне?',
    'Если бы наша история была фильмом, какой бы у него был жанр?',
    'Какое слово лучше всего описывает эту неделю?',
    'О чём ты мечтал(а) в детстве и мечтаешь ли сейчас?',
    'Какая погода самая «наша»?',
    'Какую книгу или сериал ты бы хотел(а), чтобы я посмотрел(а)?',
    'Что нового ты узнал(а) о себе в этом году?',
    'Что бы ты положил(а) в капсулу времени о нас?',
    'Какой запах напоминает тебе обо мне?',
    'Кем ты видишь нас через пять лет?',
    'Какой маленький жест с моей стороны значит для тебя много?',
    'Какой самый уютный вечер был у нас?',
    'Если бы ты мог(ла) поужинать с любым человеком в истории, кто бы это был?',
    'Чем ты гордишься больше всего?',
    'Что бы ты хотел(а), чтобы я знал(а) о тебе, но я пока не спрашивал(а)?',
    'Какое место в нашем городе ты считаешь «нашим»?',
    'Как ты понимаешь, что тебя любят?',
    'Какая традиция у нас могла бы появиться?',
    'Что тебя вдохновляет в последнее время?',
    'Какой день ты бы прожил(а) ещё раз?',
    'Какую игру нам стоит попробовать вдвоём?',
    'Что ты чувствуешь, когда получаешь от меня сообщение?',
    'Если бы у нас был домашний питомец, как бы мы его назвали?',
    'Какой комплимент ты хотел(а) бы услышать сегодня?',
    'Какой твой любимый звук?',
    'Чего ты боялся(ась) раньше и уже не боишься?',
    'Какое время года тебе ближе и почему?',
    'Что ты делаешь, когда скучаешь по мне?',
    'Какая самая безумная идея для свидания приходит тебе в голову?',
    'Что бы ты написал(а) мне в записке на холодильнике?',
    'Какое воспоминание о нас пахнет летом?',
    'Какой навык нам стоит выучить вместе?',
    'Что заставляет тебя улыбаться без причины?',
    'Если бы ты был(а) фильмом, то каким?',
    'Какую фотографию нас двоих ты бы повесил(а) в рамку?',
    'Что для тебя идеальное утро?',
    'Какой совет ты дал(а) бы себе год назад?',
    'Что ты больше всего ценишь в наших разговорах?',
    'Какой город ты хотел(а) бы увидеть со мной зимой?',
    'Какая мелочь сегодня тебя порадовала?',
    'На что ты готов(а) потратить целый день без дела?',
    'Чем бы ты хотел(а) меня удивить?',
    'Какую песню ты бы спел(а) мне в караоке?',
    'Что ты чувствовал(а) на нашем первом свидании?',
    'Как бы ты описал(а) меня незнакомцу одним предложением?',
    'Какой десерт — это мы?',
    'Чего тебе хочется прямо сейчас?',
    'Что бы ты изменил(а) в своём распорядке дня?',
    'Какое место на карте тебя давно зовёт?',
    'Что тебя заряжает энергией?',
    'Какой момент этой недели ты бы сохранил(а)?',
    'Что мы делаем лучше всех на свете?',
    'Какой твой любимый способ провести вечер дома?',
    'Если бы ты написал(а) песню о нас, как бы она называлась?',
    'Что ты хотел(а) бы попробовать впервые в жизни?',
    'Какая черта характера во мне тебе нравится больше всего?',
    'О чём ты думаешь перед сном?',
    'Какой подарок без денег ты бы хотел(а) получить?',
    'Какой самый смелый поступок ты совершал(а)?',
    'Как ты отдыхаешь от людей?',
    'Что из детства ты хотел(а) бы вернуть?',
    'Что нас точно ждёт этой зимой?',
    'Какое наше фото самое смешное?',
    'Какой фильм мы должны посмотреть в Новый год?',
    'Что ты прощаешь легко, а что нет?',
    'Какое слово ты чаще всего от меня слышишь?',
    'Чего бы ты хотел(а) больше в наших днях?',
    'Какая мечта у тебя на этот год?',
    'Если бы у нас был девиз, какой?',
    'Какой твой «зелёный флаг» во мне?',
    'Что ты бы хотел(а) услышать от меня чаще?'
  ];

  /* ---------- Письмо дня: сюрпризы ---------- */
  const SURPRISES = {
    common: [
      'Сегодня ты красивее, чем вчера. Проверено.',
      'Напиши второму одно слово, которое описывает ваш день.',
      'Пришли второму фото того, что сейчас перед глазами.',
      'Обними второго при встрече на 5 секунд дольше.',
      'Сегодня можно выпросить у второго один комплимент.',
      'Вспомни вслух ваш самый смешной момент.',
      'Отправь второму песню, которая сейчас в голове.',
      'Сегодня ты главный(ая) по выбору перекуса.',
      'Улыбнись. Тебя любят — это официально.',
      'Напиши второму «я горжусь тобой» и объясни почему.',
      'Скажи второму, что он(а) сегодня сделал(а) хорошо.',
      'Положи в карман приятную мысль о втором.',
      'Попроси второго рассказать о лучшей минуте его дня.',
      'Сегодня день мягких слов. Только мягких.',
      'Придумайте вместе название для вашего вечера.',
      'Отправь второму смайлик, которым никогда не пользуешься.'
    ],
    rare: [
      'Редкий конверт! Сегодня ты выбираешь фильм без колеса.',
      'Редкий конверт! Второй делает тебе чай или кофе.',
      'Редкий конверт! Ты можешь отменить одно мелкое дело второго.',
      'Редкий конверт! Совместное фото дня — с самой смешной рожицей.',
      'Редкий конверт! Второй пишет тебе маленькое письмо в будущее.',
      'Редкий конверт! Сегодня ты ведёшь, второй следует за тобой.',
      'Редкий конверт! Голосовое сообщение от второго с признанием.'
    ],
    legend: [
      'Легендарный конверт! Одно желание — второй исполняет без вопросов.',
      'Легендарный конверт! Свидание сюрприз: второй планирует всё сам(а).',
      'Легендарный конверт! Вечер, где ты главный(ая) во всём.'
    ]
  };

  const MOODS = [
    { id: 'love', face: '🥰', label: 'Люблю', say: 'влюблён(а)' },
    { id: 'great', face: '🤩', label: 'Отлично', say: 'на подъёме' },
    { id: 'calm', face: '😌', label: 'Спокойно', say: 'спокоен(на)' },
    { id: 'miss', face: '🥺', label: 'Скучаю', say: 'скучает' },
    { id: 'hug', face: '🤗', label: 'Обнять', say: 'хочет обнимашек' },
    { id: 'tired', face: '😴', label: 'Устал(а)', say: 'устал(а)' },
    { id: 'sad', face: '🌧️', label: 'Грустно', say: 'грустит' },
    { id: 'angry', face: '😤', label: 'Злюсь', say: 'не в духе' }
  ];

  let store = null;
  let unsubs = [];
  let tick = null;
  const data = { answers: [], moods: [], letters: [] };

  const el = {
    date: $('#homeDate'),
    greet: $('#homeGreet'),
    sub: $('#homeSub'),
    streakBox: $('#streakBox'),
    streakNum: $('#streakNum'),
    streakLabel: $('#streakLabel'),
    qText: $('#qText'),
    qForm: $('#qForm'),
    qInput: $('#qInput'),
    qAnswers: $('#qAnswers'),
    dailyStage: $('#dailyStage'),
    dailyNote: $('#dailyNote'),
    moodPick: $('#moodPick'),
    moodPartner: $('#moodPartner'),
    nightCard: document.querySelector('.night-card'),
    nightCount: $('#nightCount'),
    nightNote: $('#nightNote'),
    inbox: $('#letterInbox'),
    sent: $('#letterSent'),
    sentCount: $('#letterSentCount'),
    letterForm: $('#letterForm'),
    letterText: $('#letterText'),
    letterDate: $('#letterDate'),
    letterChips: $('#letterChips'),
    letterError: $('#letterError')
  };

  const me = () => KD.app.role;
  const other = () => KD.otherRole(KD.app.role);
  const today = () => KD.dateKey(new Date());

  function dayNumber(date) {
    return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
  }

  function questionFor(date) {
    // Шаг 37 взаимно прост с длиной списка — все вопросы пройдут по кругу без повторов подряд
    return QUESTIONS[(dayNumber(date) * 37) % QUESTIONS.length];
  }

  /* =================== Запуск =================== */

  function start(s) {
    stop();
    store = s;
    unsubs.push(store.watch('answers', (list) => { data.answers = list; renderQuestion(); renderStreak(); }, KD.app.onStoreError));
    unsubs.push(store.watch('moods', (list) => { data.moods = list; renderMood(); }, KD.app.onStoreError));
    unsubs.push(store.watch('letters', (list) => { data.letters = list; renderLetters(); }, KD.app.onStoreError));
    render();
    tick = setInterval(onTick, 1000);
  }

  function stop() {
    unsubs.forEach((u) => u());
    unsubs = [];
    clearInterval(tick);
    tick = null;
    store = null;
    data.answers = [];
    data.moods = [];
    data.letters = [];
  }

  let lastMinute = -1;
  function onTick() {
    if (document.hidden) return;
    renderNight();
    const m = new Date().getMinutes();
    if (m !== lastMinute) {
      lastMinute = m;
      renderHeader();
      renderDaily(false);
      renderLetters();
    }
  }

  function render() {
    renderHeader();
    renderQuestion();
    renderStreak();
    renderDaily(true);
    renderMood();
    renderNight();
    renderLetters();
    renderChips();
  }

  /* =================== Шапка =================== */

  function renderHeader() {
    const now = new Date();
    const h = now.getHours();
    const hello = h >= 5 && h < 12 ? 'Доброе утро' : h >= 12 && h < 18 ? 'Добрый день' : h >= 18 && h < 23 ? 'Добрый вечер' : 'Доброй ночи';
    el.greet.textContent = hello + ', ' + KD.roleName(me());
    el.date.textContent = now.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });

    const days = Math.floor((now - MET) / 86400000);
    const member = KD.app.members && KD.app.members[other()];
    const seen = member && member.lastSeen instanceof Date ? member.lastSeen : null;
    let who = '';
    if (seen && now - seen.getTime() < 150000) who = KD.roleName(other()) + ' сейчас на сайте.';
    else if (seen) who = KD.roleName(other()) + ' заходил(а) ' + KD.timeAgo(seen) + '.';
    el.sub.textContent = 'Вы вместе ' + days + ' ' + KD.plural(days, ['день', 'дня', 'дней']) + '. ' + who;
  }

  /* =================== Вопрос дня =================== */

  function answerOf(day, role) {
    return data.answers.find((a) => a.day === day && a.by === role);
  }

  function renderQuestion() {
    const day = today();
    el.qText.textContent = questionFor(new Date());
    const mine = answerOf(day, me());
    const theirs = answerOf(day, other());
    el.qForm.hidden = Boolean(mine);

    const frag = document.createDocumentFragment();
    if (mine) frag.append(answerBox(KD.roleName(me()) + ' (ты)', mine.text, true, false));
    if (theirs) {
      const box = answerBox(KD.roleName(other()), mine ? theirs.text : 'Ответ спрятан, пока ты не ответишь', false, !mine);
      if (!mine) box.append(make('span', 'q-lock', KD.roleName(other()) + ' уже ответил(а). Ответь — и увидишь'));
      frag.append(box);
    } else if (mine) {
      frag.append(make('p', 'q-waiting', 'Ждём ответ ' + KD.roleName(other()) + '. Как только ответит — увидишь здесь.'));
    }
    el.qAnswers.replaceChildren(frag);
  }

  function answerBox(who, text, isMine, locked) {
    const box = make('div', 'q-answer' + (isMine ? ' is-mine' : '') + (locked ? ' is-locked' : ''));
    box.append(make('span', 'q-who', who), make('span', 'q-said', text));
    return box;
  }

  el.qForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = KD.cleanText(el.qInput.value).slice(0, 400);
    if (!text) { el.qInput.focus(); return; }
    const day = today();
    try {
      await store.set('answers', day + '_' + me(), { day, by: me(), text, at: SERVER() }, false);
      el.qInput.value = '';
      KD.fx.burst(el.qAnswers, ['#6B4CF5', '#FF5A7A', '#FFD46B']);
    } catch (err) {
      console.error(err);
      KD.toast(KD.errorText(err));
    }
  });

  /* =================== Серия =================== */

  function bothAnswered(day) {
    return Boolean(answerOf(day, 'sherlock') && answerOf(day, 'watson'));
  }

  function renderStreak() {
    const d = new Date();
    if (!bothAnswered(KD.dateKey(d))) d.setDate(d.getDate() - 1); // сегодня ещё можно успеть
    let n = 0;
    while (n < 3650 && bothAnswered(KD.dateKey(d))) {
      n++;
      d.setDate(d.getDate() - 1);
    }
    el.streakNum.textContent = String(n);
    el.streakBox.classList.toggle('is-cold', n === 0);
    if (n === 0) {
      el.streakLabel.textContent = 'ответьте оба на вопрос дня — и загорится огонёк';
    } else {
      const doneToday = bothAnswered(today());
      el.streakLabel.textContent = KD.plural(n, ['день', 'дня', 'дней']) + ' подряд вы оба отвечаете' +
        (doneToday ? '. Сегодня засчитано' : '. Ответьте сегодня, чтобы не прервать');
    }
  }

  /* =================== Письмо дня =================== */

  function dailyKey() { return 'kinokoleso:daily:' + today() + ':' + me(); }

  function surpriseFor(day, role) {
    const rnd = KD.seededRandom(KD.hashString(day + ':' + role + ':' + (KD.app.room || '')));
    const roll = rnd();
    const tier = roll < 0.05 ? 'legend' : roll < 0.3 ? 'rare' : 'common';
    const pool = SURPRISES[tier];
    return { tier, text: pool[Math.floor(rnd() * pool.length)] };
  }

  let dailyRenderedFor = '';

  function renderDaily(force) {
    const key = today() + me();
    const opened = saved.get(dailyKey()) === '1';
    const now = new Date();
    const next = new Date(now); next.setHours(24, 0, 0, 0);
    const mins = Math.max(1, Math.round((next - now) / 60000));
    const left = mins >= 60 ? Math.floor(mins / 60) + ' ч ' + (mins % 60) + ' мин' : mins + ' мин';

    if (force || dailyRenderedFor !== key) {
      dailyRenderedFor = key;
      const s = surpriseFor(today(), me());
      const env = KD.fx.envelope({
        tone: s.tier === 'legend' ? 'gold' : s.tier === 'rare' ? 'violet' : 'coral',
        seal: '✦',
        title: opened ? '' : 'Открой меня',
        sub: opened ? '' : 'один раз в день',
        letter: letterNode(s),
        open: opened,
        label: 'Открыть письмо дня',
        onClick: opened ? null : async () => {
          saved.set(dailyKey(), '1');
          await env.open();
          renderDaily(false);
        }
      });
      el.dailyStage.replaceChildren(env);
    }
    el.dailyNote.textContent = opened ? 'Новое письмо через ' + left : 'Внутри может быть редкий или даже легендарный сюрприз';
  }

  function letterNode(s) {
    const box = make('span');
    const label = s.tier === 'legend' ? 'легендарное' : s.tier === 'rare' ? 'редкое' : 'обычное';
    box.append(
      make('span', 'daily-rarity' + (s.tier === 'legend' ? ' is-legend' : s.tier === 'rare' ? ' is-rare' : ''), label),
      document.createElement('br'),
      document.createTextNode(s.text.replace(/^(Редкий|Легендарный) конверт! /, ''))
    );
    return box;
  }

  /* =================== Настроение =================== */

  function renderMood() {
    const day = today();
    const mine = data.moods.find((m) => m.day === day && m.by === me());
    const theirs = data.moods.find((m) => m.day === day && m.by === other());

    if (!el.moodPick.childElementCount) {
      MOODS.forEach((m) => {
        const b = make('button', 'mood-btn');
        b.type = 'button';
        b.dataset.mood = m.id;
        b.setAttribute('aria-pressed', 'false');
        b.append(make('span', 'mood-face', m.face), make('span', '', m.label));
        b.addEventListener('click', () => {
          if (!store) return;
          KD.run(store.set('moods', today() + '_' + me(), { day: today(), by: me(), mood: m.id, at: SERVER() }, false));
        });
        el.moodPick.append(b);
      });
    }
    [...el.moodPick.children].forEach((b) => {
      const on = Boolean(mine && mine.mood === b.dataset.mood);
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', String(on));
    });

    el.moodPartner.replaceChildren();
    if (theirs) {
      const m = MOODS.find((x) => x.id === theirs.mood) || MOODS[2];
      el.moodPartner.append(
        document.createTextNode(m.face + ' '),
        make('b', '', KD.roleName(other())),
        document.createTextNode(' сегодня ' + m.say + '.')
      );
      if (['sad', 'tired', 'miss', 'hug', 'angry'].includes(m.id)) {
        el.moodPartner.append(document.createTextNode(' Может, написать что-то тёплое?'));
      }
    } else {
      el.moodPartner.textContent = KD.roleName(other()) + ' ещё не отметил(а) настроение.';
    }
  }

  /* =================== Анонс полуночи =================== */

  function renderNight() {
    if (!KD.midnight || !el.nightCount) return;
    const open = KD.midnight.isOpen();
    el.nightCard.classList.toggle('is-awake', open);
    if (open) {
      el.nightCount.textContent = 'Открыто';
      el.nightNote.textContent = 'полночная комната ждёт вас до часу ночи';
    } else {
      el.nightCount.textContent = KD.midnight.countdownText();
      el.nightNote.textContent = 'до полуночи по Бишкеку';
    }
  }

  /* =================== Письма в будущее =================== */

  function startOfDay(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }

  function untilText(date) {
    const ms = date - Date.now();
    if (ms <= 0) return 'можно открыть';
    const h = Math.ceil(ms / 3600000);
    if (h < 24) return 'откроется через ' + h + ' ' + KD.plural(h, ['час', 'часа', 'часов']);
    const d = Math.ceil(ms / 86400000);
    return 'откроется через ' + d + ' ' + KD.plural(d, ['день', 'дня', 'дней']);
  }

  function renderLetters() {
    if (!el.inbox) return;
    const mineIn = data.letters.filter((l) => l.to === me()).sort((a, b) => (a.openAt || 0) - (b.openAt || 0));
    const mineOut = data.letters.filter((l) => l.by === me()).sort((a, b) => (b.at || 0) - (a.at || 0));

    const frag = document.createDocumentFragment();
    if (!mineIn.length) {
      frag.append(make('li', 'empty-note', 'Пока писем для тебя нет. Напиши первым — и, может быть, тебе ответят тем же.'));
    }
    mineIn.forEach((l) => {
      const openAt = l.openAt instanceof Date ? l.openAt : new Date(l.openAt || 0);
      const ready = openAt.getTime() <= Date.now();
      const li = make('li', 'letter-item');
      const show = () => {
        KD.fx.showLetter({
          from: 'От ' + KD.roleGenitive(l.by),
          text: l.text,
          meta: 'Написано ' + (l.at instanceof Date ? KD.formatDay(l.at) : '') + ', открыто ' + KD.formatDay(openAt),
          tone: 'violet'
        });
        if (!l.openedAt && store) store.update('letters', l.id, { openedAt: SERVER() }).catch(() => {});
      };
      const env = KD.fx.envelope({
        tone: l.openedAt ? 'mint' : 'violet',
        seal: '♥',
        title: 'от ' + KD.roleGenitive(l.by),
        sub: ready ? (l.openedAt ? 'прочитано' : 'можно открыть') : 'до ' + KD.formatDay(openAt),
        letter: l.openedAt ? l.text : '',
        open: Boolean(l.openedAt),
        label: 'Открыть письмо',
        onClick: ready ? show : () => KD.toast('Это письмо ещё запечатано: ' + untilText(openAt) + '.')
      });
      const cap = make('span', 'letter-cap');
      if (ready && !l.openedAt) cap.append(make('b', '', 'Можно открыть!'));
      else if (!ready) cap.append(make('span', 'letter-countdown', untilText(openAt)));
      else cap.textContent = 'Открыто ' + (l.openedAt instanceof Date ? KD.formatDay(l.openedAt) : '');
      li.append(env, cap);
      frag.append(li);
    });
    el.inbox.replaceChildren(frag);

    const sent = document.createDocumentFragment();
    if (!mineOut.length) sent.append(make('li', 'empty-note', 'Ты ещё не отправлял(а) писем.'));
    mineOut.forEach((l) => {
      const openAt = l.openAt instanceof Date ? l.openAt : new Date(l.openAt || 0);
      const li = make('li', 'letter-row');
      li.append(
        make('span', 'letter-row-text', l.text),
        make('span', 'letter-row-meta', 'для ' + KD.roleGenitive(l.to) + ', ' +
          (l.openedAt ? 'уже прочитано' : openAt <= Date.now() ? 'можно открыть' : untilText(openAt)))
      );
      if (!l.openedAt) {
        const del = make('button', 'text-link', 'Забрать');
        del.type = 'button';
        KD.armButton(del, 'Точно забрать?', () => KD.run(store.remove('letters', l.id), 'Письмо забрано'));
        li.append(del);
      }
      sent.append(li);
    });
    el.sent.replaceChildren(sent);
    el.sentCount.textContent = mineOut.length ? String(mineOut.length) : '';
  }

  /* ---------- Форма письма ---------- */

  function nextDate(month, day) {
    const now = new Date();
    let d = new Date(now.getFullYear(), month, day);
    if (d <= now) d = new Date(now.getFullYear() + 1, month, day);
    return d;
  }

  function chipDates() {
    const now = startOfDay(new Date());
    const plus = (n) => { const d = new Date(now); d.setDate(d.getDate() + n); return d; };
    const plusMonth = () => { const d = new Date(now); d.setMonth(d.getMonth() + 1); return d; };
    return [
      { label: 'Завтра', date: plus(1) },
      { label: 'Через неделю', date: plus(7) },
      { label: 'Через месяц', date: plusMonth() },
      { label: 'В нашу годовщину', date: nextDate(8, 7) },
      { label: 'В Новый год', date: nextDate(0, 1) }
    ];
  }

  function setLetterDate(d) {
    el.letterDate.value = KD.dateKey(d);
    [...el.letterChips.children].forEach((c) => c.classList.toggle('is-on', c.dataset.date === el.letterDate.value));
  }

  function renderChips() {
    const frag = document.createDocumentFragment();
    chipDates().forEach((c) => {
      const b = make('button', 'chip', c.label);
      b.type = 'button';
      b.dataset.date = KD.dateKey(c.date);
      b.title = KD.formatDay(c.date);
      b.addEventListener('click', () => setLetterDate(c.date));
      frag.append(b);
    });
    el.letterChips.replaceChildren(frag);
    const tomorrow = startOfDay(new Date()); tomorrow.setDate(tomorrow.getDate() + 1);
    el.letterDate.min = KD.dateKey(tomorrow);
    if (!el.letterDate.value) setLetterDate(tomorrow);
  }

  el.letterDate.addEventListener('change', () => {
    [...el.letterChips.children].forEach((c) => c.classList.toggle('is-on', c.dataset.date === el.letterDate.value));
  });

  el.letterForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    el.letterError.hidden = true;
    const text = String(el.letterText.value || '').trim().slice(0, 2000);
    if (!text) { el.letterText.focus(); return; }
    const openAt = el.letterDate.value ? KD.parseDateKey(el.letterDate.value) : null;
    if (!openAt || isNaN(openAt.getTime()) || openAt <= new Date()) {
      el.letterError.textContent = 'Выбери день в будущем — хотя бы завтра.';
      el.letterError.hidden = false;
      return;
    }
    const res = await KD.run(
      store.add('letters', { by: me(), to: other(), text, openAt, at: SERVER() }),
      'Письмо запечатано. ' + KD.roleName(other()) + ' откроет его ' + KD.formatDay(openAt)
    );
    if (res !== undefined) {
      el.letterText.value = '';
      el.letterForm.closest('details').open = false;
    }
  });

  KD.home = { start, stop, render, enter: render, questionFor };
})();
