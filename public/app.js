(function () {
  'use strict';


  const THEME_META = {
    cyber: {
      name: 'Cyber Violet & Cyan',
      radarFill: 'rgba(168, 85, 247, 0.26)',
      radarBorder: '#22d3ee',
      radarPoint: '#c084fc',
      lineStroke: 'rgba(192, 132, 252, 0.42)',
      lineDone: 'rgba(16, 185, 129, 0.65)'
    },
    emerald: {
      name: 'Emerald Matrix',
      radarFill: 'rgba(16, 185, 129, 0.25)',
      radarBorder: '#34d399',
      radarPoint: '#a3e635',
      lineStroke: 'rgba(45, 212, 191, 0.42)',
      lineDone: 'rgba(163, 230, 53, 0.7)'
    },
    crimson: {
      name: 'Crimson Noir',
      radarFill: 'rgba(244, 63, 94, 0.24)',
      radarBorder: '#fb7185',
      radarPoint: '#fb923c',
      lineStroke: 'rgba(251, 113, 133, 0.42)',
      lineDone: 'rgba(232, 121, 249, 0.65)'
    },
    'rose-gold': {
      name: 'Midnight Rose & Gold',
      radarFill: 'rgba(236, 72, 153, 0.24)',
      radarBorder: '#f472b6',
      radarPoint: '#fbbf24',
      lineStroke: 'rgba(244, 114, 182, 0.42)',
      lineDone: 'rgba(56, 189, 248, 0.7)'
    }
  };

  // A new account starts empty: no sample data pretending to be yours.
  function getDefaultState() {
    return {
      userName: (user && user.name) || 'My', theme: 'cyber', activeView: 'today', selectedDateOffset: 0,
      days: {}, theList: [], brainDump: [], waterGoal: 8, habits: [],
      reading: { book: 'No book yet', dailyGoal: 20 },
      streaks: [], journal: [], weekBlocks: [], focusPillars: [], activeFocusPillarId: null,
      lifeWheel: ['Mind', 'Body', 'Money', 'Work', 'Relationships', 'Fun', 'Growth', 'Environment'].map((key) => ({ key, score: 5 })),
      yearPixels: {}
    };
  }

  // Imported files are untrusted: ids end up inside HTML attributes, counts inside HTML text.
  const scrub = (v, k) => Array.isArray(v) ? v.map((x) => scrub(x))
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([key, x]) => [key, scrub(x, key)]))
    : k === 'id' ? String(v).replace(/[^\w-]/g, '')
    : k === 'days' || k === 'score' ? Number(v) || 0
    : v;
  // Old backups from the single-file version have no "days" yet, so don't let the empty default hide that.
  const hydrate = (saved) => {
    const merged = Object.assign(getDefaultState(), scrub(saved || {}));
    if (saved && !saved.days) delete merged.days;
    return migrate(merged);
  };

  function dayKey(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function addDays(d, n) {
    const x = new Date(d);
    x.setDate(x.getDate() + n);
    return x;
  }
  function today() {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    return d;
  }
  function mondayOf(d) {
    return addDays(d, -((d.getDay() + 6) % 7));
  }
  function emptyDay() {
    return { plan: [], water: 0, pages: 0, sleep: null, habitsDone: {}, mood: null, energy: null };
  }

  // Moves the old single-day fields into dated records (runs once).
  function migrate(s) {
    s.selectedDateOffset = 0;
    if (s.days) return s;
    const now = today();
    const day = Object.assign(emptyDay(), {
      plan: s.todayPlan || [],
      water: s.water || 0,
      pages: (s.reading && s.reading.pagesToday) || 0,
      mood: (s.checkIn && s.checkIn.mood) || null,
      energy: (s.checkIn && s.checkIn.energy) || null
    });
    (s.habits || []).forEach((h) => {
      if (h.done) day.habitsDone[h.id] = true;
      delete h.done;
    });
    s.days = { [dayKey(now)]: day };
    const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    for (let i = 0; i < 7; i++) {
      const d = addDays(now, -i);
      const old = (s.sleepWeek || []).find((x) => x.day === names[d.getDay()]);
      if (old) (s.days[dayKey(d)] ||= emptyDay()).sleep = old.hours;
    }
    const week = dayKey(mondayOf(now));
    (s.weekBlocks || []).forEach((b) => { b.week ||= week; });
    delete s.todayPlan;
    delete s.water;
    delete s.sleepWeek;
    delete s.selectedSleepIdx;
    delete s.checkIn;
    return s;
  }

  function dayData(date = getBaseDate()) {
    return (state.days[dayKey(date)] ||= emptyDay());
  }

  function saveState() {
    const json = JSON.stringify(state);
    if (json === lastJson) return;
    lastJson = json;
    dirty = true;
    setStatus('Saving…');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 600);
  }

  async function flush() {
    clearTimeout(saveTimer);
    if (saving || !dirty || !user) return;
    saving = true;
    dirty = false;
    try {
      const res = await api('/api/planner', 'PUT', { data: JSON.parse(lastJson), version, userId: user.id });
      if (res.status === 409) {
        await loadPlanner();
        showToast('Changed on another device. Loaded the newer copy; redo your last edit.', 'warn');
      } else if (res.status === 401) {
        dirty = true;
        setStatus('Signed out');
        showAuth('Your session ended. Log in again to save your changes.');
      } else if (!res.ok) {
        throw new Error((await res.json().catch(() => ({}))).error || 'Save failed');
      } else {
        version = (await res.json()).version;
        setStatus(dirty ? 'Saving…' : 'Saved');
      }
    } catch (e) {
      dirty = true;
      setStatus('Not saved, retrying');
      saveTimer = setTimeout(flush, 5000);
    } finally {
      saving = false;
      if (dirty && $('saveStatus').textContent === 'Saving…') flush();
    }
  }

  let state = null;
  let user = null;
  let version = 0;
  let lastJson = '';
  let dirty = false;
  let saving = false;
  let saveTimer = null;
  let radarChartInstance = null;

  const $ = (id) => document.getElementById(id);
  const setStatus = (text) => { $('saveStatus').textContent = text; };
  const api = (url, method = 'GET', body) => fetch(url, {
    method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body)
  });

  // ==================== THEME MANAGEMENT ====================
  function applyTheme(themeKey) {
    const validKey = THEME_META[themeKey] ? themeKey : 'cyber';
    state.theme = validKey;
    document.documentElement.setAttribute('data-theme', validKey === 'cyber' ? '' : validKey);
    saveState();

    document.querySelectorAll('.theme-dot').forEach((dot) => {
      const isSelected = dot.dataset.themePick === validKey;
      dot.style.outline = isSelected ? '2px solid #ffffff' : 'none';
      dot.style.outlineOffset = '2px';
    });

    // Re-render theme-sensitive dynamic components
    renderWater();
    renderSleep();
    renderDateHeader();
    renderTodayPlan();
    renderTheList();
    renderHabits();
    renderCheckIn();
    if (state.activeView === 'focus') renderFocusMap();
    if (state.activeView === 'wheel') updateLifeWheelMetricsAndChart();
  }

  document.querySelectorAll('.theme-dot').forEach((dot) => {
    dot.addEventListener('click', () => {
      const k = dot.dataset.themePick;
      applyTheme(k);
      showToast(`Theme: ${THEME_META[k].name}`, 'info');
    });
  });

  // Utility: Toast
  function showToast(msg, tone = 'info', onUndo = null) {
    const container = document.getElementById('toastContainer');
    const el = document.createElement('div');
    const colors = {
      info: 'border-white/20 bg-black/90 text-slate-100',
      success: 'border-emerald-500/40 bg-emerald-950/95 text-emerald-100',
      warn: 'border-rose-500/40 bg-rose-950/95 text-rose-100'
    };
    el.className = `pointer-events-auto px-4 py-2.5 rounded-xl border text-xs font-medium shadow-xl backdrop-blur-md transition-all duration-300 ${colors[tone] || colors.info}`;
    el.textContent = msg;
    if (onUndo) {
      const undo = document.createElement('button');
      undo.className = 'ml-3 font-bold underline text-accent-2';
      undo.textContent = 'Undo';
      undo.addEventListener('click', () => { onUndo(); el.remove(); });
      el.appendChild(undo);
    }
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(8px)';
      setTimeout(() => el.remove(), 280);
    }, onUndo ? 6000 : 2400);
  }

  function removeWithUndo(arr, id, render) {
    const i = arr.findIndex((x) => x.id === id);
    if (i === -1) return;
    const [item] = arr.splice(i, 1);
    saveState();
    render();
    showToast('Deleted', 'info', () => {
      arr.splice(i, 0, item);
      saveState();
      render();
    });
  }

  // Utility: Modal
  function openModal(title, htmlContent, onMount) {
    document.getElementById('modalTitle').textContent = title;
    const body = document.getElementById('modalBody');
    body.innerHTML = htmlContent;
    const backdrop = document.getElementById('modalBackdrop');
    backdrop.classList.remove('hidden');
    backdrop.classList.add('flex');
    if (window.lucide) lucide.createIcons();
    if (onMount) onMount(body);
  }

  function closeModal() {
    const backdrop = document.getElementById('modalBackdrop');
    backdrop.classList.add('hidden');
    backdrop.classList.remove('flex');
  }

  document.getElementById('modalCloseBtn').addEventListener('click', closeModal);
  document.getElementById('modalBackdrop').addEventListener('click', (e) => {
    if (e.target.id === 'modalBackdrop') closeModal();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeModal();
  });
  document.querySelectorAll('.collapse-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const open = btn.closest('.collapsible').classList.toggle('open');
      btn.setAttribute('aria-expanded', open);
    });
  });

  // ==================== NAVIGATION ====================
  function switchView(viewName) {
    state.activeView = viewName;
    saveState();

    document.querySelectorAll('.view-section').forEach((sec) => {
      sec.classList.add('hidden');
    });
    const target = document.getElementById(`view-${viewName}`);
    if (target) target.classList.remove('hidden');

    document.querySelectorAll('.nav-tab').forEach((btn) => {
      const active = btn.dataset.view === viewName;
      if (active) {
        btn.className = 'nav-tab nav-tab-active px-3 sm:px-4 py-1.5 rounded-full text-xs font-semibold transition-all flex items-center gap-1.5 whitespace-nowrap';
      } else {
        btn.className = 'nav-tab px-3 sm:px-4 py-1.5 rounded-full text-xs font-medium transition-all flex items-center gap-1.5 whitespace-nowrap text-slate-400 hover:text-slate-100 hover:bg-white/[0.05]';
      }
    });

    if (viewName === 'week') renderWeekView();
    if (viewName === 'focus') renderFocusMap();
    if (viewName === 'wheel') renderLifeWheelView();
    if (window.lucide) lucide.createIcons();
  }

  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  // ==================== VIEW 1: TODAY RENDERING ====================
  function getBaseDate() {
    return addDays(today(), state.selectedDateOffset || 0);
  }

  function renderDateHeader() {
    const d = getBaseDate();
    const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    const days = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
    document.getElementById('todayDateDisplay').textContent = `${months[d.getMonth()]} ${d.getDate()}`;
    document.getElementById('todayWeekdayDisplay').textContent = days[d.getDay()];

    const h = new Date().getHours();
    const hello = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
    document.getElementById('greetingText').textContent = `${hello}, ${user.name}.`;

    const strip = document.getElementById('miniDateStrip');
    strip.innerHTML = '';
    for (let i = -3; i <= 3; i++) {
      const cellDate = new Date(d);
      cellDate.setDate(d.getDate() + i);
      const isSelected = i === 0;
      const btn = document.createElement('button');
      btn.className = `flex flex-col items-center py-1.5 rounded-xl transition-all ${
        isSelected
          ? 'btn-accent-1'
          : 'bg-white/[0.03] hover:bg-white/[0.08] text-slate-400'
      }`;
      btn.innerHTML = `
        <span class="text-[11px] font-mono uppercase ${isSelected ? 'text-white/85' : 'text-slate-400'}">${days[cellDate.getDay()].slice(0, 2)}</span>
        <span class="text-xs font-mono font-bold mt-0.5">${cellDate.getDate()}</span>
      `;
      btn.addEventListener('click', () => {
        state.selectedDateOffset += i;
        saveState();
        renderDay();
      });
      strip.appendChild(btn);
    }
  }

  document.getElementById('prevDayBtn').addEventListener('click', () => {
    state.selectedDateOffset -= 1;
    saveState();
    renderDay();
  });
  document.getElementById('nextDayBtn').addEventListener('click', () => {
    state.selectedDateOffset += 1;
    saveState();
    renderDay();
  });
  document.getElementById('resetTodayBtn').addEventListener('click', () => {
    state.selectedDateOffset = 0;
    saveState();
    renderDay();
  });

  function renderDay() {
    renderDateHeader();
    renderTodayPlan();
    renderWater();
    renderSleep();
    renderHabits();
    renderReading();
    renderCheckIn();
    if (state.activeView === 'week') renderWeekView();
  }

  // Today's Plan
  const dotColors = {
    violet: 'bg-purple-400',
    cyan: 'bg-cyan-400',
    emerald: 'bg-emerald-400',
    fuchsia: 'bg-fuchsia-400',
    rose: 'bg-rose-400'
  };

  function renderTodayPlan() {
    const list = document.getElementById('todayPlanList');
    const plan = dayData().plan;
    const doneCount = plan.filter((i) => i.done).length;
    document.getElementById('planCountBadge').textContent = `${doneCount}/${plan.length}`;
    list.innerHTML = '';

    if (plan.length === 0) {
      list.innerHTML = '<p class="text-xs text-slate-400 py-3 text-center">No time blocks yet. Add one below.</p>';
      return;
    }

    plan.forEach((item) => {
      const row = document.createElement('div');
      row.className = 'group flex items-center gap-3 px-3 py-2 rounded-xl bg-white/[0.025] hover:bg-white/[0.055] border border-white/[0.04] transition-colors';
      row.innerHTML = `
        <button data-toggle-plan="${item.id}" class="w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
          item.done ? 'border-transparent text-white' : 'border-slate-600 hover:border-white/50'
        }" style="${item.done ? 'background: var(--accent-1);' : ''}">
          ${item.done ? '<i data-lucide="check" class="w-3 h-3"></i>' : ''}
        </button>
        <span class="w-1.5 h-1.5 rounded-full shrink-0 ${dotColors[item.color] || 'bg-purple-400'}"></span>
        <span class="text-[11px] font-mono text-slate-400 w-14 shrink-0">${escapeHtml(item.time)}</span>
        <span class="text-xs sm:text-sm flex-1 truncate ${item.done ? 'line-through text-slate-400' : 'text-slate-100'}">${escapeHtml(item.title)}</span>
        <button data-del-plan="${item.id}" class="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-rose-400 transition-opacity" title="Remove">
          <i data-lucide="x" class="w-3.5 h-3.5"></i>
        </button>
      `;
      list.appendChild(row);
    });

    list.querySelectorAll('[data-toggle-plan]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = plan.find((x) => x.id === btn.dataset.togglePlan);
        if (item) {
          item.done = !item.done;
          saveState();
          renderTodayPlan();
        }
      });
    });

    list.querySelectorAll('[data-del-plan]').forEach((btn) => {
      btn.addEventListener('click', () => {
        removeWithUndo(plan, btn.dataset.delPlan, renderTodayPlan);
      });
    });

    if (window.lucide) lucide.createIcons();
  }

  document.getElementById('addPlanForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('planInput');
    const raw = input.value.trim();
    if (!raw) return;

    const timeMatch = raw.match(/\b(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\b/i);
    let time = 'Anytime';
    let title = raw;
    if (timeMatch && (raw.toLowerCase().includes('am') || raw.toLowerCase().includes('pm') || timeMatch[1].includes(':'))) {
      time = timeMatch[1].replace(/\s+/g, '').toLowerCase();
      title = raw.replace(timeMatch[0], '').trim() || raw;
    }
    const colors = ['violet', 'cyan', 'emerald', 'fuchsia', 'rose'];
    dayData().plan.push({
      id: 'p' + Date.now(),
      time,
      title,
      done: false,
      color: colors[dayData().plan.length % colors.length]
    });
    input.value = '';
    saveState();
    renderTodayPlan();
  });

  // The List (Unscheduled To-Dos)
  function renderTheList() {
    const container = document.getElementById('theListContainer');
    const left = state.theList.filter((t) => !t.done).length;
    document.getElementById('todoCountBadge').textContent = `${left} left`;
    container.innerHTML = '';

    if (state.theList.length === 0) {
      container.innerHTML = '<p class="text-xs text-slate-400 py-3 text-center">List is clear.</p>';
      return;
    }

    state.theList.forEach((item) => {
      const row = document.createElement('div');
      row.className = 'group flex items-center gap-2.5 px-3 py-2 rounded-xl bg-white/[0.02] hover:bg-white/[0.05] transition-colors';
      row.innerHTML = `
        <button data-toggle-todo="${item.id}" class="w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
          item.done ? 'border-transparent text-slate-950' : 'border-slate-600 hover:border-white/50'
        }" style="${item.done ? 'background: var(--accent-2-soft);' : ''}">
          ${item.done ? '<i data-lucide="check" class="w-2.5 h-2.5"></i>' : ''}
        </button>
        <span class="text-xs sm:text-sm flex-1 truncate ${item.done ? 'line-through text-slate-400' : 'text-slate-200'}">${escapeHtml(item.title)}</span>
        <button data-del-todo="${item.id}" class="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-rose-400 transition-opacity" title="Delete">
          <i data-lucide="x" class="w-3.5 h-3.5"></i>
        </button>
      `;
      container.appendChild(row);
    });

    container.querySelectorAll('[data-toggle-todo]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = state.theList.find((x) => x.id === btn.dataset.toggleTodo);
        if (item) {
          item.done = !item.done;
          saveState();
          renderTheList();
        }
      });
    });

    container.querySelectorAll('[data-del-todo]').forEach((btn) => {
      btn.addEventListener('click', () => {
        removeWithUndo(state.theList, btn.dataset.delTodo, renderTheList);
      });
    });

    if (window.lucide) lucide.createIcons();
  }

  document.getElementById('addTodoForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('todoInput');
    const val = input.value.trim();
    if (!val) return;
    state.theList.push({ id: 't' + Date.now(), title: val, done: false });
    input.value = '';
    saveState();
    renderTheList();
  });

  // Clear Your Head (Brain Dump)
  function renderBrainDump() {
    const list = document.getElementById('brainDumpList');
    document.getElementById('dumpCountBadge').textContent = `${state.brainDump.length} thought${state.brainDump.length === 1 ? '' : 's'}`;
    list.innerHTML = '';

    if (state.brainDump.length === 0) {
      list.innerHTML = '<span class="text-xs text-slate-400 italic">Mind is clear.</span>';
      return;
    }

    state.brainDump.forEach((item) => {
      const pill = document.createElement('div');
      pill.className = 'inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-xs text-slate-200';
      pill.innerHTML = `
        <span>${escapeHtml(item.text)}</span>
        <button data-promote-dump="${item.id}" class="btn-accent-2-soft text-[11px] font-mono px-1.5 py-0.5 rounded" title="Move to The List">→ List</button>
        <button data-del-dump="${item.id}" class="text-slate-400 hover:text-rose-400 transition-colors" title="Dismiss">
          <i data-lucide="x" class="w-3 h-3"></i>
        </button>
      `;
      list.appendChild(pill);
    });

    list.querySelectorAll('[data-promote-dump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = state.brainDump.find((x) => x.id === btn.dataset.promoteDump);
        if (!item) return;
        state.theList.unshift({ id: 't' + Date.now(), title: item.text, done: false });
        state.brainDump = state.brainDump.filter((x) => x.id !== item.id);
        saveState();
        renderBrainDump();
        renderTheList();
        showToast('Moved to The List', 'success');
      });
    });

    list.querySelectorAll('[data-del-dump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        removeWithUndo(state.brainDump, btn.dataset.delDump, renderBrainDump);
      });
    });

    if (window.lucide) lucide.createIcons();
  }

  document.getElementById('brainDumpForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('brainDumpInput');
    const val = input.value.trim();
    if (!val) return;
    state.brainDump.unshift({ id: 'd' + Date.now(), text: val });
    input.value = '';
    saveState();
    renderBrainDump();
  });

  // Water Widget
  function renderWater() {
    const water = dayData().water;
    const pct = Math.min(100, Math.round((water / state.waterGoal) * 100));
    document.getElementById('waterFillBar').style.height = `${pct}%`;
    document.getElementById('waterCountText').textContent = water;
    document.getElementById('waterStatusBadge').textContent =
      water >= state.waterGoal ? 'Goal hit!' : `${state.waterGoal - water} left`;

    const dots = document.getElementById('waterDots');
    dots.innerHTML = '';
    for (let i = 1; i <= state.waterGoal; i++) {
      const dot = document.createElement('button');
      const filled = i <= water;
      dot.className = 'h-2 flex-1 rounded-full transition-all';
      dot.style.background = filled ? 'var(--accent-2-soft)' : 'rgba(255,255,255,0.08)';
      dot.style.boxShadow = filled ? '0 0 8px rgba(var(--accent-2-rgb), 0.55)' : 'none';
      dot.title = `Set to ${i} glasses`;
      dot.addEventListener('click', () => {
        dayData().water = i;
        saveState();
        renderWater();
      });
      dots.appendChild(dot);
    }
  }

  document.getElementById('waterPlusBtn').addEventListener('click', () => {
    if (dayData().water < 12) {
      dayData().water += 1;
      saveState();
      renderWater();
      if (dayData().water === state.waterGoal) showToast('Hydration goal reached!', 'success');
    }
  });

  document.getElementById('waterMinusBtn').addEventListener('click', () => {
    if (dayData().water > 0) {
      dayData().water -= 1;
      saveState();
      renderWater();
    }
  });

  // Sleep Widget: 7 nights ending on the selected date
  function sleepWindow() {
    return [-6, -5, -4, -3, -2, -1, 0].map((n) => {
      const date = addDays(getBaseDate(), n);
      const rec = state.days[dayKey(date)];
      return { n, date, day: date.toLocaleDateString('en-US', { weekday: 'short' }), hours: rec ? rec.sleep : null };
    });
  }
  function sleepAverage(list) {
    const logged = list.filter((d) => d.hours != null);
    return logged.length ? (logged.reduce((s, d) => s + d.hours, 0) / logged.length).toFixed(1) : '0.0';
  }

  function renderSleep() {
    const nights = sleepWindow();
    const current = nights[6].hours;
    document.getElementById('sleepTodayText').textContent = current == null ? '—' : current.toFixed(1);
    document.getElementById('sleepAvgBadge').textContent = `7-night avg: ${sleepAverage(nights)}h`;

    const container = document.getElementById('sleepBarsContainer');
    container.innerHTML = '';
    nights.forEach((d) => {
      const isSel = d.n === 0;
      const heightPct = d.hours == null ? 0 : Math.min(100, Math.max(12, Math.round((d.hours / 10) * 100)));
      const col = document.createElement('button');
      col.className = 'flex flex-col items-center gap-1.5 h-full justify-end group';
      col.title = `${d.day}: ${d.hours == null ? 'not logged' : d.hours + ' hrs'} (click to select)`;
      col.innerHTML = `
        <span class="text-[11px] font-mono ${isSel ? 'text-accent-2 font-bold' : 'text-slate-400 opacity-0 group-hover:opacity-100'} transition-opacity">${d.hours ?? '—'}</span>
        <div class="w-full max-w-[28px] bg-white/[0.06] rounded-md h-14 flex items-end overflow-hidden p-0.5 border" style="border-color: ${isSel ? 'var(--accent-2-soft)' : 'transparent'};">
          <div class="w-full rounded-sm transition-all duration-300" style="height: ${heightPct}%; background: ${isSel ? 'linear-gradient(180deg, var(--accent-2-soft), var(--accent-1))' : 'rgba(var(--accent-1-rgb), 0.42)'};"></div>
        </div>
        <span class="text-[11px] font-mono ${isSel ? 'text-white font-semibold' : 'text-slate-400'}">${d.day}</span>
      `;
      col.addEventListener('click', () => {
        state.selectedDateOffset += d.n;
        saveState();
        renderDay();
      });
      container.appendChild(col);
    });
  }

  function changeSleep(delta) {
    const rec = dayData();
    const next = rec.sleep == null ? 7 : rec.sleep + delta;
    rec.sleep = Math.min(12, Math.max(0, next));
    saveState();
    renderSleep();
  }
  document.getElementById('sleepPlusBtn').addEventListener('click', () => changeSleep(0.5));
  document.getElementById('sleepMinusBtn').addEventListener('click', () => changeSleep(-0.5));

  // Habits Widget
  function renderHabits() {
    const list = document.getElementById('habitsList');
    const doneMap = dayData().habitsDone;
    const done = state.habits.filter((h) => doneMap[h.id]).length;
    const total = state.habits.length;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;

    document.getElementById('habitProgressText').textContent = `${done}/${total}`;
    document.getElementById('habitProgressBar').style.width = `${pct}%`;
    list.innerHTML = '';

    if (!total) list.innerHTML = '<p class="text-xs text-slate-400 py-3 text-center">No habits yet. Add one below.</p>';

    state.habits.forEach((h) => {
      const row = document.createElement('div');
      row.className = 'group flex items-center gap-2.5 px-2.5 py-2 rounded-xl bg-white/[0.025] hover:bg-white/[0.055] transition-colors';
      row.innerHTML = `
        <button data-toggle-habit="${h.id}" class="w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
          doneMap[h.id] ? 'border-transparent text-slate-950' : 'border-slate-600 hover:border-white/50'
        }" style="${doneMap[h.id] ? 'background: var(--accent-3);' : ''}">
          ${doneMap[h.id] ? '<i data-lucide="check" class="w-3 h-3"></i>' : ''}
        </button>
        <span class="text-xs flex-1 truncate ${doneMap[h.id] ? 'line-through text-slate-400' : 'text-slate-200'}">${escapeHtml(h.title)}</span>
        <button data-del-habit="${h.id}" class="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-rose-400 transition-opacity" title="Remove habit">
          <i data-lucide="x" class="w-3.5 h-3.5"></i>
        </button>
      `;
      list.appendChild(row);
    });

    list.querySelectorAll('[data-toggle-habit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const h = state.habits.find((x) => x.id === btn.dataset.toggleHabit);
        if (h) {
          doneMap[h.id] = !doneMap[h.id];
          saveState();
          renderHabits();
        }
      });
    });

    list.querySelectorAll('[data-del-habit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        removeWithUndo(state.habits, btn.dataset.delHabit, renderHabits);
      });
    });

    if (window.lucide) lucide.createIcons();
  }

  document.getElementById('addHabitForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('habitInput');
    const val = input.value.trim();
    if (!val) return;
    state.habits.push({ id: 'h' + Date.now(), title: val });
    input.value = '';
    saveState();
    renderHabits();
  });

  // Reading Widget
  function renderReading() {
    const r = state.reading;
    const pages = dayData().pages;
    const monday = mondayOf(getBaseDate());
    let weekPages = 0;
    for (let i = 0; i < 7; i++) weekPages += state.days[dayKey(addDays(monday, i))]?.pages || 0;
    const pct = r.dailyGoal > 0 ? Math.min(100, Math.round((pages / r.dailyGoal) * 100)) : 0;
    const left = Math.max(0, r.dailyGoal - pages);
    document.getElementById('bookTitleDisplay').textContent = r.book;
    document.getElementById('pagesReadDisplay').textContent = pages;
    document.getElementById('pagesGoalDisplay').textContent = `/ ${r.dailyGoal} pages`;
    document.getElementById('readingProgressBar').style.width = `${pct}%`;
    document.getElementById('readingSubtext').textContent =
      left === 0
        ? `Daily goal complete! • ${weekPages} this week`
        : `${left} to go • ${weekPages} this week`;
  }

  document.getElementById('readMinusBtn').addEventListener('click', () => {
    if (dayData().pages > 0) {
      dayData().pages -= 1;
      saveState();
      renderReading();
    }
  });
  document.getElementById('readPlus1Btn').addEventListener('click', () => {
    dayData().pages += 1;
    saveState();
    renderReading();
  });
  document.getElementById('readPlus5Btn').addEventListener('click', () => {
    dayData().pages += 5;
    saveState();
    renderReading();
  });

  document.getElementById('editBookBtn').addEventListener('click', () => {
    openModal('Edit Reading Goal', `
      <form id="editBookForm" class="space-y-4">
        <div>
          <label class="block text-xs text-slate-400 mb-1">Current Book Title</label>
          <input id="editBookTitle" type="text" value="${escapeHtml(state.reading.book)}" class="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-white/30" required />
        </div>
        <div>
          <label class="block text-xs text-slate-400 mb-1">Daily Page Goal</label>
          <input id="editBookGoal" type="number" min="1" max="500" value="${state.reading.dailyGoal}" class="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-white/30" required />
        </div>
        <div class="flex justify-end gap-2 pt-2">
          <button type="button" id="cancelBookEdit" class="px-4 py-2 rounded-xl bg-white/[0.06] text-xs text-slate-300 hover:bg-white/[0.12]">Cancel</button>
          <button type="submit" class="btn-accent-1 px-4 py-2 rounded-xl font-semibold text-xs">Save</button>
        </div>
      </form>
    `, (body) => {
      body.querySelector('#cancelBookEdit').addEventListener('click', closeModal);
      body.querySelector('#editBookForm').addEventListener('submit', (e) => {
        e.preventDefault();
        state.reading.book = body.querySelector('#editBookTitle').value.trim() || 'Untitled Book';
        state.reading.dailyGoal = Math.max(1, parseInt(body.querySelector('#editBookGoal').value, 10) || 20);
        saveState();
        renderReading();
        closeModal();
        showToast('Reading goal updated', 'success');
      });
    });
  });

  // Check-In Widget
  const MOOD_LIST = [
    { label: 'Rough', val: 1, cls: 'bg-rose-500/25 border-rose-400 text-rose-200' },
    { label: 'Okay', val: 2, cls: 'bg-fuchsia-500/25 border-fuchsia-400 text-fuchsia-200' },
    { label: 'Good', val: 3, cls: 'bg-cyan-500/25 border-cyan-400 text-cyan-200' },
    { label: 'Great', val: 4, cls: 'bg-emerald-500/25 border-emerald-400 text-emerald-200' }
  ];
  const ENERGY_LIST = ['Low', 'Medium', 'High'];

  function renderCheckIn() {
    const moodWrap = document.getElementById('moodOptions');
    const energyWrap = document.getElementById('energyOptions');
    document.getElementById('checkInNote').textContent =
      getBaseDate().getFullYear() === 2027 ? 'Syncs with Year in Pixels' : 'Year in Pixels syncs for 2027 dates';
    moodWrap.innerHTML = '';
    energyWrap.innerHTML = '';

    MOOD_LIST.forEach((m) => {
      const active = dayData().mood === m.label;
      const btn = document.createElement('button');
      btn.className = `py-1.5 px-2 rounded-lg text-[11px] font-medium border transition-all ${
        active ? m.cls : 'bg-white/[0.03] border-white/[0.07] text-slate-400 hover:bg-white/[0.08]'
      }`;
      btn.textContent = m.label;
      btn.addEventListener('click', () => {
        dayData().mood = m.label;
        const d = getBaseDate();
        if (d.getFullYear() === 2027) state.yearPixels[`${d.getMonth()}-${d.getDate()}`] = m.val;
        saveState();
        renderCheckIn();
        showToast(`Mood logged: ${m.label}`, 'info');
      });
      moodWrap.appendChild(btn);
    });

    ENERGY_LIST.forEach((eLevel) => {
      const active = dayData().energy === eLevel;
      const btn = document.createElement('button');
      btn.className = `py-1.5 px-0 rounded-lg text-[11px] font-medium border transition-all tracking-tight ${
        active
          ? 'text-white'
          : 'bg-white/[0.03] border-white/[0.07] text-slate-400 hover:bg-white/[0.08]'
      }`;
      if (active) {
        btn.style.background = 'rgba(var(--accent-1-rgb), 0.28)';
        btn.style.borderColor = 'var(--accent-1-soft)';
      }
      btn.textContent = eLevel;
      btn.addEventListener('click', () => {
        dayData().energy = eLevel;
        saveState();
        renderCheckIn();
      });
      energyWrap.appendChild(btn);
    });
  }

  // Streaks Widget
  function renderStreaks() {
    const list = document.getElementById('streaksList');
    list.innerHTML = '';

    if (!state.streaks.length) list.innerHTML = '<p class="text-xs text-slate-400 py-3 text-center">No streaks yet. Start one below.</p>';

    state.streaks.forEach((s) => {
      const row = document.createElement('div');
      row.className = 'flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-white/[0.025] border border-white/[0.05]';
      row.innerHTML = `
        <div class="min-w-0">
          <div class="text-xs font-medium text-slate-100 truncate">${escapeHtml(s.title)}</div>
          <div class="text-[11px] font-mono text-accent-2 mt-0.5">${s.days} day${s.days === 1 ? '' : 's'} strong</div>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <button data-inc-streak="${s.id}" class="px-2 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-[11px] font-mono text-emerald-300 transition-colors" title="Add 1 day">+1d</button>
          <button data-slip-streak="${s.id}" class="px-2 py-1 rounded-lg bg-white/[0.05] hover:bg-rose-500/20 border border-white/[0.08] hover:border-rose-500/40 text-[11px] text-slate-400 hover:text-rose-300 transition-colors">Slipped</button>
          <button data-del-streak="${s.id}" class="p-1 text-slate-600 hover:text-rose-400 transition-colors" title="Delete">
            <i data-lucide="x" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      `;
      list.appendChild(row);
    });

    list.querySelectorAll('[data-inc-streak]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const s = state.streaks.find((x) => x.id === btn.dataset.incStreak);
        if (s) {
          s.days += 1;
          saveState();
          renderStreaks();
        }
      });
    });

    list.querySelectorAll('[data-slip-streak]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const s = state.streaks.find((x) => x.id === btn.dataset.slipStreak);
        if (s) {
          s.days = 0;
          saveState();
          renderStreaks();
          showToast(`Reset "${s.title}" — fresh start today.`, 'warn');
        }
      });
    });

    list.querySelectorAll('[data-del-streak]').forEach((btn) => {
      btn.addEventListener('click', () => {
        removeWithUndo(state.streaks, btn.dataset.delStreak, renderStreaks);
      });
    });

    if (window.lucide) lucide.createIcons();
  }

  document.getElementById('addStreakForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('streakInput');
    const val = input.value.trim();
    if (!val) return;
    state.streaks.push({ id: 's' + Date.now(), title: val, days: 0 });
    input.value = '';
    saveState();
    renderStreaks();
  });

  // One Line A Day Journal
  function renderJournal() {
    const list = document.getElementById('journalEntriesList');
    list.innerHTML = '';
    if (state.journal.length === 0) {
      list.innerHTML = '<p class="text-xs text-slate-400 italic">No entries yet.</p>';
      return;
    }
    state.journal.forEach((entry) => {
      const row = document.createElement('div');
      row.className = 'group flex items-start gap-3 px-3 py-2 rounded-xl bg-white/[0.02] border border-white/[0.04]';
      row.innerHTML = `
        <span class="text-[11px] font-mono text-accent-1 shrink-0 mt-0.5">${escapeHtml(entry.date)}</span>
        <p class="text-xs text-slate-300 flex-1 leading-relaxed">${escapeHtml(entry.text)}</p>
        <button data-del-journal="${entry.id}" class="opacity-0 group-hover:opacity-100 text-slate-600 hover:text-rose-400 transition-opacity" title="Delete">
          <i data-lucide="x" class="w-3.5 h-3.5"></i>
        </button>
      `;
      list.appendChild(row);
    });

    list.querySelectorAll('[data-del-journal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        removeWithUndo(state.journal, btn.dataset.delJournal, renderJournal);
      });
    });
    if (window.lucide) lucide.createIcons();
  }

  document.getElementById('journalForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('journalInput');
    const val = input.value.trim();
    if (!val) return;
    const d = getBaseDate();
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const dateStr = `${months[d.getMonth()]} ${d.getDate()}`;
    state.journal.unshift({ id: 'j' + Date.now(), date: dateStr, text: val });
    input.value = '';
    saveState();
    renderJournal();
    showToast('Saved to One Line A Day', 'success');
  });

  // ==================== VIEW 2: WEEK TIME-BLOCK ====================
  let WEEK_DAYS = [];
  function buildWeek() {
    const monday = mondayOf(getBaseDate());
    WEEK_DAYS = [0, 1, 2, 3, 4, 5, 6].map((i) => {
      const d = addDays(monday, i);
      return { name: d.toLocaleDateString('en-US', { weekday: 'short' }), num: d.getDate(), today: dayKey(d) === dayKey(today()) };
    });
    const thu = addDays(monday, 3);
    const weekNo = Math.floor((Date.UTC(thu.getFullYear(), thu.getMonth(), thu.getDate()) - Date.UTC(thu.getFullYear(), 0, 1)) / 604800000) + 1;
    document.getElementById('weekTitle').textContent =
      `${thu.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })} — Week ${weekNo}`;
    return dayKey(monday);
  }
  const WEEK_HOURS = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21];

  const BLOCK_STYLES = {
    violet: 'bg-purple-500/20 border-purple-400/55 text-purple-100',
    cyan: 'bg-cyan-500/20 border-cyan-400/55 text-cyan-100',
    emerald: 'bg-emerald-500/20 border-emerald-400/55 text-emerald-100',
    fuchsia: 'bg-fuchsia-500/20 border-fuchsia-400/55 text-fuchsia-100',
    rose: 'bg-rose-500/20 border-rose-400/55 text-rose-100'
  };

  function formatHour(h) {
    if (h === 12) return '12pm';
    return h > 12 ? `${h - 12}pm` : `${h}am`;
  }

  let draggedBlockId = null;

  const selectedDay = () => (getBaseDate().getDay() + 6) % 7;

  function renderWeekView() {
    const week = buildWeek();
    const blocksThisWeek = state.weekBlocks.filter((b) => b.week === week);
    const header = document.getElementById('weekHeaderDays');
    header.innerHTML = '';
    WEEK_DAYS.forEach((d) => {
      const el = document.createElement('div');
      el.className = 'week-head text-center px-1';
      el.dataset.on = WEEK_DAYS.indexOf(d) === selectedDay();
      el.addEventListener('click', () => {
        state.selectedDateOffset += WEEK_DAYS.indexOf(d) - selectedDay();
        saveState();
        renderDay();
      });
      el.innerHTML = `
        <span class="text-[11px] font-mono uppercase ${d.today ? 'text-accent-2 font-bold' : 'text-slate-400'}">${d.name}</span>
        <span class="ml-1 inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-mono ${d.today ? 'btn-accent-1 font-bold' : 'text-slate-300'}">${d.num}</span>
      `;
      header.appendChild(el);
    });

    const body = document.getElementById('weekGridBody');
    body.innerHTML = '';

    WEEK_HOURS.forEach((hour) => {
      const row = document.createElement('div');
      row.className = 'week-row';

      const timeLabel = document.createElement('div');
      timeLabel.className = 'text-[11px] font-mono text-slate-400 pr-3 pt-1 text-right';
      timeLabel.textContent = formatHour(hour);
      row.appendChild(timeLabel);

      for (let dayIdx = 0; dayIdx < 7; dayIdx++) {
        const slot = document.createElement('div');
        slot.className = 'week-slot relative p-1';
        slot.dataset.day = dayIdx;
        slot.dataset.on = dayIdx === selectedDay();
        slot.dataset.hour = hour;

        slot.addEventListener('dragover', (e) => {
          e.preventDefault();
          slot.classList.add('drag-over');
        });
        slot.addEventListener('dragleave', () => {
          slot.classList.remove('drag-over');
        });
        slot.addEventListener('drop', (e) => {
          e.preventDefault();
          slot.classList.remove('drag-over');
          if (draggedBlockId) {
            const blk = state.weekBlocks.find((b) => b.id === draggedBlockId);
            if (blk) {
              blk.day = dayIdx;
              blk.hour = hour;
              saveState();
              renderWeekView();
            }
            draggedBlockId = null;
          }
        });

        slot.addEventListener('click', (e) => {
          if (e.target === slot) {
            openWeekBlockModal({ day: dayIdx, hour, duration: 1, title: '', color: 'violet' }, true);
          }
        });

        const blocks = blocksThisWeek.filter((b) => b.day === dayIdx && b.hour === hour);
        blocks.forEach((b) => {
          const bEl = document.createElement('div');
          bEl.draggable = true;
          const heightPx = b.duration * 46 - 6;
          bEl.className = `time-block absolute left-1 right-1 top-0.5 z-10 rounded-lg border px-2 py-1 text-[11px] overflow-hidden ${BLOCK_STYLES[b.color] || BLOCK_STYLES.violet}`;
          bEl.style.height = `${heightPx}px`;
          bEl.innerHTML = `
            <div class="font-semibold truncate leading-tight">${escapeHtml(b.title)}</div>
            <div class="text-[11px] font-mono opacity-75 mt-0.5">${formatHour(b.hour)} – ${formatHour(b.hour + b.duration)}</div>
          `;
          bEl.addEventListener('dragstart', (e) => {
            draggedBlockId = b.id;
            e.dataTransfer.effectAllowed = 'move';
          });
          bEl.addEventListener('click', (e) => {
            e.stopPropagation();
            openWeekBlockModal(b, false);
          });
          slot.appendChild(bEl);
        });

        row.appendChild(slot);
      }

      body.appendChild(row);
    });

    const totalHours = blocksThisWeek.reduce((s, b) => s + b.duration, 0);
    const deepHours = blocksThisWeek
      .filter((b) => b.title.toLowerCase().includes('deep') || b.color === 'cyan')
      .reduce((s, b) => s + b.duration, 0);
    const avgSleep = sleepAverage(sleepWindow());
    const habitPct = state.habits.length
      ? Math.round((state.habits.filter((h) => dayData().habitsDone[h.id]).length / state.habits.length) * 100)
      : 0;

    document.getElementById('weekStatPlanned').textContent = `${totalHours}h`;
    document.getElementById('weekStatDeep').textContent = `${deepHours}h`;
    document.getElementById('weekStatSleep').textContent = `${avgSleep}h`;
    document.getElementById('weekStatHabits').textContent = `${habitPct}%`;
  }

  function openWeekBlockModal(block, isNew) {
    const dayOptions = WEEK_DAYS.map((d, i) => `<option value="${i}" ${block.day === i ? 'selected' : ''}>${d.name} ${d.num}</option>`).join('');
    const hourOptions = WEEK_HOURS.map((h) => `<option value="${h}" ${block.hour === h ? 'selected' : ''}>${formatHour(h)}</option>`).join('');
    const colorOptions = ['violet', 'cyan', 'emerald', 'fuchsia', 'rose']
      .map((c) => `<option value="${c}" ${block.color === c ? 'selected' : ''}>${c.charAt(0).toUpperCase() + c.slice(1)}</option>`)
      .join('');

    openModal(isNew ? 'New Time Block' : 'Edit Time Block', `
      <form id="weekBlockForm" class="space-y-3.5">
        <div>
          <label class="block text-xs text-slate-400 mb-1">Block Title</label>
          <input id="wbTitle" type="text" value="${escapeHtml(block.title)}" placeholder="e.g. Deep Work" class="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-white/30" required />
        </div>
        <div class="grid grid-cols-3 gap-2.5">
          <div>
            <label class="block text-xs text-slate-400 mb-1">Day</label>
            <select id="wbDay" class="w-full bg-slate-950 border border-white/10 rounded-xl px-2.5 py-2 text-xs text-white">${dayOptions}</select>
          </div>
          <div>
            <label class="block text-xs text-slate-400 mb-1">Start</label>
            <select id="wbHour" class="w-full bg-slate-950 border border-white/10 rounded-xl px-2.5 py-2 text-xs text-white">${hourOptions}</select>
          </div>
          <div>
            <label class="block text-xs text-slate-400 mb-1">Hours</label>
            <select id="wbDuration" class="w-full bg-slate-950 border border-white/10 rounded-xl px-2.5 py-2 text-xs text-white">
              <option value="1" ${block.duration === 1 ? 'selected' : ''}>1 hr</option>
              <option value="2" ${block.duration === 2 ? 'selected' : ''}>2 hrs</option>
              <option value="3" ${block.duration === 3 ? 'selected' : ''}>3 hrs</option>
              <option value="4" ${block.duration === 4 ? 'selected' : ''}>4 hrs</option>
            </select>
          </div>
        </div>
        <div>
          <label class="block text-xs text-slate-400 mb-1">Accent Color</label>
          <select id="wbColor" class="w-full bg-slate-950 border border-white/10 rounded-xl px-2.5 py-2 text-xs text-white">${colorOptions}</select>
        </div>
        <div class="flex items-center justify-between pt-2">
          ${isNew ? '<div></div>' : '<button type="button" id="deleteWeekBlockBtn" class="px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-xs font-medium">Delete</button>'}
          <div class="flex items-center gap-2">
            <button type="button" id="cancelWeekBlockBtn" class="px-4 py-2 rounded-xl bg-white/[0.06] text-xs text-slate-300 hover:bg-white/[0.12]">Cancel</button>
            <button type="submit" class="btn-accent-1 px-4 py-2 rounded-xl font-semibold text-xs">Save</button>
          </div>
        </div>
      </form>
    `, (body) => {
      body.querySelector('#cancelWeekBlockBtn').addEventListener('click', closeModal);
      const delBtn = body.querySelector('#deleteWeekBlockBtn');
      if (delBtn) {
        delBtn.addEventListener('click', () => {
          removeWithUndo(state.weekBlocks, block.id, renderWeekView);
          closeModal();
        });
      }
      body.querySelector('#weekBlockForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const updated = {
          id: isNew ? 'wb' + Date.now() : block.id,
          title: body.querySelector('#wbTitle').value.trim() || 'Focus Block',
          day: parseInt(body.querySelector('#wbDay').value, 10),
          hour: parseInt(body.querySelector('#wbHour').value, 10),
          duration: parseInt(body.querySelector('#wbDuration').value, 10),
          color: body.querySelector('#wbColor').value,
          week: dayKey(mondayOf(getBaseDate()))
        };
        if (isNew) {
          state.weekBlocks.push(updated);
        } else {
          const idx = state.weekBlocks.findIndex((x) => x.id === block.id);
          if (idx !== -1) state.weekBlocks[idx] = updated;
        }
        saveState();
        renderWeekView();
        closeModal();
      });
    });
  }

  document.getElementById('addWeekBlockBtn').addEventListener('click', () => {
    openWeekBlockModal({ day: (getBaseDate().getDay() + 6) % 7, hour: 10, duration: 1, title: '', color: 'violet' }, true);
  });

  // ==================== VIEW 3: 2027 FOCUS MIND MAP ====================
  function renderFocusMap() {
    const svg = document.getElementById('mindMapLines');
    const nodesLayer = document.getElementById('mindMapNodes');
    const backBtn = document.getElementById('focusBackBtn');
    const addLabel = document.getElementById('addFocusNodeLabel');
    const subtitle = document.getElementById('focusViewSubtitle');
    const hint = document.getElementById('focusHintText');
    const summary = document.getElementById('focusProgressSummary');
    const tMeta = THEME_META[state.theme] || THEME_META.cyber;

    svg.innerHTML = '';
    nodesLayer.innerHTML = '';

    const activePillar = state.activeFocusPillarId
      ? state.focusPillars.find((p) => p.id === state.activeFocusPillarId)
      : null;

    const cx = 50;
    const cy = 50;

    if (!activePillar) {
      backBtn.classList.add('hidden');
      addLabel.textContent = 'Add Pillar';
      subtitle.textContent = 'Click any pillar to zoom into its milestones';
      hint.textContent = 'Click a pillar node to explore sub-goals. Click the center orb to customize your name.';

      const totalGoals = state.focusPillars.reduce((acc, p) => acc + p.children.length, 0);
      const doneGoals = state.focusPillars.reduce((acc, p) => acc + p.children.filter((c) => c.done).length, 0);
      summary.textContent = `${doneGoals}/${totalGoals} milestones completed`;

      const centerBtn = document.createElement('button');
      centerBtn.className = 'focus-orb absolute w-36 h-36 sm:w-44 sm:h-44 rounded-full flex flex-col items-center justify-center text-center p-4 z-20 cursor-pointer';
      centerBtn.style.left = `${cx}%`;
      centerBtn.style.top = `${cy}%`;
      centerBtn.style.transform = 'translate(-50%, -50%)';
      centerBtn.innerHTML = `
        <span class="font-mono text-[11px] tracking-[0.18em] text-white/80 uppercase">${escapeHtml(state.userName)}'S</span>
        <span class="text-base sm:text-lg font-extrabold tracking-tight text-white leading-tight mt-0.5">2027 FOCUS</span>
        <span class="text-[11px] text-white/75 mt-1">${state.focusPillars.length} Pillars</span>
      `;
      centerBtn.addEventListener('click', openSettingsModal);
      nodesLayer.appendChild(centerBtn);

      const count = state.focusPillars.length;
      const rx = 34;
      const ry = 35;

      state.focusPillars.forEach((pillar, idx) => {
        const angle = (idx / Math.max(1, count)) * Math.PI * 2 - Math.PI / 2;
        const nx = cx + Math.cos(angle) * rx;
        const ny = cy + Math.sin(angle) * ry;

        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        line.setAttribute('x1', cx * 10);
        line.setAttribute('y1', cy * 6);
        line.setAttribute('x2', nx * 10);
        line.setAttribute('y2', ny * 6);
        line.setAttribute('stroke', tMeta.lineStroke);
        line.setAttribute('stroke-width', '2');
        line.setAttribute('stroke-dasharray', '5 5');
        svg.appendChild(line);

        const pDone = pillar.children.filter((c) => c.done).length;
        const nodeBtn = document.createElement('button');
        nodeBtn.className = 'satellite-node absolute w-28 h-28 sm:w-32 sm:h-32 rounded-full flex flex-col items-center justify-center text-center p-3 z-10 cursor-pointer';
        nodeBtn.style.left = `${nx}%`;
        nodeBtn.style.top = `${ny}%`;
        nodeBtn.style.transform = 'translate(-50%, -50%)';
        nodeBtn.innerHTML = `
          <span class="text-[11px] sm:text-[11px] font-bold tracking-wide text-slate-100 uppercase leading-snug">${escapeHtml(pillar.title)}</span>
          <span class="text-[11px] font-mono text-accent-2 mt-1">${pDone}/${pillar.children.length} done</span>
          <span class="text-[11px] text-slate-400 mt-0.5">click to open</span>
        `;
        nodeBtn.addEventListener('click', () => {
          state.activeFocusPillarId = pillar.id;
          saveState();
          renderFocusMap();
        });
        nodesLayer.appendChild(nodeBtn);
      });
    } else {
      backBtn.classList.remove('hidden');
      addLabel.textContent = 'Add Milestone';
      subtitle.textContent = activePillar.title;
      hint.textContent = 'Click any satellite milestone to mark complete/incomplete, or use × to remove it.';

      const pDone = activePillar.children.filter((c) => c.done).length;
      summary.textContent = `${pDone}/${activePillar.children.length} completed in this pillar`;

      const centerBtn = document.createElement('button');
      centerBtn.className = 'focus-orb absolute w-36 h-36 sm:w-40 sm:h-40 rounded-full flex flex-col items-center justify-center text-center p-4 z-20 cursor-pointer';
      centerBtn.style.left = `${cx}%`;
      centerBtn.style.top = `${cy}%`;
      centerBtn.style.transform = 'translate(-50%, -50%)';
      centerBtn.innerHTML = `
        <span class="text-xs sm:text-sm font-extrabold tracking-wide text-white uppercase leading-tight">${escapeHtml(activePillar.title)}</span>
        <span class="text-[11px] font-mono text-white/80 mt-1.5">${pDone}/${activePillar.children.length} done</span>
      `;
      centerBtn.addEventListener('click', () => {
        openModal('Edit Focus Pillar', `
          <form id="editPillarForm" class="space-y-4">
            <div>
              <label class="block text-xs text-slate-400 mb-1">Pillar Name</label>
              <input id="editPillarTitle" type="text" value="${escapeHtml(activePillar.title)}" class="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-sm text-white" required />
            </div>
            <div class="flex items-center justify-between pt-2">
              <button type="button" id="deletePillarBtn" class="px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-xs">Delete Pillar</button>
              <div class="flex gap-2">
                <button type="button" id="cancelPillarEdit" class="px-4 py-2 rounded-xl bg-white/[0.06] text-xs text-slate-300">Cancel</button>
                <button type="submit" class="btn-accent-1 px-4 py-2 rounded-xl text-xs font-semibold">Save</button>
              </div>
            </div>
          </form>
        `, (body) => {
          body.querySelector('#cancelPillarEdit').addEventListener('click', closeModal);
          body.querySelector('#deletePillarBtn').addEventListener('click', () => {
            state.activeFocusPillarId = null;
            removeWithUndo(state.focusPillars, activePillar.id, renderFocusMap);
            closeModal();
          });
          body.querySelector('#editPillarForm').addEventListener('submit', (e) => {
            e.preventDefault();
            activePillar.title = body.querySelector('#editPillarTitle').value.trim().toUpperCase() || activePillar.title;
            saveState();
            renderFocusMap();
            closeModal();
          });
        });
      });
      nodesLayer.appendChild(centerBtn);

      const kids = activePillar.children;
      const rx = 34;
      const ry = 35;

      kids.forEach((child, idx) => {
        const angle = (idx / Math.max(1, kids.length)) * Math.PI * 2 - Math.PI / 2;
        const nx = cx + Math.cos(angle) * rx;
        const ny = cy + Math.sin(angle) * ry;

        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        line.setAttribute('x1', cx * 10);
        line.setAttribute('y1', cy * 6);
        line.setAttribute('x2', nx * 10);
        line.setAttribute('y2', ny * 6);
        line.setAttribute('stroke', child.done ? tMeta.lineDone : tMeta.lineStroke);
        line.setAttribute('stroke-width', '2');
        svg.appendChild(line);

        const wrapper = document.createElement('div');
        wrapper.className = `satellite-node ${child.done ? 'completed' : ''} absolute min-w-[116px] max-w-[155px] px-3.5 py-2.5 rounded-2xl flex flex-col items-center justify-center text-center z-10 cursor-pointer group`;
        wrapper.style.left = `${nx}%`;
        wrapper.style.top = `${ny}%`;
        wrapper.style.transform = 'translate(-50%, -50%)';
        wrapper.innerHTML = `
          <button data-del-child="${child.id}" class="opacity-0 group-hover:opacity-100 absolute -top-2 -right-2 w-5 h-5 rounded-full bg-slate-900 border border-white/15 flex items-center justify-center text-slate-400 hover:text-rose-400 transition-opacity" title="Remove">
            <i data-lucide="x" class="w-3 h-3"></i>
          </button>
          <span class="text-xs font-semibold leading-snug ${child.done ? 'text-emerald-200 line-through' : 'text-slate-100'}">${escapeHtml(child.title)}</span>
          <span class="text-[11px] font-mono mt-1 ${child.done ? 'text-accent-3' : 'text-slate-400'}">${child.done ? '✓ Completed' : 'Click to check'}</span>
        `;
        wrapper.addEventListener('click', (e) => {
          if (e.target.closest('[data-del-child]')) {
            removeWithUndo(activePillar.children, child.id, renderFocusMap);
            return;
          }
          child.done = !child.done;
          saveState();
          renderFocusMap();
        });
        nodesLayer.appendChild(wrapper);
      });
    }
    if (window.lucide) lucide.createIcons();
  }

  document.getElementById('focusBackBtn').addEventListener('click', () => {
    state.activeFocusPillarId = null;
    saveState();
    renderFocusMap();
  });

  document.getElementById('addFocusNodeBtn').addEventListener('click', () => {
    const activePillar = state.activeFocusPillarId
      ? state.focusPillars.find((p) => p.id === state.activeFocusPillarId)
      : null;

    if (!activePillar) {
      openModal('Add 2027 Focus Pillar', `
        <form id="addPillarForm" class="space-y-4">
          <div>
            <label class="block text-xs text-slate-400 mb-1">Pillar Title</label>
            <input id="newPillarTitle" type="text" placeholder="e.g. CREATIVE PROJECTS" class="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-sm text-white" required />
          </div>
          <div class="flex justify-end gap-2">
            <button type="button" id="cancelAddPillar" class="px-4 py-2 rounded-xl bg-white/[0.06] text-xs text-slate-300">Cancel</button>
            <button type="submit" class="btn-accent-1 px-4 py-2 rounded-xl text-xs font-semibold">Add Pillar</button>
          </div>
        </form>
      `, (body) => {
        body.querySelector('#cancelAddPillar').addEventListener('click', closeModal);
        body.querySelector('#addPillarForm').addEventListener('submit', (e) => {
          e.preventDefault();
          const title = body.querySelector('#newPillarTitle').value.trim().toUpperCase();
          if (!title) return;
          state.focusPillars.push({ id: 'f' + Date.now(), title, children: [] });
          saveState();
          renderFocusMap();
          closeModal();
        });
      });
    } else {
      openModal(`Add Milestone to ${activePillar.title}`, `
        <form id="addChildForm" class="space-y-4">
          <div>
            <label class="block text-xs text-slate-400 mb-1">Milestone / Sub-Goal</label>
            <input id="newChildTitle" type="text" placeholder="e.g. Read 24 books" class="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-sm text-white" required />
          </div>
          <div class="flex justify-end gap-2">
            <button type="button" id="cancelAddChild" class="px-4 py-2 rounded-xl bg-white/[0.06] text-xs text-slate-300">Cancel</button>
            <button type="submit" class="btn-accent-1 px-4 py-2 rounded-xl text-xs font-semibold">Add Milestone</button>
          </div>
        </form>
      `, (body) => {
        body.querySelector('#cancelAddChild').addEventListener('click', closeModal);
        body.querySelector('#addChildForm').addEventListener('submit', (e) => {
          e.preventDefault();
          const title = body.querySelector('#newChildTitle').value.trim();
          if (!title) return;
          activePillar.children.push({ id: 'c' + Date.now(), title, done: false });
          saveState();
          renderFocusMap();
          closeModal();
        });
      });
    }
  });

  // ==================== VIEW 4: LIFE WHEEL & YEAR IN PIXELS ====================
  function renderLifeWheelView() {
    const slidersWrap = document.getElementById('lifeSlidersContainer');
    slidersWrap.innerHTML = '';

    state.lifeWheel.forEach((item, idx) => {
      const row = document.createElement('div');
      row.className = 'flex items-center gap-3';
      row.innerHTML = `
        <span class="text-xs font-medium text-slate-300 w-24 shrink-0">${escapeHtml(item.key)}</span>
        <input type="range" min="1" max="10" value="${item.score}" data-wheel-idx="${idx}" class="life-slider flex-1" />
        <span id="wheelVal-${idx}" class="w-7 text-right font-mono text-xs font-bold text-accent-2">${item.score}</span>
      `;
      slidersWrap.appendChild(row);
    });

    slidersWrap.querySelectorAll('input[data-wheel-idx]').forEach((slider) => {
      slider.addEventListener('input', () => {
        const idx = parseInt(slider.dataset.wheelIdx, 10);
        state.lifeWheel[idx].score = parseInt(slider.value, 10);
        document.getElementById(`wheelVal-${idx}`).textContent = slider.value;
        saveState();
        updateLifeWheelMetricsAndChart();
      });
    });

    updateLifeWheelMetricsAndChart();
    renderYearInPixels();
  }

  function updateLifeWheelMetricsAndChart() {
    const scores = state.lifeWheel.map((x) => x.score);
    const labels = state.lifeWheel.map((x) => x.key);
    const avg = (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1);
    document.getElementById('lifeWheelAvgBadge').textContent = `${avg} / 10`;

    const sorted = [...state.lifeWheel].sort((a, b) => a.score - b.score);
    const lowest = sorted[0];
    const highest = sorted[sorted.length - 1];
    document.getElementById('lifeInsightText').textContent =
      lowest.score === highest.score
        ? 'Move the sliders to rate each area.'
        : `Lowest right now: ${lowest.key} (${lowest.score}/10). Start there. Strongest: ${highest.key} (${highest.score}/10).`;

    const canvas = document.getElementById('lifeRadarCanvas');
    if (!canvas || typeof Chart === 'undefined') return;
    const tMeta = THEME_META[state.theme] || THEME_META.cyber;

    if (radarChartInstance) {
      radarChartInstance.data.labels = labels;
      radarChartInstance.data.datasets[0].data = scores;
      radarChartInstance.data.datasets[0].backgroundColor = tMeta.radarFill;
      radarChartInstance.data.datasets[0].borderColor = tMeta.radarBorder;
      radarChartInstance.data.datasets[0].pointBackgroundColor = tMeta.radarPoint;
      radarChartInstance.update('none');
      return;
    }

    radarChartInstance = new Chart(canvas.getContext('2d'), {
      type: 'radar',
      data: {
        labels,
        datasets: [{
          label: '2027 Balance',
          data: scores,
          backgroundColor: tMeta.radarFill,
          borderColor: tMeta.radarBorder,
          borderWidth: 2,
          pointBackgroundColor: tMeta.radarPoint,
          pointBorderColor: '#070710',
          pointBorderWidth: 2,
          pointRadius: 4,
          pointHoverRadius: 6
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          r: {
            min: 0,
            max: 10,
            ticks: {
              stepSize: 2,
              color: '#64748b',
              backdropColor: 'transparent',
              font: { family: 'JetBrains Mono', size: 10 }
            },
            grid: { color: 'rgba(255, 255, 255, 0.1)' },
            angleLines: { color: 'rgba(255, 255, 255, 0.1)' },
            pointLabels: {
              color: '#e2e8f0',
              font: { family: 'Inter', size: 12, weight: '600' }
            }
          }
        },
        plugins: {
          legend: { display: false }
        }
      }
    });
  }

  const PIXEL_COLORS = {
    0: 'bg-white/[0.06] border border-white/[0.06]',
    1: 'bg-rose-500/85',
    2: 'bg-fuchsia-400/85',
    3: 'bg-cyan-400/90',
    4: 'bg-emerald-400'
  };
  const PIXEL_LABELS = ['Unlogged', 'Rough', 'Okay', 'Good', 'Great'];
  const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTH_DAYS_2027 = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

  function renderYearInPixels() {
    const grid = document.getElementById('yearPixelsGrid');
    grid.innerHTML = '';

    let logged = 0;
    let great = 0;
    let good = 0;

    MONTH_NAMES.forEach((mName, mIdx) => {
      const col = document.createElement('div');
      col.className = 'flex flex-col gap-1.5 min-w-0';

      const header = document.createElement('div');
      header.className = 'text-[11px] font-mono uppercase text-slate-400 text-center mb-0.5';
      header.textContent = mName;
      col.appendChild(header);

      const cellsWrap = document.createElement('div');
      cellsWrap.className = 'grid grid-cols-4 gap-1 justify-items-center';

      const daysInMonth = MONTH_DAYS_2027[mIdx];
      for (let d = 1; d <= daysInMonth; d++) {
        const key = `${mIdx}-${d}`;
        const val = state.yearPixels[key] || 0;
        if (val > 0) logged++;
        if (val === 4) great++;
        if (val === 3) good++;

        const cell = document.createElement('button');
        cell.className = `pixel-cell ${PIXEL_COLORS[val]}`;
        cell.title = `${mName} ${d}, 2027 — ${PIXEL_LABELS[val]} (click to cycle)`;
        cell.addEventListener('click', () => {
          const nextVal = ((state.yearPixels[key] || 0) + 1) % 5;
          if (nextVal === 0) {
            delete state.yearPixels[key];
          } else {
            state.yearPixels[key] = nextVal;
          }
          saveState();
          renderYearInPixels();
        });
        cellsWrap.appendChild(cell);
      }

      col.appendChild(cellsWrap);
      grid.appendChild(col);
    });

    document.getElementById('pixelsStatsBar').innerHTML = `
      <span>Logged: <strong class="text-white">${logged}/365</strong></span>
      <span>Great days: <strong class="text-emerald-400">${great}</strong></span>
      <span>Good days: <strong class="text-cyan-400">${good}</strong></span>
      <span class="text-slate-400">Tip: Click any pixel to cycle Rough → Okay → Good → Great</span>
    `;
  }

  // ==================== SETTINGS & BACKUP MODAL ====================
  function openSettingsModal() {
    openModal('Planner Settings & Themes', `
      <div class="space-y-4">
        <div>
          <label class="block text-xs text-slate-400 mb-1.5">Color Palette</label>
          <div class="grid grid-cols-2 gap-2">
            <button data-modal-theme="cyber" class="px-3 py-2 rounded-xl border text-xs font-medium text-left flex items-center gap-2 ${state.theme === 'cyber' ? 'border-purple-400 bg-purple-500/20 text-white' : 'border-white/10 bg-white/[0.04] text-slate-300'}">
              <span class="w-3 h-3 rounded-full shrink-0" style="background: linear-gradient(135deg, #a855f7, #06b6d4);"></span> Cyber Violet
            </button>
            <button data-modal-theme="emerald" class="px-3 py-2 rounded-xl border text-xs font-medium text-left flex items-center gap-2 ${state.theme === 'emerald' ? 'border-emerald-400 bg-emerald-500/20 text-white' : 'border-white/10 bg-white/[0.04] text-slate-300'}">
              <span class="w-3 h-3 rounded-full shrink-0" style="background: linear-gradient(135deg, #10b981, #a3e635);"></span> Emerald Matrix
            </button>
            <button data-modal-theme="crimson" class="px-3 py-2 rounded-xl border text-xs font-medium text-left flex items-center gap-2 ${state.theme === 'crimson' ? 'border-rose-400 bg-rose-500/20 text-white' : 'border-white/10 bg-white/[0.04] text-slate-300'}">
              <span class="w-3 h-3 rounded-full shrink-0" style="background: linear-gradient(135deg, #f43f5e, #fb923c);"></span> Crimson Noir
            </button>
            <button data-modal-theme="rose-gold" class="px-3 py-2 rounded-xl border text-xs font-medium text-left flex items-center gap-2 ${state.theme === 'rose-gold' ? 'border-pink-400 bg-pink-500/20 text-white' : 'border-white/10 bg-white/[0.04] text-slate-300'}">
              <span class="w-3 h-3 rounded-full shrink-0" style="background: linear-gradient(135deg, #ec4899, #f59e0b);"></span> Rose & Gold
            </button>
          </div>
        </div>
        <div>
          <label class="block text-xs text-slate-400 mb-1">Your Name (shown on 2027 Focus Orb)</label>
          <div class="flex gap-2">
            <input id="settingsNameInput" type="text" value="${escapeHtml(state.userName)}" class="flex-1 bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-sm text-white" />
            <button id="saveNameBtn" class="btn-accent-1 px-4 py-2 rounded-xl text-xs font-semibold">Save</button>
          </div>
        </div>
        <div class="pt-3 border-t border-white/[0.08] space-y-2.5">
          <div class="text-xs font-semibold text-slate-300">Backup (JSON)</div>
          <div class="flex flex-wrap gap-2">
            <button id="exportJsonBtn" class="px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs text-slate-200 flex items-center gap-1.5">
              <i data-lucide="download" class="w-3.5 h-3.5"></i> Export JSON
            </button>
            <label class="px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs text-slate-200 flex items-center gap-1.5 cursor-pointer">
              <i data-lucide="upload" class="w-3.5 h-3.5"></i> Import JSON
              <input id="importJsonInput" type="file" accept=".json" class="hidden" />
            </label>
            <button id="resetDemoBtn" class="px-3.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-xs text-rose-300 flex items-center gap-1.5">
              <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i> Erase All Data
            </button>
          </div>
        </div>
        <div class="pt-3 border-t border-white/[0.08] flex items-center justify-between gap-2">
          <span class="text-xs text-slate-400 truncate">${escapeHtml(user.email)}</span>
          <button id="logoutBtn" class="px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs text-slate-200 whitespace-nowrap">Log out</button>
        </div>
      </div>
    `, (body) => {
      body.querySelector('#logoutBtn').addEventListener('click', logout);
      body.querySelectorAll('[data-modal-theme]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const k = btn.dataset.modalTheme;
          applyTheme(k);
          showToast(`Theme: ${THEME_META[k].name}`, 'info');
          closeModal();
        });
      });

      body.querySelector('#saveNameBtn').addEventListener('click', () => {
        const name = body.querySelector('#settingsNameInput').value.trim();
        if (name) {
          state.userName = name;
          saveState();
          if (state.activeView === 'focus') renderFocusMap();
          showToast(`Updated name to ${name}`, 'success');
          closeModal();
        }
      });

      body.querySelector('#exportJsonBtn').addEventListener('click', () => {
        const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'not-another-planner-2027-backup.json';
        a.click();
        URL.revokeObjectURL(url);
        showToast('Backup JSON downloaded', 'success');
      });

      body.querySelector('#importJsonInput').addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const parsed = JSON.parse(reader.result);
            if (!parsed || typeof parsed !== 'object' || !('theList' in parsed)) throw new Error('Not a planner backup');
            state = hydrate(parsed);
            saveState();
            initAll();
            closeModal();
            showToast('Backup restored!', 'success');
          } catch (err) {
            showToast('Invalid JSON file', 'warn');
          }
        };
        reader.readAsText(file);
      });

      body.querySelector('#resetDemoBtn').addEventListener('click', () => {
        if (!confirm('Erase everything in your planner? This cannot be undone.')) return;
        state = getDefaultState();
        saveState();
        initAll();
        closeModal();
        showToast('Planner erased', 'info');
      });
    });
  }

  document.getElementById('openSettingsBtn').addEventListener('click', openSettingsModal);

  // HTML Escape Helper
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // Initialize Everything
  function initAll() {
    renderBrainDump();
    renderReading();
    renderStreaks();
    renderJournal();
    renderDateHeader();
    applyTheme(state.theme || 'cyber');
    switchView(state.activeView || 'today');
  }

  // ==================== ACCOUNT ====================
  let registering = false;
  function showAuth(message = '') {
    closeModal();
    $('authScreen').hidden = false;
    $('app').hidden = true;
    $('authError').textContent = message;
  }

  function setAuthMode(isRegister) {
    registering = isRegister;
    $('authTitle').textContent = isRegister ? 'Create your account' : 'Log in';
    $('authSubmit').textContent = isRegister ? 'Create account' : 'Log in';
    $('authToggle').textContent = isRegister ? 'I already have an account' : 'Create an account';
    $('nameField').hidden = !isRegister;
    $('authName').required = isRegister;
    $('authPassword').autocomplete = isRegister ? 'new-password' : 'current-password';
    $('authError').textContent = '';
  }
  $('authToggle').addEventListener('click', () => setAuthMode(!registering));

  async function loadPlanner() {
    const res = await api('/api/planner');
    if (!res.ok) throw new Error('Could not load your planner.');
    const saved = await res.json();
    closeModal();
    version = saved.version;
    state = saved.data ? hydrate(saved.data) : getDefaultState();
    lastJson = JSON.stringify(state);
    dirty = false;
    $('authScreen').hidden = true;
    $('app').hidden = false;
    initAll();
    setStatus('Saved');
  }

  async function enter(nextUser) {
    // Same person logging back in after an expired session: keep the unsaved edits.
    const resume = dirty && user && user.id === String(nextUser.id);
    user = { ...nextUser, id: String(nextUser.id) };
    if (!resume) return loadPlanner();
    $('authScreen').hidden = true;
    $('app').hidden = false;
    flush();
  }

  $('authForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('authSubmit').disabled = true;
    $('authError').textContent = '';
    try {
      const res = await api(registering ? '/api/register' : '/api/login', 'POST', {
        name: $('authName').value, email: $('authEmail').value, password: $('authPassword').value
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error);
      $('authPassword').value = '';
      await enter(body.user);
    } catch (err) {
      $('authError').textContent = err.message || 'Cannot reach the server.';
    } finally {
      $('authSubmit').disabled = false;
    }
  });

  async function logout() {
    await flush();
    while (saving) await new Promise((r) => setTimeout(r, 100));
    if (dirty && !confirm('Some changes are not saved yet. Log out anyway?')) return;
    dirty = false;
    await api('/api/logout', 'POST');
    location.reload();
  }

  window.addEventListener('beforeunload', (e) => {
    if (dirty || saving) e.preventDefault();
  });

  (async () => {
    try {
      const res = await api('/api/me');
      if (res.ok) await enter((await res.json()).user);
      else showAuth();
    } catch (e) {
      showAuth('Cannot reach the server. Refresh to try again.');
    }
  })();

  // Refresh if the date changes while the page stays open
  let shownDay = dayKey(today());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flush();
    else if (state && dayKey(today()) !== shownDay) {
      shownDay = dayKey(today());
      state.selectedDateOffset = 0;
      renderDay();
    }
  });
})();
  
