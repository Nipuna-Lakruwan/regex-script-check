// Pure logic: no DOM. Runs in the browser and in Node tests.

// Mark ranges per script, following the list merged into Haystack (deepset-ai/haystack#13781).
// Each range stops before the script's own punctuation (such as the danda), so sentences still split.
export const SCRIPTS = {
  Sinhala: { test: /\p{Script=Sinhala}/u, marks: '\\u0d81-\\u0df3', joiners: true },
  Tamil: { test: /\p{Script=Tamil}/u, marks: '\\u0b82-\\u0bd7', joiners: true },
  Devanagari: { test: /\p{Script=Devanagari}/u, marks: '\\u0900-\\u0963', joiners: true },
  Bengali: { test: /\p{Script=Bengali}/u, marks: '\\u0981-\\u09e3', joiners: true },
  Gurmukhi: { test: /\p{Script=Gurmukhi}/u, marks: '\\u0a01-\\u0a75', joiners: true },
  Gujarati: { test: /\p{Script=Gujarati}/u, marks: '\\u0a81-\\u0ae3', joiners: true },
  Oriya: { test: /\p{Script=Oriya}/u, marks: '\\u0b01-\\u0b63', joiners: true },
  Telugu: { test: /\p{Script=Telugu}/u, marks: '\\u0c00-\\u0c63', joiners: true },
  Kannada: { test: /\p{Script=Kannada}/u, marks: '\\u0c81-\\u0c83\\u0c85-\\u0ce3', joiners: true },
  Malayalam: { test: /\p{Script=Malayalam}/u, marks: '\\u0d00-\\u0d4e\\u0d57\\u0d62\\u0d63', joiners: true },
  Arabic: { test: /\p{Script=Arabic}/u, marks: '\\u0610-\\u061a\\u064b-\\u065f\\u0670\\u06d6-\\u06dc\\u06df-\\u06e4\\u06e7\\u06e8\\u06ea-\\u06ed', joiners: false },
  Hebrew: { test: /\p{Script=Hebrew}/u, marks: '\\u0591-\\u05bd\\u05bf\\u05c1\\u05c2\\u05c4\\u05c5\\u05c7', joiners: false },
};
const LATIN_MARKS = '\\u0300-\\u036f';
// These scripts do not put spaces between words, so no \w change can find their words.
const NO_SPACES = /[\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

export const detectScripts = (text) => Object.keys(SCRIPTS).filter((s) => SCRIPTS[s].test.test(text));
export const hasUnspacedScript = (text) => NO_SPACES.test(text);

const boundary = (w) => `(?:(?<![${w}])(?=[${w}])|(?<=[${w}])(?![${w}]))`;
const notBoundary = (w) => `(?:(?<=[${w}])(?=[${w}])|(?<![${w}])(?![${w}]))`;

// Walks a pattern once and lets `on` rewrite each piece.
function walk(src, on) {
  let out = '';
  let inClass = false;
  let classStart = 0;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '\\') {
      if (i + 1 >= src.length) throw new Error('The pattern ends with a lone backslash.');
      out += on.escape(src[++i], inClass);
    } else if (!inClass && c === '[') {
      inClass = true;
      out += c;
      if (src[i + 1] === '^') out += src[++i];
      classStart = i + 1;
    } else if (inClass && c === ']' && i > classStart) {
      inClass = false;
      out += c;
    } else if (inClass) {
      out += on.classChar(c, i === classStart || src[i + 1] === ']');
    } else {
      out += c;
    }
  }
  if (inClass) throw new Error('A character class [ is never closed.');
  return out;
}

function splitFlags(src, flavor) {
  const m = flavor === 'python' && /^\(\?([a-zA-Z]+)\)/.exec(src);
  if (!m) return { prefix: '', flags: '', body: src };
  if (/[^uims]/.test(m[1])) throw new Error(`The inline flag (?${m[1]}) is not supported here.`);
  return { prefix: m[0], flags: m[1].replace('u', ''), body: src.slice(m[0].length) };
}

