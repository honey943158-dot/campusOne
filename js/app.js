/* CampusOne core: storage, seed data, modal/form/toast helpers */
window.CO = { views: {}, add: {} };
(function () {
  const P = 'campusone_';
  CO.load = (k, d) => { try { const v = localStorage.getItem(P + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } };
  CO.save = (k, v) => { try { localStorage.setItem(P + k, JSON.stringify(v)); return true; } catch (e) { CO.toast('Browser storage is full or unavailable.', 'error'); return false; } };
  CO.uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  CO.esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const iso = d => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
  CO.today = () => iso(new Date());
  CO.todayName = () => ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][new Date().getDay()];
  CO.fmtDate = s => new Date(s + 'T00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  CO.fmtTime = t => { const [h, m] = t.split(':').map(Number); return ((h % 12) || 12) + ':' + String(m).padStart(2, '0') + (h < 12 ? ' AM' : ' PM'); };
  /* Permissions per verified role. The role is set once by js/auth-guard.js and never read from browser storage.
     These checks govern the interface only; they are not a substitute for server-side security rules. */
  const PERMS = { Student: [], Faculty: ['notices', 'timetable', 'resources', 'events'], Admin: ['notices', 'timetable', 'resources', 'events', 'students', 'faculty', 'reset'] };
  let role = null;
  Object.defineProperty(CO, 'role', { get: () => role });
  CO.setRole = r => { if (!role && Object.hasOwn(PERMS, r)) role = r; };
  CO.can = what => !!role && PERMS[role].includes(what);
  CO.allow = what => { if (CO.can(what)) return true; CO.toast('You do not have permission to do that.', 'error'); return false; };
  CO.verifyRole = async () => null; /* replaced by js/auth-guard.js */
  CO.SUBJECTS = ['Applied Mathematics', 'OOP in C++', 'Computational Thinking', 'Basic Electrical & Electronics', 'English & Communication Skills'];
  CO.SEMS = [1, 2, 3, 4, 5, 6, 7, 8].map(n => 'Semester ' + n);

  CO.init = () => {
    if (CO.load('ver', 0) < 2) {
      Object.keys(localStorage).filter(k => k.startsWith(P) && k !== P + 'role').forEach(k => localStorage.removeItem(k));
      ['notices', 'timetable', 'events', 'resources', 'students', 'faculty'].forEach(k => CO.save(k, []));
      CO.save('ver', 2);
    }
  };
  CO.reset = async () => {
    if (!CO.allow('reset')) return false;
    if ((await CO.verifyRole()) !== 'Admin') { CO.toast('Could not confirm Admin access. Nothing was cleared.', 'error'); return false; }
    Object.keys(localStorage).filter(k => k.startsWith(P) && k !== P + 'role').forEach(k => localStorage.removeItem(k));
    try { await CO.db.clear(); } catch (e) { }
    CO.init();
    return true;
  };

  const open = () => new Promise((res, rej) => { const r = indexedDB.open('campusone-files', 1); r.onupgradeneeded = () => r.result.createObjectStore('files', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const tx = async (mode, fn) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction('files', mode); const rq = fn(t.objectStore('files')); t.oncomplete = () => res(rq && rq.result); t.onerror = () => rej(t.error); }); };
  CO.db = { put: (id, blob) => tx('readwrite', s => s.put({ id, blob })), get: id => tx('readonly', s => s.get(id)), del: id => tx('readwrite', s => s.delete(id)), clear: () => tx('readwrite', s => s.clear()) };

  CO.toast = (msg, type = 'success') => {
    const t = document.createElement('div'); t.className = 'toast ' + type; t.setAttribute('role', type === 'error' ? 'alert' : 'status'); t.textContent = msg;
    document.getElementById('toasts').appendChild(t); setTimeout(() => t.remove(), 3500);
  };
  CO.openModal = html => { const m = document.getElementById('modal'); m.querySelector('.modal-card').innerHTML = html; m.classList.add('open'); };
  CO.closeModal = () => document.getElementById('modal').classList.remove('open');
  document.addEventListener('click', e => { if (e.target.id === 'modal' || e.target.closest('[data-close]')) CO.closeModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') CO.closeModal(); });
  CO.confirm = (msg, onYes, label = 'Delete') => {
    CO.openModal(`<h3>Please confirm</h3><p>${msg}</p><div class="modal-actions"><button class="btn ghost" data-close>Cancel</button><button class="btn danger" id="yes">${label}</button></div>`);
    document.getElementById('yes').onclick = async () => { await onYes(); CO.closeModal(); };
  };
  CO.form = ({ title, fields, values = {}, submit = 'Save', note = '', onSave }) => {
    const inputs = fields.map(f => {
      const v = values[f.name] == null ? '' : values[f.name]; let inp;
      if (f.type === 'select') inp = `<select name="${f.name}">${f.options.map(o => `<option ${o == v ? 'selected' : ''}>${CO.esc(o)}</option>`).join('')}</select>`;
      else if (f.type === 'textarea') inp = `<textarea name="${f.name}" rows="3">${CO.esc(v)}</textarea>`;
      else inp = `<input name="${f.name}" type="${f.type || 'text'}" ${f.accept ? `accept="${f.accept}"` : ''} value="${f.type === 'file' ? '' : CO.esc(v)}">`;
      return `<label class="field"><span>${f.label}${f.required ? ' *' : ''}</span>${inp}<small class="err"></small></label>`;
    }).join('');
    CO.openModal(`<h3>${title}</h3>${note ? `<p class="muted small">${note}</p>` : ''}<form novalidate>${inputs}<div class="modal-actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn primary">${submit}</button></div></form>`);
    const f = document.querySelector('#modal form');
    f.addEventListener('submit', async e => {
      e.preventDefault(); let ok = true; const data = {};
      fields.forEach(fl => { const el = f.elements[fl.name]; data[fl.name] = fl.type === 'file' ? el.files[0] : el.value.trim(); });
      fields.forEach(fl => {
        const el = f.elements[fl.name], v = data[fl.name]; let m = '';
        if (fl.required && !v) m = 'This field is required.'; else if (fl.validate && v) m = fl.validate(v, data) || '';
        el.parentElement.querySelector('.err').textContent = m; el.classList.toggle('invalid', !!m); if (m) ok = false;
      });
      if (ok && (await onSave(data)) !== false) CO.closeModal();
    });
    const first = f.querySelector('input,select,textarea'); if (first) first.focus();
  };
})();
(function () {
  const CATS = ['Academic', 'Examination', 'Events', 'Administrative', 'Placement'], PRI = ['High', 'Medium', 'Low'];
  const q = { s: '', c: 'All' };
  function edit(id) {
    if (!CO.allow('notices')) return;
    const cur = CO.load('notices', []).find(n => n.id === id);
    CO.form({
      title: cur ? 'Edit notice' : 'New notice', submit: cur ? 'Save changes' : 'Post notice',
      values: cur || { date: CO.today(), category: 'Academic', priority: 'Medium' },
      fields: [
        { name: 'title', label: 'Title', required: true, validate: v => v.length < 5 ? 'Use at least 5 characters.' : '' },
        { name: 'category', label: 'Category', type: 'select', options: CATS, required: true },
        { name: 'priority', label: 'Priority', type: 'select', options: PRI, required: true },
        { name: 'date', label: 'Date', type: 'date', required: true },
        { name: 'body', label: 'Details', type: 'textarea', required: true, validate: v => v.length < 10 ? 'Add a little more detail (10+ characters).' : '' }
      ],
      onSave: d => {
        if (!CO.allow('notices')) return false;
        const l = CO.load('notices', []);
        if (cur) Object.assign(l.find(n => n.id === id), d); else l.unshift({ id: CO.uid(), ...d });
        if (CO.save('notices', l)) { CO.toast(cur ? 'Notice updated' : 'Notice posted'); CO.refresh(); } else return false;
      }
    });
  }
  CO.add.notice = () => edit();
  CO.views.notices = el => {
    el.innerHTML = CO.head('Notice Board', 'Announcements for students and faculty.', CO.can('notices') ? '<button class="btn primary" id="add"><i data-lucide="plus"></i>New notice</button>' : '') +
      `<div class="toolbar"><div class="search"><i data-lucide="search"></i><input id="ns" type="search" placeholder="Search notices" value="${CO.esc(q.s)}"></div>
       <select id="nc" aria-label="Category">${['All', ...CATS].map(c => `<option ${c === q.c ? 'selected' : ''}>${c}</option>`).join('')}</select></div><div id="nl"></div>`;
    const list = () => {
      const t = q.s.toLowerCase();
      const items = CO.load('notices', []).filter(n => (q.c === 'All' || n.category === q.c) && (n.title + n.body).toLowerCase().includes(t)).sort((a, b) => b.date.localeCompare(a.date));
      document.getElementById('nl').innerHTML = items.length ? items.map(n => `<article class="notice p-${n.priority}">
        <div class="row"><span class="badge ${n.priority}">${n.priority} priority</span><span class="badge soft">${n.category}</span><span class="muted small">${CO.fmtDate(n.date)}</span></div>
        <h3>${CO.esc(n.title)}</h3><p>${CO.esc(n.body)}</p>
        ${CO.can('notices') ? `<div class="row actions"><button class="btn ghost sm" data-edit="${n.id}"><i data-lucide="pencil"></i>Edit</button><button class="btn ghost sm danger-text" data-del="${n.id}"><i data-lucide="trash-2"></i>Delete</button></div>` : ''}</article>`).join('')
        : CO.empty('inbox', 'No notices found', q.s || q.c !== 'All' ? 'Try a different search or category.' : 'New notices will appear here.');
      CO.icons();
    };
    list();
    document.getElementById('ns').oninput = e => { q.s = e.target.value; list(); };
    document.getElementById('nc').onchange = e => { q.c = e.target.value; list(); };
    const add = document.getElementById('add'); if (add) add.onclick = () => edit();
    document.getElementById('nl').onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.edit) edit(b.dataset.edit);
      if (b.dataset.del) CO.confirm('Delete this notice? This cannot be undone.', () => { if (!CO.allow('notices')) return; CO.save('notices', CO.load('notices', []).filter(n => n.id !== b.dataset.del)); CO.toast('Notice deleted'); CO.refresh(); });
    };
  };
})();
(function () {
  const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  CO.todaySlots = () => CO.load('timetable', []).filter(t => t.day === CO.todayName()).sort((a, b) => a.start.localeCompare(b.start));
  function edit(id) {
    if (!CO.allow('timetable')) return;
    const cur = CO.load('timetable', []).find(t => t.id === id);
    CO.form({
      title: cur ? 'Edit class' : 'Add class', submit: cur ? 'Save changes' : 'Add class', values: cur || { day: 'Monday', start: '09:00', end: '10:00' },
      fields: [
        { name: 'day', label: 'Day', type: 'select', options: DAYS, required: true },
        { name: 'subject', label: 'Subject', required: true },
        { name: 'faculty', label: 'Faculty name', required: true },
        { name: 'room', label: 'Classroom', required: true },
        { name: 'start', label: 'Start time', type: 'time', required: true },
        { name: 'end', label: 'End time', type: 'time', required: true, validate: (v, d) => d.start && v <= d.start ? 'End time must be after start time.' : '' }
      ],
      onSave: d => {
        if (!CO.allow('timetable')) return false;
        const l = CO.load('timetable', []);
        if (cur) Object.assign(l.find(t => t.id === id), d); else l.push({ id: CO.uid(), ...d });
        if (CO.save('timetable', l)) { CO.toast(cur ? 'Class updated' : 'Class added'); CO.refresh(); } else return false;
      }
    });
  }
  CO.add.cls = () => edit();
  CO.views.timetable = el => {
    const all = CO.load('timetable', []);
    el.innerHTML = CO.head('Timetable', 'Weekly class schedule.', CO.can('timetable') ? '<button class="btn primary" id="add"><i data-lucide="plus"></i>Add class</button>' : '') +
      (all.length ? `<div class="week">${DAYS.map(d => {
        const items = all.filter(t => t.day === d).sort((a, b) => a.start.localeCompare(b.start));
        return `<section class="day ${d === CO.todayName() ? 'today' : ''}"><h3>${d}${d === CO.todayName() ? '<span class="badge">Today</span>' : ''}</h3>` +
          (items.map(t => `<div class="slot"><div class="time">${CO.fmtTime(t.start)} to ${CO.fmtTime(t.end)}</div><strong>${CO.esc(t.subject)}</strong><span class="muted small">${CO.esc(t.faculty)}</span><span class="muted small"><i data-lucide="door-open"></i>${CO.esc(t.room)}</span>
          ${CO.can('timetable') ? `<div class="row actions"><button class="icon-btn sm" aria-label="Edit" data-edit="${t.id}"><i data-lucide="pencil"></i></button><button class="icon-btn sm danger-text" aria-label="Delete" data-del="${t.id}"><i data-lucide="trash-2"></i></button></div>` : ''}</div>`).join('') || '<p class="muted small">No classes</p>') + '</section>';
      }).join('')}</div>` : CO.empty('calendar-x', 'The timetable is empty', CO.can('timetable') ? 'Use Add class to build the schedule.' : 'Classes will appear here once added.'));
    const add = document.getElementById('add'); if (add) add.onclick = () => edit();
    el.onclick = e => {
      const b = e.target.closest('button[data-edit],button[data-del]'); if (!b) return;
      if (b.dataset.edit) edit(b.dataset.edit);
      if (b.dataset.del) CO.confirm('Delete this class from the timetable?', () => { if (!CO.allow('timetable')) return; CO.save('timetable', CO.load('timetable', []).filter(t => t.id !== b.dataset.del)); CO.toast('Class deleted'); CO.refresh(); });
    };
  };
})();
(function () {
  const q = { s: '', sub: 'All', sem: 'All' }, OK = ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'txt'], MAX = 10 * 1024 * 1024;
  const size = b => b ? (b < 1048576 ? Math.round(b / 1024) + ' KB' : (b / 1048576).toFixed(1) + ' MB') : '-';
  function upload() {
    if (!CO.allow('resources')) return;
    CO.form({
      title: 'Upload resource', submit: 'Upload', note: 'Stored in this browser only. Allowed: PDF, DOC, DOCX, PPT, PPTX, TXT up to 10 MB.',
      values: { subject: CO.SUBJECTS[0], semester: CO.SEMS[0] },
      fields: [
        { name: 'file', label: 'File', type: 'file', accept: '.pdf,.doc,.docx,.ppt,.pptx,.txt', required: true, validate: f => !OK.includes(f.name.split('.').pop().toLowerCase()) ? 'This file type is not allowed.' : f.size > MAX ? 'File is larger than 10 MB.' : '' },
        { name: 'title', label: 'Title', required: true, validate: v => v.length < 3 ? 'Use at least 3 characters.' : '' },
        { name: 'subject', label: 'Subject', type: 'select', options: CO.SUBJECTS, required: true },
        { name: 'semester', label: 'Semester', type: 'select', options: CO.SEMS, required: true }
      ],
      onSave: async d => {
        if (!CO.allow('resources')) return false;
        const id = CO.uid();
        try { await CO.db.put(id, d.file); } catch (e) { CO.toast('Could not store the file in this browser.', 'error'); return false; }
        const l = CO.load('resources', []);
        l.unshift({ id, title: d.title, subject: d.subject, semester: d.semester, fileName: d.file.name, size: d.file.size, date: CO.today(), hasFile: true });
        if (CO.save('resources', l)) { CO.toast('Resource uploaded'); CO.refresh(); } else { CO.db.del(id); return false; }
      }
    });
  }
  CO.add.resource = upload;
  async function download(id) {
    const r = CO.load('resources', []).find(x => x.id === id);
    let rec; try { rec = await CO.db.get(id); } catch (e) { }
    if (!rec) { CO.toast('No file is stored for this entry.', 'error'); return; }
    const u = URL.createObjectURL(rec.blob), a = document.createElement('a'); a.href = u; a.download = r.fileName; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000);
  }
  CO.views.resources = el => {
    const sel = (id, label, arr, cur) => `<select id="${id}" aria-label="${label}">${['All ' + label.toLowerCase() + 's', ...arr].map((o, i) => `<option value="${i ? o : 'All'}" ${(i ? o : 'All') === cur ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
    el.innerHTML = CO.head('Study Resources', 'Notes, question banks and reference material.', CO.can('resources') ? '<button class="btn primary" id="add"><i data-lucide="upload"></i>Upload file</button>' : '') +
      '<div class="notice-inline"><i data-lucide="hard-drive"></i><span>Uploaded files live only in this browser. They are not shared with other users or devices.</span></div>' +
      `<div class="toolbar"><div class="search"><i data-lucide="search"></i><input id="rs" type="search" placeholder="Search resources" value="${CO.esc(q.s)}"></div>${sel('rsub', 'Subject', CO.SUBJECTS, q.sub)}${sel('rsem', 'Semester', CO.SEMS, q.sem)}</div><div id="rl"></div>`;
    const list = () => {
      const t = q.s.toLowerCase();
      const items = CO.load('resources', []).filter(r => (q.sub === 'All' || r.subject === q.sub) && (q.sem === 'All' || r.semester === q.sem) && (r.title + r.fileName).toLowerCase().includes(t)).sort((a, b) => b.date.localeCompare(a.date));
      document.getElementById('rl').innerHTML = items.length ? `<div class="table-wrap"><table><thead><tr><th>Title</th><th>Subject</th><th>Semester</th><th>Uploaded</th><th>Size</th><th></th></tr></thead><tbody>${items.map(r => `<tr>
        <td><strong>${CO.esc(r.title)}</strong><div class="muted small">${CO.esc(r.fileName)}</div></td><td>${CO.esc(r.subject)}</td><td>${r.semester}</td><td>${CO.fmtDate(r.date)}</td><td>${size(r.size)}</td>
        <td class="actions"><button class="btn ghost sm" data-dl="${r.id}" ${r.hasFile ? '' : 'disabled'}><i data-lucide="download"></i>Download</button>${CO.can('resources') ? `<button class="icon-btn sm danger-text" aria-label="Delete" data-del="${r.id}"><i data-lucide="trash-2"></i></button>` : ''}</td></tr>`).join('')}</tbody></table></div>`
        : CO.empty('folder-open', 'No resources found', q.s || q.sub !== 'All' || q.sem !== 'All' ? 'Try changing the search or filters.' : 'Uploaded files will appear here.');
      CO.icons();
    };
    list();
    document.getElementById('rs').oninput = e => { q.s = e.target.value; list(); };
    document.getElementById('rsub').onchange = e => { q.sub = e.target.value; list(); };
    document.getElementById('rsem').onchange = e => { q.sem = e.target.value; list(); };
    const add = document.getElementById('add'); if (add) add.onclick = upload;
    document.getElementById('rl').onclick = e => {
      const b = e.target.closest('button'); if (!b || b.disabled) return;
      if (b.dataset.dl) download(b.dataset.dl);
      if (b.dataset.del) CO.confirm('Delete this resource and its stored file?', async () => { if (!CO.allow('resources')) return; try { await CO.db.del(b.dataset.del); } catch (x) { } CO.save('resources', CO.load('resources', []).filter(r => r.id !== b.dataset.del)); CO.toast('Resource deleted'); CO.refresh(); });
    };
  };
})();
(function () {
  function edit(id) {
    if (!CO.allow('events')) return;
    const cur = CO.load('events', []).find(e => e.id === id);
    CO.form({
      title: cur ? 'Edit event' : 'Add event', submit: cur ? 'Save changes' : 'Add event', values: cur || { time: '10:00' },
      fields: [
        { name: 'title', label: 'Event name', required: true, validate: v => v.length < 3 ? 'Use at least 3 characters.' : '' },
        { name: 'date', label: 'Date', type: 'date', required: true },
        { name: 'time', label: 'Time', type: 'time', required: true },
        { name: 'venue', label: 'Venue', required: true },
        { name: 'description', label: 'Description', type: 'textarea', required: true, validate: v => v.length < 10 ? 'Add a little more detail (10+ characters).' : '' }
      ],
      onSave: d => {
        if (!CO.allow('events')) return false;
        const l = CO.load('events', []);
        if (cur) Object.assign(l.find(e => e.id === id), d); else l.push({ id: CO.uid(), ...d });
        if (CO.save('events', l)) { CO.toast(cur ? 'Event updated' : 'Event added'); CO.refresh(); } else return false;
      }
    });
  }
  CO.add.event = () => edit();
  const card = e => `<article class="event"><div class="date-chip"><b>${new Date(e.date + 'T00:00').getDate()}</b><span>${new Date(e.date + 'T00:00').toLocaleString('en-IN', { month: 'short' })}</span></div>
    <div><h3>${CO.esc(e.title)}</h3><div class="muted small"><i data-lucide="clock"></i>${CO.fmtTime(e.time)} &nbsp; <i data-lucide="map-pin"></i>${CO.esc(e.venue)}</div><p>${CO.esc(e.description)}</p>
    ${CO.can('events') ? `<div class="row actions"><button class="btn ghost sm" data-edit="${e.id}"><i data-lucide="pencil"></i>Edit</button><button class="btn ghost sm danger-text" data-del="${e.id}"><i data-lucide="trash-2"></i>Delete</button></div>` : ''}</div></article>`;
  CO.views.events = el => {
    const all = CO.load('events', []), t = CO.today();
    const up = all.filter(e => e.date >= t).sort((a, b) => a.date.localeCompare(b.date)), past = all.filter(e => e.date < t).sort((a, b) => b.date.localeCompare(a.date));
    el.innerHTML = CO.head('Campus Events', 'What is happening on campus.', CO.can('events') ? '<button class="btn primary" id="add"><i data-lucide="plus"></i>Add event</button>' : '') +
      '<h2 class="sec">Upcoming events</h2>' + (up.length ? up.map(card).join('') : CO.empty('calendar-off', 'No upcoming events', CO.can('events') ? 'Use Add event to schedule one.' : 'Check back soon.')) +
      (past.length ? '<h2 class="sec">Past events</h2><div class="past">' + past.map(card).join('') + '</div>' : '');
    const add = document.getElementById('add'); if (add) add.onclick = () => edit();
    el.onclick = ev => {
      const b = ev.target.closest('button[data-edit],button[data-del]'); if (!b) return;
      if (b.dataset.edit) edit(b.dataset.edit);
      if (b.dataset.del) CO.confirm('Delete this event?', () => { if (!CO.allow('events')) return; CO.save('events', CO.load('events', []).filter(x => x.id !== b.dataset.del)); CO.toast('Event deleted'); CO.refresh(); });
    };
  };
})();
/* CampusOne app shell: routing, overview, directories, settings, search */
(function () {
  const NAV = [['overview', 'Overview', 'layout-dashboard'], ['notices', 'Notice Board', 'megaphone'], ['timetable', 'Timetable', 'calendar-days'], ['resources', 'Study Resources', 'library'],
    ['events', 'Campus Events', 'calendar-check'], ['students', 'Student Information', 'graduation-cap'], ['faculty', 'Faculty Information', 'users'], ['settings', 'Settings', 'settings']];
  const $ = id => document.getElementById(id);
  CO.head = (t, s, a = '') => `<div class="page-head"><div><h1>${t}</h1><p class="muted">${s}</p></div><div class="actions">${a}</div></div>`;
  CO.empty = (i, t, s) => `<div class="empty"><i data-lucide="${i}"></i><h3>${t}</h3><p class="muted">${s}</p></div>`;
  CO.icons = () => window.lucide && lucide.createIcons();
  CO.refresh = () => render(true);
  const route = () => { const h = location.hash.slice(1); return NAV.some(n => n[0] === h) ? h : 'overview'; };
  let token = 0;
  function render(instant) {
    if (!CO.role) return;
    const v = route(), el = $('view'), my = ++token;
    $('nav').innerHTML = NAV.map(n => `<a href="#${n[0]}" class="${n[0] === v ? 'active' : ''}" ${n[0] === v ? 'aria-current="page"' : ''}><i data-lucide="${n[2]}"></i>${n[1]}</a>`).join('');
    document.title = NAV.find(n => n[0] === v)[1] + ' | CampusOne';
    const run = () => { if (my !== token) return; el.onclick = null; CO.views[v](el); CO.icons(); };
    if (instant) run(); else { el.innerHTML = '<div class="skeleton"></div><div class="skeleton"></div><div class="skeleton short"></div>'; setTimeout(run, 160); }
    CO.icons(); document.body.classList.remove('nav-open');
    $('dot').hidden = !CO.load('notices', []).some(n => n.priority === 'High');
  }
  window.addEventListener('hashchange', () => render(false));
  document.addEventListener('click', e => { const g = e.target.closest('[data-go]'); if (g) { location.hash = g.dataset.go; hide(); } const a = e.target.closest('[data-add]'); if (a) CO.add[a.dataset.add](); });

  /* shell */
  $('date').textContent = new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  $('menu').onclick = () => document.body.classList.add('nav-open');
  $('scrim').onclick = () => document.body.classList.remove('nav-open');
  const hide = () => { $('sp').hidden = true; $('np').hidden = true; };
  document.addEventListener('click', e => { if (!e.target.closest('.top-search') && !e.target.closest('.np-wrap')) hide(); });
  $('bell').onclick = () => {
    const was = !$('np').hidden; hide(); if (was) return;
    const n = CO.load('notices', []).sort((a, b) => (a.priority === 'High' ? 0 : 1) - (b.priority === 'High' ? 0 : 1) || b.date.localeCompare(a.date)).slice(0, 5);
    $('np').innerHTML = '<h4>Latest notices</h4>' + (n.map(x => `<button data-go="notices"><span class="badge ${x.priority}">${x.priority}</span>${CO.esc(x.title)}</button>`).join('') || '<p class="muted small pad">No notices yet.</p>') + '<button class="all" data-go="notices">View all notices</button>';
    $('np').hidden = false;
  };
  $('gs').oninput = e => {
    const t = e.target.value.trim().toLowerCase(); if (t.length < 2) { $('sp').hidden = true; return; }
    const hit = [];
    CO.load('notices', []).forEach(x => x.title.toLowerCase().includes(t) && hit.push(['notices', 'megaphone', x.title, 'Notice']));
    CO.load('events', []).forEach(x => x.title.toLowerCase().includes(t) && hit.push(['events', 'calendar-check', x.title, 'Event']));
    CO.load('resources', []).forEach(x => x.title.toLowerCase().includes(t) && hit.push(['resources', 'library', x.title, 'Resource']));
    CO.load('students', []).forEach(x => x.name.toLowerCase().includes(t) && hit.push(['students', 'graduation-cap', x.name, 'Student']));
    CO.load('faculty', []).forEach(x => x.name.toLowerCase().includes(t) && hit.push(['faculty', 'users', x.name, 'Faculty']));
    $('sp').innerHTML = hit.length ? hit.slice(0, 8).map(h => `<button data-go="${h[0]}"><i data-lucide="${h[1]}"></i>${CO.esc(h[2])}<small>${h[3]}</small></button>`).join('') : '<p class="muted small pad">No matches found.</p>';
    $('sp').hidden = false; CO.icons();
  };

  /* overview */
  CO.views.overview = el => {
    const notices = CO.load('notices', []).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
    const upAll = CO.load('events', []).filter(e => e.date >= CO.today()).sort((a, b) => a.date.localeCompare(b.date)), events = upAll.slice(0, 3);
    const res = CO.load('resources', []).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3), slots = CO.todaySlots();
    const quick = { Student: [['timetable', 'calendar-days', 'View timetable'], ['resources', 'library', 'Find study material'], ['notices', 'megaphone', 'Read notices'], ['events', 'calendar-check', 'See events']],
      Faculty: [['notice', 'megaphone', 'Post a notice'], ['cls', 'calendar-plus', 'Add a class'], ['resource', 'upload', 'Upload material'], ['event', 'party-popper', 'Add an event']],
      Admin: [['notice', 'megaphone', 'Post a notice'], ['event', 'party-popper', 'Add an event'], ['student', 'user-plus', 'Add a student'], ['faculty', 'user-plus', 'Add a faculty member']] }[CO.role];
    const li = (arr, f, empty) => arr.length ? arr.map(f).join('') : `<p class="muted small">${empty}</p>`;
    el.innerHTML = `<section class="hero"><div><h1>Welcome to CampusOne</h1><p>Lamrin Tech Skills University, Punjab. Notices, timetable, study material and events in one place.</p></div><span class="hero-role">Signed in as ${CO.role}</span></section>
      <div class="stats">
        <div class="stat"><span class="muted small">Students</span><b>${CO.load('students', []).length}</b></div>
        <div class="stat"><span class="muted small">Faculty</span><b>${CO.load('faculty', []).length}</b></div>
        <div class="stat"><span class="muted small">Notices</span><b>${CO.load('notices', []).length}</b></div>
        <div class="stat"><span class="muted small">Upcoming events</span><b>${upAll.length}</b></div></div>
      <h2 class="sec">Quick access</h2><div class="quick">${quick.map(q => CO.add[q[0]] ? `<button data-add="${q[0]}"><i data-lucide="${q[1]}"></i>${q[2]}</button>` : `<button data-go="${q[0]}"><i data-lucide="${q[1]}"></i>${q[2]}</button>`).join('')}</div>
      <div class="cols">
        <section class="card"><header><h3>Latest announcements</h3><a href="#notices">View all</a></header>${li(notices, n => `<div class="li"><span class="badge ${n.priority}">${n.priority}</span><div><b>${CO.esc(n.title)}</b><div class="muted small">${n.category} on ${CO.fmtDate(n.date)}</div></div></div>`, 'No notices yet.')}</section>
        <section class="card"><header><h3>Today's timetable <span class="muted small">${CO.todayName()}</span></h3><a href="#timetable">Full week</a></header>${li(slots, t => `<div class="li"><span class="time">${CO.fmtTime(t.start)}</span><div><b>${CO.esc(t.subject)}</b><div class="muted small">${CO.esc(t.faculty)}, ${CO.esc(t.room)}</div></div></div>`, 'No classes scheduled today.')}</section>
        <section class="card"><header><h3>Upcoming events</h3><a href="#events">View all</a></header>${li(events, e => `<div class="li"><span class="time">${CO.fmtDate(e.date).replace(/ \d{4}$/, '')}</span><div><b>${CO.esc(e.title)}</b><div class="muted small">${CO.esc(e.venue)}, ${CO.fmtTime(e.time)}</div></div></div>`, 'No upcoming events.')}</section>
        <section class="card"><header><h3>Recent resources</h3><a href="#resources">View all</a></header>${li(res, r => `<div class="li"><i data-lucide="file-text"></i><div><b>${CO.esc(r.title)}</b><div class="muted small">${CO.esc(r.subject)}, ${r.semester}</div></div></div>`, 'No resources uploaded yet.')}</section>
      </div>`;
  };

  /* student and faculty directories */
  const dq = { students: { s: '', d: 'All' }, faculty: { s: '', d: 'All' } };
  const DEPTS = ['CSE', 'ECE', 'Mechanical', 'Civil', 'Management', 'Mathematics', 'English', 'Other'];
  function editPerson(kind, id) {
    if (!CO.allow(kind)) return;
    const cur = CO.load(kind, []).find(x => x.id === id), st = kind === 'students', word = st ? 'student' : 'faculty member';
    CO.form({
      title: (cur ? 'Edit ' : 'Add ') + word, submit: cur ? 'Save changes' : 'Add ' + word, values: cur || { dept: 'CSE', sem: 'Semester 1' },
      fields: [
        { name: 'name', label: 'Full name', required: true, validate: v => v.length < 3 ? 'Use at least 3 characters.' : '' },
        { name: 'dept', label: 'Department', type: 'select', options: DEPTS, required: true },
        st ? { name: 'sem', label: 'Semester', type: 'select', options: CO.SEMS, required: true } : { name: 'role', label: 'Designation', required: true },
        st ? { name: 'rollNo', label: 'Roll number', required: true } : { name: 'area', label: 'Subject or specialization', required: true }
      ],
      onSave: d => {
        if (!CO.allow(kind)) return false;
        const l = CO.load(kind, []);
        if (cur) Object.assign(l.find(x => x.id === id), d); else l.push({ id: CO.uid(), ...d });
        if (CO.save(kind, l)) { CO.toast(cur ? 'Details updated' : 'Added to directory'); CO.refresh(); } else return false;
      }
    });
  }
  CO.add.student = () => editPerson('students'); CO.add.faculty = () => editPerson('faculty');
  ['students', 'faculty'].forEach(kind => {
    CO.views[kind] = el => {
      const st = kind === 'students', data = CO.load(kind, []), q = dq[kind], depts = ['All', ...new Set(data.map(x => x.dept))];
      el.innerHTML = CO.head(st ? 'Student Information' : 'Faculty Information', st ? 'Student directory.' : 'Faculty directory.', CO.can(kind) ? `<button class="btn primary" id="add"><i data-lucide="user-plus"></i>Add ${st ? 'student' : 'faculty member'}</button>` : '') +
        `<div class="toolbar"><div class="search"><i data-lucide="search"></i><input id="ds" type="search" placeholder="Search by name" value="${CO.esc(q.s)}"></div>
        <select id="dd" aria-label="Department">${depts.map(d => `<option value="${d}" ${d === q.d ? 'selected' : ''}>${d === 'All' ? 'All departments' : d}</option>`).join('')}</select></div><div id="dl"></div>`;
      const list = () => {
        const r = data.filter(x => (q.d === 'All' || x.dept === q.d) && x.name.toLowerCase().includes(q.s.toLowerCase())).sort((a, b) => a.name.localeCompare(b.name));
        $('dl').innerHTML = r.length ? `<div class="dir">${r.map(x => `<div class="person"><span class="avatar">${CO.esc(x.name.replace(/^(Dr\.|Prof\.) /, '').split(' ').map(w => w[0]).join('').slice(0, 2))}</span><div><b>${CO.esc(x.name)}</b>
          <div class="muted small">${CO.esc(x.dept)}, ${CO.esc(st ? x.sem : x.role)}</div><div class="muted small">${st ? 'Roll no. ' + CO.esc(x.rollNo) : 'Subject: ' + CO.esc(x.area)}</div></div>
          ${CO.can(kind) ? `<span class="row actions"><button class="icon-btn sm" aria-label="Edit" data-edit="${x.id}"><i data-lucide="pencil"></i></button><button class="icon-btn sm danger-text" aria-label="Delete" data-del="${x.id}"><i data-lucide="trash-2"></i></button></span>` : ''}</div>`).join('')}</div>`
          : CO.empty(st ? 'graduation-cap' : 'users', data.length ? 'No matches found' : `No ${st ? 'students' : 'faculty'} added yet`, data.length ? 'Try a different name or department.' : CO.can(kind) ? 'Use the add button to start the directory.' : 'Records will appear here once added.');
        CO.icons();
      };
      list();
      $('ds').oninput = e => { q.s = e.target.value; list(); };
      $('dd').onchange = e => { q.d = e.target.value; list(); };
      const add = $('add'); if (add) add.onclick = () => editPerson(kind);
      $('dl').onclick = e => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.edit) editPerson(kind, b.dataset.edit);
        if (b.dataset.del) CO.confirm('Remove this record from the directory?', () => { if (!CO.allow(kind)) return; CO.save(kind, CO.load(kind, []).filter(x => x.id !== b.dataset.del)); CO.toast('Record removed'); CO.refresh(); }, 'Remove');
      };
    };
  });

  /* settings */
  CO.views.settings = el => {
    const admin = CO.can('reset');
    el.innerHTML = CO.head('Settings', 'Preferences for this browser.') +
      `<section class="card narrow"><h3>Data</h3><p class="muted small">${admin ? 'Everything you add is saved in this browser only. Clearing removes all notices, classes, events, resources and directory records.' : 'Records are saved in this browser only. Only an Admin can clear them.'}</p>
        ${admin ? '<button class="btn danger" id="reset"><i data-lucide="trash-2"></i>Clear all data</button>' : ''}</section>`;
    const reset = $('reset');
    if (reset) reset.onclick = () => CO.allow('reset') && CO.confirm('Clear all data and uploaded files? This cannot be undone.', async () => { if (!(await CO.reset())) return; CO.toast('All data cleared'); render(true); }, 'Clear data');
  };

  /* started once by js/auth-guard.js after Firestore confirms the role */
  CO.start = role => {
    if (CO.role) return;
    CO.setRole(role);
    if (!CO.role) return;
    CO.init();
    $('role-label').textContent = CO.role;
    render(false);
  };
})();
