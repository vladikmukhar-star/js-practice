// Генерує сторінку модуля з data/module-N.json. Відповідей тут немає — тільки ТЗ.
const N = new URLSearchParams(location.search).get('m') || '1';
const app = document.getElementById('app');
const store = {
  get(k, d) { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} }
};
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// мінімальний markdown: ```код```, `код`, **жирний**, списки, абзаци
function md(src) {
  const parts = src.split(/```[a-z]*\n?([\s\S]*?)```/);
  return parts.map((p, i) => {
    if (i % 2) return `<pre><code>${esc(p.trimEnd())}</code></pre>`;
    return esc(p)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
      .split(/\n{2,}/).map(b => {
        const lines = b.trim().split('\n');
        if (lines.length && lines.every(l => /^\s*[-*] /.test(l)))
          return '<ul>' + lines.map(l => `<li>${l.replace(/^\s*[-*] /, '')}</li>`).join('') + '</ul>';
        return b.trim() ? `<p>${b.trim().replace(/\n/g, '<br>')}</p>` : '';
      }).join('');
  }).join('');
}

// виконання коду у Web Worker із таймаутом 3 с (захист від нескінченних циклів)
function runCode(code, out) {
  out.innerHTML = '';
  const add = (cls, text) => { const d = document.createElement('div'); if (cls) d.className = cls; d.textContent = text; out.appendChild(d); };
  const src = `
    const fmt = v => typeof v === 'string' ? v : (typeof v === 'function' ? String(v) : (()=>{try{return JSON.stringify(v) ?? String(v)}catch{return String(v)}})());
    const send = (t, a) => postMessage({t, s: a.map(x => (x === undefined ? 'undefined' : fmt(x))).join(' ')});
    console.log = (...a) => send('log', a);
    console.error = (...a) => send('err', a);
    console.warn = (...a) => send('log', a);
    self.onmessage = e => {
      try { (0, eval)(e.data); } catch (err) { postMessage({t:'err', s: err.name + ': ' + err.message}); }
      postMessage({t:'end'});
    };`;
  const w = new Worker(URL.createObjectURL(new Blob([src])));
  const timer = setTimeout(() => { w.terminate(); add('err', '⏱ Зупинено через 3 с — схоже на нескінченний цикл.'); }, 3000);
  w.onmessage = e => {
    if (e.data.t === 'end') { clearTimeout(timer); w.terminate(); if (!out.children.length) add('info', '(консоль порожня)'); }
    else add(e.data.t === 'err' ? 'err' : '', e.data.s);
  };
  w.postMessage(code);
}

// DOM-завдання: сторінка + код у sandbox-iframe, console.log летить у нашу консоль
function runDom(code, html, frame, out) {
  out.innerHTML = '';
  const add = (cls, text) => { const d = document.createElement('div'); if (cls) d.className = cls; d.textContent = text; out.appendChild(d); out.scrollTop = out.scrollHeight; };
  const token = 'jsp' + Math.random().toString(36).slice(2);
  const bridge = `<script>
    (function(){
      var T=${JSON.stringify(token)};
      function fmt(v){ if(typeof v==='string') return v; if(v instanceof Element) return '<'+v.tagName.toLowerCase()+(v.id?'#'+v.id:'')+(v.className&&typeof v.className==='string'?'.'+v.className.split(' ').join('.'):'')+'>'; if(v===undefined) return 'undefined'; if(typeof v==='function') return String(v); try{ return JSON.stringify(v) }catch(e){ return String(v) } }
      function send(t,a){ parent.postMessage({T:T,t:t,s:Array.prototype.map.call(a,fmt).join(' ')},'*'); }
      console.log=function(){send('log',arguments)};
      console.warn=function(){send('log',arguments)};
      console.error=function(){send('err',arguments)};
      window.addEventListener('error',function(e){ send('err',[e.message]); });
      window.addEventListener('unhandledrejection',function(e){ send('err',[String(e.reason)]); });
    })();
  <\/script>`;
  const page = '<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:system-ui,sans-serif;padding:10px;margin:0}</style></head><body>' + bridge + html + '<script>\n' + code.replace(/<\/script/gi, '<\\/script') + '\n<\/script></body></html>';
  const onMsg = e => {
    if (e.source !== frame.contentWindow || !e.data || e.data.T !== token) return;
    add(e.data.t === 'err' ? 'err' : '', e.data.s);
  };
  if (frame._h) window.removeEventListener('message', frame._h);
  frame._h = onMsg;
  window.addEventListener('message', onMsg);
  frame.srcdoc = page;
  setTimeout(() => { if (!out.children.length) add('info', '(консоль порожня; події, що спрацюють пізніше, з’являться тут)'); }, 400);
}

