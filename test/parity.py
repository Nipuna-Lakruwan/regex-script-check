"""Checks that the page shows what Python's own `re` module does, before and after the fix."""
import json, random, re, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PATTERNS = [r"\w+", r"\b\w+\b", r"(?u)\b\w\w+\b", r"\b\w{3,}\b", r"[\w'-]+", r"[^\W_]+", r"[^\W\d_]+", r"\W+", r"\d+|\w+"]
BLOCKS = [(0x20, 0x7E), (0x300, 0x36F), (0x5D0, 0x5EA), (0x621, 0x65F), (0x900, 0x97F), (0x985, 0x9B9),
          (0xB85, 0xBCD), (0xD85, 0xDDF), (0x200C, 0x200D), (0x20, 0x20)]
rng = random.Random(7)


def sample():
    out = []
    for _ in range(rng.randint(3, 30)):
        lo, hi = rng.choice(BLOCKS)
        out += [chr(rng.randint(lo, hi)) for _ in range(rng.randint(1, 4))]
    return "".join(out)


cases = [{"p": p, "s": sample()} for p in PATTERNS for _ in range(1500)]
js = """
import { compile, compileFixed, fix, tokenize, detectScripts } from './core.js';
let d = ''; for await (const c of process.stdin) d += c;
const t = (r, s) => tokenize(r, s).map((x) => x.text);
console.log(JSON.stringify(JSON.parse(d).map(({ p, s }) => {
  let f = null; try { f = fix(p, 'python', detectScripts(s)); } catch {}
  return { before: t(compile(p, 'python'), s), f, after: f && t(compileFixed(f, 'python'), s) };
})));
"""
run = subprocess.run(["node", "--input-type=module", "-e", js], input=json.dumps(cases), capture_output=True, text=True, cwd=ROOT, encoding="utf-8")
if run.returncode:
    sys.exit(run.stderr)
bad = fixes = 0
for case, got in zip(cases, json.loads(run.stdout), strict=True):
    find = lambda p: [m.group() for m in re.finditer(p, case["s"]) if m.group()]
    pairs = [("before", case["p"], got["before"])]
    if got["f"]:
        fixes += 1
        pairs.append(("after", got["f"], got["after"]))
    for label, p, tokens in pairs:
        if find(p) != tokens:
            bad += 1
            if bad <= 5:
                print(label, ascii(p), ascii(case["s"]), ascii(find(p)), ascii(tokens))
print(f"{len(cases)} strings, {fixes} fixed patterns, {bad} differences from Python re")
sys.exit(bool(bad))
