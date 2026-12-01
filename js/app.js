/* CampusOne core: storage, seed data, modal/form/toast helpers */
window.CO = { views: {}, add: {} };
(function () {
  const P = 'campusone_';
  CO.load = (k, d) => { try { const v = localStorage.getItem(P + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } };
  CO.save = (k, v) => { try { localStorage.setItem(P + k, JSON.stringify(v)); return true; } catch (e) { CO.toast('Browser storage is full or unavailable.', 'error'); return false; } };
  CO.uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  /* DOM builders. Text is always added as text nodes, so stored or typed values are never parsed as HTML.
     Tag and attribute names must be constants in this file; only values and text may come from data. */
  const kids = list => list.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false && c !== '');
  CO.h = (tag, attrs, ...children) => {
    const node = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => { if (v !== null && v !== undefined && v !== false) node.setAttribute(k, v === true ? '' : String(v)); });
    node.append(...kids(children).map(c => c instanceof Node ? c : String(c)));
    return node;
  };
  CO.put = (node, ...children) => node.replaceChildren(...kids(children).map(c => c instanceof Node ? c : String(c)));
  CO.icon = name => CO.h('i', { 'data-lucide': name });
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
  /* The student directory is shown to Faculty and Admin only. */
  CO.canSee = view => !!role && (view !== 'students' || role === 'Faculty' || role === 'Admin');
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
  CO.openModal = (...content) => { const m = document.getElementById('modal'); CO.put(m.querySelector('.modal-card'), ...content); m.classList.add('open'); };
  CO.closeModal = () => document.getElementById('modal').classList.remove('open');
  document.addEventListener('click', e => { if (e.target.id === 'modal' || e.target.closest('[data-close]')) CO.closeModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') CO.closeModal(); });
  CO.confirm = (msg, onYes, label = 'Delete') => {
    const h = CO.h;
    CO.openModal(h('h3', null, 'Please confirm'), h('p', null, msg),
      h('div', { class: 'modal-actions' }, h('button', { class: 'btn ghost', 'data-close': true }, 'Cancel'), h('button', { class: 'btn danger', id: 'yes' }, label)));
    document.getElementById('yes').onclick = async () => { await onYes(); CO.closeModal(); };
  };
  CO.form = ({ title, fields, values = {}, submit = 'Save', note = '', onSave }) => {
    const h = CO.h;
    const inputs = fields.map(f => {
      const v = values[f.name] == null ? '' : values[f.name]; let inp;
      if (f.type === 'select') inp = h('select', { name: f.name }, f.options.map(o => h('option', { selected: o == v }, o)));
      else if (f.type === 'textarea') inp = h('textarea', { name: f.name, rows: 3 }, v);
      else inp = h('input', { name: f.name, type: f.type || 'text', accept: f.accept, value: f.type === 'file' ? '' : v });
      return h('label', { class: 'field' }, h('span', null, f.label + (f.required ? ' *' : '')), inp, h('small', { class: 'err' }));
    });
    CO.openModal(h('h3', null, title), note && h('p', { class: 'muted small' }, note),
      h('form', { novalidate: true }, inputs, h('div', { class: 'modal-actions' },
        h('button', { type: 'button', class: 'btn ghost', 'data-close': true }, 'Cancel'), h('button', { class: 'btn primary' }, submit))));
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
    const h = CO.h;
    CO.put(el, CO.head('Notice Board', 'Announcements for students and faculty.', CO.can('notices') && h('button', { class: 'btn primary', id: 'add' }, CO.icon('plus'), 'New notice')),
      h('div', { class: 'toolbar' },
        h('div', { class: 'search' }, CO.icon('search'), h('input', { id: 'ns', type: 'search', placeholder: 'Search notices', value: q.s })),
        h('select', { id: 'nc', 'aria-label': 'Category' }, ['All', ...CATS].map(c => h('option', { selected: c === q.c }, c)))),
      h('div', { id: 'nl' }));
    const list = () => {
      const t = q.s.toLowerCase();
      const items = CO.load('notices', []).filter(n => (q.c === 'All' || n.category === q.c) && (n.title + n.body).toLowerCase().includes(t)).sort((a, b) => b.date.localeCompare(a.date));
      CO.put(document.getElementById('nl'), items.length ? items.map(n => h('article', { class: 'notice p-' + CO.level(n.priority) },
        h('div', { class: 'row' }, h('span', { class: 'badge ' + CO.level(n.priority) }, `${n.priority} priority`), h('span', { class: 'badge soft' }, n.category), h('span', { class: 'muted small' }, CO.fmtDate(n.date))),
        h('h3', null, n.title), h('p', null, n.body),
        CO.can('notices') && h('div', { class: 'row actions' },
          h('button', { class: 'btn ghost sm', 'data-edit': n.id }, CO.icon('pencil'), 'Edit'),
          h('button', { class: 'btn ghost sm danger-text', 'data-del': n.id }, CO.icon('trash-2'), 'Delete'))))
        : CO.empty('inbox', 'No notices found', q.s || q.c !== 'All' ? 'Try a different search or category.' : 'New notices will appear here.'));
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
    const h = CO.h;
    const slot = t => h('div', { class: 'slot' }, h('div', { class: 'time' }, `${CO.fmtTime(t.start)} to ${CO.fmtTime(t.end)}`), h('strong', null, t.subject),
      h('span', { class: 'muted small' }, t.faculty), h('span', { class: 'muted small' }, CO.icon('door-open'), t.room),
      CO.can('timetable') && h('div', { class: 'row actions' },
        h('button', { class: 'icon-btn sm', 'aria-label': 'Edit', 'data-edit': t.id }, CO.icon('pencil')),
        h('button', { class: 'icon-btn sm danger-text', 'aria-label': 'Delete', 'data-del': t.id }, CO.icon('trash-2'))));
    CO.put(el, CO.head('Timetable', 'Weekly class schedule.', CO.can('timetable') && h('button', { class: 'btn primary', id: 'add' }, CO.icon('plus'), 'Add class')),
      all.length ? h('div', { class: 'week' }, DAYS.map(d => {
        const items = all.filter(t => t.day === d).sort((a, b) => a.start.localeCompare(b.start));
        return h('section', { class: 'day ' + (d === CO.todayName() ? 'today' : '') }, h('h3', null, d, d === CO.todayName() && h('span', { class: 'badge' }, 'Today')),
          items.length ? items.map(slot) : h('p', { class: 'muted small' }, 'No classes'));
      })) : CO.empty('calendar-x', 'The timetable is empty', CO.can('timetable') ? 'Use Add class to build the schedule.' : 'Classes will appear here once added.'));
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
    const h = CO.h;
    const sel = (id, label, arr, cur) => h('select', { id, 'aria-label': label }, ['All ' + label.toLowerCase() + 's', ...arr].map((o, i) => h('option', { value: i ? o : 'All', selected: (i ? o : 'All') === cur }, o)));
    CO.put(el, CO.head('Study Resources', 'Notes, question banks and reference material.', CO.can('resources') && h('button', { class: 'btn primary', id: 'add' }, CO.icon('upload'), 'Upload file')),
      h('div', { class: 'notice-inline' }, CO.icon('hard-drive'), h('span', null, 'Uploaded files live only in this browser. They are not shared with other users or devices.')),
      h('div', { class: 'toolbar' },
        h('div', { class: 'search' }, CO.icon('search'), h('input', { id: 'rs', type: 'search', placeholder: 'Search resources', value: q.s })),
        sel('rsub', 'Subject', CO.SUBJECTS, q.sub), sel('rsem', 'Semester', CO.SEMS, q.sem)),
      h('div', { id: 'rl' }));
    const row = r => h('tr', null,
      h('td', null, h('strong', null, r.title), h('div', { class: 'muted small' }, r.fileName)), h('td', null, r.subject), h('td', null, r.semester), h('td', null, CO.fmtDate(r.date)), h('td', null, size(r.size)),
      h('td', { class: 'actions' }, h('button', { class: 'btn ghost sm', 'data-dl': r.id, disabled: !r.hasFile }, CO.icon('download'), 'Download'),
        CO.can('resources') && h('button', { class: 'icon-btn sm danger-text', 'aria-label': 'Delete', 'data-del': r.id }, CO.icon('trash-2'))));
    const list = () => {
      const t = q.s.toLowerCase();
      const items = CO.load('resources', []).filter(r => (q.sub === 'All' || r.subject === q.sub) && (q.sem === 'All' || r.semester === q.sem) && (r.title + r.fileName).toLowerCase().includes(t)).sort((a, b) => b.date.localeCompare(a.date));
      CO.put(document.getElementById('rl'), items.length ? h('div', { class: 'table-wrap' }, h('table', null,
        h('thead', null, h('tr', null, ['Title', 'Subject', 'Semester', 'Uploaded', 'Size', ''].map(c => h('th', null, c)))),
        h('tbody', null, items.map(row))))
        : CO.empty('folder-open', 'No resources found', q.s || q.sub !== 'All' || q.sem !== 'All' ? 'Try changing the search or filters.' : 'Uploaded files will appear here.'));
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
  const card = e => {
    const h = CO.h, d = new Date(e.date + 'T00:00');
    return h('article', { class: 'event' }, h('div', { class: 'date-chip' }, h('b', null, d.getDate()), h('span', null, d.toLocaleString('en-IN', { month: 'short' }))),
      h('div', null, h('h3', null, e.title),
        h('div', { class: 'muted small' }, CO.icon('clock'), `${CO.fmtTime(e.time)} \u00a0 `, CO.icon('map-pin'), e.venue), h('p', null, e.description),
        CO.can('events') && h('div', { class: 'row actions' },
          h('button', { class: 'btn ghost sm', 'data-edit': e.id }, CO.icon('pencil'), 'Edit'),
          h('button', { class: 'btn ghost sm danger-text', 'data-del': e.id }, CO.icon('trash-2'), 'Delete'))));
  };
  CO.views.events = el => {
    const all = CO.load('events', []), t = CO.today();
    const up = all.filter(e => e.date >= t).sort((a, b) => a.date.localeCompare(b.date)), past = all.filter(e => e.date < t).sort((a, b) => b.date.localeCompare(a.date));
    const h = CO.h;
    CO.put(el, CO.head('Campus Events', 'What is happening on campus.', CO.can('events') && h('button', { class: 'btn primary', id: 'add' }, CO.icon('plus'), 'Add event')),
      h('h2', { class: 'sec' }, 'Upcoming events'), up.length ? up.map(card) : CO.empty('calendar-off', 'No upcoming events', CO.can('events') ? 'Use Add event to schedule one.' : 'Check back soon.'),
      past.length > 0 && [h('h2', { class: 'sec' }, 'Past events'), h('div', { class: 'past' }, past.map(card))]);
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
  CO.head = (t, s, a) => CO.h('div', { class: 'page-head' }, CO.h('div', null, CO.h('h1', null, t), CO.h('p', { class: 'muted' }, s)), CO.h('div', { class: 'actions' }, a));
  CO.empty = (i, t, s) => CO.h('div', { class: 'empty' }, CO.icon(i), CO.h('h3', null, t), CO.h('p', { class: 'muted' }, s));
  /* only known priority values are used as CSS class names */
  CO.level = p => ['High', 'Medium', 'Low'].includes(p) ? p : '';
  CO.icons = () => window.lucide && lucide.createIcons();
  CO.refresh = () => render(true);
  const menu = () => NAV.filter(n => CO.canSee(n[0]));
  /* An address the role may not open falls back to the overview. */
  const route = () => {
    const v = location.hash.slice(1);
    if (menu().some(n => n[0] === v)) return v;
    if (NAV.some(n => n[0] === v)) history.replaceState(null, '', '#overview');
    return 'overview';
  };
  let token = 0;
  function render(instant) {
    if (!CO.role) return;
    const v = route(), el = $('view'), my = ++token;
    CO.put($('nav'), menu().map(n => CO.h('a', { href: '#' + n[0], class: n[0] === v ? 'active' : '', 'aria-current': n[0] === v && 'page' }, CO.icon(n[2]), n[1])));
    document.title = NAV.find(n => n[0] === v)[1] + ' | CampusOne';
    const run = () => { if (my !== token) return; el.onclick = null; CO.views[v](el); CO.icons(); };
    if (instant) run(); else { CO.put(el, ['skeleton', 'skeleton', 'skeleton short'].map(c => CO.h('div', { class: c }))); setTimeout(run, 160); }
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
    const h = CO.h;
    CO.put($('np'), h('h4', null, 'Latest notices'),
      n.length ? n.map(x => h('button', { 'data-go': 'notices' }, h('span', { class: 'badge ' + CO.level(x.priority) }, x.priority), x.title)) : h('p', { class: 'muted small pad' }, 'No notices yet.'),
      h('button', { class: 'all', 'data-go': 'notices' }, 'View all notices'));
    $('np').hidden = false;
  };
  $('gs').oninput = e => {
    const t = e.target.value.trim().toLowerCase(); if (t.length < 2) { $('sp').hidden = true; return; }
    const hit = [];
    CO.load('notices', []).forEach(x => x.title.toLowerCase().includes(t) && hit.push(['notices', 'megaphone', x.title, 'Notice']));
    CO.load('events', []).forEach(x => x.title.toLowerCase().includes(t) && hit.push(['events', 'calendar-check', x.title, 'Event']));
    CO.load('resources', []).forEach(x => x.title.toLowerCase().includes(t) && hit.push(['resources', 'library', x.title, 'Resource']));
    if (CO.canSee('students')) CO.load('students', []).forEach(x => x.name.toLowerCase().includes(t) && hit.push(['students', 'graduation-cap', x.name, 'Student']));
    CO.load('faculty', []).forEach(x => x.name.toLowerCase().includes(t) && hit.push(['faculty', 'users', x.name, 'Faculty']));
    const h = CO.h;
    CO.put($('sp'), hit.length ? hit.slice(0, 8).map(r => h('button', { 'data-go': r[0] }, CO.icon(r[1]), r[2], h('small', null, r[3]))) : h('p', { class: 'muted small pad' }, 'No matches found.'));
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
    const h = CO.h;
    const li = (arr, f, empty) => arr.length ? arr.map(f) : h('p', { class: 'muted small' }, empty);
    const stats = [CO.canSee('students') && ['Students', CO.load('students', []).length], ['Faculty', CO.load('faculty', []).length], ['Notices', CO.load('notices', []).length], ['Upcoming events', upAll.length]].filter(Boolean);
    const card = (title, link, text, body) => h('section', { class: 'card' }, h('header', null, h('h3', null, title), h('a', { href: link }, text)), body);
    const item = (lead, title, detail) => h('div', { class: 'li' }, lead, h('div', null, h('b', null, title), h('div', { class: 'muted small' }, detail)));
    CO.put(el,
      h('section', { class: 'hero' }, h('div', null, h('h1', null, 'Welcome to CampusOne'), h('p', null, 'Lamrin Tech Skills University, Punjab. Notices, timetable, study material and events in one place.')), h('span', { class: 'hero-role' }, `Signed in as ${CO.role}`)),
      h('div', { class: stats.length === 3 ? 'stats three' : 'stats' }, stats.map(x => h('div', { class: 'stat' }, h('span', { class: 'muted small' }, x[0]), h('b', null, x[1])))),
      h('h2', { class: 'sec' }, 'Quick access'),
      h('div', { class: 'quick' }, quick.map(q => h('button', CO.add[q[0]] ? { 'data-add': q[0] } : { 'data-go': q[0] }, CO.icon(q[1]), q[2]))),
      h('div', { class: 'cols' },
        card('Latest announcements', '#notices', 'View all', li(notices, n => item(h('span', { class: 'badge ' + CO.level(n.priority) }, n.priority), n.title, `${n.category} on ${CO.fmtDate(n.date)}`), 'No notices yet.')),
        card(["Today's timetable ", h('span', { class: 'muted small' }, CO.todayName())], '#timetable', 'Full week', li(slots, t => item(h('span', { class: 'time' }, CO.fmtTime(t.start)), t.subject, `${t.faculty}, ${t.room}`), 'No classes scheduled today.')),
        card('Upcoming events', '#events', 'View all', li(events, e => item(h('span', { class: 'time' }, CO.fmtDate(e.date).replace(/ \d{4}$/, '')), e.title, `${e.venue}, ${CO.fmtTime(e.time)}`), 'No upcoming events.')),
        card('Recent resources', '#resources', 'View all', li(res, r => item(CO.icon('file-text'), r.title, `${r.subject}, ${r.semester}`), 'No resources uploaded yet.'))));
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
      if (!CO.canSee(kind)) { CO.put(el); return; }
      const h = CO.h, st = kind === 'students', data = CO.load(kind, []), q = dq[kind], depts = ['All', ...new Set(data.map(x => x.dept))];
      CO.put(el, CO.head(st ? 'Student Information' : 'Faculty Information', st ? 'Student directory.' : 'Faculty directory.', CO.can(kind) && h('button', { class: 'btn primary', id: 'add' }, CO.icon('user-plus'), `Add ${st ? 'student' : 'faculty member'}`)),
        h('div', { class: 'toolbar' },
          h('div', { class: 'search' }, CO.icon('search'), h('input', { id: 'ds', type: 'search', placeholder: 'Search by name', value: q.s })),
          h('select', { id: 'dd', 'aria-label': 'Department' }, depts.map(d => h('option', { value: String(d), selected: d === q.d }, d === 'All' ? 'All departments' : d)))),
        h('div', { id: 'dl' }));
      const person = x => h('div', { class: 'person' }, h('span', { class: 'avatar' }, x.name.replace(/^(Dr\.|Prof\.) /, '').split(' ').map(w => w[0]).join('').slice(0, 2)),
        h('div', null, h('b', null, x.name), h('div', { class: 'muted small' }, `${x.dept}, ${st ? x.sem : x.role}`), h('div', { class: 'muted small' }, st ? `Roll no. ${x.rollNo}` : `Subject: ${x.area}`)),
        CO.can(kind) && h('span', { class: 'row actions' },
          h('button', { class: 'icon-btn sm', 'aria-label': 'Edit', 'data-edit': x.id }, CO.icon('pencil')),
          h('button', { class: 'icon-btn sm danger-text', 'aria-label': 'Delete', 'data-del': x.id }, CO.icon('trash-2'))));
      const list = () => {
        const r = data.filter(x => (q.d === 'All' || x.dept === q.d) && x.name.toLowerCase().includes(q.s.toLowerCase())).sort((a, b) => a.name.localeCompare(b.name));
        CO.put($('dl'), r.length ? h('div', { class: 'dir' }, r.map(person))
          : CO.empty(st ? 'graduation-cap' : 'users', data.length ? 'No matches found' : `No ${st ? 'students' : 'faculty'} added yet`, data.length ? 'Try a different name or department.' : CO.can(kind) ? 'Use the add button to start the directory.' : 'Records will appear here once added.'));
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
    const h = CO.h;
    CO.put(el, CO.head('Settings', 'Preferences for this browser.'),
      h('section', { class: 'card narrow' }, h('h3', null, 'Data'),
        h('p', { class: 'muted small' }, admin ? 'Everything you add is saved in this browser only. Clearing removes all notices, classes, events, resources and directory records.' : 'Records are saved in this browser only. Only an Admin can clear them.'),
        admin && h('button', { class: 'btn danger', id: 'reset' }, CO.icon('trash-2'), 'Clear all data')));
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
