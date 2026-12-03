// Лічильник часу: рахує лише АКТИВНИЙ час (вкладка видима і ти щось робив за останні 2 хвилини).
// Дані: localStorage 'jsp:time' = { "2026-12-03": { s: секунди, n: кількість перевірок, ok: успішних } }
(function () {
  const KEY = 'jsp:time', GOAL = 'jsp:time:goal', IDLE = 120; // сек. без дій = пауза
  const rd = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const wr = o => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch {} };
  const p2 = n => String(n).padStart(2, '0');
  const dkey = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const monday = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };

  function fmt(sec) {
    sec = Math.round(sec);
    if (sec < 60) return sec <= 0 ? '0 хв' : '<1 хв';
    const m = Math.round(sec / 60);
    return m < 60 ? `${m} хв` : `${Math.floor(m / 60)} год ${p2(m % 60)} хв`;
  }
  const goalMin = () => { const g = +localStorage.getItem(GOAL); return g > 0 ? g : 45; };

  // ---- облік ----
  let last = Date.now(), pending = 0, pendingDay = dkey(new Date());
  ['keydown', 'mousemove', 'mousedown', 'wheel', 'scroll', 'touchstart', 'click'].forEach(e => addEventListener(e, () => { last = Date.now(); }, { passive: true, capture: true }));

  function flush() {
    if (pending <= 0) return;
    const o = rd(), d = o[pendingDay] || { s: 0, n: 0, ok: 0 };
    d.s += pending; o[pendingDay] = d; wr(o); pending = 0;
  }
  setInterval(() => {
    const today = dkey(new Date());
    if (today !== pendingDay) { flush(); pendingDay = today; }
    if (document.visibilityState === 'visible' && Date.now() - last < IDLE * 1000) pending += 1;
    if (pending >= 5) flush();
  }, 1000);
  addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') flush(); });

  function mark(ok) { // викликається після кнопки «Перевірити»
    flush();
    const k = dkey(new Date()), o = rd(), d = o[k] || { s: 0, n: 0, ok: 0 };
    d.n++; if (ok) d.ok++; o[k] = d; wr(o);
  }

  // ---- підсумки ----
  const secOf = (o, d) => (o[dkey(d)] || {}).s || 0;
  function sum(o, from, to) { let s = 0, n = 0, ok = 0, days = 0; for (let d = new Date(from); d <= to; d = addDays(d, 1)) { const r = o[dkey(d)]; if (r) { s += r.s; n += r.n || 0; ok += r.ok || 0; if (r.s >= 60) days++; } } return { s, n, ok, days }; }
  function totals() {
    flush();
    const o = rd(), now = new Date(), t0 = new Date(now); t0.setHours(0, 0, 0, 0);
    const wk = sum(o, monday(now), now), m = sum(o, new Date(now.getFullYear(), now.getMonth(), 1), now);
    const l7 = sum(o, addDays(t0, -6), now), l30 = sum(o, addDays(t0, -29), now);
    const all = sum(o, new Date(2020, 0, 1), now);
    let streak = 0; for (let d = new Date(t0); ; d = addDays(d, -1)) { if (((o[dkey(d)] || {}).s || 0) >= 60) streak++; else if (+d === +t0) continue; else break; }
    return { o, today: secOf(o, now), wk, m, l7, l30, all, streak };
  }

  // ---- віджет на головній ----
  function card(host) {
    const T = totals(), g = goalMin() * 60, pct = Math.min(100, Math.round(T.today / g * 100));
    const box = document.createElement('div');
    box.className = 'timecard';
    box.innerHTML = `<h3>⏱ Час на сайті</h3>
      <div class="tc-grid"><div><b>${fmt(T.today)}</b><small>сьогодні</small></div><div><b>${fmt(T.wk.s)}</b><small>цей тиждень</small></div><div><b>${fmt(T.m.s)}</b><small>цей місяць</small></div><div><b>${T.streak}</b><small>днів поспіль</small></div></div>
      <div class="tc-bar" title="Ціль на день: ${goalMin()} хв"><i style="width:${pct}%"></i></div>
      <p class="tc-note">Ціль на день ${goalMin()} хв · зроблено ${pct}% · <a href="stats.html">повна статистика →</a></p>`;
    host.appendChild(box);
  }

  // ---- бейдж у шапці ----
  function badge() {
    const h = document.querySelector('.header'); if (!h) return;
    const a = document.createElement('a');
    a.href = 'stats.html'; a.className = 'tbadge'; a.title = 'Активний час сьогодні. Клік — статистика';
    h.appendChild(a);
    const upd = () => { a.textContent = '⏱ ' + fmt(totals().today); };
    upd(); setInterval(upd, 10000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', badge); else badge();

  window.JSPTime = { mark, totals, card, fmt, dkey, addDays, monday, rd, goalMin, setGoal: m => { try { localStorage.setItem(GOAL, String(m)); } catch {} } };
})();
