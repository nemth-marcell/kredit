(() => {
  'use strict';

  const STORAGE_KEY = 'turen_mini_gpa_v1';
  const DEFAULT_ROW_COUNT = 3;
  const MAX_CREDIT = 30;
  const DEFAULT_CREDIT_INDEX_DIVISOR = 30;
  const MIN_DIVISOR = 1;
  const MAX_DIVISOR = 300;
  const EXPORT_HEADER = 'Turen kredit';
  const EXPORT_SEPARATOR = '----------------------------------------';
  const EXPORT_MAGIC = [0x54, 0x4b]; // "TK"
  const EXPORT_VERSION = 0x01;
  const EXPORT_KEY = [0x7a, 0x3f, 0xc1, 0x56, 0x9b, 0x2d, 0xe4, 0x18, 0x63, 0xa9, 0x4e, 0xd2];
  const EXPORT_SALT_MASK = 0x5a;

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
    creditIndexCard: document.getElementById('credit-index-card'),
    creditDivisorInput: document.getElementById('credit-divisor-input'),
    rowStatus: document.getElementById('row-status'),
    modeBadge: document.getElementById('mode-badge'),
    avgNote: document.getElementById('avg-note'),
    storageNote: document.getElementById('storage-note'),
    distBar: document.getElementById('dist-bar'),
    distSummary: document.getElementById('dist-summary'),
    // Transfer modal elements
    openExportBtn: document.getElementById('open-export-btn'),
    openImportBtn: document.getElementById('open-import-btn'),
    modal: document.getElementById('transfer-modal'),
    modalCloseBtn: document.getElementById('modal-close-btn'),
    modalTabs: document.querySelector('.modal-tabs'),
    tabExport: document.getElementById('tab-export'),
    tabImport: document.getElementById('tab-import'),
    panelExport: document.getElementById('panel-export'),
    panelImport: document.getElementById('panel-import'),
    exportRowsChip: document.getElementById('export-rows-chip'),
    exportValidChip: document.getElementById('export-valid-chip'),
    exportDivChip: document.getElementById('export-div-chip'),
    exportFilename: document.getElementById('export-filename'),
    exportBadge: document.getElementById('export-badge'),
    exportPreview: document.getElementById('export-preview'),
    codePreviewWrap: document.getElementById('code-preview-wrap'),
    exportCopiedOverlay: document.getElementById('export-copied-overlay'),
    copyExportBtn: document.getElementById('copy-export-btn'),
    downloadExportBtn: document.getElementById('download-export-btn'),
    importFileInput: document.getElementById('import-file-input'),
    importDropzone: document.getElementById('import-dropzone'),
    importTextarea: document.getElementById('import-textarea'),
    importFeedback: document.getElementById('import-feedback'),
    importSuccessView: document.getElementById('import-success-view'),
    importSuccessSummary: document.getElementById('import-success-summary'),
    modalSheet: document.querySelector('.modal-sheet'),
    pasteClipboardBtn: document.getElementById('paste-clipboard-btn'),
    applyImportBtn: document.getElementById('apply-import-btn'),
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

  function sanitizeDivisor(raw) {
    if (raw === '' || raw === null || raw === undefined) return DEFAULT_CREDIT_INDEX_DIVISOR;
    const num = Number(String(raw).trim().replace(',', '.'));
    if (!Number.isFinite(num) || num < MIN_DIVISOR) return DEFAULT_CREDIT_INDEX_DIVISOR;
    return Math.min(num, MAX_DIVISOR);
  }

  function loadState() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return { rows: createDefaultRows(), onlyPassed: false, creditDivisor: DEFAULT_CREDIT_INDEX_DIVISOR };
      }
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.rows) || parsed.rows.length === 0) {
        return { rows: createDefaultRows(), onlyPassed: false, creditDivisor: DEFAULT_CREDIT_INDEX_DIVISOR };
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
        creditDivisor: sanitizeDivisor(parsed.creditDivisor),
      };
    } catch {
      storageAvailable = false;
      return { rows: createDefaultRows(), onlyPassed: false, creditDivisor: DEFAULT_CREDIT_INDEX_DIVISOR };
    }
  }

  function saveState() {
    try {
      const payload = {
        rows: state.rows.map(({ name, credit, grade }) => ({ name, credit, grade })),
        onlyPassed: state.onlyPassed,
        creditDivisor: state.creditDivisor,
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

    const divisor = state.creditDivisor > 0 ? state.creditDivisor : DEFAULT_CREDIT_INDEX_DIVISOR;
    const weightedAvg = avgCredits > 0 ? avgWeightedSum / avgCredits : null;
    const creditIndex = validCount > 0 ? passedWeightedSum / divisor : null;

    if (els.creditIndexCard) {
      els.creditIndexCard.title = `Kreditindex = Σ(teljesített kredit × jegy) / ${creditFmt.format(divisor)}`;
    }
    if (els.creditDivisorInput && document.activeElement !== els.creditDivisorInput) {
      els.creditDivisorInput.value = String(divisor);
    }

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

  // Editable Kreditindex divisor
  if (els.creditDivisorInput) {
    els.creditDivisorInput.addEventListener('input', () => {
      const raw = els.creditDivisorInput.value.trim().replace(',', '.');
      if (raw === '') return;
      const num = Number(raw);
      if (!Number.isFinite(num) || num <= 0) return;
      state.creditDivisor = Math.min(Math.max(num, MIN_DIVISOR), MAX_DIVISOR);
      if (num > MAX_DIVISOR) els.creditDivisorInput.value = String(MAX_DIVISOR);
      saveState();
      calculate();
    });

    els.creditDivisorInput.addEventListener('blur', () => {
      const sanitized = sanitizeDivisor(els.creditDivisorInput.value);
      state.creditDivisor = sanitized;
      els.creditDivisorInput.value = String(sanitized);
      saveState();
      calculate();
    });
  }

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
    state.creditDivisor = DEFAULT_CREDIT_INDEX_DIVISOR;
    if (els.creditDivisorInput) els.creditDivisorInput.value = String(DEFAULT_CREDIT_INDEX_DIVISOR);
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

  // ------------------------------------------------------------------
  // Export / Import (.md armored encoding — client-side obfuscation)
  // ------------------------------------------------------------------
  function fnv1a32(bytes) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < bytes.length; i += 1) {
      hash ^= bytes[i];
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash >>> 0;
  }

  function rotLeft8(byte, shift) {
    const s = shift & 7;
    return ((byte << s) | (byte >>> (8 - s))) & 0xff;
  }

  function rotRight8(byte, shift) {
    const s = shift & 7;
    return ((byte >>> s) | (byte << (8 - s))) & 0xff;
  }

  function bytesToBase64(bytes) {
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }

  function base64ToBytes(b64) {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  function randomSalt(length = 6) {
    const out = new Uint8Array(length);
    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      window.crypto.getRandomValues(out);
    } else {
      for (let i = 0; i < length; i += 1) {
        out[i] = Math.floor(Math.random() * 256);
      }
    }
    return out;
  }

  function wrapLines(str, width = 56) {
    const lines = [];
    for (let i = 0; i < str.length; i += width) {
      lines.push(str.slice(i, i + width));
    }
    return lines.join('\n');
  }

  function encodeExportDocument() {
    const payloadObj = {
      v: 1,
      r: state.rows.map(({ name, credit, grade }) => ({
        n: name,
        c: credit,
        g: grade,
      })),
      p: state.onlyPassed ? 1 : 0,
      d: state.creditDivisor,
    };

    const jsonBytes = new TextEncoder().encode(JSON.stringify(payloadObj));
    const checksum = fnv1a32(jsonBytes);
    const salt = randomSalt(6);

    const inner = new Uint8Array(2 + 1 + 4 + jsonBytes.length);
    inner[0] = EXPORT_MAGIC[0];
    inner[1] = EXPORT_MAGIC[1];
    inner[2] = EXPORT_VERSION;
    inner[3] = (checksum >>> 24) & 0xff;
    inner[4] = (checksum >>> 16) & 0xff;
    inner[5] = (checksum >>> 8) & 0xff;
    inner[6] = checksum & 0xff;
    inner.set(jsonBytes, 7);

    const encoded = new Uint8Array(salt.length + inner.length);
    for (let i = 0; i < salt.length; i += 1) {
      encoded[i] = salt[i] ^ EXPORT_SALT_MASK ^ ((i * 31) & 0xff);
    }

    for (let i = 0; i < inner.length; i += 1) {
      const k = EXPORT_KEY[i % EXPORT_KEY.length] ^ salt[i % salt.length] ^ ((i * 13 + 7) & 0xff);
      const mixed = inner[i] ^ k;
      encoded[salt.length + i] = rotLeft8(mixed, (i % 7) + 1);
    }

    const armored = wrapLines(bytesToBase64(encoded), 56);
    return `${EXPORT_HEADER}\n${EXPORT_SEPARATOR}\n${armored}\n`;
  }

  function decodeImportDocument(rawText) {
    if (typeof rawText !== 'string') {
      throw new Error('Üres vagy érvénytelen tartalom.');
    }

    const normalized = rawText.replace(/\r\n?/g, '\n').trim();
    const lines = normalized.split('\n');
    if (lines.length < 3) {
      throw new Error('Hiányos fájlformátum. A fejléc után egy elválasztó sor és a kódolt blokk szükséges.');
    }

    if (lines[0].trim().toLowerCase() !== EXPORT_HEADER.toLowerCase()) {
      throw new Error('Hibás fejléc: az első sornak „Turen kredit”-nek kell lennie.');
    }

    if (!/^-+$/.test(lines[1].trim()) || lines[1].trim().length < 3) {
      throw new Error('Hiányzik a „-” elválasztó sor a fejléc alatt.');
    }

    const b64 = lines.slice(2).join('').replace(/\s+/g, '');
    if (!b64) {
      throw new Error('Nem található kódolt adat a fájlban.');
    }

    let encoded;
    try {
      encoded = base64ToBytes(b64);
    } catch {
      throw new Error('A kódolt adat sérült vagy érvénytelen Base64 formátumú.');
    }

    const saltLen = 6;
    if (encoded.length < saltLen + 7 + 2) {
      throw new Error('A kódolt blokk túl rövid vagy sérült.');
    }

    const salt = new Uint8Array(saltLen);
    for (let i = 0; i < saltLen; i += 1) {
      salt[i] = encoded[i] ^ EXPORT_SALT_MASK ^ ((i * 31) & 0xff);
    }

    const inner = new Uint8Array(encoded.length - saltLen);
    for (let i = 0; i < inner.length; i += 1) {
      const unrot = rotRight8(encoded[saltLen + i], (i % 7) + 1);
      const k = EXPORT_KEY[i % EXPORT_KEY.length] ^ salt[i % salt.length] ^ ((i * 13 + 7) & 0xff);
      inner[i] = unrot ^ k;
    }

    if (inner[0] !== EXPORT_MAGIC[0] || inner[1] !== EXPORT_MAGIC[1] || inner[2] !== EXPORT_VERSION) {
      throw new Error('Ismeretlen vagy sérült Turen kredit kód.');
    }

    const expectedChecksum =
      ((inner[3] << 24) | (inner[4] << 16) | (inner[5] << 8) | inner[6]) >>> 0;
    const jsonBytes = inner.slice(7);
    const actualChecksum = fnv1a32(jsonBytes);
    if (expectedChecksum !== actualChecksum) {
      throw new Error('Az ellenőrzőösszeg nem egyezik — a fájl módosult vagy sérült.');
    }

    let parsed;
    try {
      parsed = JSON.parse(new TextDecoder().decode(jsonBytes));
    } catch {
      throw new Error('A dekódolt adat nem olvasható.');
    }

    if (!parsed || !Array.isArray(parsed.r) || parsed.r.length === 0) {
      throw new Error('A mentett fájl nem tartalmaz tantárgy sorokat.');
    }

    const rows = parsed.r.map((item) => ({
      id: `r${nextId++}`,
      name: typeof item?.n === 'string' ? item.n : '',
      credit: sanitizeCreditString(item?.c),
      grade: sanitizeGrade(item?.g),
    }));

    return {
      rows,
      onlyPassed: Boolean(parsed.p),
      creditDivisor: sanitizeDivisor(parsed.d),
    };
  }

  let currentExportDoc = '';
  let lastFocusedEl = null;
  let importSuccessTimer = null;

  function clearImportSuccessState() {
    if (importSuccessTimer) {
      window.clearTimeout(importSuccessTimer);
      importSuccessTimer = null;
    }
    els.modalSheet.classList.remove('is-import-success');
    els.importSuccessView.hidden = true;
    els.importSuccessView.classList.remove('is-running');
  }

  function resetCopiedOverlay() {
    els.codePreviewWrap.classList.remove('is-copied');
    els.exportCopiedOverlay.hidden = true;
    els.exportBadge.textContent = 'Kódolt blokk';
  }

  function getExportFilename() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `turen-kredit-${y}-${m}-${d}.md`;
  }

  function refreshExportPreview() {
    resetCopiedOverlay();
    currentExportDoc = encodeExportDocument();
    const validCount = state.rows.filter(
      (r) => parseValidCredit(r.credit) !== null && sanitizeGrade(r.grade) !== null
    ).length;

    els.exportRowsChip.textContent = `${state.rows.length} sor`;
    els.exportValidChip.textContent = `${validCount} érvényes`;
    els.exportDivChip.textContent = `Osztó: ${creditFmt.format(state.creditDivisor)}`;
    els.exportFilename.textContent = getExportFilename();
    els.exportPreview.textContent = currentExportDoc;

    triggerClass(els.codePreviewWrap, 'is-shimmering');
  }

  function setActiveModalTab(tabName) {
    const isExport = tabName === 'export';
    els.modalTabs.dataset.active = isExport ? 'export' : 'import';
    els.tabExport.setAttribute('aria-selected', isExport ? 'true' : 'false');
    els.tabImport.setAttribute('aria-selected', isExport ? 'false' : 'true');
    els.panelExport.hidden = !isExport;
    els.panelImport.hidden = isExport;

    if (isExport) {
      refreshExportPreview();
    } else {
      clearImportFeedback();
    }
  }

  function openTransferModal(tabName = 'export') {
    clearImportSuccessState();
    lastFocusedEl = document.activeElement;
    els.modal.classList.remove('is-closing');
    els.modal.hidden = false;
    setActiveModalTab(tabName);
    if (tabName === 'export') {
      els.downloadExportBtn.focus();
    } else {
      els.importDropzone.focus();
    }
  }

  function closeTransferModal() {
    if (els.modal.hidden || els.modal.classList.contains('is-closing')) return;
    if (importSuccessTimer) {
      window.clearTimeout(importSuccessTimer);
      importSuccessTimer = null;
    }
    if (prefersReducedMotion) {
      els.modal.hidden = true;
      clearImportSuccessState();
      if (lastFocusedEl instanceof HTMLElement) lastFocusedEl.focus();
      return;
    }
    els.modal.classList.add('is-closing');
    els.modal.addEventListener(
      'animationend',
      () => {
        els.modal.hidden = true;
        els.modal.classList.remove('is-closing');
        clearImportSuccessState();
        if (lastFocusedEl instanceof HTMLElement) lastFocusedEl.focus();
      },
      { once: true }
    );
  }

  function flashButtonDone(btn, tempLabel) {
    const labelSpan = btn.querySelector('span');
    if (!labelSpan) return;
    const orig = labelSpan.dataset.origLabel || labelSpan.textContent;
    labelSpan.dataset.origLabel = orig;
    labelSpan.textContent = tempLabel;
    btn.classList.add('is-done');
    window.clearTimeout(Number(btn.dataset.resetTimer || 0));
    const timer = window.setTimeout(() => {
      labelSpan.textContent = orig;
      btn.classList.remove('is-done');
    }, 1700);
    btn.dataset.resetTimer = String(timer);
  }

  function clearImportFeedback() {
    els.importFeedback.hidden = true;
    els.importFeedback.className = 'import-feedback';
    els.importFeedback.innerHTML = '';
  }

  function showImportFeedback(type, message) {
    els.importFeedback.hidden = false;
    els.importFeedback.className = `import-feedback ${type === 'success' ? 'is-success' : 'is-error'}`;
    triggerClass(els.importFeedback, type === 'success' ? 'is-success' : 'is-error');
    const iconSvg =
      type === 'success'
        ? '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 4.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'
        : '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="6" stroke="currentColor" stroke-width="1.4"/><path d="M8 5v3.5M8 11h.01" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
    const textSpan = document.createElement('span');
    textSpan.textContent = message;
    els.importFeedback.innerHTML = iconSvg;
    els.importFeedback.appendChild(textSpan);
  }

  function applyImportedText(rawText) {
    try {
      const imported = decodeImportDocument(rawText);
      state.rows = imported.rows;
      state.onlyPassed = imported.onlyPassed;
      state.creditDivisor = imported.creditDivisor;
      if (els.creditDivisorInput) {
        els.creditDivisorInput.value = String(imported.creditDivisor);
      }

      saveState();
      renderRows({ animate: true, staggerBase: 0 });
      calculate();

      els.storageNote.textContent = 'Importálva és mentve';
      triggerClass(els.storageNote, 'is-popping');
      clearImportFeedback();
      els.importTextarea.value = '';

      // Show sleek centered success screen and auto-close modal
      els.importSuccessSummary.textContent = `${imported.rows.length} tantárgy betöltve · osztó: ${creditFmt.format(imported.creditDivisor)}`;
      els.modalSheet.classList.add('is-import-success');
      els.importSuccessView.hidden = false;
      triggerClass(els.importSuccessView, 'is-running');

      if (importSuccessTimer) window.clearTimeout(importSuccessTimer);
      importSuccessTimer = window.setTimeout(() => {
        importSuccessTimer = null;
        closeTransferModal();
      }, 1800);
    } catch (err) {
      showImportFeedback('error', err instanceof Error ? err.message : 'Sikertelen importálás.');
    }
  }

  function handleImportFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      els.importTextarea.value = text;
      applyImportedText(text);
    };
    reader.onerror = () => {
      showImportFeedback('error', 'Nem sikerült beolvasni a fájlt.');
    };
    reader.readAsText(file, 'utf-8');
  }

  // Wire modal triggers
  els.openExportBtn.addEventListener('click', () => openTransferModal('export'));
  els.openImportBtn.addEventListener('click', () => openTransferModal('import'));
  els.modalCloseBtn.addEventListener('click', closeTransferModal);
  els.tabExport.addEventListener('click', () => setActiveModalTab('export'));
  els.tabImport.addEventListener('click', () => setActiveModalTab('import'));

  els.modal.addEventListener('click', (event) => {
    if (event.target === els.modal) closeTransferModal();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !els.modal.hidden) {
      closeTransferModal();
    }
  });

  // Export actions (keep currentExportDoc stable — never regenerate on copy/download)
  els.downloadExportBtn.addEventListener('click', () => {
    if (!currentExportDoc) {
      currentExportDoc = encodeExportDocument();
      els.exportPreview.textContent = currentExportDoc;
    }
    const filename = getExportFilename();
    const blob = new Blob([currentExportDoc], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    flashButtonDone(els.downloadExportBtn, 'Letöltve!');
  });

  function copyWithTextareaFallback(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.left = '-9999px';
    ta.style.width = '1px';
    ta.style.height = '1px';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    const host = els.modalSheet || document.body;
    host.appendChild(ta);
    const prevFocus = document.activeElement;
    ta.focus({ preventScroll: true });
    ta.select();
    ta.setSelectionRange(0, text.length);
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    if (prevFocus instanceof HTMLElement) {
      prevFocus.focus({ preventScroll: true });
    }
    return ok;
  }

  async function copyTextToClipboard(text) {
    // Try synchronous textarea copy inside the direct click gesture first
    // (reliable across file://, HTTP, Safari, and embedded webviews/iframes)
    let copied = copyWithTextareaFallback(text);

    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch {
        // Keep result of synchronous fallback
      }
    }

    return copied;
  }

  els.copyExportBtn.addEventListener('click', async () => {
    if (!currentExportDoc) {
      currentExportDoc = encodeExportDocument();
      els.exportPreview.textContent = currentExportDoc;
    }

    const copied = await copyTextToClipboard(currentExportDoc);

    if (copied) {
      // Hide the code text and show centered "Sikeres másolás" without regenerating
      els.codePreviewWrap.classList.add('is-copied');
      els.exportCopiedOverlay.hidden = false;
      els.exportBadge.textContent = 'Másolva';
      flashButtonDone(els.copyExportBtn, 'Másolva!');
    } else {
      // Keep the code visible and selected so user can press Ctrl/Cmd+C
      resetCopiedOverlay();
      const range = document.createRange();
      range.selectNodeContents(els.exportPreview);
      const sel = window.getSelection();
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(range);
      }
      els.exportBadge.textContent = 'Kijelölve';
      flashButtonDone(els.copyExportBtn, 'Ctrl/Cmd + C');
    }
  });

  // Import actions
  els.importDropzone.addEventListener('click', () => {
    els.importFileInput.value = '';
    els.importFileInput.click();
  });

  els.importFileInput.addEventListener('change', () => {
    const file = els.importFileInput.files && els.importFileInput.files[0];
    if (file) handleImportFile(file);
  });

  ['dragenter', 'dragover'].forEach((evt) => {
    els.importDropzone.addEventListener(evt, (event) => {
      event.preventDefault();
      els.importDropzone.classList.add('is-dragover');
    });
  });

  ['dragleave', 'drop'].forEach((evt) => {
    els.importDropzone.addEventListener(evt, (event) => {
      event.preventDefault();
      els.importDropzone.classList.remove('is-dragover');
    });
  });

  els.importDropzone.addEventListener('drop', (event) => {
    const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
    if (file) handleImportFile(file);
  });

  els.pasteClipboardBtn.addEventListener('click', async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        els.importTextarea.value = text;
        applyImportedText(text);
      } else {
        showImportFeedback('error', 'A vágólap üres.');
      }
    } catch {
      els.importTextarea.focus();
      showImportFeedback('error', 'A böngésző nem engedte a vágólap olvasását — illeszd be Ctrl/Cmd+V-vel.');
    }
  });

  els.applyImportBtn.addEventListener('click', () => {
    applyImportedText(els.importTextarea.value);
  });

  // Initial staggered render
  if (!storageAvailable) {
    els.storageNote.textContent = 'Mentés nem elérhető (inkognitó / tiltva)';
  }
  renderRows({ animate: true, staggerBase: 220 });
  calculate();
})();
