// Series shown in the long-tail chart: 6 dimensions (light) + composite score (bold)
const LONGTAIL_SERIES = [
  { key: 'grammars', label: 'Grammars', dim: 'Grammars' },
  { key: 'dictionaries', label: 'Dictionaries', dim: 'Dictionaries' },
  { key: 'corpora', label: 'Corpora', dim: 'Corpora' },
  { key: 'models', label: 'Models', dim: 'Models' },
  { key: 'benchmarks', label: 'Benchmarks', dim: 'Benchmarks' },
  { key: 'parallel', label: 'Parallel Data', dim: 'Parallel' }
];
const LONGTAIL_SORT_OPTIONS = [
  { key: 'score', label: 'Composite Score' },
  ...LONGTAIL_SERIES.map(s => ({ key: s.key, label: s.label }))
];
let longtailSort = 'score';

function longtailValue(row, key) {
  if (key === 'score') return computeScore(row, weights) / 100;
  if (key === 'parallel') return Math.min(1, Math.max(0, row.parallel / 100));
  const dim = LONGTAIL_SERIES.find(s => s.key === key).dim;
  return Math.min(1, Math.log1p(row[key]) / Math.log1p(MAXIMA[dim]));
}


// ---------------- Long tail chart ----------------
function populateLongtailSortDropdown() {
  const sel = document.getElementById('longtailSort');
  sel.innerHTML = LONGTAIL_SORT_OPTIONS.map(o =>
    `<option value="${o.key}" ${o.key === longtailSort ? 'selected' : ''}>${o.label}</option>`
  ).join('');
  sel.addEventListener('change', (e) => {
    longtailSort = e.target.value;
    renderLongtail();
  });
}

function renderLongtailLegend() {
  const legend = document.getElementById('longtailLegend');
  legend.innerHTML = '';

  const scoreItem = document.createElement('div');
  scoreItem.className = 'lt-legend-item lt-legend-score';
  scoreItem.innerHTML = `<span class="lt-swatch" style="background:var(--ink)"></span>Composite Score`;
  legend.appendChild(scoreItem);

  LONGTAIL_SERIES.forEach(s => {
    const maxCount = s.key === 'parallel'
      ? 100
      : Math.max(0, ...dataset.map(r => r[s.key]));
    const item = document.createElement('div');
    item.className = 'lt-legend-item';
    item.innerHTML = `<span class="lt-swatch" style="background:${DIMENSION_COLORS[s.dim]}"></span>${s.label} (max ${maxCount})`;
    legend.appendChild(item);
  });
}

