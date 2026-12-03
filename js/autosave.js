// Автозбереження прогресу у файл (Chrome/Edge). Обираєш файл один раз, далі сайт сам його оновлює.
// Файл того ж формату, що й «Зберегти копію», тому відновлюється кнопкою «Відновити з файлу».
(function () {
  const supported = 'showSaveFilePicker' in window;
  const DB = 'jsp-autosave', ST = 'h', KEY = 'handle';
  const ls = { get: k => { try { return localStorage.getItem(k); } catch { return null; } },
               set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };

  const idb = () => new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(ST); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  async function getH() { try { const db = await idb(); return await new Promise(res => { const q = db.transaction(ST).objectStore(ST).get(KEY); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); }); } catch { return null; } }
  async function setH(h) { const db = await idb(); return new Promise((res, rej) => { const t = db.transaction(ST, 'readwrite'); if (h) t.objectStore(ST).put(h, KEY); else t.objectStore(ST).delete(KEY); t.oncomplete = res; t.onerror = () => rej(t.error); }); }

  function snapshot() {
    const data = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k.startsWith('jsp:') && k !== 'jsp:backup:last' && !k.startsWith('jsp:autosave:')) data[k] = localStorage.getItem(k);
    }
    return data;
  }
  async function perm(h, ask) {
    const o = { mode: 'readwrite' };
    try { if ((await h.queryPermission(o)) === 'granted') return true; if (ask && (await h.requestPermission(o)) === 'granted') return true; } catch {}
    return false;
  }

  let lastBody = null, armed = false, busy = false;
  function armClick() { // Chrome дозволяє «повернути дозвіл» лише після кліку: перший клік на будь-якій сторінці сайту
    if (armed) return; armed = true;
    document.addEventListener('click', async () => { armed = false; const h = await getH(); if (h && await perm(h, true)) save(true); }, { once: true, capture: true });
  }
  async function save(force) {
    if (!supported || busy) return 'unsupported';
    const h = await getH(); if (!h) return 'off';
    if (!(await perm(h, false))) { armClick(); return 'need-permission'; }
    const data = snapshot(), body = JSON.stringify(data);
    if (!force && body === lastBody) return 'same';
    busy = true;
    try {
      const w = await h.createWritable();
      await w.write(JSON.stringify({ app: 'js-practice', date: new Date().toISOString(), data }, null, 1));
      await w.close();
      lastBody = body; ls.set('jsp:autosave:last', String(Date.now())); ls.set('jsp:backup:last', String(Date.now()));
      return 'ok';
    } catch (e) { return 'error: ' + e.message; } finally { busy = false; }
  }

  async function enable() {
    const h = await showSaveFilePicker({ suggestedName: 'js-practice-autosave.json', startIn: 'documents', types: [{ description: 'JSON', accept: { 'application/json': ['.json'] } }] });
    await setH(h); return save(true);
  }
  async function disable() { await setH(null); ls.set('jsp:autosave:last', ''); }

  // ---- панель на головній ----
  async function panel(host) {
    const box = document.createElement('div'); box.className = 'backup'; box.style.marginTop = '16px';
    host.appendChild(box);
    async function draw(msg) {
      const h = supported ? await getH() : null, last = +ls.get('jsp:autosave:last') || 0;
      if (!supported) { box.innerHTML = '<h3>🔄 Автозбереження</h3><p>Працює лише в Chrome або Edge. У цьому браузері користуйся кнопкою «Зберегти копію».</p>'; return; }
      box.innerHTML = `<h3>🔄 Автозбереження</h3>` + (h
        ? `<p>Увімкнено ✅ ${last ? 'Остання автозапис: ' + new Date(last).toLocaleString('uk-UA') + '.' : 'Ще не було запису.'} Файл: <b>${h.name}</b>.</p>
           <button id="as-now">Зберегти зараз</button> <button id="as-off" class="sec">Вимкнути</button>`
        : `<p>Один раз вибери файл, і сайт сам оновлюватиме його, поки ти вчишся. Клацати «Зберегти копію» вже не треба.</p>
           <p class="warn">Збережи файл <b>поза папкою js-practice</b> (наприклад, у Документах). Інакше Live Server щоразу перезавантажуватиме сторінку.</p>
           <button id="as-on">Увімкнути автозбереження</button>`) + ` <span id="as-msg">${msg || ''}</span>`;
      const q = s => box.querySelector(s), say = t => { q('#as-msg').textContent = t; };
      if (q('#as-on')) q('#as-on').onclick = async () => { try { const r = await enable(); await draw(r === 'ok' ? 'Готово, перший запис зроблено.' : 'Не вийшло: ' + r); } catch (e) { say(e.name === 'AbortError' ? 'Скасовано.' : 'Помилка: ' + e.message); } };
      if (q('#as-now')) q('#as-now').onclick = async () => { const r = await save(true); await draw(r === 'ok' ? 'Збережено.' : r === 'need-permission' ? 'Клікни ще раз і дозволь доступ до файлу.' : r); };
      if (q('#as-off')) q('#as-off').onclick = async () => { await disable(); await draw('Вимкнено.'); };
    }
    await draw();
  }

  // ---- тиха робота на всіх сторінках ----
  if (supported) {
    setTimeout(() => save(false), 3000);
    setInterval(() => save(false), 120000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(false); });
  }
  window.JSPAutosave = { panel, save, enable, disable, supported };
})();
