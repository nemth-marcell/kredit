(() => {
  'use strict';

  const STORAGE_KEY = 'turen_mini_gpa_v1';
  const DEFAULT_ROW_COUNT = 3;
  const MAX_CREDIT = 30;
  const CREDIT_INDEX_DIVISOR = 30;

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const avgFmt = new Intl.NumberFormat('hu-HU', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  const creditFmt = new Intl.NumberFormat('hu-HU', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });

  const els = {
    courseList: document.getElementById('course-list'),
    addRowBtn: document.getElementById('add-row-btn'),
    resetBtn: document.getElementById('reset-btn'),
    onlyPassedToggle: document.getElementById('only-passed-toggle'),
    weightedAvg: document.getElementById('weighted-avg'),
    avgMeterFill: document.getElementById('avg-meter-fill'),
    creditsTaken: document.getElementById('credits-taken'),
    creditsPassed: document.getElementById('credits-passed'),
    creditIndex: document.getElementById('credit-index'),
    rowStatus: document.getElementById('row-status'),
    modeBadge: document.getElementById('mode-badge'),
    avgNote: document.getElementById('avg-note'),
    storageNote: document.getElementById('storage-note'),
    distBar: document.getElementById('dist-bar'),
    distSummary: document.getElementById('dist-summary'),
  };

  // Smooth numeric tween tracker for KPI outputs
  const numericState = new Map();
  const activeFrames = new Map();

  function triggerClass(el, className) {
    if (!el || prefersReducedMotion) return;
    el.classList.remove(className);
    // Force reflow so rapid updates re-trigger the animation cleanly
    void el.offsetWidth;
    el.classList.add(className);
  }

  function animateOutputValue(el, key, target, formatter, duration = 340) {
    const prev = numericState.get(key);

    if (target === null || !Number.isFinite(target)) {
      const pending = activeFrames.get(key);
      if (pending) cancelAnimationFrame(pending);
      activeFrames.delete(key);
      numericState.set(key, null);
      el.textContent = '—';
      return;
    }

    if (prev === target) {
      el.textContent = formatter.format(target);
      return;
    }

    const from = typeof prev === 'number' && Number.isFinite(prev) ? prev : target;
    numericState.set(key, target);

    const pending = activeFrames.get(key);
    if (pending) cancelAnimationFrame(pending);

    triggerClass(el, 'is-ticking');

    if (prefersReducedMotion || from === target) {
      el.textContent = formatter.format(target);
      return;
    }

    const startTime = performance.now();
    const step = (now) => {
      const elapsed = now - startTime;
      const t = Math.min(elapsed / duration, 1);
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - t, 3);
      const current = from + (target - from) * eased;
      el.textContent = formatter.format(current);

      if (t < 1) {
        activeFrames.set(key, requestAnimationFrame(step));
      } else {
        el.textContent = formatter.format(target);
        activeFrames.delete(key);
      }
    };

    activeFrames.set(key, requestAnimationFrame(step));
  }

  let nextId = 1;
  let storageAvailable = true;

  function createEmptyRow() {
    return {
      id: `r${nextId++}`,
      name: '',
      credit: '',
      grade: null,
    };
  }

  function createDefaultRows() {
    return Array.from({ length: DEFAULT_ROW_COUNT }, createEmptyRow);
  }

  function sanitizeGrade(value) {
    const num = Number(value);
    if (Number.isInteger(num) && num >= 1 && num <= 5) {
      return num;
    }
    return null;
  }

  function parseValidCredit(raw) {
    if (raw === '' || raw === null || raw === undefined) return null;
    const normalized = String(raw).trim().replace(',', '.');
    if (normalized === '') return null;
    const num = Number(normalized);
    if (!Number.isFinite(num) || num <= 0) return null;
    return Math.min(num, MAX_CREDIT);
  }

  function sanitizeCreditString(raw) {
    if (raw === '' || raw === null || raw === undefined) return '';
    const str = String(raw).trim().replace(',', '.');
    const num = Number(str);
    if (!Number.isFinite(num)) return '';
    if (num < 0) return '0';
    if (num > MAX_CREDIT) return String(MAX_CREDIT);
    return str;
  }

  function loadState() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return { rows: createDefaultRows(), onlyPassed: false };
      }
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.rows) || parsed.rows.length === 0) {
        return { rows: createDefaultRows(), onlyPassed: false };
      }
      const rows = parsed.rows.map((item) => ({
        id: `r${nextId++}`,
        name: typeof item?.name === 'string' ? item.name : '',
        credit: sanitizeCreditString(item?.credit),
        grade: sanitizeGrade(item?.grade),
      }));
      return {
        rows: rows.length > 0 ? rows : createDefaultRows(),
        onlyPassed: Boolean(parsed.onlyPassed),
      };
    } catch {
      storageAvailable = false;
      return { rows: createDefaultRows(), onlyPassed: false };
    }
  }

  function saveState() {
    try {
      const payload = {
        rows: state.rows.map(({ name, credit, grade }) => ({ name, credit, grade })),
        onlyPassed: state.onlyPassed,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      storageAvailable = true;
      els.storageNote.textContent = 'Mentve a böngészőben';
    } catch {
      storageAvailable = false;
      els.storageNote.textContent = 'Mentés nem elérhető (inkognitó / tiltva)';
    }
  }

  const state = loadState();

  function syncGradeGroupVisual(gradeGroup, grade) {
    if (!gradeGroup) return;
    if (grade !== null) {
      gradeGroup.classList.add('has-grade');
      gradeGroup.classList.toggle('is-fail', grade === 1);
      gradeGroup.style.setProperty('--active-idx', String(grade - 1));
    } else {
      gradeGroup.classList.remove('has-grade', 'is-fail');
    }

    gradeGroup.querySelectorAll('.grade-btn').forEach((btn) => {
      btn.setAttribute('aria-pressed', Number(btn.dataset.grade) === grade ? 'true' : 'false');
    });
  }

  function buildRowElement(row, index, { animate = false, delayMs = 0 } = {}) {
    const rowEl = document.createElement('div');
    rowEl.className = animate ? 'course-row is-entering' : 'course-row';
    if (animate && delayMs > 0) {
      rowEl.style.animationDelay = `${delayMs}ms`;
    }
    rowEl.dataset.id = row.id;
    rowEl.setAttribute('role', 'listitem');

    // Subject name
    const nameWrap = document.createElement('div');
    nameWrap.className = 'cell-name';
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'field-input';
    nameInput.placeholder = 'Tárgy (opcionális)';
    nameInput.value = row.name;
    nameInput.setAttribute('aria-label', `${index + 1}. tárgy neve (opcionális)`);
    nameInput.dataset.field = 'name';
    nameWrap.appendChild(nameInput);

    // Credit input
    const creditWrap = document.createElement('div');
    creditWrap.className = 'cell-credit';
    const creditInput = document.createElement('input');
    creditInput.type = 'number';
    creditInput.className = 'field-input field-credit';
    creditInput.placeholder = '0';
    creditInput.min = '0';
    creditInput.max = String(MAX_CREDIT);
    creditInput.step = 'any';
    creditInput.inputMode = 'decimal';
    creditInput.value = row.credit;
    creditInput.setAttribute('aria-label', `${index + 1}. tárgy kreditje`);
    creditInput.dataset.field = 'credit';
    creditWrap.appendChild(creditInput);

    // Grade selector (1–5) with sliding pill indicator
    const gradeWrap = document.createElement('div');
    gradeWrap.className = 'grade-group cell-grade';
    gradeWrap.setAttribute('role', 'group');
    gradeWrap.setAttribute('aria-label', `${index + 1}. tárgy jegye`);

    const indicator = document.createElement('span');
    indicator.className = 'grade-indicator';
    indicator.setAttribute('aria-hidden', 'true');
    gradeWrap.appendChild(indicator);

    for (let g = 1; g <= 5; g += 1) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'grade-btn';
      btn.textContent = String(g);
      btn.dataset.grade = String(g);
      btn.setAttribute('aria-pressed', row.grade === g ? 'true' : 'false');
      btn.setAttribute('aria-label', `${index + 1}. tárgy jegye: ${g}`);
      gradeWrap.appendChild(btn);
    }

    syncGradeGroupVisual(gradeWrap, row.grade);

    // Delete button
    const delWrap = document.createElement('div');
    delWrap.className = 'cell-delete';
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'delete-btn';
    delBtn.dataset.action = 'delete';
    delBtn.setAttribute('aria-label', state.rows.length === 1 ? 'Sor mezőinek ürítése' : `${index + 1}. sor törlése`);
    delBtn.innerHTML =
      '<svg class="icon" viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
      '<path d="M4.5 4.5l7 7M11.5 4.5l-7 7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>' +
      '</svg>';
    delWrap.appendChild(delBtn);

    rowEl.append(nameWrap, creditWrap, gradeWrap, delWrap);
    return rowEl;
  }

  function renderRows({ animate = false, staggerBase = 0 } = {}) {
    const fragment = document.createDocumentFragment();
    state.rows.forEach((row, idx) => {
      const delayMs = animate ? staggerBase + Math.min(idx, 8) * 55 : 0;
      fragment.appendChild(buildRowElement(row, idx, { animate, delayMs }));
    });
    els.courseList.innerHTML = '';
    els.courseList.appendChild(fragment);
  }

  function updateRowAriaLabels() {
    const items = els.courseList.querySelectorAll('.course-row:not(.is-exiting)');
    items.forEach((rowEl, idx) => {
      const nameInput = rowEl.querySelector('[data-field="name"]');
      const creditInput = rowEl.querySelector('[data-field="credit"]');
      const gradeGroup = rowEl.querySelector('.grade-group');
      const delBtn = rowEl.querySelector('[data-action="delete"]');

      if (nameInput) nameInput.setAttribute('aria-label', `${idx + 1}. tárgy neve (opcionális)`);
      if (creditInput) creditInput.setAttribute('aria-label', `${idx + 1}. tárgy kreditje`);
      if (gradeGroup) gradeGroup.setAttribute('aria-label', `${idx + 1}. tárgy jegye`);
      if (delBtn) {
        delBtn.setAttribute('aria-label', items.length === 1 ? 'Sor mezőinek ürítése' : `${idx + 1}. sor törlése`);
      }
      rowEl.querySelectorAll('.grade-btn').forEach((btn) => {
        btn.setAttribute('aria-label', `${idx + 1}. tárgy jegye: ${btn.dataset.grade}`);
      });
    });
  }

  function updateDistributionBar(creditsByGrade, totalTakenCredits) {
    if (totalTakenCredits <= 0) {
      els.distBar.innerHTML = '';
      els.distBar.setAttribute('aria-label', 'Nincs megjeleníthető jegyadat');
      els.distSummary.textContent = 'Nincs adat';
      return;
    }

    const parts = [];
    const existing = new Map();
    els.distBar.querySelectorAll('.dist-seg').forEach((seg) => {
      existing.set(seg.dataset.grade, seg);
    });

    // Ensure segments stay in stable 5→1 order so CSS width transitions animate smoothly
    for (const g of [5, 4, 3, 2, 1]) {
      const key = String(g);
      const val = creditsByGrade[g];
      let seg = existing.get(key);

      if (val > 0) {
        const pct = (val / totalTakenCredits) * 100;
        if (!seg) {
          seg = document.createElement('div');
          seg.className = `dist-seg dist-seg-${g}`;
          seg.dataset.grade = key;
          seg.style.width = '0%';
          els.distBar.appendChild(seg);
          // Trigger transition on next frame
          requestAnimationFrame(() => {
            seg.style.width = `${pct.toFixed(2)}%`;
          });
        } else {
          seg.style.width = `${pct.toFixed(2)}%`;
        }
        seg.title = `Jegy ${g}: ${creditFmt.format(val)} kr`;
        parts.push(`${g}-es: ${creditFmt.format(val)} kr`);
      } else if (seg) {
        seg.remove();
      }
    }

    // Reorder children 5→1 if needed
    for (const g of [5, 4, 3, 2, 1]) {
      const seg = els.distBar.querySelector(`.dist-seg-${g}`);
      if (seg) els.distBar.appendChild(seg);
    }

    els.distBar.setAttribute('aria-label', parts.join(', '));
    els.distSummary.textContent = `${creditFmt.format(totalTakenCredits)} kredit elosztva`;
  }

  function calculate() {
    let validCount = 0;
    let totalTakenCredits = 0;
    let totalPassedCredits = 0;
    let passedWeightedSum = 0;

    let avgCredits = 0;
    let avgWeightedSum = 0;

    const creditsByGrade = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };

    for (const row of state.rows) {
      const credit = parseValidCredit(row.credit);
      const grade = sanitizeGrade(row.grade);
      if (credit === null || grade === null) continue;

      validCount += 1;
      totalTakenCredits += credit;
      creditsByGrade[grade] += credit;

      if (grade >= 2) {
        totalPassedCredits += credit;
        passedWeightedSum += credit * grade;
      }

      if (!state.onlyPassed || grade >= 2) {
        avgCredits += credit;
        avgWeightedSum += credit * grade;
      }
    }

    const weightedAvg = avgCredits > 0 ? avgWeightedSum / avgCredits : null;
    const creditIndex = validCount > 0 ? passedWeightedSum / CREDIT_INDEX_DIVISOR : null;

    // Status pill & toggle badge
    const nextStatusText = `${state.rows.length} sor · ${validCount} érvényes`;
    if (els.rowStatus.textContent !== nextStatusText) {
      els.rowStatus.textContent = nextStatusText;
      triggerClass(els.rowStatus, 'is-popping');
    }

    els.onlyPassedToggle.checked = state.onlyPassed;
    const nextModeText = state.onlyPassed ? 'Csak teljesített (2–5)' : 'Minden jegy (1–5)';
    if (els.modeBadge.textContent !== nextModeText) {
      els.modeBadge.textContent = nextModeText;
      els.modeBadge.classList.toggle('is-filtered', state.onlyPassed);
      triggerClass(els.modeBadge, 'is-popping');
    }

    // Output formatting with smooth tweening (never NaN or Infinity)
    if (weightedAvg !== null && Number.isFinite(weightedAvg)) {
      animateOutputValue(els.weightedAvg, 'weightedAvg', weightedAvg, avgFmt);
      const pct = Math.max(0, Math.min(100, (weightedAvg / 5) * 100));
      els.avgMeterFill.style.width = `${pct.toFixed(1)}%`;
      els.avgMeterFill.style.backgroundColor = weightedAvg < 2 ? 'var(--danger)' : 'var(--accent)';

      const excludedNote = state.onlyPassed && creditsByGrade[1] > 0
        ? `Az 1-es jegyek (${creditFmt.format(creditsByGrade[1])} kr) kihagyva.`
        : `${creditFmt.format(avgCredits)} kredit alapján számítva.`;
      els.avgNote.textContent = excludedNote;
    } else {
      animateOutputValue(els.weightedAvg, 'weightedAvg', null, avgFmt);
      els.avgMeterFill.style.width = '0%';
      els.avgNote.textContent =
        validCount > 0 && state.onlyPassed
          ? 'Csak 1-es jegy szerepel — nincs teljesített tárgy.'
          : 'Adj meg legalább egy kreditet és jegyet.';
    }

    if (validCount > 0) {
      animateOutputValue(els.creditsTaken, 'creditsTaken', totalTakenCredits, creditFmt);
      animateOutputValue(els.creditsPassed, 'creditsPassed', totalPassedCredits, creditFmt);
      animateOutputValue(els.creditIndex, 'creditIndex', creditIndex, avgFmt);
    } else {
      animateOutputValue(els.creditsTaken, 'creditsTaken', null, creditFmt);
      animateOutputValue(els.creditsPassed, 'creditsPassed', null, creditFmt);
      animateOutputValue(els.creditIndex, 'creditIndex', null, avgFmt);
    }

    updateDistributionBar(creditsByGrade, totalTakenCredits);
  }

  function findRow(id) {
    return state.rows.find((r) => r.id === id);
  }

  // Event delegation for course list inputs
  els.courseList.addEventListener('input', (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    const rowEl = target.closest('.course-row');
    if (!rowEl) return;
    const row = findRow(rowEl.dataset.id);
    if (!row) return;

    if (target.dataset.field === 'name') {
      row.name = target.value;
    } else if (target.dataset.field === 'credit') {
      const raw = target.value;
      if (raw === '') {
        row.credit = '';
      } else {
        const parsed = Number(raw.replace(',', '.'));
        if (!Number.isFinite(parsed)) {
          row.credit = '';
        } else if (parsed < 0) {
          row.credit = '0';
          target.value = '0';
        } else if (parsed > MAX_CREDIT) {
          row.credit = String(MAX_CREDIT);
          target.value = String(MAX_CREDIT);
        } else {
          row.credit = raw;
        }
      }
    }

    saveState();
    calculate();
  });

  els.courseList.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;

    const gradeBtn = target.closest('.grade-btn');
    if (gradeBtn instanceof HTMLButtonElement) {
      const rowEl = gradeBtn.closest('.course-row');
      if (!rowEl) return;
      const row = findRow(rowEl.dataset.id);
      if (!row) return;

      const selected = Number(gradeBtn.dataset.grade);
      row.grade = row.grade === selected ? null : selected;

      const gradeGroup = gradeBtn.closest('.grade-group');
      syncGradeGroupVisual(gradeGroup, row.grade);

      saveState();
      calculate();
      return;
    }

    const delBtn = target.closest('[data-action="delete"]');
    if (delBtn instanceof HTMLButtonElement) {
      const rowEl = delBtn.closest('.course-row');
      if (!rowEl || rowEl.classList.contains('is-exiting')) return;
      const id = rowEl.dataset.id;

      if (state.rows.length <= 1) {
        const onlyRow = state.rows[0];
        onlyRow.name = '';
        onlyRow.credit = '';
        onlyRow.grade = null;

        const nameInput = rowEl.querySelector('[data-field="name"]');
        const creditInput = rowEl.querySelector('[data-field="credit"]');
        const gradeGroup = rowEl.querySelector('.grade-group');
        if (nameInput instanceof HTMLInputElement) nameInput.value = '';
        if (creditInput instanceof HTMLInputElement) creditInput.value = '';
        syncGradeGroupVisual(gradeGroup, null);
        triggerClass(rowEl, 'is-clearing');
        if (nameInput instanceof HTMLInputElement) nameInput.focus();

        saveState();
        calculate();
      } else {
        const idx = state.rows.findIndex((r) => r.id === id);
        if (idx !== -1) {
          state.rows.splice(idx, 1);
          saveState();
          calculate();

          if (prefersReducedMotion) {
            rowEl.remove();
            updateRowAriaLabels();
          } else {
            rowEl.classList.add('is-exiting');
            rowEl.addEventListener(
              'animationend',
              () => {
                rowEl.remove();
                updateRowAriaLabels();
              },
              { once: true }
            );
          }
        }
      }
    }
  });

  // Add new row with entrance animation
  els.addRowBtn.addEventListener('click', () => {
    const newRow = createEmptyRow();
    state.rows.push(newRow);
    const rowEl = buildRowElement(newRow, state.rows.length - 1, { animate: true });
    els.courseList.appendChild(rowEl);
    updateRowAriaLabels();
    saveState();
    calculate();

    rowEl.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion ? 'auto' : 'smooth' });
    const nameInput = rowEl.querySelector('[data-field="name"]');
    if (nameInput instanceof HTMLInputElement) nameInput.focus();
  });

  // Toggle "Csak teljesített (2–5)"
  els.onlyPassedToggle.addEventListener('change', () => {
    state.onlyPassed = els.onlyPassedToggle.checked;
    saveState();
    calculate();
  });

  // Reset all data and clear localStorage with fresh row cascade
  els.resetBtn.addEventListener('click', () => {
    state.rows = createDefaultRows();
    state.onlyPassed = false;
    try {
      window.localStorage.removeItem(STORAGE_KEY);
      storageAvailable = true;
      els.storageNote.textContent = 'Állapot törölve';
      triggerClass(els.storageNote, 'is-popping');
    } catch {
      storageAvailable = false;
      els.storageNote.textContent = 'Mentés nem elérhető';
    }
    renderRows({ animate: true, staggerBase: 0 });
    calculate();
    const firstInput = els.courseList.querySelector('[data-field="name"]');
    if (firstInput instanceof HTMLInputElement) firstInput.focus();
  });

  // Initial staggered render
  if (!storageAvailable) {
    els.storageNote.textContent = 'Mentés nem elérhető (inkognitó / tiltva)';
  }
  renderRows({ animate: true, staggerBase: 220 });
  calculate();
})();