// Converts an array of {x,y} points into a smooth SVG path using Catmull-Rom -> Bezier conversion
function smoothPathFromPoints(pts) {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  if (pts.length === 2) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)} L ${pts[1].x.toFixed(1)} ${pts[1].y.toFixed(1)}`;

  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] || p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

// Groups ranked rows into up to `targetBins` contiguous buckets and averages a value-getter across each bucket.
// Returns [{ centerIndex, value }], where centerIndex is the mean rank-index of that bucket (used for x-position).
function binAverage(ranked, targetBins, valueFn) {
  const n = ranked.length;
  const binCount = Math.min(n, targetBins);
  const results = [];
  for (let b = 0; b < binCount; b++) {
    const start = Math.floor((b / binCount) * n);
    const end = Math.floor(((b + 1) / binCount) * n);
    const slice = ranked.slice(start, Math.max(end, start + 1));
    const sum = slice.reduce((acc, row) => acc + valueFn(row), 0);
    results.push({ centerIndex: (start + Math.max(end, start + 1) - 1) / 2, value: sum / slice.length });
  }
  return results;
}

function renderLongtail() {
  const container = document.getElementById('longtailChart');
  container.innerHTML = '';

  if (dataset.length === 0) {
    container.innerHTML = '<div class="chart-empty">No data loaded.</div>';
    return;
  }

  // rank all languages by the chosen sort key, descending
  const ranked = dataset
    .map(row => ({ row, sortVal: longtailValue(row, longtailSort) }))
    .sort((a, b) => b.sortVal - a.sortVal)
    .map(r => r.row);

  const n = ranked.length;
  const width = 900, height = 340;
  const marginLeft = 46, marginRight = 16, marginTop = 16, marginBottom = 34;
  const plotW = width - marginLeft - marginRight;
  const plotH = height - marginTop - marginBottom;

  const xAt = (i) => n <= 1 ? marginLeft : marginLeft + (i / (n - 1)) * plotW;
  const yAt = (v) => marginTop + (1 - v) * plotH;

  // Cap the number of plotted points so large datasets render as a smooth trend
  // rather than a jagged line through every single language.
  const TARGET_BINS = 120;

  let svgParts = [];

  // gridlines + y labels
  [0, 0.25, 0.5, 0.75, 1].forEach(frac => {
    const y = yAt(frac);
    svgParts.push(`<line x1="${marginLeft}" y1="${y.toFixed(1)}" x2="${width - marginRight}" y2="${y.toFixed(1)}" stroke="#e2dcc9" stroke-width="1"/>`);
    svgParts.push(`<text class="lt-axis-label" x="${marginLeft - 8}" y="${(y + 3).toFixed(1)}" text-anchor="end">${Math.round(frac * 100)}%</text>`);
  });

  // x-axis percentile labels
  [0, 0.25, 0.5, 0.75, 1].forEach(frac => {
    const x = marginLeft + frac * plotW;
    svgParts.push(`<text class="lt-axis-label" x="${x.toFixed(1)}" y="${height - marginBottom + 16}" text-anchor="${frac === 0 ? 'start' : frac === 1 ? 'end' : 'middle'}">${Math.round(frac * 100)}th pct</text>`);
  });

  // dimension lines (light) — binned + smoothed
  LONGTAIL_SERIES.forEach(s => {
    const bins = binAverage(ranked, TARGET_BINS, row => longtailValue(row, s.key));
    const pts = bins.map(b => ({ x: xAt(b.centerIndex), y: yAt(b.value) }));
    svgParts.push(`<path d="${smoothPathFromPoints(pts)}" fill="none" stroke="${DIMENSION_COLORS[s.dim]}" stroke-width="1.5" opacity="0.55"/>`);
  });

  // composite score line (bold, on top) — binned + smoothed
  const scoreBins = binAverage(ranked, TARGET_BINS, row => computeScore(row, weights) / 100);
  const scorePts = scoreBins.map(b => ({ x: xAt(b.centerIndex), y: yAt(b.value) }));
  svgParts.push(`<path d="${smoothPathFromPoints(scorePts)}" fill="none" stroke="var(--ink)" stroke-width="3.5" opacity="0.95"/>`);

  // full-width invisible overlay: clicking anywhere selects the nearest-ranked language
  svgParts.push(`<rect class="lt-hit-rect" x="${marginLeft}" y="${marginTop}" width="${plotW}" height="${plotH}"/>`);

  // selected-language guide line
  if (selectedIso3) {
    const idx = ranked.findIndex(r => r.iso3 === selectedIso3);
    if (idx !== -1) {
      const gx = xAt(idx);
      const selRow = ranked[idx];
      svgParts.push(`<line x1="${gx.toFixed(1)}" y1="${marginTop}" x2="${gx.toFixed(1)}" y2="${marginTop + plotH}" stroke="var(--danger)" stroke-width="1.5" stroke-dasharray="4,3"/>`);
      const scoreY = yAt(computeScore(selRow, weights) / 100);
      svgParts.push(`<circle cx="${gx.toFixed(1)}" cy="${scoreY.toFixed(1)}" r="4.5" fill="var(--danger)"/>`);
      const labelAnchor = idx / n > 0.7 ? 'end' : 'start';
      const labelX = labelAnchor === 'end' ? gx - 8 : gx + 8;
      svgParts.push(`<text class="lt-guide-label" x="${labelX.toFixed(1)}" y="${marginTop + 14}" text-anchor="${labelAnchor}">${selRow.name} (${idx + 1}/${n})</text>`);
    }
  }

  container.innerHTML = `<svg viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">${svgParts.join('')}</svg>`;

  const svgEl = container.querySelector('svg');
  const hitRect = container.querySelector('.lt-hit-rect');
  hitRect.addEventListener('click', (e) => {
    const rect = svgEl.getBoundingClientRect();
    const userX = ((e.clientX - rect.left) / rect.width) * width;
    const frac = Math.min(1, Math.max(0, (userX - marginLeft) / plotW));
    const idx = Math.round(frac * (n - 1));
    selectedIso3 = ranked[idx].iso3;
    renderTable();
    renderCharts();
    renderLongtail();
    renderJoshiScatter();
    renderBlasiFigure2();
  });

  renderLongtailLegend();
}

// ---------------- Resource profile wedge charts ----------------
function polarPoint(cx, cy, r, angleDeg) {
  const rad = (angleDeg - 0) * Math.PI / 180; // 0deg = top(north), clockwise
  return { x: cx + r * Math.sin(rad), y: cy - r * Math.cos(rad) };
}

