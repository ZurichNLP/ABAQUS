function parseCSV(text) {
  const lines = text.trim().split(/\r?\n/).filter(l => l.trim().length > 0);
  if (lines.length < 2) throw new Error('CSV needs a header row plus at least one data row.');
  const header = lines[0].split(',').map(h => h.trim().toLowerCase());

  const findCol = (...names) => {
    for (const n of names) {
      const idx = header.indexOf(n);
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const iso3Idx = findCol('iso3', 'iso639_3', 'iso');
  const nameIdx = findCol('glottocode', 'language', 'name');
  const grammarsIdx = findCol('grammars', 'grammar');
  const dictIdx = findCol('dictionaries', 'dictionary');
  const corporaIdx = findCol('corpora');
  const modelsIdx = findCol('models');
  const benchIdx = findCol('benchmarks');
  const parallelIdx = findCol('parallel_score', 'parallel');
  const populationIdx = header.indexOf('population');

  if (iso3Idx === -1) throw new Error('Could not find an "iso3" column in the CSV header.');

  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = lines[i].split(',').map(c => c.trim());
    if (cells.length < 2) continue;
    rows.push({
      iso3: cells[iso3Idx] || '',
      name: nameIdx !== -1 ? cells[nameIdx] : cells[iso3Idx],
      grammars: grammarsIdx !== -1 ? Number(cells[grammarsIdx]) || 0 : 0,
      dictionaries: dictIdx !== -1 ? Number(cells[dictIdx]) || 0 : 0,
      corpora: corporaIdx !== -1 ? Number(cells[corporaIdx]) || 0 : 0,
      models: modelsIdx !== -1 ? Number(cells[modelsIdx]) || 0 : 0,
      benchmarks: benchIdx !== -1 ? Number(cells[benchIdx]) || 0 : 0,
      parallel: parallelIdx !== -1 ? Number(cells[parallelIdx]) || 0 : 0,
      population: populationIdx !== -1 && cells[populationIdx] ? Number(cells[populationIdx]) : null,
    });
  }
  if (rows.length === 0) throw new Error('No valid data rows found.');
  return rows;
}

// ---------------- Score computation ----------------
function computeScore(row, w) {
  const totalWeight = Object.values(w).reduce((a, b) => a + b, 0);
  if (totalWeight <= 0) return 0;

  let weightedSum = 0;
  const countDims = { Grammars: row.grammars, Dictionaries: row.dictionaries, Corpora: row.corpora, Models: row.models, Benchmarks: row.benchmarks };
  for (const key in countDims) {
    const normalized = Math.min(1, Math.log1p(countDims[key]) / Math.log1p(MAXIMA[key]));
    weightedSum += normalized * w[key];
  }
  const parallelNormalized = Math.min(1, Math.max(0, row.parallel / 100));
  weightedSum += parallelNormalized * w.Parallel;

  return Math.round((weightedSum / totalWeight) * 10000) / 100;
}

// ---------------- Rendering: sliders ----------------
function renderSliders() {
  const container = document.getElementById('sliderContainer');
  container.innerHTML = '';
  Object.keys(DEFAULT_WEIGHTS).forEach(dim => {
    const row = document.createElement('div');
    row.className = 'slider-row';
    row.innerHTML = `
      <div class="slider-top">
        <span class="name">${dim === 'Parallel' ? 'Parallel Data' : dim}</span>
        <span class="val" id="val-${dim}">${weights[dim]}</span>
      </div>
      <input type="range" min="0" max="10" step="1" value="${weights[dim]}" id="slider-${dim}">
    `;
    container.appendChild(row);
  });

  Object.keys(DEFAULT_WEIGHTS).forEach(dim => {
    const slider = document.getElementById(`slider-${dim}`);
    slider.addEventListener('input', (e) => {
      weights[dim] = Number(e.target.value);
      document.getElementById(`val-${dim}`).textContent = weights[dim];
      renderSpectrum(); // cheap — updates immediately for responsive feel
      syncPresetDropdown(); 
      debouncedHeavyRender(); // table + long-tail chart are expensive at large N — debounced
    });
  });
 
}

// ---------------- Rendering: spectrum bar ----------------
function renderSpectrum() {
  const bar = document.getElementById('spectrumBar');
  const legend = document.getElementById('spectrumLegend');
  const total = Object.values(weights).reduce((a, b) => a + b, 0);
  document.getElementById('totalWeightLabel').textContent = `Total weight: ${total}`;

  bar.innerHTML = '';
  legend.innerHTML = '';

  if (total === 0) {
    bar.innerHTML = '<div style="width:100%;display:flex;align-items:center;justify-content:center;color:var(--ink-soft);font-family:\'IBM Plex Mono\',monospace;font-size:12px;">All weights are zero</div>';
    return;
  }

  Object.keys(weights).forEach(dim => {
    const pct = (weights[dim] / total) * 100;
    if (pct <= 0) return;
    const seg = document.createElement('div');
    seg.className = 'spectrum-seg';
    seg.style.width = pct + '%';
    seg.style.background = DIMENSION_COLORS[dim];
    seg.innerHTML = pct > 8 ? `<span>${pct.toFixed(0)}%</span>` : '';
    bar.appendChild(seg);

    const legendItem = document.createElement('div');
    legendItem.className = 'legend-item';
    legendItem.innerHTML = `<span class="legend-swatch" style="background:${DIMENSION_COLORS[dim]}"></span>${dim === 'Parallel' ? 'Parallel Data' : dim} — ${pct.toFixed(1)}%`;
    legend.appendChild(legendItem);
  });
}

// ---------------- Calculation Approach tab ----------------
function renderCalculationTab() {
  const tbody = document.querySelector('#calcWeightsTable tbody');
  if (!tbody) return;
  tbody.innerHTML = Object.keys(weights).map(dim => {
    const label = dim === 'Parallel' ? 'Parallel Data' : dim;
    const maxLabel = dim === 'Parallel' ? '—' : MAXIMA[dim];
    const normLabel = dim === 'Parallel' ? 'Linear (÷100)' : 'Log-compressed';
    return `<tr><td>${label}</td><td>${weights[dim]}</td><td>${maxLabel}</td><td>${normLabel}</td></tr>`;
  }).join('');
}

// ---------------- Rendering: table ----------------
const COLUMNS = [
  { key: 'iso3', label: 'ISO3' },
  { key: 'name', label: 'Language' },
  { key: 'score', label: 'Score' },
  { key: 'grammars', label: 'Gram.' },
  { key: 'dictionaries', label: 'Dict.' },
  { key: 'corpora', label: 'Corp.' },
  { key: 'models', label: 'Mod.' },
  { key: 'benchmarks', label: 'Bench.' },
  { key: 'parallel', label: 'Parallel' }
];

function renderTableHead() {
  const head = document.getElementById('tableHead');
  head.innerHTML = '';
  COLUMNS.forEach(col => {
    const th = document.createElement('th');
    if (col.sortable === false) {
      th.textContent = col.label;
      head.appendChild(th);
      return;
    }
    th.textContent = col.label + (sortKey === col.key ? (sortDir === -1 ? ' ▼' : ' ▲') : '');
    if (sortKey === col.key) th.classList.add('active');
    th.addEventListener('click', () => {
      if (sortKey === col.key) {
        sortDir *= -1;
      } else {
        sortKey = col.key;
        sortDir = -1;
      }
      renderTableHead();
      renderTable();
    });
    head.appendChild(th);
  });
}

let tableClickDelegated = false;

function renderTable() {
  const body = document.getElementById('tableBody');
  const resultCount = document.getElementById('resultCount');

  const scored = dataset.map(row => ({ ...row, score: computeScore(row, weights) }));

  const q = searchQuery.trim().toLowerCase();
  let filtered = q
    ? scored.filter(r => r.name.toLowerCase().includes(q) || r.iso3.toLowerCase().includes(q))
    : scored;

  filtered.sort((a, b) => {
    const av = a[sortKey], bv = b[sortKey];
    let cmp;
    if (typeof av === 'string') cmp = av.localeCompare(bv);
    else cmp = av - bv;
    return sortDir === -1 ? -cmp : cmp;
  });

  const totalMatches = filtered.length;

  // clamp the user-entered range to valid, sane bounds
  let start = Math.max(1, Math.min(rangeStart, totalMatches || 1));
  let end = Math.max(start, Math.min(rangeEnd, totalMatches || 1));
  if (end - start + 1 > MAX_RANGE_SPAN) end = start + MAX_RANGE_SPAN - 1;

  const toRender = filtered.slice(start - 1, end); // rank is 1-indexed, array is 0-indexed

  resultCount.textContent = totalMatches === 0
    ? ''
    : `showing ${start}–${Math.min(end, totalMatches)} of ${totalMatches}`;

  if (totalMatches === 0) {
    body.innerHTML = `<tr><td colspan="${COLUMNS.length}"><div class="empty-state">No languages match "${searchQuery}"</div></td></tr>`;
    return;
  }

  const rowsHtml = toRender.map(row => `
    <tr data-iso3="${row.iso3}" class="${row.iso3 === selectedIso3 ? 'selected-row' : ''}">
      <td>${row.iso3}</td>
      <td class="lang-name">${row.name}</td>
      <td class="score-cell">${row.score.toFixed(2)}</td>
      <td>${row.grammars}</td>
      <td>${row.dictionaries}</td>
      <td>${row.corpora}</td>
      <td>${row.models}</td>
      <td>${row.benchmarks}</td>
      <td>${row.parallel}</td>
    </tr>`).join('');

  body.innerHTML = rowsHtml;

  // event delegation: one listener on the tbody handles clicks for every row, current and future
  if (!tableClickDelegated) {
    body.addEventListener('click', (e) => {
      const tr = e.target.closest('tr[data-iso3]');
      if (!tr) return;
      selectedIso3 = tr.getAttribute('data-iso3');
      renderTable();
      renderCharts();
      renderLongtail();
      renderJoshiScatter();
      renderBlasiFigure2();
    });
    tableClickDelegated = true;
  }
}