import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { poToJson, sort } from './po-to-json.js';

const HEADER = `msgid ""
msgstr ""
"Content-Type: text/plain; charset=UTF-8\\n"
"Language: fr\\n"
`;

const convert = (entries: string, lang = 'fr', header = HEADER): unknown =>
  JSON.parse(poToJson(`${header}\n${entries}`, lang));

describe('poToJson', () => {
  it('writes the translations under the language key', () => {
    assert.deepEqual(
      convert(`
msgid "Hello"
msgstr "Bonjour"

msgid "Goodbye"
msgstr "Au revoir"
`),
      { fr: { Goodbye: 'Au revoir', Hello: 'Bonjour' } },
    );
  });

  it('formats the JSON with two spaces and sorted keys', () => {
    const json = poToJson(
      `${HEADER}
msgid "b"
msgstr "B"

msgid "a"
msgstr "A"
`,
      'fr',
    );
    assert.equal(json, '{\n  "fr": {\n    "a": "A",\n    "b": "B"\n  }\n}');
  });

  it('skips the header (empty msgid)', () => {
    assert.deepEqual(convert(''), {});
  });

  it('skips the untranslated entries: empty, blank or same as the source', () => {
    assert.deepEqual(
      convert(`
msgid "Empty"
msgstr ""

msgid "Blank"
msgstr "   "

msgid "Same"
msgstr "Same"

msgid "Same with spaces"
msgstr "  Same with spaces "

msgid "Translated"
msgstr "Traduit"
`),
      { fr: { Translated: 'Traduit' } },
    );
  });

  it('keeps the msgstr as it is (not trimmed)', () => {
    assert.deepEqual(
      convert(`
msgid "Name:"
msgstr "Nom : "
`),
      { fr: { 'Name:': 'Nom : ' } },
    );
  });

  it('joins the multi-line strings', () => {
    assert.deepEqual(
      convert(`
msgid ""
"A long "
"message"
msgstr ""
"Un long "
"message"
`),
      { fr: { 'A long message': 'Un long message' } },
    );
  });

  it('writes an entry with a context as an object keyed by its context', () => {
    assert.deepEqual(
      convert(`
msgctxt "verb"
msgid "Close"
msgstr "Fermer"

msgctxt "adjective"
msgid "Close"
msgstr "Proche"
`),
      { fr: { Close: { adjective: 'Proche', verb: 'Fermer' } } },
    );
  });

  it('writes the translation without context under $$noContext, next to the contexts', () => {
    assert.deepEqual(
      convert(`
msgid "Open"
msgstr "Ouvrir"

msgctxt "adjective"
msgid "Open"
msgstr "Ouvert"
`),
      { fr: { Open: { $$noContext: 'Ouvrir', adjective: 'Ouvert' } } },
    );
  });

  it('writes $$noContext when the entry without context comes after the ones with a context', () => {
    // without a header, the first entry read is the one with a context
    assert.deepEqual(
      convert(
        `
msgctxt "adjective"
msgid "Open"
msgstr "Ouvert"

msgid "Open"
msgstr "Ouvrir"
`,
        'fr',
        '',
      ),
      { fr: { Open: { $$noContext: 'Ouvrir', adjective: 'Ouvert' } } },
    );
  });

  it('skips the untranslated entries with a context', () => {
    assert.deepEqual(
      convert(`
msgctxt "verb"
msgid "Close"
msgstr ""

msgctxt "adjective"
msgid "Close"
msgstr "Close"

msgctxt "noun"
msgid "Close"
msgstr "Clôture"
`),
      { fr: { Close: { noun: 'Clôture' } } },
    );
  });

  it('uses the given language as the root key', () => {
    assert.deepEqual(
      convert(
        `
msgid "Hello"
msgstr "Hallo"
`,
        'de_CH',
      ),
      { de_CH: { Hello: 'Hallo' } },
    );
  });

  describe('plural entries', () => {
    const RU = `msgid ""
msgstr ""
"Content-Type: text/plain; charset=UTF-8\\n"
"Language: ru\\n"
"Plural-Forms: nplurals=4; plural=(n%10==1 && n%100!=11 ? 0 : n%10>=2 && n%10<=4 && (n%100<12 || n%100>14) ? 1 : n%10==0 || (n%10>=5 && n%10<=9) || (n%100>=11 && n%100<=14)? 2 : 3);\\n"
`;

    it('writes the plural forms as an array under the singular msgid, in their order', () => {
      assert.deepEqual(
        convert(
          `
msgid "%{n} day"
msgid_plural "%{n} days"
msgstr[0] "%{n} день"
msgstr[1] "%{n} дня"
msgstr[2] "%{n} дней"
msgstr[3] "%{n} дня"
`,
          'ru',
          RU,
        ),
        { ru: { '%{n} day': ['%{n} день', '%{n} дня', '%{n} дней', '%{n} дня'] } },
      );
    });

    it('writes a single form as an array too (a language without plural, as Chinese)', () => {
      assert.deepEqual(
        convert(`
msgid "%{n} day"
msgid_plural "%{n} days"
msgstr[0] "%{n} 天"
`),
        { fr: { '%{n} day': ['%{n} 天'] } },
      );
    });

    it('skips a plural entry while one of its forms is empty or blank', () => {
      assert.deepEqual(
        convert(
          `
msgid "%{n} copy"
msgid_plural "%{n} copies"
msgstr[0] "%{n} копия"
msgstr[1] ""
msgstr[2] "%{n} копий"
msgstr[3] "  "

msgid "%{n} file"
msgid_plural "%{n} files"
msgstr[0] ""
msgstr[1] ""
msgstr[2] ""
msgstr[3] ""
`,
          'ru',
          RU,
        ),
        {},
      );
    });

    it('skips a plural entry whose forms are the source ones', () => {
      assert.deepEqual(
        convert(
          `
msgid "%{n} day"
msgid_plural "%{n} days"
msgstr[0] "%{n} day"
msgstr[1] "%{n} days"
`,
          'en',
        ),
        {},
      );
    });

    it('keeps a plural entry when only some forms are the source ones', () => {
      assert.deepEqual(
        convert(`
msgid "%{n} km"
msgid_plural "%{n} km"
msgstr[0] "%{n} km"
msgstr[1] "%{n} kms"
`),
        { fr: { '%{n} km': ['%{n} km', '%{n} kms'] } },
      );
    });

    it('writes plural entries with a context, and next to a singular entry of the same msgid', () => {
      assert.deepEqual(
        convert(`
msgid "%{n} day"
msgstr "%{n} jour(s)"

msgctxt "short"
msgid "%{n} day"
msgid_plural "%{n} days"
msgstr[0] "%{n} j"
msgstr[1] "%{n} j"
`),
        { fr: { '%{n} day': { $$noContext: '%{n} jour(s)', short: ['%{n} j', '%{n} j'] } } },
      );
    });

    it('keeps the forms as they are (not trimmed)', () => {
      assert.deepEqual(
        convert(`
msgid "%{n} item:"
msgid_plural "%{n} items:"
msgstr[0] "%{n} élément : "
msgstr[1] "%{n} éléments : "
`),
        { fr: { '%{n} item:': ['%{n} élément : ', '%{n} éléments : '] } },
      );
    });
  });
});

describe('sort', () => {
  it('sorts the keys at every level', () => {
    const sorted = sort({ b: { y: 'Y', x: 'X' }, a: 'A', c: { z: { 2: '2', 1: '1' } } });
    assert.deepEqual(Object.keys(sorted), ['a', 'b', 'c']);
    assert.deepEqual(Object.keys(sorted['b'] as object), ['x', 'y']);
    assert.deepEqual(sorted, { a: 'A', b: { x: 'X', y: 'Y' }, c: { z: { 1: '1', 2: '2' } } });
  });

  it('keeps the arrays (plural forms) as they are, in their order', () => {
    const sorted = sort({ b: ['2', '1'], a: { y: ['z', 'a'], x: 'X' } });
    assert.deepEqual(sorted, { a: { x: 'X', y: ['z', 'a'] }, b: ['2', '1'] });
    assert.ok(Array.isArray(sorted['b']));
  });

  it('sorts $$noContext before the contexts (code unit order)', () => {
    assert.deepEqual(Object.keys(sort({ verb: 'V', Noun: 'N', $$noContext: 'D' })), ['$$noContext', 'Noun', 'verb']);
  });
});