function wedgePath(cx, cy, r, startAngle, endAngle) {
  if (r <= 0.5) return ''; // skip near-zero wedges to avoid degenerate paths
  const p0 = polarPoint(cx, cy, r, startAngle);
  const p1 = polarPoint(cx, cy, r, endAngle);
  const largeArc = (endAngle - startAngle) > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${p0.x.toFixed(1)} ${p0.y.toFixed(1)} A ${r} ${r} 0 ${largeArc} 1 ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} Z`;
}

function buildWedgeChart(row) {
  const cx = 210, cy = 175, rMax = 100;
  const sectorSize = 360 / WEDGE_ORDER.length;

  let svgParts = [];

  // grid rings at 25/50/75/100%
  [0.25, 0.5, 0.75, 1].forEach(frac => {
    svgParts.push(`<circle cx="${cx}" cy="${cy}" r="${(rMax * frac).toFixed(1)}" fill="none" stroke="#d8d2bf" stroke-width="1" stroke-dasharray="2,3"/>`);
    const labelPt = polarPoint(cx, cy, rMax * frac, 0);
    svgParts.push(`<text class="chart-scale-label" x="${(labelPt.x + 4).toFixed(1)}" y="${(labelPt.y - 2).toFixed(1)}">${Math.round(frac * 100)}%</text>`);
  });

  // sector divider lines + wedges + labels
  WEDGE_ORDER.forEach((dim, i) => {
    const startAngle = i * sectorSize;
    const endAngle = (i + 1) * sectorSize;
    const midAngle = startAngle + sectorSize / 2;

    // divider line
    const edgePt = polarPoint(cx, cy, rMax, startAngle);
    svgParts.push(`<line x1="${cx}" y1="${cy}" x2="${edgePt.x.toFixed(1)}" y2="${edgePt.y.toFixed(1)}" stroke="#d8d2bf" stroke-width="1"/>`);

    // wedge
    const count = row[WEDGE_FIELD[dim]];
    const normalized = dim === 'Parallel'
      ? Math.min(1, Math.max(0, count / 100))
      : Math.min(1, Math.log1p(count) / Math.log1p(MAXIMA[dim]));
    const r = rMax * normalized;
    const path = wedgePath(cx, cy, r, startAngle, endAngle);
    if (path) {
      svgParts.push(`<path d="${path}" fill="${DIMENSION_COLORS[dim]}" opacity="0.88"/>`);
    }

    // count label (placed at 55% of wedge radius, or a minimum distance if wedge is tiny)
    const labelR = Math.max(r * 0.55, 18);
    const labelPt = polarPoint(cx, cy, labelR, midAngle);
    const displayVal = dim === 'Parallel' ? count.toFixed(1) : count;
    svgParts.push(`<text class="chart-count-label" x="${labelPt.x.toFixed(1)}" y="${(labelPt.y + 4).toFixed(1)}">${displayVal}</text>`);

    // dimension name label, outside the ring
    const outerR = rMax + 16;
    const namePt = polarPoint(cx, cy, outerR, midAngle);
    let anchor = 'middle';
    if (midAngle > 10 && midAngle < 170) anchor = 'start';
    else if (midAngle > 190 && midAngle < 350) anchor = 'end';
    const dimLabel = dim === 'Parallel' ? 'Parallel Data' : dim;
    svgParts.push(`<text class="chart-wedge-label" x="${namePt.x.toFixed(1)}" y="${(namePt.y + 4).toFixed(1)}" text-anchor="${anchor}">${dimLabel}</text>`);
  });

  return `<svg viewBox="0 0 420 350" xmlns="http://www.w3.org/2000/svg">${svgParts.join('')}</svg>`;
}

function renderCharts() {
  const grid = document.getElementById('chartGrid');
  grid.innerHTML = '';

  // clear selection if it no longer exists in the current dataset
  if (!dataset.some(r => r.iso3 === selectedIso3)) {
    selectedIso3 = null;
  }

  if (!selectedIso3) {
    grid.innerHTML = '<div class="chart-empty">No language selected yet. Click a row in the table to see its resource profile.</div>';
    return;
  }

  const row = dataset.find(r => r.iso3 === selectedIso3);
  const sources = getSourcesForLanguage(row.iso3);

  const buildSourceList = (category, dim) => {
    const names = sources[category];
    const swatch = `<span class="swatch" style="background:${DIMENSION_COLORS[dim]}"></span>`;
    if (names.length === 0) {
      return `<div class="chart-sources-col"><h4>${swatch}${dim}</h4><div class="none">Not found in any loaded ${category}.</div></div>`;
    }
    const items = names.map(n => `<li>${n}</li>`).join('');
    return `<div class="chart-sources-col"><h4>${swatch}${dim} (${names.length})</h4><ul>${items}</ul></div>`;
  };

  const wrap = document.createElement('div');
  wrap.className = 'chart-grid';

  const card = document.createElement('div');
  card.className = 'chart-card';
  card.innerHTML = `
    <div class="chart-title">${row.name}</div>
    <div class="chart-subtitle">ISO 639-3: ${row.iso3}</div>
    ${buildWedgeChart(row)}
    <div class="chart-sources">
      ${buildSourceList('corpora', 'Corpora')}
      ${buildSourceList('models', 'Models')}
      ${buildSourceList('benchmarks', 'Benchmarks')}
    </div>
  `;
  wrap.appendChild(card);
  grid.appendChild(wrap);
}


// ---------------- Joshi Style Scatter Plot ----------------

function vividRdYlGnColor(value) {
  const stops = [{ t: 0, c: [230, 0, 0] }, { t: 0.5, c: [255, 221, 0] }, { t: 1, c: [0, 179, 0] }];
  const t = Math.max(0, Math.min(1, value / 100));
  const [lo, hi] = t > 0.5 ? [stops[1], stops[2]] : [stops[0], stops[1]];
  const localT = (t - lo.t) / (hi.t - lo.t);
  const r = Math.round(lo.c[0] + (hi.c[0] - lo.c[0]) * localT);
  const g = Math.round(lo.c[1] + (hi.c[1] - lo.c[1]) * localT);
  const b = Math.round(lo.c[2] + (hi.c[2] - lo.c[2]) * localT);
  return `rgb(${r},${g},${b})`;
}

function seededRandom(seed) {
  const x = Math.sin(seed) * 10000;
  return x - Math.floor(x);
}

// ---------------------------------------------------------------------
// Blasi et al. (2022) demand-weighted regime
// ---------------------------------------------------------------------

function renderRegimesTab() {
  const tbody = document.querySelector('#regimesTable tbody');
  if (!tbody) return;

  const regimes = [
    { name: '<a href="https://microsoft.github.io/linguisticdiversity/">Joshi et al. (2020)</a>', description: 'Adapts the two-axis unlabeled/labeled resource classification using Corpora and Benchmarks as analogs.' },
    { name: '<a href="https://github.com/neubig/globalutility">Blasi et al. (2022)</a>', description: 'Adapts their population-weighted utility framework (parameterized by τ), using resource composite score in place of utility.' },
  ];

  tbody.innerHTML = regimes.map(r => `<tr><td>${r.name}</td><td>${r.description}</td></tr>`).join('');
}

function computeBlasiRegime(tau) {
  const withPop = dataset.filter(r => r.population != null && r.population > 0);
  const excludedCount = dataset.length - withPop.length;

  const nToTau = withPop.map(r => Math.pow(r.population, tau));
  const sumNToTau = nToTau.reduce((a, b) => a + b, 0);

  const results = withPop.map((r, i) => {
    const demand = nToTau[i] / sumNToTau;
    const utility = computeScore(r, weights) / 100;
    return { iso3: r.iso3, name: r.name, population: r.population, demand, utility, contribution: demand * utility };
  });

  const M_tau = results.reduce((sum, r) => sum + r.contribution, 0);
  return { results, M_tau, includedCount: withPop.length, excludedCount };
}

function computeBlasiFigure2Data(tau, rangeStart, rangeEnd) {
  const MAX_BLASI_RANGE_SPAN = 100;
  const withPop = dataset.filter(r => r.population != null && r.population > 0);

  const rows = withPop.map(r => ({
    iso3: r.iso3,
    name: r.name,
    utility: computeScore(r, weights) / 100,
    weight: Math.pow(r.population, tau),
  }));

  const totalWeight = rows.reduce((sum, r) => sum + r.weight, 0);
  rows.forEach(r => { r.share = r.weight / totalWeight; });
  rows.sort((a, b) => b.weight - a.weight);

  const total = rows.length;
  let start = Math.max(1, Math.min(rangeStart, total));
  let end = Math.max(start, Math.min(rangeEnd, total));
  if (end - start + 1 > MAX_BLASI_RANGE_SPAN) end = start + MAX_BLASI_RANGE_SPAN - 1;

  const before = rows.slice(0, start - 1);
  const shown = rows.slice(start - 1, end);
  const after = rows.slice(end);

  const bars = [];

  const aggregateBucket = (group, label) => {
    const share = group.reduce((sum, r) => sum + r.share, 0);
    const weightSum = group.reduce((sum, r) => sum + r.weight, 0);
    const utility = group.reduce((sum, r) => sum + r.utility * r.weight, 0) / weightSum;
    return { label, width: share, height: utility, isOther: true };
  };

  if (before.length > 0) bars.push(aggregateBucket(before, `Ranks 1–${start - 1} (${before.length} languages)`));
  shown.forEach(r => bars.push({ label: r.name ? r.name : r.iso3, width: r.share, height: r.utility, isOther: false, iso3: r.iso3 }));
  if (after.length > 0) bars.push(aggregateBucket(after, `Ranks ${end + 1}–${total} (${after.length} languages)`));

  return { bars, actualStart: start, actualEnd: end, total };
}

function renderBlasiFigure2() {
  const tau = parseFloat(document.getElementById('slider-tau').value);
  const rangeStart = parseInt(document.getElementById('blasiRangeStart').value, 10) || 1;
  const rangeEnd = parseInt(document.getElementById('blasiRangeEnd').value, 10) || 20;
  document.getElementById('val-tau').textContent = tau.toFixed(2);


  const { M_tau, includedCount, excludedCount } = computeBlasiRegime(tau);
  const { bars, actualStart, actualEnd, total } = computeBlasiFigure2Data(tau, rangeStart, rangeEnd);

  document.getElementById('blasiRangeStart').value = actualStart;
  document.getElementById('blasiRangeEnd').value = actualEnd;

  document.getElementById('blasiSummary').innerHTML = `
    Global demand-weighted resource score (M<sub>${tau.toFixed(2)}</sub>): <strong>${M_tau.toFixed(4)}</strong><br>
    Languages included: ${includedCount}<br>
    Languages excluded (no population data): ${excludedCount}<br>
    Showing ranks ${actualStart}–${actualEnd} of ${total} individually
  `;

  const container = document.getElementById('blasiFigure2Chart');
  container.innerHTML = '';

  if (bars.length === 0) {
    container.innerHTML = '<div class="chart-empty">No languages with population data available.</div>';
    return;
  }

  const width = 900, height = 420;
  const marginLeft = 55, marginRight = 20, marginTop = 20, marginBottom = 45;
  const plotW = width - marginLeft - marginRight;
  const plotH = height - marginTop - marginBottom;

  let svgParts = [];
  let xCursor = 0;

  bars.forEach(bar => {
    const barX = marginLeft + xCursor * plotW;
    const barW = bar.width * plotW;
    const barH = bar.height * plotH;
    const barY = marginTop + (plotH - barH);

    const color = bar.isOther ? '#999999' : vividRdYlGnColor(bar.height * 100);
    const fillOpacity = bar.isOther ? 0.5 : 0.9;

    svgParts.push(
      `<rect class="blasi-bar" data-iso3="${bar.iso3 || ''}" x="${barX.toFixed(1)}" y="${barY.toFixed(1)}" width="${Math.max(barW, 0.5).toFixed(1)}" height="${barH.toFixed(1)}" ` +
      `fill="${color}" fill-opacity="${fillOpacity}" stroke="black" stroke-width="0.6" style="cursor:pointer;"/>`
    );

    if (barW > 4) {
      const labelX = barX + barW / 2;
      const rotate = barW < 40 ? `transform="rotate(-90 ${labelX.toFixed(1)} ${(barY - 6).toFixed(1)})"` : '';
      svgParts.push(
        `<text x="${labelX.toFixed(1)}" y="${(barY - 6).toFixed(1)}" text-anchor="${barW < 40 ? 'start' : 'middle'}" ` +
        `font-size="8" ${rotate}>${bar.label}</text>`
      );
    }

    xCursor += bar.width;
  });

  [0, 0.25, 0.5, 0.75, 1].forEach(t => {
    const y = marginTop + (1 - t) * plotH;
    svgParts.push(`<line x1="${marginLeft}" y1="${y.toFixed(1)}" x2="${width - marginRight}" y2="${y.toFixed(1)}" stroke="#e2dcc9" stroke-width="0.8"/>`);
    svgParts.push(`<text x="${marginLeft - 8}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="10">${t}</text>`);
  });

  [0, 0.25, 0.5, 0.75, 1].forEach(t => {
    const x = marginLeft + t * plotW;
    svgParts.push(`<text x="${x.toFixed(1)}" y="${height - marginBottom + 16}" text-anchor="middle" font-size="10">${Math.round(t * 100)}%</text>`);
  });

  svgParts.push(`<text x="${marginLeft + plotW / 2}" y="${height - 8}" text-anchor="middle" font-size="11" font-weight="600">Cumulative share of world population</text>`);
  svgParts.push(`<text x="14" y="${marginTop + plotH / 2}" text-anchor="middle" font-size="11" font-weight="600" transform="rotate(-90, 14, ${marginTop + plotH / 2})">Composite resource score</text>`);

  container.innerHTML = `<svg viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">${svgParts.join('')}</svg>`;

  container.querySelectorAll('.blasi-bar').forEach(rect => {
    rect.addEventListener('click', (e) => {
      const iso3 = e.target.getAttribute('data-iso3');
      if (!iso3) return; // clicked an aggregate "Ranks..." bucket, not an individual language
      selectedIso3 = iso3;
      renderTable();
      renderCharts();
      renderLongtail();
      renderJoshiScatter();
      renderBlasiFigure2();
    });
  });
}

