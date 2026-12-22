import { compile, compileFixed, fix, tokenize, brokenWords, search, detectScripts, hasUnspacedScript } from './core.js';

const $ = (id) => document.getElementById(id);
const PRESETS = {
  python: [['scikit-learn and bm25s default', '(?u)\\b\\w\\w+\\b'], ['Plain \\w+', '\\w+'], ['Letters only', '[^\\W\\d_]+']],
  javascript: [['Plain \\w+', '\\w+'], ['Words of 3 or more', '\\b\\w{3,}\\b']],
};
const SAMPLES = {
  Tamil: ['தமிழ் மொழி அழகானது', 'தமிழ்', 'தமிழ் மொழி இலங்கையில் பேசப்படுகிறது.\nதம்பி மழையில் நனைந்தான்.\nஅவன் மிகவும் மகிழ்ச்சியாக இருந்தான்.'],
  Sinhala: ['ශ්‍රී ලංකාවේ ජනාධිපතිවරයා'],
  Hindi: ['हिन्दी भाषा सुंदर है।'],
  Bengali: ['বাংলা ভাষা সুন্দর'],
  'Arabic (with vowels)': ['كَتَبَ الطَّالِبُ الدَّرْسَ'],
  English: ['The quick brown fox'],
};
const FIELDS = ['flavor', 'pattern', 'text', 'query', 'docs'];

function chips(el, tokens, cut) {
  el.replaceChildren(...tokens.map((t) => {
    const s = document.createElement('span');
    s.textContent = t.text;
    if (cut(t)) s.className = 'cut';
    return s;
  }));
  if (!tokens.length) el.textContent = 'Nothing. These words would not be searchable.';
}

function cell(row) {
  const td = document.createElement('td');
  td.textContent = row ? (row.shared.length ? `Match on ${row.shared.join(', ')}` : 'No match') : 'Not available';
  return td;
}

function update() {
  const { flavor, pattern, text, query, docs } = Object.fromEntries(FIELDS.map((f) => [f, $(f).value]));
  let re;
  $('error').textContent = '';
  $('pattern').removeAttribute('aria-invalid');
  try {
    re = compile(pattern, flavor);
  } catch (e) {
    $('error').textContent = e.message;
    $('pattern').setAttribute('aria-invalid', 'true');
    for (const el of document.querySelectorAll('.output')) el.hidden = true;
    return;
  }
  for (const el of document.querySelectorAll('.output')) el.hidden = false;
  const all = `${text}\n${query}\n${docs}`;
  let fixedSrc = null;
  let fixedRe = null;
  let fixError = '';
  try {
    fixedSrc = fix(pattern, flavor, detectScripts(all));
    fixedRe = compileFixed(fixedSrc, flavor);
  } catch (e) {
    fixedSrc = null;
    fixError = e.message;
  }

  const before = tokenize(re, text);
  const { total, broken } = brokenWords(text, before);
  const words = [...text.matchAll(/[\p{L}\p{M}\p{N}_\u200c\u200d]+/gu)].map((m) => [m.index, m.index + m[0].length]);
  const isCut = (t) => words.some(([a, b]) => t.start < b && t.end > a && (t.start > a || t.end < b));
  $('verdict').textContent = !total ? 'Type some sample text to test.'
    : broken.length ? `${broken.length} of ${total} ${total === 1 ? 'word is' : 'words are'} cut apart or missed`
    : total === 1 ? 'The word stays whole' : `All ${total} words stay whole`;
  $('note').textContent = hasUnspacedScript(all) ? 'This text includes a script written without spaces between words. A regex cannot split it into words; use a word segmenter.' : '';
  chips($('before'), before, isCut);
  if (fixedRe) chips($('after'), tokenize(fixedRe, text), isCut);
  else $('after').textContent = fixError;

  const same = fixedSrc === pattern;
  $('fixbox').hidden = !fixedSrc;
  $('fix').textContent = fixedSrc ?? '';
  $('fixnote').textContent = same ? 'Your pattern has no \\w or \\b to change.'
    : flavor === 'javascript' ? 'Use it with the u flag, for example new RegExp(pattern, "gu").'
    : 'Covers the scripts in your sample, query and documents, plus accented Latin. Add text in another script to include it. Rebuild your index after changing the pattern.';

  const lines = docs.split('\n').filter((d) => d.trim());
  const a = search(re, query, lines);
  const b = fixedRe ? search(fixedRe, query, lines) : [];
  $('results').replaceChildren(...a.map((r, i) => {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.textContent = r.doc;
    td.dir = 'auto';
    const left = cell(r);
    if (b[i] && !!r.shared.length !== !!b[i].shared.length) left.className = 'wrong';
    tr.append(td, left, cell(b[i]));
    return tr;
  }));
  history.replaceState(null, '', `#${new URLSearchParams(FIELDS.map((f) => [f, $(f).value]))}`);
}

function presets() {
  $('preset').replaceChildren(...PRESETS[$('flavor').value].map(([name, p]) => new Option(name, p)), new Option('Your own', ''));
}
function syncPreset() {
  const known = PRESETS[$('flavor').value].some(([, p]) => p === $('pattern').value);
  $('preset').value = known ? $('pattern').value : '';
}
function loadSample(name) {
  const [text, query, docs] = SAMPLES[name];
  $('text').value = text;
  $('query').value = query ?? text.split(' ')[0];
  $('docs').value = docs ?? text;
}

for (const name of Object.keys(SAMPLES)) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = name;
  b.addEventListener('click', () => { loadSample(name); update(); });
  $('samples').append(b);
}
const saved = new URLSearchParams(location.hash.slice(1));
if (PRESETS[saved.get('flavor')]) $('flavor').value = saved.get('flavor');
presets();
loadSample('Tamil');
$('pattern').value = PRESETS[$('flavor').value][0][1];
for (const f of FIELDS.slice(1)) if (saved.has(f)) $(f).value = saved.get(f);
syncPreset();

$('flavor').addEventListener('change', () => { presets(); $('pattern').value = $('preset').value; update(); });
$('preset').addEventListener('change', () => { if ($('preset').value) $('pattern').value = $('preset').value; update(); });
for (const f of FIELDS.slice(1)) $(f).addEventListener('input', () => { syncPreset(); update(); });
$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('fix').textContent);
    $('copy').textContent = 'Copied';
  } catch {
    getSelection().selectAllChildren($('fix'));
    $('copy').textContent = 'Selected, press Ctrl+C';
  }
  setTimeout(() => { $('copy').textContent = 'Copy pattern'; }, 2000);
});
update();