// Compiles a Python or JavaScript pattern to a JS RegExp that behaves the same way.
// Python's \w is Unicode letters, numbers and _. JavaScript's is ASCII only.
export function compile(src, flavor) {
  if (!src) throw new Error('Enter a pattern.');
  const { flags, body } = splitFlags(src, flavor);
  const py = flavor === 'python';
  const w = py ? '\\p{L}\\p{N}_' : 'A-Za-z0-9_';
  const d = py ? '\\p{Nd}' : '0-9';
  let js = walk(body, {
    escape(c, inClass) {
      if (c === 'w') return inClass ? w : `[${w}]`;
      if (c === 'W') return `[^${w}]`;
      if (c === 'd') return inClass ? d : `[${d}]`;
      if (c === 'D') return `[^${d}]`;
      if (c === 'b') return inClass ? '\\x08' : boundary(w);
      if (c === 'B' && !inClass) return notBoundary(w);
      if (py && c === 'A') return '^';
      if (py && c === 'Z') return '$';
      if (/[a-zA-Z0-9]/.test(c)) return `\\${c}`;
      const ok = inClass ? /[\^$\\.*+?()[\]{}|/&\-!#%,:;<=>@`~]/ : /[\^$\\.*+?()[\]{}|/]/;
      return ok.test(c) ? `\\${c}` : c;
    },
    classChar: (c, edge) => (/[()[{}/|&]/.test(c) || (c === '-' && edge) ? `\\${c}` : c),
  });
  if (py) js = js.replace(/\(\?P</g, '(?<');
  try {
    return new RegExp(js, `gv${flags}`);
  } catch {
    throw new Error('This pattern could not be read. Check brackets, or features JavaScript lacks.');
  }
}

export function tokenize(re, text) {
  return [...text.matchAll(re)].filter((m) => m[0]).map((m) => ({ text: m[0], start: m.index, end: m.index + m[0].length }));
}

// Returns the same pattern, in the same language, with marks counted as part of a word.
export function fix(src, flavor, scripts) {
  if (!/\\[wWbB]/.test(src)) return src;
  const { prefix, body } = splitFlags(src, flavor);
  let w;
  if (flavor === 'python') {
    const joiners = scripts.some((s) => SCRIPTS[s].joiners) ? '\\u200c\\u200d' : '';
    w = `\\w${LATIN_MARKS}${scripts.map((s) => SCRIPTS[s].marks).join('')}${joiners}`;
  } else {
    w = '\\p{L}\\p{M}\\p{N}_\\u200c\\u200d';
  }
  // Greedy word runs do not need the \b, and dropping it keeps the result readable.
  if (body === '\\b\\w+\\b') return `${prefix}[${w}]+`;
  if (body === '\\b\\w\\w+\\b') return `${prefix}[${w}]{2,}`;
  // [^\W\d_] means "a word character that is not a digit or _". Say that directly, so the marks can be added.
  const direct = body.replace(/\[\^\\W((?:\\.|[^\]\\])*)\]/g, (_, rest) => (rest ? `(?:(?![${rest}])\\w)` : '\\w'));
  return prefix + walk(direct, {
    escape(c, inClass) {
      if (c === 'w') return inClass ? w : `[${w}]`;
      if (c === 'W') {
        if (inClass) throw new Error('A \\W inside [ ] cannot be rewritten automatically.');
        return `[^${w}]`;
      }
      if (c === 'b' && !inClass) return boundary(w);
      if (c === 'B' && !inClass) return notBoundary(w);
      return `\\${c}`;
    },
    classChar: (c) => c,
  });
}

// The fixed Python pattern keeps \w, so it can be compiled like any other. The fixed JS one is already native.
export const compileFixed = (src, flavor) => (flavor === 'python' || !/\\p\{M\}/.test(src) ? compile(src, flavor) : new RegExp(src, 'gu'));

const WORD = /[\p{L}\p{N}_][\p{L}\p{M}\p{N}_\u200c\u200d]*/gu;

// A word is broken when no single token covers all of it.
export function brokenWords(text, tokens) {
  const words = [...text.matchAll(WORD)].filter((m) => /[\p{M}\u200c\u200d]/u.test(m[0]) || [...m[0]].length > 1);
  const broken = words.filter((m) => !tokens.some((t) => t.start <= m.index && t.end >= m.index + m[0].length));
  return { total: words.length, broken: broken.map((m) => m[0]) };
}

const norm = (s) => s.normalize('NFC').toLowerCase();

// Which documents share at least one token with the query, as a keyword search would see it.
export function search(re, query, docs) {
  const q = new Set(tokenize(re, norm(query)).map((t) => t.text));
  return docs.map((doc) => {
    const shared = [...new Set(tokenize(re, norm(doc)).map((t) => t.text).filter((t) => q.has(t)))];
    return { doc, shared };
  });
}