function renderJoshiScatter() {
  const container = document.getElementById('joshiScatterChart');
  if (!container) return;
  container.innerHTML = '';

  if (dataset.length === 0) {
    container.innerHTML = '<div class="chart-empty">No data loaded.</div>';
    return;
  }

  const width = 640, height = 520;
  const marginLeft = 55, marginRight = 30, marginTop = 20, marginBottom = 55;
  const plotW = width - marginLeft - marginRight;
  const plotH = height - marginTop - marginBottom;

  const rows = dataset.map(r => ({
    ...r,
    logX: Math.log1p(r.corpora),
    logY: Math.log1p(r.benchmarks),
  }));

  const maxLogX = Math.max(...rows.map(r => r.logX), 0.5);
  const maxLogY = Math.max(...rows.map(r => r.logY), 0.5);

  const MIN_R = 4, MAX_R = 55, FIXED_R = 16;

  const AXIS_PAD_PX = MAX_R + 10; // reserves enough room for the largest cluster's jitter radius, plus a small buffer
  const xScale = v => marginLeft + AXIS_PAD_PX + (v / maxLogX) * (plotW - AXIS_PAD_PX);
  const yScale = v => height - marginBottom - AXIS_PAD_PX - (v / maxLogY) * (plotH - AXIS_PAD_PX);

  const groupKey = r => `${r.corpora}|${r.benchmarks}`;
  const groupCounts = {};
  rows.forEach(r => { groupCounts[groupKey(r)] = (groupCounts[groupKey(r)] || 0) + 1; });

  const zeroBenchSizes = rows.filter(r => r.benchmarks === 0).map(r => groupCounts[groupKey(r)]);
  const maxZeroBenchGroup = zeroBenchSizes.length ? Math.max(...zeroBenchSizes) : 1;


  let svgParts = [];

  const xTicks = [0, 1, 2, 3, 4, 5].filter(v => v <= maxLogX + 0.5);
  const yTicks = [0, 1, 2, 3, 4, 5].filter(v => v <= maxLogY + 0.5);

  xTicks.forEach(t => {
    const px = xScale(t);
    svgParts.push(`<line x1="${px.toFixed(1)}" y1="${marginTop}" x2="${px.toFixed(1)}" y2="${height - marginBottom}" stroke="#e2dcc9" stroke-width="1"/>`);
    svgParts.push(`<text class="lt-axis-label" x="${px.toFixed(1)}" y="${height - marginBottom + 16}" text-anchor="middle">${Math.round(Math.expm1(t))}</text>`);
  });
  yTicks.forEach(t => {
    const py = yScale(t);
    svgParts.push(`<line x1="${marginLeft}" y1="${py.toFixed(1)}" x2="${width - marginRight}" y2="${py.toFixed(1)}" stroke="#e2dcc9" stroke-width="1"/>`);
    svgParts.push(`<text class="lt-axis-label" x="${marginLeft - 8}" y="${(py + 3).toFixed(1)}" text-anchor="end">${Math.round(Math.expm1(t))}</text>`);
  });

  rows.forEach((r, i) => {
    const baseX = xScale(r.logX);
    const baseY = yScale(r.logY);
    const groupSize = groupCounts[groupKey(r)];

    const radius = r.benchmarks === 0
      ? MIN_R + (MAX_R - MIN_R) * Math.sqrt(Math.min(1, groupSize / maxZeroBenchGroup))
      : FIXED_R;

    const angle = seededRandom(i * 12.9898) * 2 * Math.PI;
    const rad = radius * Math.sqrt(seededRandom(i * 78.233 + 1));
    const px = baseX + rad * Math.cos(angle);
    const py = baseY + rad * Math.sin(angle);

    const score = computeScore(r, weights);
    const color = vividRdYlGnColor(score);
    const isSelected = r.iso3 === selectedIso3;

    svgParts.push(
      `<circle class="joshi-dot" data-iso3="${r.iso3}" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" ` +
      `r="${isSelected ? 7 : 4.5}" fill="${color}" fill-opacity="0.85" ` +
      `stroke="${isSelected ? 'var(--danger)' : '#000'}" stroke-width="${isSelected ? 2 : 0.4}" style="cursor:pointer;"/>`
    );

    if (isSelected) {
      const label = r.name ? r.name : r.iso3;
      const labelY = Math.max(py - 12, marginTop + 10); // keeps the label from floating off the top edge
      svgParts.push(
        `<text x="${px.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" ` +
        `font-size="12" font-weight="700" fill="var(--ink)" ` +
        `paint-order="stroke" stroke="white" stroke-width="3">${label}</text>`
      );
    }

  });

  svgParts.push(`<text x="${marginLeft + plotW / 2}" y="${height - 10}" text-anchor="middle" class="lt-axis-label" style="font-weight:600;">Corpora (unlabeled-data analog)</text>`);
  svgParts.push(`<text x="16" y="${marginTop + plotH / 2}" text-anchor="middle" class="lt-axis-label" style="font-weight:600;" transform="rotate(-90, 16, ${marginTop + plotH / 2})">Benchmarks (labeled-data analog)</text>`);

  container.innerHTML = `<svg viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">${svgParts.join('')}</svg>`;

  container.querySelectorAll('.joshi-dot').forEach(dot => {
    dot.addEventListener('click', (e) => {
      selectedIso3 = e.target.getAttribute('data-iso3');
      renderTable();
      renderCharts();
      renderLongtail();
      renderJoshiScatter();
    });
  });
}