function taskHTML(t) {
  const title = esc((t.description || '').split('\n')[0]);
  return `<div class="task" data-id="${t.id}">
    <div class="task-head" role="button" tabindex="0">
      <span class="fold">▾</span>
      <span class="lvl">${t.level}</span>
      <span class="task-title">${title}</span>
      <label class="done-wrap"><input type="checkbox" class="chk done"> Зроблено</label>
    </div>
    <div class="task-body">
      <div class="col-spec">
        <div class="blk-label">Завдання (ТЗ)</div>
        <pre><code>${esc(t.description)}</code></pre>
      </div>
      <div class="col-work">
        <div class="blk-label">Твій код</div>
        <textarea class="code" spellcheck="false"></textarea>
        ${t.html ? '<div class="stage"><div class="stage-label">Сторінка (клікай прямо тут)</div><iframe class="frame" sandbox="allow-scripts"></iframe></div>' : ''}
        <div class="actions"><button class="run">▶ Запустити</button> <button class="sec reset">Скинути код</button> <small class="kbd-hint">Cmd/Ctrl+Enter — запуск · Tab після log, for, forof, if, fn, af… — сніпет</small></div>
        <div class="out"><span class="info">Тут буде консоль</span></div>
      </div>
      <div class="col-example">
        <div class="blk-label">Приклад, як це має виглядати (інші значення)</div>
        <pre><code>${esc(t.example || '')}</code></pre>
        <details class="predbox"><summary>Моє передбачення (необов'язково)</summary>
        <textarea class="pred" placeholder="Напиши, що очікуєш у консолі…"></textarea></details>
      </div>
    </div>
  </div>`;
}

