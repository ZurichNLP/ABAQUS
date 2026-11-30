let RESOURCES = {};   

const MAXIMA = {
  Grammars: 30,
  Dictionaries: 20,
  Corpora: 9,
  Models: 11,
  Benchmarks: 9
};

const DEFAULT_WEIGHTS = {
  Grammars: 2,
  Dictionaries: 2,
  Corpora: 5,
  Models: 6,
  Benchmarks: 5,
  Parallel: 4
};

const WEIGHT_PRESETS = {
  "general": { label: "General Purpose",              weights: { Grammars: 2,   Dictionaries: 2,   Corpora: 5,   Models: 6,   Benchmarks: 5,   Parallel: 4   } },
  "mt":      { label: "Machine Translation",          weights: { Grammars: 0.1, Dictionaries: 0.3, Corpora: 3.0, Models: 1.9, Benchmarks: 2.8, Parallel: 1.8 } },
  "bitext":  { label: "Bitext Retrieval",             weights: { Grammars: 0.0, Dictionaries: 0.2, Corpora: 0.3, Models: 3.3, Benchmarks: 4.9, Parallel: 1.3 } },
  "nli":     { label: "Natural Language Inference",   weights: { Grammars: 0.0, Dictionaries: 0.2, Corpora: 0.0, Models: 9.8, Benchmarks: 0.0, Parallel: 0.0 } },
  "qa":      { label: "Question Answering",           weights: { Grammars: 0.0, Dictionaries: 0.0, Corpora: 0.8, Models: 3.0, Benchmarks: 5.9, Parallel: 0.3 } },
  "pos":     { label: "POS Tagging",                  weights: { Grammars: 2.8, Dictionaries: 0.0, Corpora: 0.0, Models: 1.3, Benchmarks: 0.0, Parallel: 6.0 } },
  "docs":    { label: "Linguistic Description",       weights: { Grammars: 8,   Dictionaries: 8,   Corpora: 3,   Models: 1,   Benchmarks: 1,   Parallel: 2   } },
};

// const WEIGHT_PRESETS = {
//   "general": { label: "General Purpose", weights: { Grammars: 2, Dictionaries: 2, Corpora: 5, Models: 6, Benchmarks: 5, Parallel: 4 } },
//   "mt": { label: "Machine Translation", weights: { Grammars: 1, Dictionaries: 1, Corpora: 4, Models: 3, Benchmarks: 4, Parallel: 10 } },
//   "pos": { label: "POS Tagging", weights: { Grammars: 6, Dictionaries: 3, Corpora: 4, Models: 4, Benchmarks: 6, Parallel: 1 } },
//   "nli": { label: "Natural Language Inference", weights: { Grammars: 1, Dictionaries: 1, Corpora: 4, Models: 7, Benchmarks: 7, Parallel: 4 } },
//   "bitext": { label: "Bitext Retrieval", weights: { Grammars: 1, Dictionaries: 1, Corpora: 3, Models: 4, Benchmarks: 4, Parallel: 9 } },
//   "qa": { label: "Question Answering", weights: { Grammars: 1, Dictionaries: 1, Corpora: 5, Models: 7, Benchmarks: 6, Parallel: 2 } },
//   "docs": { label: "Linguistic Description", weights: { Grammars: 8, Dictionaries: 8, Corpora: 3, Models: 1, Benchmarks: 1, Parallel: 2 } },
// };

function weightsMatchPreset(presetWeights) {
  return Object.keys(DEFAULT_WEIGHTS).every(dim => weights[dim] === presetWeights[dim]);
}

function syncPresetDropdown() {
  const select = document.getElementById('weightPreset');
  if (!select) return;
  const matchingKey = Object.entries(WEIGHT_PRESETS).find(([key, p]) => weightsMatchPreset(p.weights));
  select.value = matchingKey ? matchingKey[0] : "custom";
}

const DIMENSION_COLORS = {
  Grammars: '#220901',
  Dictionaries: '#780116',
  Corpora: '#D62828',
  Models: '#F77F00',
  Benchmarks: '#FCBF49',
  Parallel: '#EAE2B7'
};



// Fixed clockwise order for the wedge chart — all six scoring dimensions
const WEDGE_ORDER = ['Grammars', 'Benchmarks', 'Models', 'Parallel', 'Corpora', 'Dictionaries'];
const WEDGE_FIELD = { Grammars: 'grammars', Dictionaries: 'dictionaries', Corpora: 'corpora', Models: 'models', Benchmarks: 'benchmarks', Parallel: 'parallel' };


const _sourceCodeCache = {};
function getSourceCodeSet(category, name) {
  const cacheKey = category + '|' + name;
  if (_sourceCodeCache[cacheKey]) return _sourceCodeCache[cacheKey];
  const arr = (RESOURCES[category] && RESOURCES[category][name]) || [];
  const codes = arr
    .map(s => String(s).trim().toLowerCase().match(/^([a-z]{3})/))
    .filter(Boolean)
    .map(m => m[1]);
  const set = new Set(codes);
  _sourceCodeCache[cacheKey] = set;
  return set;
}
// Returns { corpora: [names...], models: [names...], benchmarks: [names...] } for a given iso3 code
function getSourcesForLanguage(iso3) {
  const result = {};
  ['corpora', 'models', 'benchmarks'].forEach(category => {
    result[category] = Object.keys(RESOURCES[category] || {})
      .filter(name => getSourceCodeSet(category, name).has(iso3));
  });
  return result;
}

// ---------------- Bundled sample dataset ----------------
// const SAMPLE_CSV to get from the other file 

// ---------------- State ----------------
let weights = { ...DEFAULT_WEIGHTS };
let dataset = [];
let sortKey = 'score';
let sortDir = -1; // -1 desc, 1 asc
let searchQuery = '';
let rangeStart = 1;
let rangeEnd = 200;
const MAX_RANGE_SPAN = 500; // safety cap so a huge range doesn't render too many rows at once
let selectedIso3 = null; // currently viewed language in the resource profile chart

// Debounce helper — used so dragging a slider or typing a search query doesn't
// force a full table + chart re-render on every intermediate event when the
// dataset is large (thousands of rows).
function debounce(fn, delay) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}
const debouncedHeavyRender = debounce(() => {
  renderTable();
  renderLongtail();
}, 90);