// ---------------- Blasi Calculation ----------------
// ---------------- ACL Anthology tab ----------------

function anthologyAggregates() {
  const total = anthologyData.length;
  let namesLang = 0, labelsLR = 0;
  const studied = new Map();   // language -> paper count
  const labelled = new Map();
  const yearCounts = new Map();

  anthologyData.forEach(p => {
    const s = Array.isArray(p.languages_studied) ? p.languages_studied : [];
    const l = Array.isArray(p.languages_low_resource) ? p.languages_low_resource : [];
    if (s.length > 0) namesLang++;
    if (l.length > 0) labelsLR++;

    new Set(s.map(x => x.trim().toLowerCase())).forEach(lang => {
      studied.set(lang, (studied.get(lang) || 0) + 1);
    });
    new Set(l.map(x => x.trim().toLowerCase())).forEach(lang => {
      labelled.set(lang, (labelled.get(lang) || 0) + 1);
    });

    const m = (p.id || '').match(/^(\d{4})/);
    if (m) yearCounts.set(m[1], (yearCounts.get(m[1]) || 0) + 1);
  });

  return { total, namesLang, labelsLR, studied, labelled, yearCounts };
}

function renderAnthologyStats() {
  const el = document.getElementById('anthologyStats');
  if (!el) return;
  const a = anthologyAggregates();
  const pct = n => a.total ? (n / a.total * 100).toFixed(1) : '0';

  const stats = [
    { label: 'Papers analyzed', value: a.total.toLocaleString() },
    { label: 'Name ≥1 language', value: `${a.namesLang.toLocaleString()} (${pct(a.namesLang)}%)` },
    { label: 'Label ≥1 low-resource', value: `${a.labelsLR.toLocaleString()} (${pct(a.labelsLR)}%)` },
    { label: 'Distinct languages studied', value: a.studied.size.toLocaleString() },
    { label: 'Distinct labelled low-resource', value: a.labelled.size.toLocaleString() },
  ];

  el.innerHTML = stats.map(s =>
    `<div class="anthology-stat"><div class="anthology-stat-value">${s.value}</div><div class="anthology-stat-label">${s.label}</div></div>`
  ).join('');
}

