/* Щоденник думок — КПТ-щоденник автоматичних думок.
   Vanilla JS, без залежностей. Дані: localStorage. */
(function () {
  'use strict';

  var STORAGE_KEY = 'shchodennyk_entries_v1';
  var CURRENT_KEY = 'shchodennyk_current_v1';
  var TEXT_KEYS = ['situation', 'thought', 'emotion', 'urge', 'action', 'anxiety'];
  var SECTIONS = [
    { n: 1, key: 'situation', title: 'Що сталося?' },
    { n: 2, key: 'thought',   title: 'Яка думка виникла?' },
    { n: 3, key: 'emotion',   title: 'Що я відчув?' },
    { n: 4, key: 'urge',      title: 'Що захотілося зробити?' },
    { n: 5, key: 'action',    title: 'Що я зробив?' },
    { n: 6, key: 'anxiety',   title: 'Що сталося з тривогою?' }
  ];
  var DT_RE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;

  // ---------- helpers ----------
  var $ = function (id) { return document.getElementById(id); };
  function pad(n) { return String(n).padStart(2, '0'); }
  function fmtDate(d) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function nowStr() { return fmtDate(new Date()); }
  function toInputDt(s) { return (s || '').replace(' ', 'T'); }
  function fromInputDt(v) { return (v || '').replace('T', ' ').slice(0, 16); }
  function uid() {
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function str(v) { return typeof v === 'string' ? v : (v == null ? '' : String(v)); }

  // ---------- storage ----------
  function normalize(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var e = {
      id: typeof raw.id === 'string' && raw.id ? raw.id : uid(),
      datetime: DT_RE.test(raw.datetime) ? raw.datetime : nowStr(),
      intensity: null,
      createdAt: Number(raw.createdAt) || Date.now(),
      updatedAt: Number(raw.updatedAt) || Number(raw.createdAt) || Date.now()
    };
    TEXT_KEYS.forEach(function (k) { e[k] = str(raw[k]); });
    var i = raw.intensity;
    if (i !== null && i !== '' && i !== undefined && !isNaN(Number(i))) {
      e.intensity = Math.max(0, Math.min(10, Math.round(Number(i))));
    }
    return e;
  }

  function loadEntries() {
    try {
      var arr = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      return Array.isArray(arr) ? arr.map(normalize).filter(Boolean) : [];
    } catch (err) {
      console.error(err);
      return [];
    }
  }

  var entries = loadEntries();
  var currentId = null;
  var intensity = null;

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
      return true;
    } catch (err) {
      console.error(err);
      toast('⚠ Не вдалося зберегти (переповнене сховище?)');
      return false;
    }
  }
  function setCurrent(id) {
    currentId = id;
    try {
      if (id) localStorage.setItem(CURRENT_KEY, id);
      else localStorage.removeItem(CURRENT_KEY);
    } catch (e) { /* ignore */ }
  }
  function findEntry(id) {
    for (var i = 0; i < entries.length; i++) if (entries[i].id === id) return entries[i];
    return null;
  }

  function isFilled(d) {
    return TEXT_KEYS.some(function (k) { return str(d[k]).trim() !== ''; }) || d.intensity !== null;
  }
  function missingSections(e) {
    var miss = [];
    SECTIONS.forEach(function (s) {
      var empty = str(e[s.key]).trim() === '';
      if (s.key === 'emotion' && e.intensity === null) empty = true;
      if (empty) miss.push(s.n);
    });
    return miss;
  }
  function isDraft(e) { return missingSections(e).length > 0; }

  function sortDesc(a, b) {
    if (a.datetime !== b.datetime) return a.datetime < b.datetime ? 1 : -1;
    return b.createdAt - a.createdAt;
  }
  function sortAsc(a, b) { return -sortDesc(a, b); }

  // ---------- toast ----------
  var toastTimer;
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2400);
  }

  // ---------- navigation ----------
  var TITLES = { history: 'Історія', export: 'Експорт' };
  var activeScreen = 'entry';

  function show(name) {
    activeScreen = name;
    document.querySelectorAll('.screen').forEach(function (s) {
      s.classList.toggle('active', s.id === 'screen-' + name);
    });
    document.querySelectorAll('.tab').forEach(function (t) {
      t.classList.toggle('active', t.dataset.screen === name);
    });
    updateTitle();
    if (name === 'history') renderHistory();
    if (name === 'export') renderExport();
    if (name === 'entry' && !currentId && !dtTouched) fDt.value = toInputDt(nowStr());
    window.scrollTo(0, 0);
  }
  function updateTitle() {
    var title = TITLES[activeScreen];
    if (!title) title = currentId ? 'Редагування' : 'Новий запис';
    $('screenTitle').textContent = title;
    $('saveStatus').style.visibility = activeScreen === 'entry' ? 'visible' : 'hidden';
  }

  // ---------- form ----------
  var form = $('entryForm');
  var fDt = $('f-datetime');
  var fRange = $('f-intensity');

  function intensityColor(v) {
    // 0 → зелений, 10 → червоний
    var hue = Math.round(130 - (v / 10) * 130);
    return 'hsl(' + hue + ', 75%, 62%)';
  }
  function renderIntensity() {
    var box = $('intensityBox');
    var out = $('intensityValue');
    if (intensity === null) {
      box.classList.add('unset');
      out.textContent = '—';
      fRange.value = 0;
      box.style.removeProperty('--ival-color');
      fRange.style.setProperty('--pct', '0%');
    } else {
      box.classList.remove('unset');
      out.textContent = String(intensity);
      fRange.value = intensity;
      box.style.setProperty('--ival-color', intensityColor(intensity));
      fRange.style.setProperty('--pct', (intensity * 10) + '%');
    }
  }

  function autoGrow(ta) {
    ta.style.height = 'auto';
    ta.style.height = Math.max(ta.scrollHeight + 2, 52) + 'px';
  }
  function growAll() { form.querySelectorAll('textarea').forEach(autoGrow); }

  function readForm() {
    var d = { datetime: fromInputDt(fDt.value), intensity: intensity };
    TEXT_KEYS.forEach(function (k) { d[k] = $('f-' + k).value; });
    if (!DT_RE.test(d.datetime)) d.datetime = nowStr();
    return d;
  }

  function fillForm(e) {
    TEXT_KEYS.forEach(function (k) { $('f-' + k).value = e ? e[k] : ''; });
    fDt.value = toInputDt(e ? e.datetime : nowStr());
    dtTouched = false;
    intensity = e ? e.intensity : null;
    renderIntensity();
    growAll();
    $('btnDelete').hidden = !e;
    $('btnNew').hidden = !e;
    setStatus(e ? (isDraft(e) ? 'Чернетка' : 'Збережено') : '', false);
    updateTitle();
  }

  function setStatus(text, ok) {
    var s = $('saveStatus');
    s.textContent = text;
    s.classList.toggle('ok', !!ok);
  }

  // Автозбереження при кожній зміні
  function autosave() {
    var d = readForm();
    var e = currentId ? findEntry(currentId) : null;

    if (!isFilled(d)) {
      // запис повністю очищено — прибираємо, щоб не плодити порожні
      if (e) {
        entries = entries.filter(function (x) { return x.id !== e.id; });
        persist();
        setCurrent(null);
        $('btnDelete').hidden = true;
        $('btnNew').hidden = true;
        updateTitle();
        updateBadges();
      }
      setStatus('', false);
      return null;
    }

    if (!e) {
      // новий запис: якщо час не редагували вручну — беремо поточний момент
      if (!dtTouched) { d.datetime = nowStr(); fDt.value = toInputDt(d.datetime); }
      e = normalize({ id: uid(), createdAt: Date.now() });
      entries.push(e);
      setCurrent(e.id);
      $('btnDelete').hidden = false;
      $('btnNew').hidden = false;
      updateTitle();
    }
    TEXT_KEYS.forEach(function (k) { e[k] = d[k]; });
    e.datetime = d.datetime;
    e.intensity = d.intensity;
    e.updatedAt = Date.now();

    if (persist()) {
      var t = new Date();
      setStatus('✓ Автозбережено ' + pad(t.getHours()) + ':' + pad(t.getMinutes()) + ':' + pad(t.getSeconds()), true);
    }
    updateBadges();
    return e;
  }

  form.addEventListener('input', function (ev) {
    if (ev.target.tagName === 'TEXTAREA') autoGrow(ev.target);
    if (ev.target === fRange) return; // обробляється окремо
    autosave();
  });
  var dtTouched = false;
  fDt.addEventListener('input', function () { dtTouched = true; });
  fDt.addEventListener('change', function () { dtTouched = true; autosave(); });

  // слайдер
  fRange.addEventListener('input', function () {
    intensity = Number(fRange.value);
    renderIntensity();
    autosave();
  });
  // дотик до слайдера в стані «—» одразу встановлює значення
  fRange.addEventListener('pointerdown', function () {
    if (intensity === null) {
      setTimeout(function () {
        if (intensity === null) { intensity = Number(fRange.value); renderIntensity(); autosave(); }
      }, 0);
    }
  });
  function step(delta) {
    var v = intensity === null ? (delta > 0 ? 0 : 0) : intensity + delta;
    if (intensity === null && delta > 0) v = 1;
    intensity = Math.max(0, Math.min(10, v));
    renderIntensity();
    autosave();
  }
  $('btnMinus').addEventListener('click', function () { step(-1); });
  $('btnPlus').addEventListener('click', function () { step(1); });
  $('btnIntensityReset').addEventListener('click', function () {
    intensity = null; renderIntensity(); autosave();
  });

  // швидкі чіпи
  document.querySelectorAll('.chips').forEach(function (box) {
    box.addEventListener('click', function (ev) {
      var chip = ev.target.closest('.chip');
      if (!chip) return;
      var target = $(box.dataset.target);
      var word = chip.textContent.trim();
      var cur = target.value.trim();
      if (box.dataset.mode === 'list') {
        var parts = cur ? cur.split(/\s*,\s*/) : [];
        var lower = parts.map(function (p) { return p.toLowerCase(); });
        var idx = lower.indexOf(word.toLowerCase());
        if (idx >= 0) parts.splice(idx, 1); else parts.push(cur ? word.toLowerCase() : word);
        target.value = parts.join(', ');
      } else {
        target.value = cur ? cur + '. ' + word : word;
      }
      if (target.tagName === 'TEXTAREA') autoGrow(target);
      autosave();
    });
  });

  $('btnNow').addEventListener('click', function () {
    fDt.value = toInputDt(nowStr());
    autosave();
  });

  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var d = readForm();
    if (!isFilled(d)) {
      toast('Заповніть хоча б одне поле');
      $('f-situation').focus();
      return;
    }
    var e = autosave();
    if (document.activeElement) document.activeElement.blur();
    toast(isDraft(e) ? '✓ Збережено як чернетку' : '✓ Запис збережено');
    setCurrent(null);
    fillForm(null);
    show('history');
  });

  $('btnNew').addEventListener('click', function () {
    var e = currentId ? findEntry(currentId) : null;
    if (e) toast(isDraft(e) ? 'Чернетку збережено' : 'Запис збережено');
    setCurrent(null);
    fillForm(null);
    window.scrollTo(0, 0);
  });

  $('btnDelete').addEventListener('click', function () {
    if (!currentId) return;
    if (!confirm('Видалити цей запис назавжди?')) return;
    var id = currentId;
    entries = entries.filter(function (x) { return x.id !== id; });
    persist();
    setCurrent(null);
    fillForm(null);
    updateBadges();
    toast('Запис видалено');
    show('history');
  });

  function openEntry(id) {
    var e = findEntry(id);
    if (!e) return;
    setCurrent(id);
    fillForm(e);
    show('entry');
    // переходимо до першого незаповненого пункту
    var miss = missingSections(e);
    if (miss.length) {
      var key = SECTIONS[miss[0] - 1].key;
      var fieldEl = $('f-' + key).closest('.field');
      setTimeout(function () { fieldEl.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 50);
    }
  }

  // ---------- history ----------
  var filter = 'all';
  document.querySelectorAll('.filter').forEach(function (b) {
    b.addEventListener('click', function () {
      filter = b.dataset.filter;
      document.querySelectorAll('.filter').forEach(function (x) { x.classList.toggle('active', x === b); });
      renderHistory();
    });
  });

  function updateBadges() {
    var drafts = entries.filter(isDraft).length;
    var b = $('draftBadge');
    b.textContent = drafts;
    b.hidden = drafts === 0;
    $('countAll').textContent = entries.length;
    $('countDraft').textContent = drafts;
  }

  function renderHistory() {
    updateBadges();
    var list = $('entryList');
    list.textContent = '';
    var items = entries.slice().sort(sortDesc);
    if (filter === 'draft') items = items.filter(isDraft);

    $('emptyState').hidden = items.length > 0;
    if (!items.length && filter === 'draft' && entries.length) {
      $('emptyState').hidden = false;
      $('emptyState').querySelector('p').textContent = 'Чернеток немає — все дописано 👍';
    } else {
      $('emptyState').querySelector('p').textContent = 'Записів поки немає.';
    }

    var frag = document.createDocumentFragment();
    items.forEach(function (e) {
      var li = el('li');
      var draft = isDraft(e);
      var card = el('button', 'entry-card' + (draft ? ' draft' : ''));
      card.type = 'button';
      card.dataset.id = e.id;

      var top = el('div', 'card-top');
      top.appendChild(el('span', 'card-date', e.datetime));
      if (draft) top.appendChild(el('span', 'badge', 'Чернетка'));
      card.appendChild(top);

      var main = e.thought.trim() || e.situation.trim() || e.emotion.trim() || e.urge.trim() || e.action.trim() || e.anxiety.trim() || '(без тексту)';
      card.appendChild(el('p', 'card-thought', main));

      var meta = [];
      if (e.emotion.trim()) meta.push(e.emotion.trim() + (e.intensity !== null ? ' · ' + e.intensity + '/10' : ''));
      else if (e.intensity !== null) meta.push('Інтенсивність ' + e.intensity + '/10');
      if (e.situation.trim() && main !== e.situation.trim()) meta.push(e.situation.trim());
      if (meta.length) card.appendChild(el('div', 'card-meta', meta.join(' — ')));

      if (draft) {
        card.appendChild(el('div', 'card-missing', 'Дописати пункти: ' + missingSections(e).join(', ')));
      }
      li.appendChild(card);
      frag.appendChild(li);
    });
    list.appendChild(frag);
  }

  $('entryList').addEventListener('click', function (ev) {
    var card = ev.target.closest('.entry-card');
    if (card) openEntry(card.dataset.id);
  });

  // ---------- export ----------
  function indent(text) {
    var t = str(text).trim();
    if (!t) return '   —';
    return t.split(/\r?\n/).map(function (l) { return '   ' + l; }).join('\n');
  }

  function buildReport() {
    var list = entries.slice().sort(sortAsc);
    var drafts = list.filter(isDraft).length;
    var line = '========================================';
    var thin = '----------------------------------------';
    var out = [];
    out.push('ЩОДЕННИК ДУМОК (КПТ — автоматичні думки)');
    out.push('Сформовано: ' + nowStr());
    if (list.length) out.push('Період: ' + list[0].datetime.slice(0, 10) + ' — ' + list[list.length - 1].datetime.slice(0, 10));
    out.push('Записів: ' + list.length + (drafts ? ' (з них незавершених: ' + drafts + ')' : ''));
    out.push(line);

    list.forEach(function (e, i) {
      out.push('');
      out.push('Запис №' + (i + 1) + ' · ' + e.datetime + (isDraft(e) ? '  [ЧЕРНЕТКА]' : ''));
      out.push(thin);
      SECTIONS.forEach(function (s) {
        out.push(s.n + '. ' + s.title);
        if (s.key === 'emotion') {
          var em = e.emotion.trim();
          var val = em || '—';
          if (e.intensity !== null) val += ' — інтенсивність ' + e.intensity + '/10';
          out.push(indent(val));
        } else {
          out.push(indent(e[s.key]));
        }
      });
    });
    if (!list.length) { out.push(''); out.push('(записів немає)'); }
    out.push('');
    out.push(line);
    return out.join('\n');
  }

  function renderExport() {
    var drafts = entries.filter(isDraft).length;
    $('exportStats').textContent = entries.length
      ? 'Записів: ' + entries.length + (drafts ? ' · чернеток: ' + drafts : '') + '. У звіті — у хронологічному порядку.'
      : 'Записів поки немає.';
    $('reportPreview').textContent = buildReport();
  }

  function download(filename, content, mime) {
    var blob = new Blob([content], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
  }

  $('btnDownloadTxt').addEventListener('click', function () {
    if (!entries.length) { toast('Немає записів для експорту'); return; }
    // BOM — щоб кирилиця коректно відкривалась у Блокноті/на телефоні
    download('shchodennyk_dumok.txt', '\uFEFF' + buildReport().replace(/\n/g, '\r\n'), 'text/plain;charset=utf-8');
    toast('Файл shchodennyk_dumok.txt завантажено');
  });

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).catch(function () { return fallbackCopy(text); });
    }
    return fallbackCopy(text);
  }
  function fallbackCopy(text) {
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove();
      ok ? resolve() : reject(new Error('copy failed'));
    });
  }

  $('btnCopyAll').addEventListener('click', function () {
    if (!entries.length) { toast('Немає записів для копіювання'); return; }
    copyText(buildReport()).then(
      function () { toast('✓ Щоденник скопійовано в буфер обміну'); },
      function () { toast('Не вдалося скопіювати — відкрийте «Попередній перегляд» і скопіюйте вручну'); }
    );
  });

  $('btnExportJson').addEventListener('click', function () {
    var data = {
      app: 'shchodennyk-dumok',
      version: 1,
      exportedAt: new Date().toISOString(),
      entries: entries.slice().sort(sortAsc)
    };
    download('shchodennyk_backup_' + nowStr().slice(0, 10) + '.json', JSON.stringify(data, null, 2), 'application/json');
    toast('Резервну копію збережено (' + entries.length + ' зап.)');
  });

  $('btnImportJson').addEventListener('click', function () { $('importFile').click(); });
  $('importFile').addEventListener('change', function (ev) {
    var file = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var parsed;
      try { parsed = JSON.parse(String(reader.result).replace(/^\uFEFF/, '')); }
      catch (e) { toast('⚠ Файл не є коректним JSON'); return; }
      var arr = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.entries) ? parsed.entries : null);
      if (!arr) { toast('⚠ У файлі не знайдено записів'); return; }
      var incoming = arr.map(normalize).filter(function (e) { return e && isFilled(e); });
      if (!incoming.length) { toast('У файлі немає записів'); return; }
      if (!confirm('Імпортувати ' + incoming.length + ' зап.? Наявні записи збережуться, однакові — оновляться до новішої версії.')) return;

      var added = 0, updated = 0;
      var byId = {};
      entries.forEach(function (e) { byId[e.id] = e; });
      incoming.forEach(function (e) {
        var ex = byId[e.id];
        if (!ex) { entries.push(e); byId[e.id] = e; added++; }
        else if (e.updatedAt > ex.updatedAt) { Object.assign(ex, e); updated++; }
      });
      persist();
      updateBadges();
      renderExport();
      if (currentId && findEntry(currentId)) fillForm(findEntry(currentId));
      toast('Імпорт: додано ' + added + ', оновлено ' + updated);
    };
    reader.onerror = function () { toast('⚠ Не вдалося прочитати файл'); };
    reader.readAsText(file, 'utf-8');
  });

  // ---------- tabs ----------
  document.querySelectorAll('.tab').forEach(function (t) {
    t.addEventListener('click', function () { show(t.dataset.screen); });
  });
  document.querySelectorAll('[data-goto]').forEach(function (b) {
    b.addEventListener('click', function () { show(b.dataset.goto); });
  });

  // ---------- екранна клавіатура ----------
  (function keyboard() {
    var vv = window.visualViewport;
    var baseH = window.innerHeight;
    function check() {
      var h = vv ? vv.height : window.innerHeight;
      if (!document.activeElement || !/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) {
        baseH = Math.max(baseH, h);
      }
      var focusedText = document.activeElement && /^(TEXTAREA)$|^INPUT$/.test(document.activeElement.tagName) &&
        document.activeElement.type !== 'range';
      document.body.classList.toggle('kb-open', !!focusedText && h < baseH * 0.78);
    }
    if (vv) vv.addEventListener('resize', check);
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', function () { baseH = 0; setTimeout(check, 300); });

    document.addEventListener('focusin', function (ev) {
      var t = ev.target;
      if (!/^(INPUT|TEXTAREA)$/.test(t.tagName) || t.type === 'range') return;
      setTimeout(function () {
        check();
        t.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }, 300);
    });
    document.addEventListener('focusout', function () { setTimeout(check, 100); });
  })();

  // Enter у полі емоції → перехід до наступного поля
  $('f-emotion').addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter') { ev.preventDefault(); $('f-urge').focus(); }
  });

  // синхронізація між вкладками
  window.addEventListener('storage', function (ev) {
    if (ev.key !== STORAGE_KEY) return;
    entries = loadEntries();
    updateBadges();
    if (activeScreen === 'history') renderHistory();
    if (activeScreen === 'export') renderExport();
  });

  // ---------- init ----------
  (function init() {
    var saved = null;
    try { saved = localStorage.getItem(CURRENT_KEY); } catch (e) { /* ignore */ }
    var e = saved ? findEntry(saved) : null;
    if (e) { currentId = e.id; fillForm(e); } else { setCurrent(null); fillForm(null); }
    updateBadges();
    show('entry');

    // запит постійного сховища (менше шансів, що браузер сам очистить дані)
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persisted().then(function (p) { if (!p) navigator.storage.persist(); }).catch(function () {});
    }
  })();

  // ---------- service worker ----------
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function (err) {
        console.warn('SW registration failed:', err);
      });
    });
  }
})();
