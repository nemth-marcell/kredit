(() => {
  'use strict';

  const STORAGE_KEY = 'turen_mini_gpa_v1';
  const DEFAULT_ROW_COUNT = 3;
  const MAX_CREDIT = 30;
  const CREDIT_INDEX_DIVISOR = 30;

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

  function buildRowElement(row, index) {
    const rowEl = document.createElement('div');
    rowEl.className = 'course-row';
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

    // Grade selector (1–5)
    const gradeWrap = document.createElement('div');
    gradeWrap.className = 'grade-group cell-grade';
    gradeWrap.setAttribute('role', 'group');
    gradeWrap.setAttribute('aria-label', `${index + 1}. tárgy jegye`);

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

  function renderRows() {
    const fragment = document.createDocumentFragment();
    state.rows.forEach((row, idx) => {
      fragment.appendChild(buildRowElement(row, idx));
    });
    els.courseList.innerHTML = '';
    els.courseList.appendChild(fragment);
  }

  function updateRowAriaLabels() {
    const items = els.courseList.querySelectorAll('.course-row');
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
    els.rowStatus.textContent = `${state.rows.length} sor · ${validCount} érvényes`;
    els.onlyPassedToggle.checked = state.onlyPassed;
    els.modeBadge.textContent = state.onlyPassed ? 'Csak teljesített (2–5)' : 'Minden jegy (1–5)';
    els.modeBadge.classList.toggle('is-filtered', state.onlyPassed);

    // Output formatting (never NaN or Infinity)
    if (weightedAvg !== null && Number.isFinite(weightedAvg)) {
      els.weightedAvg.textContent = avgFmt.format(weightedAvg);
      const excludedNote = state.onlyPassed && creditsByGrade[1] > 0
        ? `Az 1-es jegyek (${creditFmt.format(creditsByGrade[1])} kr) kihagyva.`
        : `${creditFmt.format(avgCredits)} kredit alapján számítva.`;
      els.avgNote.textContent = excludedNote;
    } else {
      els.weightedAvg.textContent = '—';
      els.avgNote.textContent =
        validCount > 0 && state.onlyPassed
          ? 'Csak 1-es jegy szerepel — nincs teljesített tárgy.'
          : 'Adj meg legalább egy kreditet és jegyet.';
    }

    if (validCount > 0) {
      els.creditsTaken.textContent = creditFmt.format(totalTakenCredits);
      els.creditsPassed.textContent = creditFmt.format(totalPassedCredits);
      els.creditIndex.textContent =
        creditIndex !== null && Number.isFinite(creditIndex) ? avgFmt.format(creditIndex) : '—';
    } else {
      els.creditsTaken.textContent = '—';
      els.creditsPassed.textContent = '—';
      els.creditIndex.textContent = '—';
    }

    // Distribution bar
    els.distBar.innerHTML = '';
    if (totalTakenCredits > 0) {
      const parts = [];
      for (const g of [5, 4, 3, 2, 1]) {
        const val = creditsByGrade[g];
        if (val > 0) {
          const pct = (val / totalTakenCredits) * 100;
          const seg = document.createElement('div');
          seg.className = `dist-seg dist-seg-${g}`;
          seg.style.width = `${pct.toFixed(2)}%`;
          seg.title = `Jegy ${g}: ${creditFmt.format(val)} kr`;
          els.distBar.appendChild(seg);
          parts.push(`${g}-es: ${creditFmt.format(val)} kr`);
        }
      }
      els.distBar.setAttribute('aria-label', parts.join(', '));
      els.distSummary.textContent = `${creditFmt.format(totalTakenCredits)} kredit elosztva`;
    } else {
      els.distBar.setAttribute('aria-label', 'Nincs megjeleníthető jegyadat');
      els.distSummary.textContent = 'Nincs adat';
    }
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

      rowEl.querySelectorAll('.grade-btn').forEach((btn) => {
        btn.setAttribute('aria-pressed', Number(btn.dataset.grade) === row.grade ? 'true' : 'false');
      });

      saveState();
      calculate();
      return;
    }

    const delBtn = target.closest('[data-action="delete"]');
    if (delBtn instanceof HTMLButtonElement) {
      const rowEl = delBtn.closest('.course-row');
      if (!rowEl) return;
      const id = rowEl.dataset.id;

      if (state.rows.length <= 1) {
        const onlyRow = state.rows[0];
        onlyRow.name = '';
        onlyRow.credit = '';
        onlyRow.grade = null;
        renderRows();
        const firstInput = els.courseList.querySelector('[data-field="name"]');
        if (firstInput instanceof HTMLInputElement) firstInput.focus();
      } else {
        const idx = state.rows.findIndex((r) => r.id === id);
        if (idx !== -1) {
          state.rows.splice(idx, 1);
          rowEl.remove();
          updateRowAriaLabels();
        }
      }

      saveState();
      calculate();
    }
  });

  // Add new row
  els.addRowBtn.addEventListener('click', () => {
    const newRow = createEmptyRow();
    state.rows.push(newRow);
    const rowEl = buildRowElement(newRow, state.rows.length - 1);
    els.courseList.appendChild(rowEl);
    updateRowAriaLabels();
    saveState();
    calculate();

    rowEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    const nameInput = rowEl.querySelector('[data-field="name"]');
    if (nameInput instanceof HTMLInputElement) nameInput.focus();
  });

  // Toggle "Csak teljesített (2–5)"
  els.onlyPassedToggle.addEventListener('change', () => {
    state.onlyPassed = els.onlyPassedToggle.checked;
    saveState();
    calculate();
  });

  // Reset all data and clear localStorage
  els.resetBtn.addEventListener('click', () => {
    state.rows = createDefaultRows();
    state.onlyPassed = false;
    try {
      window.localStorage.removeItem(STORAGE_KEY);
      storageAvailable = true;
      els.storageNote.textContent = 'Állapot törölve';
    } catch {
      storageAvailable = false;
      els.storageNote.textContent = 'Mentés nem elérhető';
    }
    renderRows();
    calculate();
    const firstInput = els.courseList.querySelector('[data-field="name"]');
    if (firstInput instanceof HTMLInputElement) firstInput.focus();
  });

  // Initial render
  if (!storageAvailable) {
    els.storageNote.textContent = 'Mentés nem elérhető (inkognitó / tiltva)';
  }
  renderRows();
  calculate();
})();