function renderAnthologyYearChart() {
  const container = document.getElementById('anthologyYearChart');
  if (!container) return;
  const a = anthologyAggregates();
  const years = [...a.yearCounts.keys()].sort();
  if (years.length === 0) { container.innerHTML = '<div class="chart-empty">No year data.</div>'; return; }

  const width = 900, height = 260;
  const mL = 46, mR = 16, mT = 16, mB = 34;
  const plotW = width - mL - mR, plotH = height - mT - mB;
  const maxV = Math.max(...a.yearCounts.values());
  const barW = plotW / years.length;

  // log scale: map count -> height via log10(1 + count)
  const logMax = Math.log10(1 + maxV);
  const hAt = v => (Math.log10(1 + v) / logMax) * plotH;

  let parts = [];
  // gridlines at powers of ten
  [1, 10, 100, 1000, 10000].filter(v => v <= maxV).forEach(v => {
    const y = mT + plotH - hAt(v);
    parts.push(`<line x1="${mL}" y1="${y.toFixed(1)}" x2="${width - mR}" y2="${y.toFixed(1)}" stroke="#e2dcc9" stroke-width="1"/>`);
    parts.push(`<text class="lt-axis-label" x="${mL - 8}" y="${(y + 3).toFixed(1)}" text-anchor="end">${v.toLocaleString()}</text>`);
  });

  years.forEach((yr, i) => {
    const v = a.yearCounts.get(yr);
    const h = hAt(v);
    const x = mL + i * barW;
    parts.push(`<rect x="${(x + 1).toFixed(1)}" y="${(mT + plotH - h).toFixed(1)}" width="${Math.max(barW - 2, 1).toFixed(1)}" height="${h.toFixed(1)}" fill="${DIMENSION_COLORS.Corpora}" opacity="0.85"/>`);
    if (Number(yr) % 5 === 0) {
      parts.push(`<text class="lt-axis-label" x="${(x + barW / 2).toFixed(1)}" y="${height - mB + 16}" text-anchor="middle">${yr}</text>`);
    }
  });

  container.innerHTML = `<svg viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">${parts.join('')}</svg>`;
  // note the log axis in the card so readers aren't misled
}

