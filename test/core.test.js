import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, compileFixed, fix, tokenize, brokenWords, search, detectScripts, hasUnspacedScript } from '../core.js';

const toks = (re, s) => tokenize(re, s).map((t) => t.text);
const fixed = (src, flavor, text) => compileFixed(fix(src, flavor, detectScripts(text)), flavor);
const SK = '(?u)\\b\\w\\w+\\b';

test('Python \\w cuts a Sinhala word into the fragments reported in Haystack #13780', () => {
  assert.deepEqual(toks(compile('\\w+', 'python'), 'ජනාධිපතිවරයා'), ['ජන', 'ධ', 'පත', 'වරය']);
});

test('the fix keeps words whole in every supported script', () => {
  const samples = ['ජනාධිපතිවරයා පාර්ලිමේන්තුවට', 'ශ්\u200dරී ලංකාව', 'தமிழ் மொழி', 'हिन्दी भाषा', 'বাংলা ভাষা', 'ਪੰਜਾਬੀ ਭਾਸ਼ਾ',
    'ગુજરાતી ભાષા', 'ଓଡ଼ିଆ ଭାଷା', 'తెలుగు భాష', 'ಕನ್ನಡ ಭಾಷೆ', 'മലയാളം ഭാഷ', 'كَتَبَ الطَّالِبُ', 'שָׁלוֹם עוֹלָם'];
  for (const s of samples) for (const p of ['\\w+', '\\b\\w+\\b', SK]) for (const f of ['python', 'javascript']) {
    if (f === 'javascript' && p === SK) continue;
    assert.deepEqual(toks(fixed(p, f, s), s), s.split(' '), `${f} ${p} ${s}`);
  }
});

test('the danda still separates Hindi words', () => {
  const s = 'राजधानी दिल्ली है। ठीक है॥';
  assert.deepEqual(toks(fixed('\\w+', 'python', s), s), ['राजधानी', 'दिल्ली', 'है', 'ठीक', 'है']);
});

test('English is unchanged', () => {
  const s = "Don't stop: 3 quick_brown foxes, a C++ dev.";
  for (const p of ['\\w+', SK, '\\b\\w{3,}\\b']) assert.deepEqual(toks(fixed(p, 'python', s), s), toks(compile(p, 'python'), s));
});

test('JavaScript \\w drops non-Latin text completely', () => {
  assert.deepEqual(toks(compile('\\w+', 'javascript'), 'தமிழ் hello'), ['hello']);
});

test('false matches disappear after the fix (Tamil case from the Haystack tests)', () => {
  const docs = ['தமிழ் மொழி இலங்கையில் பேசப்படுகிறது.', 'தம்பி மழையில் நனைந்தான்.', 'அவன் மிகவும் மகிழ்ச்சியாக இருந்தான்.'];
  const hits = (re) => search(re, 'தமிழ்', docs).filter((r) => r.shared.length).length;
  assert.equal(hits(compile('\\w+', 'python')), 3);
  assert.equal(hits(fixed('\\w+', 'python', docs[0])), 1);
});

test('broken words are counted, and patterns that keep whole words pass', () => {
  const s = 'தமிழ் மொழி hello';
  assert.equal(brokenWords(s, tokenize(compile('\\w+', 'python'), s)).broken.length, 2);
  assert.equal(brokenWords(s, tokenize(compile('\\S+', 'python'), s)).broken.length, 0);
  assert.equal(fix('\\S+', 'python', ['Tamil']), '\\S+');
});

test('classes, named groups and flags', () => {
  assert.deepEqual(toks(compile('[^\\W_]+', 'python'), 'ab_cd'), ['ab', 'cd']);
  assert.deepEqual(toks(compile("[\\w'-]+", 'python'), "it's well-known"), ["it's", 'well-known']);
  assert.deepEqual(toks(compile('(?P<x>\\w+)', 'python'), 'ab cd'), ['ab', 'cd']);
  assert.deepEqual(toks(compile('(?i)[a-c]+', 'python'), 'ABC d'), ['ABC']);
});

test('negated classes such as "letters only" are fixed too', () => {
  const s = 'தமிழ்2 மொழி_ab 123';
  assert.deepEqual(toks(fixed('[^\\W\\d_]+', 'python', s), s), ['தமிழ்', 'மொழி', 'ab']);
});

test('bad input gives a readable error', () => {
  for (const p of ['', '[abc', 'a\\', '(', '(?x)a']) assert.throws(() => compile(p, 'python'), /./);
  assert.throws(() => fix('[\\W_]+', 'python', ['Tamil']), /cannot be rewritten/);
});

test('scripts without spaces are flagged', () => {
  assert.equal(hasUnspacedScript('ภาษาไทย'), true);
  assert.equal(hasUnspacedScript('தமிழ்'), false);
});