async function main() {
  const res = await fetch(`data/module-${N}.json`);
  if (!res.ok) { app.innerHTML = `<p>Модуль ${N} ще не додано.</p>`; document.getElementById('title').textContent = `Модуль ${N}`; return; }
  const m = await res.json();
  document.title = m.title;
  document.getElementById('title').textContent = m.title;
  const exportText = (topics) => {
    const lines = [`# ${m.title}`, `Експорт: ${new Date().toLocaleString('uk-UA')}`, ''];
    let started = 0, total = 0;
    for (const tp of topics) {
      lines.push(`==== Тема ${tp.id}: ${tp.title} ====`, '');
      for (const t of tp.tasks) {
        total++;
        const code = store.get(`jsp:${N}:${t.id}:code`, t.starter || '');
        const pred = (store.get(`jsp:${N}:${t.id}:pred`, '') || '').trim();
        const done = store.get(`jsp:${N}:${t.id}:done`, '') === '1';
        const touched = code.trim() !== (t.starter || '').trim() || pred || done;
        const title = (t.description || '').split('\n')[0];
        lines.push(`--- Завдання ${t.id} (${t.level}) · ${title} · ${done ? 'позначено зробленим' : 'не позначено'} ---`);
        if (!touched) { lines.push('(не починав)', ''); continue; }
        started++;
        lines.push('```js', code.replace(/\s+$/, ''), '```');
        if (pred) lines.push('Моє передбачення: ' + pred);
        lines.push('');
      }
    }
    lines.splice(2, 0, `Завдань: ${total}, із кодом: ${started}`);
    return lines.join('\n');
  };
  const download = (name, text) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    a.download = name;
    document.body.append(a); a.click(); a.remove();
  };
  const bar = document.createElement('div');
  bar.className = 'exportbar';
  bar.innerHTML = '<button id="exp-all">⬇ Експорт модуля (.txt)</button> <button id="exp-copy" class="sec-btn">📋 Копіювати весь код</button> <small id="exp-msg"></small> <strong id="exp-progress" class="progress"></strong>';
  app.before(bar);
  bar.querySelector('#exp-all').onclick = () => download(`module-${N}-export.txt`, exportText(m.topics));
  bar.querySelector('#exp-copy').onclick = async () => {
    const msg = bar.querySelector('#exp-msg');
    try { await navigator.clipboard.writeText(exportText(m.topics)); msg.textContent = 'Скопійовано'; }
    catch { msg.textContent = 'Не вдалося скопіювати, користуйся кнопкою експорту'; }
  };
  app.innerHTML = m.topics.map(tp => `
    <section class="topic" data-topic="${tp.id}"><h2 class="topic-head" role="button" tabindex="0"><span class="tfold">▾</span> <span class="ttitle">${esc(tp.title)}</span> <span class="tprog"></span> <button class="exp-topic sec-btn" data-topic="${tp.id}" title="Зберегти код цієї теми у файл для перевірки">⬇ Експорт теми</button></h2>
    <div class="topic-body"><div class="intro">${md(tp.intro || '')}</div>
    ${tp.tasks.map(taskHTML).join('')}</div></section>`).join('');

  app.querySelectorAll('.exp-topic').forEach(btn => {
    btn.onclick = () => {
      const tp = m.topics.find(x => x.id === btn.dataset.topic);
      download(`module-${N}-topic-${tp.id}.txt`, exportText([tp]));
    };
  });
  let TESTS = {};
  try { TESTS = await (await fetch('data/tests.json')).json(); } catch {}
  const byId = {};
  m.topics.forEach(tp => tp.tasks.forEach(t => byId[t.id] = t));
  app.querySelectorAll('.task').forEach(el => {
    const id = el.dataset.id, t = byId[id];
    const codeTa = el.querySelector('.code'), pred = el.querySelector('.pred'), chk = el.querySelector('.chk');
    const K = k => `jsp:${N}:${id}:${k}`;
    const run = () => t.html
      ? runDom(getCode(), t.html, el.querySelector('.frame'), el.querySelector('.out'))
      : runCode(getCode(), el.querySelector('.out'));
    codeTa.value = store.get(K('code'), t.starter || '');
    const cm = makeEditor(codeTa, run);
    const getCode = () => cm ? cm.getValue() : codeTa.value;
    const setCode = v => { if (cm) cm.setValue(v); else codeTa.value = v; };
    pred.value = store.get(K('pred'), '');
    chk.checked = store.get(K('done'), '') === '1';
    const t0 = () => { if (!store.get(K('t0'), '')) store.set(K('t0'), String(Date.now())); };
    if (cm) cm.on('change', () => { store.set(K('code'), cm.getValue()); t0(); });
    else {
      codeTa.oninput = () => { store.set(K('code'), codeTa.value); t0(); };
      codeTa.onkeydown = e => { if (e.key === 'Tab') { e.preventDefault(); document.execCommand('insertText', false, '  '); } };
    }
    pred.oninput = () => store.set(K('pred'), pred.value);
    el._cm = cm;
    chk.onclick = e => e.stopPropagation();
    chk.onchange = () => {
      store.set(K('done'), chk.checked ? '1' : '');
      setTaskFold(el, chk.checked);
      updateTopic(el.closest('.topic'), true);
    };
    el.querySelector('.run').onclick = run;
    const tc = TESTS[id];
    if (tc && window.JSPTests && (tc.checks || tc.logs || tc.dom)) {
      const b = document.createElement('button');
      b.className = 'chkbtn'; b.textContent = '✔ Перевірити';
      el.querySelector('.run').after(' ', b);
      b.onclick = async () => {
        const out = el.querySelector('.out');
        out.innerHTML = '<span class="info">Перевіряю…</span>';
        const r = tc.dom ? await window.JSPTests.checkDom(getCode(), t.html, tc.dom, out) : tc.logs ? await window.JSPTests.checkLogs(getCode(), tc, out) : window.JSPTests.render(out, await window.JSPTests.runChecks(getCode(), tc.checks), true);
        if (r.err && !r.total) return;
        let st; try { st = JSON.parse(store.get(K('tstat'), '{}')); } catch { st = {}; }
        const ok = !r.err && r.pass === r.total;
        t0();
        window.JSPTime && JSPTime.mark(ok);
        if (ok && !st.passed) { // перший успіх після невдач/початку: рахуємо час (ігноруємо > 2 год: схоже, ти відходив)
          const sec = (Date.now() - (+store.get(K('t0'), '') || Date.now())) / 1000;
          if (sec > 5 && sec < 7200) { st.times = (st.times || []).concat(Math.round(sec)).slice(-5); }
          store.set(K('t0'), '');
        }
        st.ok = (st.ok || 0) + (ok ? 1 : 0); st.fail = (st.fail || 0) + (ok ? 0 : 1); st.last = Date.now(); st.passed = ok;
        store.set(K('tstat'), JSON.stringify(st));
        updateTopic(el.closest('.topic'), false);
        if (ok) window.JSPTests.explainBox(el.querySelector('.col-work'), K('explain'), /^(Склад|Серед)/.test(t.level || ''));
      };
    }
    if (t.html) el.querySelector('.frame').srcdoc = '<!doctype html><body style="font-family:system-ui;padding:10px">' + t.html + '</body>';
    el.querySelector('.reset').onclick = () => { if (confirm('Скинути код до початкового?')) { setCode(t.starter || ''); store.set(K('code'), getCode()); } };
  });

  // --- згортання завдань і тем ---
  function setTaskFold(el, collapsed) {
    el.classList.toggle('collapsed', collapsed);
    el.querySelector('.fold').textContent = collapsed ? '▸' : '▾';
    if (!collapsed && el._cm) setTimeout(() => el._cm.refresh(), 0);
  }
  function setTopicFold(sec, collapsed) {
    sec.classList.toggle('collapsed', collapsed);
    sec.querySelector('.tfold').textContent = collapsed ? '▸' : '▾';
    if (!collapsed) sec.querySelectorAll('.task:not(.collapsed)').forEach(t => t._cm && setTimeout(() => t._cm.refresh(), 0));
  }
  function updateTopic(sec, fromUser) {
    const tasks = sec.querySelectorAll('.task');
    const done = [...tasks].filter(t => t.querySelector('.chk').checked).length;
    sec.querySelector('.tprog').innerHTML = `${done}/${tasks.length}` + (done === tasks.length ? ' ✓' : '') + (window.JSPProgress && sec._topic ? JSPProgress.dot(JSPProgress.topicState(N, sec._topic).color, 'колір теми: ' + JSPProgress.LABEL[JSPProgress.topicState(N, sec._topic).color] + (JSPProgress.topicState(N, sec._topic).avgMin ? ' · середній час на завдання ~' + JSPProgress.topicState(N, sec._topic).avgMin + ' хв' : '')) : '');
    sec.classList.toggle('complete', done === tasks.length);
    if (done === tasks.length && fromUser) {
      setTopicFold(sec, true);
      const next = sec.nextElementSibling;
      if (next) next.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    const all = app.querySelectorAll('.task'), allDone = [...all].filter(t => t.querySelector('.chk').checked).length;
    const pr = document.getElementById('exp-progress');
    if (pr) pr.textContent = `Готово: ${allDone} / ${all.length}`;
  }
  app.querySelectorAll('.task').forEach(el => {
    const head = el.querySelector('.task-head');
    const toggle = () => setTaskFold(el, !el.classList.contains('collapsed'));
    head.onclick = toggle;
    head.onkeydown = e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === head) { e.preventDefault(); toggle(); } };
    if (el.querySelector('.chk').checked) setTaskFold(el, true);
  });
  app.querySelectorAll('.topic').forEach(sec => {
    sec._topic = m.topics.find(x => x.id === sec.dataset.topic);
    const head = sec.querySelector('.topic-head');
    const toggle = () => setTopicFold(sec, !sec.classList.contains('collapsed'));
    head.onclick = e => { if (e.target.closest('.exp-topic')) return; toggle(); };
    head.onkeydown = e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === head) { e.preventDefault(); toggle(); } };
    updateTopic(sec, false);
    if (sec.classList.contains('complete')) setTopicFold(sec, true);
  });
}
main();