function renderAnthologyTopChart() {
  const container = document.getElementById('anthologyTopChart');
  if (!container) return;
  const a = anthologyAggregates();
  const top = [...a.studied.entries()].sort((x, y) => y[1] - x[1]).slice(0, 20);
  if (top.length === 0) { container.innerHTML = '<div class="chart-empty">No language data.</div>'; return; }

  const maxV = top[0][1];
  const rowH = 26, labelW = 150, barMax = 620, gap = 6;
  const height = top.length * (rowH + gap) + 10;

  let parts = [];
  top.forEach(([lang, n], i) => {
    const y = i * (rowH + gap) + 5;
    const w = (n / maxV) * barMax;
    const lr = a.labelled.get(lang) || 0;
    const lrW = (lr / maxV) * barMax;
    parts.push(`<text class="anthology-bar-label" x="${labelW - 8}" y="${(y + rowH / 2 + 4).toFixed(1)}" text-anchor="end">${lang}</text>`);
    parts.push(`<rect x="${labelW}" y="${y}" width="${w.toFixed(1)}" height="${rowH}" fill="${DIMENSION_COLORS.Benchmarks}" opacity="0.75" rx="2"/>`);
    if (lrW > 0) parts.push(`<rect x="${labelW}" y="${y}" width="${lrW.toFixed(1)}" height="${rowH}" fill="${DIMENSION_COLORS.Dictionaries}" opacity="0.9" rx="2"/>`);
    parts.push(`<text class="anthology-bar-count" x="${(labelW + w + 6).toFixed(1)}" y="${(y + rowH / 2 + 4).toFixed(1)}">${n}${lr ? ` (${lr} LR)` : ''}</text>`);
  });

  container.innerHTML = `<svg viewBox="0 0 800 ${height}" xmlns="http://www.w3.org/2000/svg">${parts.join('')}</svg>`;
}

function renderAnthologyPapers() {
  const list = document.getElementById('anthologyPaperList');
  const count = document.getElementById('anthologyResultCount');
  if (!list) return;
  const q = document.getElementById('anthologySearch').value.trim().toLowerCase();

  if (!q) {
    list.innerHTML = '<div class="chart-empty">Type a language or title keyword to see matching papers.</div>';
    count.textContent = '';
    return;
  }

  const matches = anthologyData.filter(p => {
    const inLangs = Array.isArray(p.languages_studied) &&
      p.languages_studied.some(l => l.trim().toLowerCase().includes(q));
    const inTitle = (p.title || '').toLowerCase().includes(q);
    return inLangs || inTitle;
  });

  count.textContent = `${matches.length} paper${matches.length === 1 ? '' : 's'}`;

  if (matches.length === 0) {
    list.innerHTML = `<div class="chart-empty">No papers match "${q}".</div>`;
    return;
  }

  list.innerHTML = matches.slice(0, 300).map(p => {
    const isLR = Array.isArray(p.languages_low_resource) &&
      p.languages_low_resource.some(l => l.trim().toLowerCase().includes(q));
    const badge = isLR ? '<span class="anthology-lr-badge">low-resource</span>' : '';
    const langs = (p.languages_studied || []).join(', ');
    const title = p.title
      ? `<div class="anthology-paper-title">${p.title}</div>`
      : '';
    return `<div class="anthology-paper">
      <div class="anthology-paper-head">
        <a href="https://aclanthology.org/${p.id}" target="_blank" class="anthology-paper-id">${p.id}</a>
        ${badge}
      </div>
      ${title}
      <div class="anthology-paper-langs">${langs}</div>
    </div>`;
  }).join('');
}

