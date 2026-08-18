const SUPABASE_URL = "https://hjfvbldkvzmkzcyqoped.supabase.co";
const SUPABASE_KEY = "sb_publishable_H2uFycaT8g1d4B5s6uUBiA_KHszGqff";

const supabaseClient = supabase.createClient(
  SUPABASE_URL,
  SUPABASE_KEY
);

(function(){
  const STORAGE_KEY = 'study_entries_v1';
  let entries = [];
  let resetArmed = false;
  let resetTimer = null;

  const formEl = document.getElementById('entryForm');
  const subjectInput = document.getElementById('subjectInput');
  const chaptersInput = document.getElementById('chaptersInput');
  const hoursInput = document.getElementById('hoursInput');
  const minutesInput = document.getElementById('minutesInput');
  const formError = document.getElementById('formError');
  const subjectList = document.getElementById('subjectList');
  const historyList = document.getElementById('historyList');
  const breakdownList = document.getElementById('breakdownList');
  const statTime = document.getElementById('statTime');
  const statChapters = document.getElementById('statChapters');
  const statPace = document.getElementById('statPace');
  const resetBtn = document.getElementById('resetBtn');
  const toast = document.getElementById('toast');

  function showToast(msg){
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => toast.classList.remove('show'), 2400);
  }

  function formatMinutes(mins){
    if (mins < 60) return `${Math.round(mins * 10) / 10} นาที`;
    const h = Math.floor(mins / 60);
    const m = Math.round(mins % 60);
    return `${h} ชม. ${m} นาที`;
  }

  function formatDate(ts){
    try{
      return new Date(ts).toLocaleDateString('th-TH', { day:'numeric', month:'short', year:'numeric' });
    }catch(e){ return ''; }
  }

  // --- CHANGED (Step 4): loadEntries() now reads from Supabase ("study_logs"
  // table) using select("*") + order("created_at", { ascending: false })
  // instead of local storage. Supabase's row shape (subject, chapters,
  // minutes, created_at, id) is mapped back into the local entry shape
  // (subject, chapters, totalMinutes, avgPerChapter, timestamp, id) so the
  // rest of the app (render, computeStats, computeBreakdown) needs no changes.
  async function loadEntries(){
    const { data, error } = await supabaseClient
      .from("study_logs")
      .select("*")
      .order("created_at", { ascending: false });

    if(error){
      console.error(error);
      showToast('โหลดข้อมูลไม่สำเร็จ กรุณาลองอีกครั้ง');
      entries = [];
      render();
      return;
    }

    entries = (data || []).map(row => ({
      id: row.id,
      subject: row.subject,
      chapters: row.chapters,
      totalMinutes: row.minutes,
      avgPerChapter: row.chapters > 0 ? row.minutes / row.chapters : 0,
      timestamp: row.created_at ? new Date(row.created_at).getTime() : Date.now()
    }));

    render();
  }

  // --- CHANGED (Step 3): persist() now inserts a single new entry into
  // Supabase ("study_logs" table) instead of overwriting the whole array
  // in local storage. Input reading + calculations above/below are untouched.
  //
  // NOTE on schema mapping: the study_logs table has its own `id` (int8,
  // auto-generated) and `created_at` (timestamptz, defaults to now()), so we
  // do NOT send our local string id / timestamp fields — Postgres fills
  // those in itself. `totalMinutes` in our entry object maps to the table's
  // `minutes` column. Adjust the field names below if your table's actual
  // columns differ (e.g. if you add an avg_per_chapter column).
  async function persist(entry){
    const row = {
      subject: entry.subject,
      chapters: entry.chapters,
      minutes: entry.totalMinutes
      // add other columns here if you create them in the table,
      // e.g. avg_per_chapter: entry.avgPerChapter
    };

    try{
      const { error } = await supabaseClient
        .from("study_logs")
        .insert([row]);

      if(error){
        console.error(error);
        showToast('บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง');
      }
    }catch(e){
      console.error(e);
      showToast('บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง');
    }
  }

  function computeStats(){
    const totalMinutes = entries.reduce((s,e) => s + e.totalMinutes, 0);
    const totalChapters = entries.reduce((s,e) => s + e.chapters, 0);
    const avgPace = totalChapters > 0 ? totalMinutes / totalChapters : null;
    return { totalMinutes, totalChapters, avgPace };
  }

  function computeBreakdown(){
    const map = new Map();
    entries.forEach(e => {
      const cur = map.get(e.subject) || { subject: e.subject, minutes: 0, chapters: 0 };
      cur.minutes += e.totalMinutes;
      cur.chapters += e.chapters;
      map.set(e.subject, cur);
    });
    const rows = Array.from(map.values()).map(r => ({
      ...r,
      avg: r.chapters > 0 ? r.minutes / r.chapters : 0
    }));
    rows.sort((a,b) => b.minutes - a.minutes);
    return rows;
  }

  function render(){
    // stats
    const { totalMinutes, totalChapters, avgPace } = computeStats();
    statTime.textContent = totalMinutes > 0 ? formatMinutes(totalMinutes) : '0 นาที';
    statChapters.textContent = String(totalChapters);
    statPace.textContent = avgPace !== null ? `${(Math.round(avgPace*10)/10)} นาที` : '—';

    // subject datalist
    const subjects = Array.from(new Set(entries.map(e => e.subject)));
    subjectList.innerHTML = subjects.map(s => `<option value="${escapeHtml(s)}"></option>`).join('');

    // history
    if(entries.length === 0){
      historyList.innerHTML = `<li class="empty-state">ยังไม่มีบันทึกการอ่าน เริ่มต้นด้วยการกรอกฟอร์มด้านบน 🌱</li>`;
    }else{
      const sorted = [...entries].sort((a,b) => b.timestamp - a.timestamp);
      historyList.innerHTML = sorted.map(e => `
        <li class="entry-row" data-id="${e.id}">
          <div class="entry-main">
            <span class="subject-tag">${escapeHtml(e.subject)}</span>
            <span class="entry-detail"><b>${e.chapters}</b> บท · <b>${formatMinutes(e.totalMinutes)}</b></span>
          </div>
          <div class="entry-right">
            <span class="pace-badge">${(Math.round(e.avgPerChapter*10)/10)} นาที/บท</span>
            <span class="entry-date">${formatDate(e.timestamp)}</span>
            <button class="delete-btn" type="button" data-delete="${e.id}" aria-label="ลบรายการวิชา ${escapeHtml(e.subject)}">✕</button>
          </div>
        </li>
      `).join('');
    }

    // breakdown
    const rows = computeBreakdown();
    if(rows.length === 0){
      breakdownList.innerHTML = `<div class="empty-state">ยังไม่มีข้อมูลให้สรุป บันทึกการอ่านสักรายการก่อนนะ</div>`;
    }else{
      const maxMinutes = Math.max(...rows.map(r => r.minutes), 1);
      breakdownList.innerHTML = rows.map(r => `
        <div class="breakdown-row">
          <div class="top-line">
            <span class="subject-name">${escapeHtml(r.subject)}</span>
            <span class="subject-meta">${formatMinutes(r.minutes)} · เฉลี่ย ${(Math.round(r.avg*10)/10)} นาที/บท</span>
          </div>
          <div class="bar-track"><div class="bar-fill" style="width:${Math.max((r.minutes / maxMinutes) * 100, 4)}%"></div></div>
        </div>
      `).join('');
    }
  }

  function escapeHtml(str){
    return String(str).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  }

  formEl.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const subject = subjectInput.value.trim();
    const chapters = parseFloat(chaptersInput.value);
    const hours = parseFloat(hoursInput.value) || 0;
    const minutes = parseFloat(minutesInput.value) || 0;
    const totalMinutes = hours * 60 + minutes;

    if(!subject){
      formError.textContent = 'กรุณากรอกชื่อวิชา';
      subjectInput.focus();
      return;
    }
    if(!chapters || chapters <= 0){
      formError.textContent = 'กรุณากรอกจำนวนบทที่มากกว่า 0';
      chaptersInput.focus();
      return;
    }
    if(!totalMinutes || totalMinutes <= 0){
      formError.textContent = 'กรุณากรอกเวลาที่ใช้อ่านให้มากกว่า 0';
      hoursInput.focus();
      return;
    }
    formError.textContent = '';

    const entry = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2,8)}`,
      subject,
      chapters,
      totalMinutes,
      avgPerChapter: totalMinutes / chapters,
      timestamp: Date.now()
    };

    entries.push(entry);
    render();
    await persist(entry); // CHANGED: pass just the new entry, insert() only adds this row
    showToast(`บันทึก "${subject}" แล้ว`);

    formEl.reset();
    subjectInput.focus();
  });

  historyList.addEventListener('click', async (ev) => {
    const btn = ev.target.closest('[data-delete]');
    if(!btn) return;
    const id = btn.getAttribute('data-delete');
    entries = entries.filter(e => e.id !== id);
    render();
    // NOTE: delete still uses the old local-storage overwrite path.
    // With Supabase this should become:
    // await supabaseClient.from('study_logs').delete().eq('id', id);
    showToast('ลบรายการแล้ว');
  });

  resetBtn.addEventListener('click', async () => {
    if(!resetArmed){
      resetArmed = true;
      resetBtn.textContent = 'กดอีกครั้งเพื่อยืนยันการล้างข้อมูล';
      resetTimer = setTimeout(() => {
        resetArmed = false;
        resetBtn.textContent = 'ล้างข้อมูลทั้งหมด';
      }, 3000);
      return;
    }
    clearTimeout(resetTimer);
    resetArmed = false;
    resetBtn.textContent = 'ล้างข้อมูลทั้งหมด';
    entries = [];
    render();
    // NOTE: reset still uses the old local-storage overwrite path.
    // With Supabase this should become something like:
    // await supabaseClient.from('study_logs').delete().neq('id', '');
    showToast('ล้างข้อมูลทั้งหมดแล้ว');
  });

  loadEntries();
})();

(function () {
  // CHANGED: checklist now persists to Supabase table "checklist_tasks"
  // (columns: id int8 PK, text text, done bool default false,
  // created_at timestamptz default now()) instead of window.storage.
  let tasks = []; // {id, text, done, createdAt}
  let hideCompleted = false;

  const activeList = document.getElementById('active-list');
  const completedList = document.getElementById('completed-list');
  const completedBlock = document.getElementById('completed-block');
  const activeEmpty = document.getElementById('active-empty');
  const completedHeading = document.getElementById('completed-heading');
  const remainingTally = document.getElementById('remaining-tally');
  const doneTally = document.getElementById('done-tally');
  const ticketCount = document.getElementById('ticket-count');
  const input = document.getElementById('task-input');
  const addBtn = document.getElementById('add-btn');
  const hideToggle = document.getElementById('hide-toggle');
  const todayDate = document.getElementById('today-date');

  const dateFmt = new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
  const timeFmt = new Intl.DateTimeFormat('th-TH', { hour: '2-digit', minute: '2-digit' });
  todayDate.textContent = dateFmt.format(new Date());

  function pad3(n) { return String(n).padStart(3, '0'); }

  // Load all rows, oldest first, so the on-screen order/numbering stays stable.
  async function loadTasks(){
    const { data, error } = await supabaseClient
      .from('checklist_tasks')
      .select('*')
      .order('created_at', { ascending: true });

    if(error){
      console.error(error);
      showToast('โหลดเช็คลิสต์ไม่สำเร็จ กรุณาลองอีกครั้ง');
      tasks = [];
      render();
      return;
    }

    tasks = (data || []).map(row => ({
      id: row.id,
      text: row.text,
      done: row.done,
      createdAt: row.created_at ? new Date(row.created_at) : new Date()
    }));
    render();
  }

  // Insert into Supabase, then use the row it hands back (with its real id
  // and created_at) so the UI stays in sync with the database.
  async function addTask(text) {
    const trimmed = text.trim();
    if (!trimmed) return;
    input.value = '';

    const { data, error } = await supabaseClient
      .from('checklist_tasks')
      .insert([{ text: trimmed, done: false }])
      .select()
      .single();

    if(error){
      console.error(error);
      showToast('เพิ่มงานไม่สำเร็จ กรุณาลองอีกครั้ง');
      return;
    }

    tasks.push({
      id: data.id,
      text: data.text,
      done: data.done,
      createdAt: data.created_at ? new Date(data.created_at) : new Date()
    });
    render();
  }

  // Optimistic UI update, then write the flip to Supabase.
  async function toggleTask(id) {
    const t = tasks.find(t => t.id === id);
    if (!t) return;
    t.done = !t.done;
    render();

    const { error } = await supabaseClient
      .from('checklist_tasks')
      .update({ done: t.done })
      .eq('id', id);

    if(error){
      console.error(error);
      showToast('อัปเดตสถานะไม่สำเร็จ');
      t.done = !t.done; // revert
      render();
    }
  }

  async function removeTask(id) {
    const prevTasks = tasks;
    tasks = tasks.filter(t => t.id !== id);
    render();

    const { error } = await supabaseClient
      .from('checklist_tasks')
      .delete()
      .eq('id', id);

    if(error){
      console.error(error);
      showToast('ลบงานไม่สำเร็จ');
      tasks = prevTasks; // revert
      render();
    }
  }

  function makeItem(task) {
    const li = document.createElement('li');
    li.className = 'task' + (task.done ? ' done' : '');

    const num = document.createElement('span');
    num.className = 'num';
    num.textContent = '#' + pad3(task.id);
    li.appendChild(num);

    const punch = document.createElement('button');
    punch.type = 'button';
    punch.className = 'punch';
    punch.setAttribute('aria-label', task.done ? 'ทำเครื่องหมายว่ายังไม่เสร็จ' : 'ทำเครื่องหมายว่าเสร็จแล้ว');
    punch.addEventListener('click', () => toggleTask(task.id));
    li.appendChild(punch);

    const body = document.createElement('div');
    body.className = 'body';

    const text = document.createElement('div');
    text.className = 'text';
    text.textContent = task.text;
    body.appendChild(text);

    if (!task.done) {
      const time = document.createElement('div');
      time.className = 'time';
      time.textContent = 'เพิ่มเมื่อ ' + timeFmt.format(task.createdAt);
      body.appendChild(time);
    }

    li.appendChild(body);

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'remove';
    remove.setAttribute('aria-label', 'ลบงานนี้');
    remove.textContent = '✕';
    remove.addEventListener('click', () => removeTask(task.id));
    li.appendChild(remove);

    return li;
  }

  function render() {
    const active = tasks.filter(t => !t.done);
    const completed = tasks.filter(t => t.done);

    activeList.innerHTML = '';
    active.forEach(t => activeList.appendChild(makeItem(t)));
    activeEmpty.style.display = active.length ? 'none' : 'block';

    completedList.innerHTML = '';
    completed.slice().reverse().forEach(t => completedList.appendChild(makeItem(t)));

    completedHeading.textContent = 'งานที่เสร็จแล้ว (' + completed.length + ')';
    completedBlock.style.display = hideCompleted ? 'none' : 'block';

    remainingTally.textContent = 'เหลือ ' + active.length + ' งาน';
    doneTally.textContent = 'เสร็จแล้ว ' + completed.length + ' งาน';
    ticketCount.textContent = 'งานทั้งหมด ' + pad3(tasks.length) + ' รายการ';
  }

  addBtn.addEventListener('click', () => addTask(input.value));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') addTask(input.value);
  });
  hideToggle.addEventListener('change', (e) => {
    hideCompleted = e.target.checked;
    render();
  });

  loadTasks();
})();
