# regex-script-check

**Check whether your search regex breaks Sinhala, Tamil, Hindi or Arabic words, and copy the fix.**

**[Try it in your browser](https://nipuna-lakruwan.github.io/regex-script-check/)**. Nothing to install, and nothing you paste leaves the page.

```python
re.findall(r"\w+", "தமிழ்")                               # ['தம', 'ழ']  one word, cut in two
re.findall(r"[\w\u0b82-\u0bd7\u200c\u200d]+", "தமிழ்")    # ['தமிழ்']
```

Python's `\w` doesn't match combining marks, which is how these scripts write most vowels. Search tools that split text with `\w` index fragments and return the wrong documents. JavaScript's `\w` is ASCII only, so it misses the words completely.

## What it does

- Takes your Python or JavaScript pattern and shows which words it cuts or misses.
- Writes a corrected pattern in the same language.
- Shows which documents a keyword search would match before and after.

It covers Sinhala, Tamil, Devanagari, Bengali, Gurmukhi, Gujarati, Odia, Telugu, Kannada, Malayalam, Arabic and Hebrew. The mark ranges follow the ones in [the fix merged into Haystack](https://github.com/deepset-ai/haystack/pull/13781).

## What it doesn't do

- Thai, Lao, Khmer, Burmese, Chinese and Japanese don't put spaces between words. They need a word segmenter, not a regex.
- Patterns with `\W` inside `[ ]` are only rewritten in the negated form, such as `[^\W\d_]`.
- Python's verbose flag `(?x)` isn't supported.

## Tests

```sh
npm test                # Node 22 or newer, no dependencies
python test/parity.py   # compares results with Python's own re module on 13,500 random strings
```

## License

MIT