function renderAnthologyScatter() {
  const container = document.getElementById('anthologyScatterChart');
  if (!container) return;
  const a = anthologyAggregates();

  // join: match ABAQUS dataset rows to anthology study-counts by lowercased name
  const points = [];
  dataset.forEach(row => {
    const key = row.name.trim().toLowerCase();
    const studied = a.studied.get(key);
    if (!studied) return; // only languages present in both
    const lr = a.labelled.get(key) || 0;
    points.push({
      iso3: row.iso3,
      name: row.name,
      studied,
      score: computeScore(row, weights),
      lrRate: studied > 0 ? lr / studied : 0
    });
  });

  if (points.length === 0) {
    container.innerHTML = '<div class="chart-empty">No languages matched between the two datasets.</div>';
    return;
  }

  const width = 640, height = 460;
  const mL = 50, mR = 24, mT = 20, mB = 50;
  const plotW = width - mL - mR, plotH = height - mT - mB;

  const maxStudied = Math.max(...points.map(p => p.studied));
  const logMax = Math.log10(1 + maxStudied);
  const xAt = v => mL + (Math.log10(1 + v) / logMax) * plotW;
  const yAt = s => mT + (1 - s / 100) * plotH;

  let parts = [];

  // y gridlines (composite score)
  [0, 25, 50, 75, 100].forEach(s => {
    const y = yAt(s);
    parts.push(`<line x1="${mL}" y1="${y.toFixed(1)}" x2="${width - mR}" y2="${y.toFixed(1)}" stroke="#e2dcc9" stroke-width="1"/>`);
    parts.push(`<text class="lt-axis-label" x="${mL - 8}" y="${(y + 3).toFixed(1)}" text-anchor="end">${s}</text>`);
  });
  // x gridlines (powers of ten)
  [1, 10, 100, 1000].filter(v => v <= maxStudied).forEach(v => {
    const x = xAt(v);
    parts.push(`<line x1="${x.toFixed(1)}" y1="${mT}" x2="${x.toFixed(1)}" y2="${mT + plotH}" stroke="#e2dcc9" stroke-width="1"/>`);
    parts.push(`<text class="lt-axis-label" x="${x.toFixed(1)}" y="${height - mB + 16}" text-anchor="middle">${v.toLocaleString()}</text>`);
  });

  points.forEach(p => {
    const x = xAt(p.studied), y = yAt(p.score);
    // lrRate 0..1 -> pale gold to deep danger
    const color = vividRdYlGnColor((1 - p.lrRate) * 100);
    const isSel = p.iso3 === selectedIso3;
    parts.push(
      `<circle class="anthology-dot" data-iso3="${p.iso3}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" ` +
      `r="${isSel ? 7 : 4.5}" fill="${color}" fill-opacity="0.82" ` +
      `stroke="${isSel ? 'var(--danger)' : '#000'}" stroke-width="${isSel ? 2 : 0.4}" style="cursor:pointer;"/>`
    );
    if (isSel) {
      parts.push(`<text x="${x.toFixed(1)}" y="${(Math.max(y - 12, mT + 10)).toFixed(1)}" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ink)" paint-order="stroke" stroke="white" stroke-width="3">${p.name}</text>`);
    }
  });

  parts.push(`<text x="${mL + plotW / 2}" y="${height - 8}" text-anchor="middle" class="lt-axis-label" style="font-weight:600;">Anthology papers studying the language (log)</text>`);
  parts.push(`<text x="16" y="${mT + plotH / 2}" text-anchor="middle" class="lt-axis-label" style="font-weight:600;" transform="rotate(-90, 16, ${mT + plotH / 2})">ABAQUS composite score</text>`);
  // legend: color = low-resource label rate, centered at top of plot
  const lgW = 140, lgH = 8;
  const lgX = mL + (plotW - lgW) / 2;   // horizontally centered in plot area
  const lgY = mT + 4;                   // near the top
  const stops = 24;
  for (let i = 0; i < stops; i++) {
    const frac = i / (stops - 1);
    const col = vividRdYlGnColor((1 - frac) * 100);
    parts.push(`<rect x="${(lgX + frac * lgW).toFixed(1)}" y="${lgY}" width="${(lgW / stops + 1).toFixed(1)}" height="${lgH}" fill="${col}"/>`);
  }
  parts.push(`<text class="lt-axis-label" x="${(lgX - 6).toFixed(1)}" y="${(lgY + lgH).toFixed(1)}" text-anchor="end">rarely LR</text>`);
  parts.push(`<text class="lt-axis-label" x="${(lgX + lgW + 6).toFixed(1)}" y="${(lgY + lgH).toFixed(1)}" text-anchor="start">always LR</text>`);

  container.innerHTML = `<svg viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">${parts.join('')}</svg>`;

  container.querySelectorAll('.anthology-dot').forEach(dot => {
    dot.addEventListener('click', e => {
      selectedIso3 = e.target.getAttribute('data-iso3');
      renderTable();
      renderCharts();
      renderLongtail();
      renderJoshiScatter();
      renderBlasiFigure2();
      renderAnthologyScatter();
    });
  });
}

function renderAnthologyCumulative() {
  const container = document.getElementById('anthologyCumulativeChart');
  if (!container) return;

  const firstSeen = new Map();
  anthologyData.forEach(p => {
    const m = (p.id || '').match(/^(\d{4})/);
    if (!m) return;
    const yr = Number(m[1]);
    (p.languages_studied || []).forEach(l => {
      const key = l.trim().toLowerCase();
      if (!firstSeen.has(key) || yr < firstSeen.get(key)) firstSeen.set(key, yr);
    });
  });

  if (firstSeen.size === 0) { container.innerHTML = '<div class="chart-empty">No data.</div>'; return; }

  const years = [...new Set([...firstSeen.values()])].sort((a, b) => a - b);
  const minY = years[0], maxY = years[years.length - 1];
  const perYear = new Map();
  firstSeen.forEach(yr => perYear.set(yr, (perYear.get(yr) || 0) + 1));

  const pts = [];
  let cum = 0;
  for (let y = minY; y <= maxY; y++) {
    cum += perYear.get(y) || 0;
    pts.push({ year: y, cum });
  }
  const maxCum = cum;

  const width = 900, height = 300;
  const mL = 46, mR = 16, mT = 16, mB = 34;
  const plotW = width - mL - mR, plotH = height - mT - mB;
  const xAt = y => mL + ((y - minY) / (maxY - minY)) * plotW;
  const yAt = v => mT + (1 - v / maxCum) * plotH;

  let parts = [];
  [0, 0.25, 0.5, 0.75, 1].forEach(f => {
    const y = mT + (1 - f) * plotH;
    parts.push(`<line x1="${mL}" y1="${y.toFixed(1)}" x2="${width - mR}" y2="${y.toFixed(1)}" stroke="#e2dcc9" stroke-width="1"/>`);
    parts.push(`<text class="lt-axis-label" x="${mL - 8}" y="${(y + 3).toFixed(1)}" text-anchor="end">${Math.round(maxCum * f)}</text>`);
  });

  const path = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(p.year).toFixed(1)} ${yAt(p.cum).toFixed(1)}`).join(' ');
  parts.push(`<path d="${path} L ${xAt(maxY).toFixed(1)} ${(mT + plotH).toFixed(1)} L ${xAt(minY).toFixed(1)} ${(mT + plotH).toFixed(1)} Z" fill="var(--verdigris-dim)" opacity="0.5"/>`);
  parts.push(`<path d="${path}" fill="none" stroke="var(--verdigris)" stroke-width="2.5"/>`);

  for (let y = minY; y <= maxY; y++) {
    if (y % 5 === 0) parts.push(`<text class="lt-axis-label" x="${xAt(y).toFixed(1)}" y="${height - mB + 16}" text-anchor="middle">${y}</text>`);
  }

  container.innerHTML = `<svg viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">${parts.join('')}</svg>`;
}