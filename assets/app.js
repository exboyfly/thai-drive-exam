/* ฝึกสอบใบขับขี่ — static single-page app. All progress is kept in this browser (localStorage). */
(() => {
  'use strict';

  const KEY = 'tde:v1';
  const LETTERS = ['ก', 'ข', 'ค', 'ง', 'จ', 'ฉ'];
  const app = document.getElementById('app');
  const live = document.getElementById('live');

  let DATA = null;          // { categories, questions }
  let BY_ID = {};
  let CAT_NAME = {};
  let session = null;       // practice session (memory only)
  let timerHandle = null;

  /* ---------------- storage ---------------- */
  const defaults = () => ({
    settings: { theme: 'light', font: '1', timer: true, minutes: 60, count: 50, includeMissing: false },
    stats: {},      // qid -> { s: seen, c: correct, last: 1|0 }
    mocks: [],      // { d, score, total, pass, byCat }
    exam: null,     // exam in progress
    lastResult: null,
  });
  let store = load();
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!s) return defaults();
      const d = defaults();
      return { ...d, ...s, settings: { ...d.settings, ...(s.settings || {}) } };
    } catch (e) { return defaults(); }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* storage full or blocked */ }
  }

  /* ---------------- helpers ---------------- */
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const range = (n) => Array.from({ length: n }, (_, i) => i);
  const announce = (msg) => { live.textContent = ''; setTimeout(() => { live.textContent = msg; }, 30); };
  const pct = (c, t) => (t ? Math.round((c / t) * 100) : 0);
  const passMark = (total) => Math.ceil(total * 0.9);
  const usable = (q) => q.ready || store.settings.includeMissing;
  const orderFor = (q) => (q.fixed ? range(q.opts.length) : shuffle(range(q.opts.length)));
  const BACK = '<a class="back-home" href="#">‹ กลับหน้าหลัก</a>';
  const fmtTime = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
  const fmtDate = (t) => new Date(t).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  function record(qid, correct) {
    const st = store.stats[qid] || { s: 0, c: 0, last: null };
    st.s += 1; if (correct) st.c += 1; st.last = correct ? 1 : 0;
    store.stats[qid] = st;
  }

  function imgHTML(name, cls, alt, missingText) {
    if (!name) return '';
    const fallback = `<div class="img-missing" role="img" aria-label="${esc(missingText)}">${esc(missingText)}<br><span class="small">img/${esc(name)}</span></div>`;
    return `<img class="${cls}" src="img/${esc(name)}" alt="${esc(alt)}" loading="lazy" data-fallback="${esc(fallback)}">`;
  }
  // swap broken images for a visible placeholder
  document.addEventListener('error', (e) => {
    const el = e.target;
    if (el.tagName === 'IMG' && el.dataset.fallback) {
      const tmp = document.createElement('div');
      tmp.innerHTML = el.dataset.fallback;
      el.replaceWith(tmp.firstChild);
    }
  }, true);

  function dialog(html, { cls = '' } = {}) {
    const d = document.createElement('dialog');
    d.className = cls;
    d.innerHTML = html;
    document.body.appendChild(d);
    d.addEventListener('close', () => d.remove());
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    d.showModal();
    return d;
  }

  function setNav() {
    const path = location.hash.slice(1).split('-')[0];
    document.querySelectorAll('.bar-nav a').forEach((a) => {
      if (a.getAttribute('href') === `#${path}`) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  }

  function render(html, title) {
    stopTimer();
    document.onkeydown = null;
    app.innerHTML = html;
    document.title = title ? `${title} · ฝึกสอบใบขับขี่` : 'ฝึกสอบใบขับขี่';
    window.scrollTo(0, 0);
  }

  /* ---------------- home ---------------- */
  function catStats(cat) {
    const qs = DATA.questions.filter((q) => q.cat === cat);
    let seen = 0, c = 0, s = 0;
    qs.forEach((q) => { const st = store.stats[q.id]; if (st) { seen += 1; c += st.c; s += st.s; } });
    return { total: qs.length, ready: qs.filter((q) => q.ready).length, seen, acc: pct(c, s) };
  }
  const wrongIds = () => Object.keys(store.stats).filter((id) => store.stats[id].last === 0 && BY_ID[id]);

  function home() {
    const recent = store.mocks.slice(-5);
    const wrong = wrongIds().length;
    const rows = DATA.categories.map((c) => {
      const s = catStats(c.key);
      return `<div class="cat-row"><span>${esc(c.name)}</span><span class="small">${s.seen ? `ตอบถูก ${s.acc}%` : 'ยังไม่ได้ฝึก'} · ทำแล้ว ${s.seen}/${s.total}</span>
        <div class="meter" aria-hidden="true"><i style="width:${s.seen ? s.acc : 0}%"></i></div></div>`;
    }).join('');
    render(`
      <h1>ฝึกสอบใบขับขี่</h1>
      <p class="lede">ข้อสอบ ${DATA.questions.length} ข้อ จาก ${DATA.categories.length} หมวด สอบจริงต้องตอบถูกอย่างน้อย 45 จาก 50 ข้อ</p>
      <div class="signs">
        <a class="sign-btn" href="#practice">
          <span class="sign warn" aria-hidden="true"><span>ฝึก</span></span>
          <span class="sign-label">ฝึกตามหมวด<span class="sign-note">ตอบแล้วเห็นเฉลยทันที</span></span>
        </a>
        <a class="sign-btn" href="#exam">
          <span class="sign order" aria-hidden="true"><span>50</span></span>
          <span class="sign-label">สอบจำลอง<span class="sign-note">50 ข้อ จับเวลา เฉลยตอนจบ</span></span>
        </a>
        <a class="sign-btn" href="#review">
          <span class="sign yield" aria-hidden="true"><span>${wrong}</span></span>
          <span class="sign-label">ทบทวนข้อผิด<span class="sign-note">${wrong ? `เหลือ ${wrong} ข้อที่ยังตอบผิด` : 'ยังไม่มีข้อที่ตอบผิด'}</span></span>
        </a>
      </div>
      <section class="panel" aria-labelledby="ready-h">
        <h3 id="ready-h">ความพร้อม</h3>
        ${recent.length ? `<p class="small">คะแนนสอบจำลองล่าสุด</p>
          <div class="mock-scores">${recent.map((m) => `<span class="score-chip ${m.pass ? 'pass' : 'fail'}" title="${esc(fmtDate(m.d))}">${m.score}/${m.total}</span>`).join('')}</div>`
          : '<p class="small">ยังไม่เคยสอบจำลอง ลองทำสักชุดเพื่อดูว่าพร้อมแค่ไหน</p>'}
        ${rows}
      </section>`);
  }

  /* ---------------- practice ---------------- */
  function practiceList() {
    const items = DATA.categories.map((c) => {
      const s = catStats(c.key);
      const avail = store.settings.includeMissing ? s.total : s.ready;
      return `<li><a href="#practice-${c.key}">
        <span class="cat-name">${esc(c.name)}</span><span class="small">${avail} ข้อ</span>
        <span class="small">${s.seen ? `ทำแล้ว ${s.seen} ข้อ ตอบถูก ${s.acc}%` : 'ยังไม่ได้ฝึก'}</span>
        <span class="small">${s.ready < s.total && !store.settings.includeMissing ? `รอรูป ${s.total - s.ready}` : ''}</span></a></li>`;
    }).join('');
    render(`
      ${BACK}<h1>ฝึกตามหมวด</h1>
      <p class="lede">เลือกหมวดที่อยากฝึก ข้อจะถูกสุ่มลำดับทุกครั้ง ตอบแล้วจะเห็นเฉลยทันที</p>
      <ul class="cat-list">${items}
        <li><a href="#practice-all"><span class="cat-name">สุ่มทุกหมวด</span><span class="small">${DATA.questions.filter(usable).length} ข้อ</span></a></li>
      </ul>
      ${store.settings.includeMissing ? '' : '<p class="small">ข้อที่ต้องใช้รูปแต่ยังไม่มีรูปจะถูกซ่อนไว้ เปิดให้แสดงได้ใน <a href="#options">ตั้งค่า</a></p>'}`, 'ฝึกตามหมวด');
  }

  function startPractice(ids, label, back) {
    session = { ids, i: 0, label, back, right: 0, answered: 0, orders: {}, chosen: null };
    practiceQ();
  }

  function practiceRoute(cat) {
    const pool = DATA.questions.filter((q) => (cat === 'all' || q.cat === cat) && usable(q));
    const name = cat === 'all' ? 'สุ่มทุกหมวด' : CAT_NAME[cat];
    if (!name) return practiceList();
    if (!pool.length) {
      return render(`${BACK}<h1>${esc(name)}</h1>
        <p class="lede">หมวดนี้ทุกข้อต้องใช้รูปประกอบ และยังไม่มีรูปในโฟลเดอร์ img/</p>
        <div class="row"><button class="btn" id="show-missing">แสดงข้อที่ยังไม่มีรูป</button><a class="btn ghost" href="#practice">เลือกหมวดอื่น</a></div>`, name)
        || (document.getElementById('show-missing').onclick = () => { store.settings.includeMissing = true; save(); practiceRoute(cat); });
    }
    startPractice(shuffle(pool.map((q) => q.id)), name, '#practice');
  }

  function optionsHTML(q, order, cls = (i) => '') {
    return `<ol class="opts">${order.map((orig, i) => {
      const o = q.opts[orig];
      return `<li><button class="opt ${cls(orig)}" data-orig="${orig}" aria-label="ตัวเลือก ${LETTERS[i]}">
        <span class="key" aria-hidden="true">${LETTERS[i]}</span>
        <span>${o.img ? imgHTML(o.img, 'opt-img', `ภาพตัวเลือก ${LETTERS[i]}`, 'ภาพตัวเลือกยังไม่มี') : ''}${esc(o.t)}</span>
      </button></li>`;
    }).join('')}</ol>`;
  }

  function questionHTML(q, metaLeft, metaRight) {
    return `<div class="q-meta"><span>${metaLeft}</span><span>${metaRight}</span></div>
      <p class="q-text" id="qtext">${esc(q.q)}</p>
      ${q.img ? imgHTML(q.img, 'q-img', 'รูปประกอบคำถาม', 'รูปประกอบยังไม่ได้ใส่') : ''}`;
  }

  function practiceQ() {
    const s = session;
    if (s.i >= s.ids.length) return practiceDone();
    const q = BY_ID[s.ids[s.i]];
    const order = s.orders[q.id] || (s.orders[q.id] = orderFor(q));
    s.chosen = null;
    render(`
      ${questionHTML(q, s.label === CAT_NAME[q.cat] ? esc(s.label) : `${esc(s.label)} · ${esc(CAT_NAME[q.cat])}`, `ข้อ ${s.i + 1}/${s.ids.length}`)}
      ${optionsHTML(q, order)}
      <div id="fb"></div>
      <div class="actionbar">
        <a class="btn ghost" href="${s.back}">ออก</a>
        <span class="small hint">${s.answered ? `ถูก ${s.right}/${s.answered}` : 'แตะคำตอบ หรือกด 1–4'}</span>
        <button class="btn" id="next" disabled>ข้อต่อไป</button>
      </div>`, s.label);

    const buttons = [...app.querySelectorAll('.opt')];
    const choose = (btn) => {
      if (s.chosen !== null) return;
      const orig = Number(btn.dataset.orig);
      const ok = orig === q.ans;
      s.chosen = orig; s.answered += 1; if (ok) s.right += 1;
      record(q.id, ok); save();
      buttons.forEach((b) => {
        b.disabled = true;
        const o = Number(b.dataset.orig);
        if (o === q.ans) b.classList.add('right');
        else if (o === orig) b.classList.add('wrong');
      });
      const ansLetter = LETTERS[order.indexOf(q.ans)];
      document.getElementById('fb').innerHTML = `<div class="feedback ${ok ? 'ok' : 'bad'}">
        <strong>${ok ? 'ถูกต้อง' : `ยังไม่ถูก คำตอบคือข้อ ${ansLetter}`}</strong>
        ${q.explain ? `<p>${esc(q.explain)}</p>` : ''}</div>`;
      announce(ok ? 'ถูกต้อง' : `ยังไม่ถูก คำตอบคือข้อ ${ansLetter}`);
      const next = document.getElementById('next');
      next.disabled = false;
      next.textContent = s.i + 1 >= s.ids.length ? 'ดูสรุป' : 'ข้อต่อไป';
      next.focus();
    };
    buttons.forEach((b) => (b.onclick = () => choose(b)));
    document.getElementById('next').onclick = () => { s.i += 1; practiceQ(); };
    bindZoom();
    document.onkeydown = (e) => {
      if (e.target.tagName === 'INPUT' || document.querySelector('dialog[open]')) return;
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= buttons.length) buttons[n - 1].click();
      else if ((e.key === 'Enter' || e.key === 'ArrowRight') && s.chosen !== null) { e.preventDefault(); s.i += 1; practiceQ(); }
    };
  }

  function practiceDone() {
    const s = session;
    const wrong = s.ids.filter((id) => store.stats[id] && store.stats[id].last === 0);
    render(`${BACK}<h1>จบรอบนี้แล้ว</h1>
      <p class="lede">${esc(s.label)}: ตอบถูก ${s.right} จาก ${s.answered} ข้อ (${pct(s.right, s.answered)}%)</p>
      <div class="row">
        ${wrong.length ? '<button class="btn" id="again-wrong">ฝึกเฉพาะข้อที่ผิด</button>' : ''}
        <button class="btn ghost" id="again">ฝึกชุดนี้อีกครั้ง</button>
        <a class="btn ghost" href="#">กลับหน้าแรก</a>
      </div>`, 'สรุป');
    const w = document.getElementById('again-wrong');
    if (w) w.onclick = () => startPractice(shuffle(wrong), 'ทบทวนข้อผิด', '#review');
    document.getElementById('again').onclick = () => startPractice(shuffle(s.ids), s.label, s.back);
  }

  /* ---------------- review ---------------- */
  function review() {
    const ids = wrongIds();
    const byCat = DATA.categories.map((c) => [c, ids.filter((id) => BY_ID[id].cat === c.key).length]).filter(([, n]) => n);
    render(`${BACK}<h1>ทบทวนข้อผิด</h1>
      <p class="lede">ข้อที่ตอบผิดครั้งล่าสุดจะอยู่ที่นี่ ตอบถูกเมื่อไรข้อนั้นจะหายไปจากรายการ</p>
      ${ids.length ? `<ul class="cat-list">${byCat.map(([c, n]) => `<li><a href="#" data-cat="${c.key}"><span class="cat-name">${esc(c.name)}</span><span class="small">${n} ข้อ</span></a></li>`).join('')}</ul>
        <button class="btn" id="all-wrong">ทบทวนทั้งหมด ${ids.length} ข้อ</button>`
        : '<div class="panel"><p>ยังไม่มีข้อที่ตอบผิด เริ่มจาก<a href="#practice">ฝึกตามหมวด</a> หรือ<a href="#exam">สอบจำลอง</a> ได้เลย</p></div>'}`, 'ทบทวนข้อผิด');
    app.querySelectorAll('[data-cat]').forEach((a) => (a.onclick = (e) => {
      e.preventDefault();
      startPractice(shuffle(ids.filter((id) => BY_ID[id].cat === a.dataset.cat)), 'ทบทวนข้อผิด', '#review');
    }));
    const all = document.getElementById('all-wrong');
    if (all) all.onclick = () => startPractice(shuffle(ids), 'ทบทวนข้อผิด', '#review');
  }

  /* ---------------- mock exam ---------------- */
  function examStart() {
    const ex = store.exam;
    if (ex && !ex.done) {
      const left = ex.timer ? ex.endsAt - Date.now() : null;
      return render(`${BACK}<h1>สอบจำลอง</h1>
        <p class="lede">มีชุดที่ทำค้างไว้ ตอบแล้ว ${Object.keys(ex.answers).length}/${ex.ids.length} ข้อ${left !== null ? ` เหลือเวลา ${fmtTime(left)}` : ''}</p>
        <div class="row"><button class="btn" id="resume">ทำต่อ</button><button class="btn ghost" id="discard">ทิ้งชุดนี้แล้วเริ่มใหม่</button></div>`, 'สอบจำลอง')
        || (document.getElementById('resume').onclick = () => examQ(ex.cur),
            document.getElementById('discard').onclick = () => { store.exam = null; save(); examStart(); });
    }
    const pool = DATA.questions.filter(usable);
    const st = store.settings;
    const count = Math.min(st.count, pool.length);
    render(`${BACK}<h1>สอบจำลอง</h1>
      <p class="lede">สุ่ม ${count} ข้อจากทุกหมวด ผ่านเมื่อตอบถูกอย่างน้อย ${passMark(count)} ข้อ ระหว่างสอบจะไม่เห็นเฉลย ย้อนกลับไปแก้คำตอบและปักธงข้อที่ไม่แน่ใจได้</p>
      <div class="panel">
        <p>เวลา: ${st.timer ? `${st.minutes} นาที` : 'ไม่จับเวลา'} <span class="small">(เปลี่ยนได้ใน <a href="#options">ตั้งค่า</a>)</span></p>
        ${pool.length < st.count ? `<p class="small">ตอนนี้มีข้อที่พร้อมใช้ ${pool.length} ข้อ จึงสุ่มได้ไม่ครบ ${st.count} ข้อ</p>` : ''}
        <button class="btn" id="go">เริ่มสอบ</button>
      </div>`, 'สอบจำลอง');
    document.getElementById('go').onclick = () => {
      const ids = shuffle(pool.map((q) => q.id)).slice(0, count);
      const orders = {}; ids.forEach((id) => (orders[id] = orderFor(BY_ID[id])));
      store.exam = { ids, orders, answers: {}, flags: {}, cur: 0, started: Date.now(),
        timer: st.timer, endsAt: Date.now() + st.minutes * 60000, done: false };
      save(); examQ(0);
    };
  }

  function stopTimer() { if (timerHandle) { clearInterval(timerHandle); timerHandle = null; } }

  function examQ(i) {
    const ex = store.exam;
    if (!ex) return examStart();
    ex.cur = i; save();
    const q = BY_ID[ex.ids[i]];
    const order = ex.orders[q.id];
    const picked = ex.answers[q.id];
    const answered = Object.keys(ex.answers).length;
    render(`
      <div class="exam-top">
        <span class="timer" id="timer" role="timer" aria-label="เวลาที่เหลือ">${ex.timer ? fmtTime(ex.endsAt - Date.now()) : ''}</span>
        <button class="btn ghost flag-btn" id="flag" aria-pressed="${ex.flags[q.id] ? 'true' : 'false'}">${ex.flags[q.id] ? 'ปักธงแล้ว' : 'ปักธงไว้ดูอีกครั้ง'}</button>
      </div>
      <div class="progress" aria-hidden="true"><i style="width:${pct(answered, ex.ids.length)}%"></i></div>
      ${questionHTML(q, `สอบจำลอง · ตอบแล้ว <span id="done-n">${answered}</span>/${ex.ids.length}`, `ข้อ ${i + 1}/${ex.ids.length}`)}
      ${optionsHTML(q, order, (orig) => (orig === picked ? 'chosen' : ''))}
      <div class="actionbar">
        <button class="btn ghost" id="prev" ${i === 0 ? 'disabled' : ''}>ก่อนหน้า</button>
        <button class="btn ghost" id="map">ดูทุกข้อ</button>
        ${i + 1 < ex.ids.length ? '<button class="btn" id="nextq">ถัดไป</button>' : '<button class="btn" id="submit">ส่งข้อสอบ</button>'}
      </div>`, 'สอบจำลอง');

    app.querySelectorAll('.opt').forEach((b) => (b.onclick = () => {
      ex.answers[q.id] = Number(b.dataset.orig); save();
      app.querySelectorAll('.opt').forEach((x) => x.classList.toggle('chosen', x === b));
      announce(`เลือกข้อ ${b.querySelector('.key').textContent}`);
      const n = Object.keys(ex.answers).length;
      const bar = app.querySelector('.progress > i'); if (bar) bar.style.width = `${pct(n, ex.ids.length)}%`;
      const dn = document.getElementById('done-n'); if (dn) dn.textContent = n;
    }));
    document.getElementById('flag').onclick = (e) => {
      if (ex.flags[q.id]) delete ex.flags[q.id]; else ex.flags[q.id] = 1;
      save();
      e.currentTarget.setAttribute('aria-pressed', ex.flags[q.id] ? 'true' : 'false');
      e.currentTarget.textContent = ex.flags[q.id] ? 'ปักธงแล้ว' : 'ปักธงไว้ดูอีกครั้ง';
    };
    document.getElementById('prev').onclick = () => examQ(i - 1);
    document.getElementById('map').onclick = () => examMap();
    const nx = document.getElementById('nextq'); if (nx) nx.onclick = () => examQ(i + 1);
    const sb = document.getElementById('submit'); if (sb) sb.onclick = () => confirmSubmit();
    bindZoom();

    document.onkeydown = (e) => {
      if (document.querySelector('dialog[open]')) return;
      const n = parseInt(e.key, 10);
      const btns = [...app.querySelectorAll('.opt')];
      if (n >= 1 && n <= btns.length) btns[n - 1].click();
      else if (e.key === 'ArrowRight' && i + 1 < ex.ids.length) examQ(i + 1);
      else if (e.key === 'ArrowLeft' && i > 0) examQ(i - 1);
    };

    if (ex.timer) {
      const el = document.getElementById('timer');
      const tick = () => {
        const left = ex.endsAt - Date.now();
        el.textContent = fmtTime(left);
        el.classList.toggle('low', left < 5 * 60000);
        if (left <= 0) { stopTimer(); finishExam(true); }
      };
      tick(); timerHandle = setInterval(tick, 1000);
    }
  }

  function examMap() {
    const ex = store.exam;
    const d = dialog(`<h3>ทุกข้อ</h3>
      <div class="legend"><span><i class="sw done"></i>ตอบแล้ว</span><span><i class="sw"></i>ยังไม่ตอบ</span><span><i class="sw flag"></i>ปักธง</span></div>
      <div class="grid">${ex.ids.map((id, k) => `<button class="cell ${ex.answers[id] !== undefined ? 'done' : ''} ${ex.flags[id] ? 'flag' : ''} ${k === ex.cur ? 'current' : ''}" data-k="${k}" aria-label="ข้อ ${k + 1}${ex.answers[id] !== undefined ? ' ตอบแล้ว' : ' ยังไม่ตอบ'}${ex.flags[id] ? ' ปักธง' : ''}">${k + 1}</button>`).join('')}</div>
      <p class="small">ออกไปหน้าหลักได้ คำตอบจะถูกบันทึกไว้ แต่เวลาสอบยังเดินต่อ</p>
      <div class="row"><button class="btn" id="d-submit">ส่งข้อสอบ</button><a class="btn ghost" href="#">กลับหน้าหลัก</a><button class="btn ghost" id="d-close">ปิด</button></div>`);
    d.querySelector('a[href="#"]').onclick = () => d.close();
    d.querySelectorAll('.cell').forEach((c) => (c.onclick = () => { d.close(); examQ(Number(c.dataset.k)); }));
    d.querySelector('#d-close').onclick = () => d.close();
    d.querySelector('#d-submit').onclick = () => { d.close(); confirmSubmit(); };
  }

  function confirmSubmit() {
    const ex = store.exam;
    const missing = ex.ids.filter((id) => ex.answers[id] === undefined).length;
    const flagged = Object.keys(ex.flags).length;
    const d = dialog(`<h3>ส่งข้อสอบเลยไหม</h3>
      <p>${missing ? `ยังไม่ได้ตอบ ${missing} ข้อ ข้อที่ไม่ตอบจะนับเป็นผิด` : 'ตอบครบทุกข้อแล้ว'}${flagged ? ` และมี ${flagged} ข้อที่ปักธงไว้` : ''}</p>
      <div class="row"><button class="btn" id="c-yes">ส่งข้อสอบ</button><button class="btn ghost" id="c-no">กลับไปทำต่อ</button></div>`);
    d.querySelector('#c-no').onclick = () => d.close();
    d.querySelector('#c-yes').onclick = () => { d.close(); finishExam(false); };
  }

  function finishExam(timeUp) {
    const ex = store.exam;
    if (!ex) return;
    let score = 0; const byCat = {};
    ex.ids.forEach((id) => {
      const q = BY_ID[id];
      const ok = ex.answers[id] === q.ans;
      if (ok) score += 1;
      byCat[q.cat] = byCat[q.cat] || [0, 0];
      byCat[q.cat][1] += 1; if (ok) byCat[q.cat][0] += 1;
      record(id, ok);
    });
    const total = ex.ids.length;
    const result = { d: Date.now(), score, total, pass: score >= passMark(total), byCat, timeUp,
      ids: ex.ids, orders: ex.orders, answers: ex.answers, mins: Math.round((Date.now() - ex.started) / 60000) };
    store.mocks.push({ d: result.d, score, total, pass: result.pass, byCat });
    store.mocks = store.mocks.slice(-30);
    store.lastResult = result;
    store.exam = null;
    save();
    location.hash = '#result';
  }

  function result() {
    const r = store.lastResult;
    if (!r) return examStart();
    const cats = Object.entries(r.byCat).map(([k, [c, t]]) => `<div class="cat-row"><span>${esc(CAT_NAME[k])}</span><span class="small">${c}/${t}</span>
      <div class="meter" aria-hidden="true"><i style="width:${pct(c, t)}%"></i></div></div>`).join('');
    const wrong = r.ids.filter((id) => r.answers[id] !== BY_ID[id].ans);
    const items = r.ids.map((id, k) => {
      const q = BY_ID[id]; const picked = r.answers[id]; const ok = picked === q.ans;
      const order = r.orders[id];
      return `<div class="review-item" id="r${k + 1}" data-ok="${ok ? 1 : 0}">
        <div class="q-meta"><span>ข้อ ${k + 1} · ${esc(CAT_NAME[q.cat])}</span><span>${ok ? 'ถูก' : picked === undefined ? 'ไม่ได้ตอบ' : 'ผิด'}</span></div>
        <p class="q-text">${esc(q.q)}</p>
        ${q.img ? imgHTML(q.img, 'q-img', 'รูปประกอบคำถาม', 'รูปประกอบยังไม่ได้ใส่') : ''}
        ${optionsHTML(q, order, (orig) => (orig === q.ans ? 'right' : orig === picked ? 'wrong' : ''))}
        ${q.explain ? `<div class="feedback ${ok ? 'ok' : 'bad'}"><p>${esc(q.explain)}</p></div>` : ''}
      </div>`;
    }).join('');
    render(`
      ${BACK}<h1>ผลสอบจำลอง</h1>
      <div class="verdict">
        <span class="big">${r.score}<small>/${r.total}</small></span>
        <span class="stamp ${r.pass ? 'pass' : 'fail'}">${r.pass ? 'ผ่าน' : 'ไม่ผ่าน'}</span>
      </div>
      <p class="lede">${r.timeUp ? 'หมดเวลา ระบบส่งข้อสอบให้อัตโนมัติ ' : ''}เกณฑ์ผ่าน ${passMark(r.total)} ข้อ ใช้เวลา ${r.mins} นาที</p>
      <div class="row">
        ${wrong.length ? '<button class="btn" id="fix">ฝึกเฉพาะข้อที่ผิด</button>' : ''}
        <a class="btn ghost" href="#exam">สอบชุดใหม่</a>
      </div>
      <section class="panel"><h3>คะแนนแยกหมวด</h3>${cats}</section>
      <h2>เฉลยทุกข้อ</h2>
      <div class="grid">${r.ids.map((id, k) => `<a class="cell ${r.answers[id] === BY_ID[id].ans ? 'r' : 'w'}" href="#result" data-k="${k + 1}" style="display:grid;place-items:center;text-decoration:none">${k + 1}</a>`).join('')}</div>
      <label class="check"><input type="checkbox" id="only-wrong"> แสดงเฉพาะข้อที่ผิด</label>
      <div id="items">${items}</div>`, 'ผลสอบจำลอง');
    const fix = document.getElementById('fix');
    if (fix) fix.onclick = () => startPractice(shuffle(wrong), 'ฝึกข้อที่ผิดจากสอบจำลอง', '#result');
    app.querySelectorAll('.grid .cell').forEach((c) => (c.onclick = (e) => { e.preventDefault(); document.getElementById(`r${c.dataset.k}`).scrollIntoView({ behavior: 'smooth' }); }));
    app.querySelectorAll('#items .opt').forEach((b) => (b.disabled = true));
    document.getElementById('only-wrong').onchange = (e) => {
      app.querySelectorAll('.review-item').forEach((el) => { el.hidden = e.target.checked && el.dataset.ok === '1'; });
    };
    bindZoom();
  }

  /* ---------------- settings ---------------- */
  function settings() {
    const s = store.settings;
    render(`${BACK}<h1>ตั้งค่า</h1>
      <div class="field"><label for="theme">ธีม</label>
        <select id="theme"><option value="light">สว่าง</option><option value="dark">มืด</option></select></div>
      <div class="field"><label for="font">ขนาดตัวอักษร</label>
        <select id="font"><option value="0.9">เล็ก</option><option value="1">ปกติ</option><option value="1.15">ใหญ่</option><option value="1.3">ใหญ่มาก</option></select></div>
      <label class="check"><input type="checkbox" id="timer"> จับเวลาตอนสอบจำลอง</label>
      <div class="field"><label for="minutes">เวลาสอบจำลอง (นาที)</label><input type="number" id="minutes" min="5" max="180" step="5"></div>
      <div class="field"><label for="count">จำนวนข้อในสอบจำลอง</label><input type="number" id="count" min="10" max="100" step="5"></div>
      <label class="check"><input type="checkbox" id="missing"> แสดงข้อที่ต้องใช้รูปแต่ยังไม่มีรูป</label>
      <h2>ข้อมูลการฝึก</h2>
      <p class="small">ความคืบหน้าทั้งหมดเก็บไว้ในเบราว์เซอร์นี้เท่านั้น ถ้าล้างข้อมูลเบราว์เซอร์หรือเปลี่ยนเครื่อง ประวัติจะหายไป</p>
      <button class="btn danger" id="reset">ลบประวัติการฝึกทั้งหมด</button>`, 'ตั้งค่า');
    const $ = (id) => document.getElementById(id);
    $('theme').value = s.theme; $('font').value = s.font; $('timer').checked = s.timer;
    $('minutes').value = s.minutes; $('count').value = s.count; $('missing').checked = s.includeMissing;
    const apply = () => {
      s.theme = $('theme').value; s.font = $('font').value; s.timer = $('timer').checked;
      s.minutes = Math.min(180, Math.max(5, parseInt($('minutes').value, 10) || 60));
      s.count = Math.min(100, Math.max(10, parseInt($('count').value, 10) || 50));
      s.includeMissing = $('missing').checked;
      document.documentElement.dataset.theme = s.theme;
      document.documentElement.style.setProperty('--scale', s.font);
      save();
    };
    ['theme', 'font', 'timer', 'minutes', 'count', 'missing'].forEach((id) => ($(id).onchange = apply));
    $('reset').onclick = () => {
      const d = dialog(`<h3>ลบประวัติการฝึกทั้งหมดไหม</h3><p>สถิติ ข้อที่ตอบผิด และคะแนนสอบจำลองจะหายทั้งหมด กู้คืนไม่ได้</p>
        <div class="row"><button class="btn danger" id="r-yes">ลบประวัติ</button><button class="btn ghost" id="r-no">ยกเลิก</button></div>`);
      d.querySelector('#r-no').onclick = () => d.close();
      d.querySelector('#r-yes').onclick = () => { const keep = store.settings; store = defaults(); store.settings = keep; save(); d.close(); announce('ลบประวัติแล้ว'); home(); location.hash = ''; };
    };
  }

  /* ---------------- image zoom ---------------- */
  function bindZoom() {
    app.querySelectorAll('img.q-img').forEach((img) => (img.onclick = () => {
      const d = dialog(`<img src="${esc(img.getAttribute('src'))}" alt="${esc(img.alt)}">`, { cls: 'zoom' });
      d.onclick = () => d.close();
    }));
  }

  /* ---------------- router ---------------- */
  function route() {
    setNav();
    // routes are plain #names: #practice, #practice-law, #exam, #result, #review, #options
    const [page = '', arg] = location.hash.slice(1).split(/-(.*)/);
    if (page !== 'exam' && store.exam && !store.exam.done && store.exam.timer && store.exam.endsAt < Date.now()) finishExam(true);
    switch (page) {
      case 'practice': return arg ? practiceRoute(arg) : practiceList();
      case 'review': return review();
      case 'exam': return examStart();
      case 'result': return result();
      case 'options': return settings();
      default: return home();
    }
  }

  fetch('data/questions.json')
    .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then((d) => {
      DATA = d;
      d.questions.forEach((q) => (BY_ID[q.id] = q));
      d.categories.forEach((c) => (CAT_NAME[c.key] = c.name));
      // drop stats for questions that no longer exist
      Object.keys(store.stats).forEach((id) => { if (!BY_ID[id]) delete store.stats[id]; });
      window.addEventListener('hashchange', route);
      route();
    })
    .catch(() => {
      app.innerHTML = '<h1>โหลดข้อสอบไม่สำเร็จ</h1><p class="lede">ไม่พบไฟล์ data/questions.json ถ้าเปิดไฟล์ index.html ตรงจากเครื่อง ให้รันเซิร์ฟเวอร์ก่อนด้วยคำสั่ง <code>python -m http.server</code> แล้วเปิด http://localhost:8000</p>';
    });
})();
