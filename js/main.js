const REPO_ISSUE_URL = "https://github.com/ZurichNLP/ABAQUS/issues/new";

function updateReportLink(iso, name) {
  const el = document.getElementById('reportLink');
  if (!el) return;
  if (!iso) { el.innerHTML = ''; return; }

  const href = `${REPO_ISSUE_URL}?` + new URLSearchParams({
    template: 'correction.yml',
    title: `[Correction] ${name} (${iso})`,
    iso: iso
  });

  el.innerHTML = `<a class="footer-btn" href="${href}" target="_blank" rel="noopener">Report an issue with ${name}</a>`;
}

let anthologyData = [];
function parseJSONL(text) {
  return text.trim().split(/\r?\n/)
    .filter(l => l.trim())
    .map(l => { try { return JSON.parse(l); } catch { return null; } })
    .filter(Boolean);
}

async function loadData() {
  const [csvText, resources] = await Promise.all([
    fetch('data/full_language_list.csv').then(r => r.text()),
    fetch('data/resources.json').then(r => r.json())
  ]);
  RESOURCES = resources;
  return parseCSV(csvText);
}

async function init() {
  dataset = await loadData();

  renderSliders();
  renderSpectrum();
  renderTableHead();
  renderTable();
  renderCharts();
  populateLongtailSortDropdown();
  renderLongtail();
  renderCalculationTab();
  renderJoshiScatter();
  renderBlasiFigure2();

  document.getElementById('resetBtn').addEventListener('click', () => {
    weights = { ...DEFAULT_WEIGHTS };
    renderSliders();
    renderSpectrum();
    syncPresetDropdown();
    renderTable();
    renderLongtail();
    renderCalculationTab();
  });

  const presetSelect = document.getElementById('weightPreset');
  presetSelect.innerHTML = `<option value="custom">Custom</option>` + Object.entries(WEIGHT_PRESETS)
    .map(([key, p]) => `<option value="${key}">${p.label}</option>`)
    .join('');
  syncPresetDropdown();

  presetSelect.addEventListener('change', (e) => {
    if (e.target.value === "custom") return;
    const preset = WEIGHT_PRESETS[e.target.value];
    weights = { ...preset.weights };
    renderSliders();
    renderSpectrum();
    renderTable();
    renderLongtail();
    renderCalculationTab();
    renderBlasiFigure2();
  });

  const debouncedSearchRender = debounce(() => renderTable(), 80);
  document.getElementById('searchInput').addEventListener('input', (e) => {
    searchQuery = e.target.value;
    debouncedSearchRender();
  });

  document.getElementById('slider-tau').addEventListener('input', renderBlasiFigure2);
  document.getElementById('blasiRangeStart').addEventListener('input', renderBlasiFigure2);
  document.getElementById('blasiRangeEnd').addEventListener('input', renderBlasiFigure2);
  document.getElementById('rangeStart').addEventListener('input', (e) => {
    rangeStart = Number(e.target.value) || 1;
    debouncedSearchRender();
  });
  document.getElementById('rangeEnd').addEventListener('input', (e) => {
    rangeEnd = Number(e.target.value) || 1;
    debouncedSearchRender();
  });

  const explorerView = document.getElementById('explorerView');
  const sourcesView = document.getElementById('dataSourcesView');
  const calcView = document.getElementById('calculationView');
  const regsView = document.getElementById('calculationRegsView');
  const anthologyView = document.getElementById('anthologyView');
  const tabExplorerBtn = document.getElementById('tabExplorerBtn');
  const tabSourcesBtn = document.getElementById('tabSourcesBtn');
  const tabCalcBtn = document.getElementById('tabCalcBtn');
  const tabRegsBtn = document.getElementById('tabRegsBtn');
  const tabAnthologyBtn = document.getElementById('tabAnthologyBtn');
  const allTabBtns = [tabExplorerBtn, tabSourcesBtn, tabCalcBtn, tabRegsBtn, tabAnthologyBtn];
  const allViews = [explorerView, sourcesView, calcView, regsView, anthologyView];

	function activateTab(activeBtn, activeView) {
	  allViews.forEach(v => v.style.display = 'none');
	  allTabBtns.forEach(b => b.classList.remove('active'));
	  activeView.style.display = 'block';   // ← was ''
	  activeBtn.classList.add('active');
	}

  tabExplorerBtn.addEventListener('click', () => activateTab(tabExplorerBtn, explorerView));
  tabSourcesBtn.addEventListener('click', () => activateTab(tabSourcesBtn, sourcesView));
  tabCalcBtn.addEventListener('click', () => {
    activateTab(tabCalcBtn, calcView);
    renderCalculationTab();
  });
  tabAnthologyBtn.addEventListener('click', () => activateTab(tabAnthologyBtn, anthologyView));
  tabRegsBtn.addEventListener('click', () => {
    activateTab(tabRegsBtn, regsView);
    renderRegimesTab();
    renderJoshiScatter();
    renderBlasiFigure2();
  });

  renderAnthologyStats();
  renderAnthologyYearChart();
  renderAnthologyTopChart();
  renderAnthologyScatter();
  renderAnthologyCumulative();

  const debouncedAnthologySearch = debounce(renderAnthologyPapers, 80);
  document.getElementById('anthologySearch').addEventListener('input', debouncedAnthologySearch);
  renderAnthologyPapers();
}

async function loadData() {
  const [csvText, resources, anthologyText] = await Promise.all([
    fetch('data/full_language_list.csv').then(r => r.text()),
    fetch('data/resources.json').then(r => r.json()),
    fetch('data/anthology_llm_cache.jsonl').then(r => r.text())
  ]);
  RESOURCES = resources;
  anthologyData = parseJSONL(anthologyText);
  return parseCSV(csvText);
}

init();