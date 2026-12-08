import { po } from 'gettext-parser';

type NestedStrings = {
  [key: string]: string | NestedStrings;
};

/**
 * Sort nested object by its keys.
 */
export const sort = (obj: NestedStrings): NestedStrings => {
  const result: NestedStrings = {};
  for (const key of Object.keys(obj).sort()) {
    result[key] = typeof obj[key] === 'string' ? obj[key]! : sort(obj[key] as NestedStrings);
  }
  return result;
};

export function poToJson(src: string, lang: string): string {
  // parse gettext file
  const gettext = po.parse(src);
  // build JSON file from gettext
  const json: {
    [lang: string]: {
      [msgid: string]: string | { [msgctxt: string]: string };
    };
  } = {};
  for (const msgctxt in gettext.translations) {
    const values = gettext.translations[msgctxt];
    for (let msgid in values) {
      msgid = msgid.trim();
      if (!msgid) {
        // skip artifactory empty key
        continue;
      }
      const { msgstr: msgstrs } = values[msgid]!;
      const msgstr = msgstrs[0]; // we do not handle specific formats
      if (!msgstr || !msgstr.trim() || msgid === msgstr.trim()) {
        // to save bits, skip entries whose value is equal to key or empty
        continue;
      }

      const jsonLang = json[lang] || {};
      if (msgctxt !== '') {
        jsonLang[msgid] = jsonLang[msgid] || {};
        if (typeof jsonLang[msgid] === 'string') {
          jsonLang[msgid] = { $$noContext: jsonLang[msgid] as string };
        }
        (jsonLang[msgid] as { [msgctxt: string]: string })[msgctxt] = msgstr;
      } else {
        if (typeof jsonLang[msgid] === 'object') {
          (jsonLang[msgid] as { [msgctxt: string]: string })['$$noContext'] = msgstr;
        } else {
          jsonLang[msgid] = msgstr;
        }
      }
      json[lang] = jsonLang;
    }
  }
  return JSON.stringify(sort(json), null, 2);
}
