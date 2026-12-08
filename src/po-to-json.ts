import { po } from 'gettext-parser';

// a translation, or the plural forms of one, in the order of the plural rules of the language (msgstr[0], msgstr[1]...)
type Translation = string | string[];

type NestedTranslations = {
  [key: string]: Translation | NestedTranslations;
};

/**
 * Sort nested object by its keys. The plural forms (arrays) are values: kept as they are, in their order.
 */
export const sort = (obj: NestedTranslations): NestedTranslations => {
  const result: NestedTranslations = {};
  for (const key of Object.keys(obj).sort()) {
    const value = obj[key]!;
    result[key] = typeof value === 'string' || Array.isArray(value) ? value : sort(value);
  }
  return result;
};

/**
 * The translation of a gettext entry: its msgstr, or the array of its plural forms for an entry with a msgid_plural.
 * None (undefined) when it is not translated: empty, or the same as the source (to save bits); for a plural, when one of
 * its forms is empty, or all of them are the source ones.
 */
const translationOf = (msgid: string, msgidPlural: string | undefined, msgstrs: string[]): Translation | undefined => {
  if (msgidPlural !== undefined) {
    const forms = msgstrs.map((form) => form.trim());
    if (!forms.length || forms.some((form) => !form)) {
      return undefined;
    }
    const sources = [msgid, msgidPlural.trim()];
    if (forms.length === sources.length && forms.every((form, i) => form === sources[i])) {
      return undefined;
    }
    return msgstrs;
  }
  const msgstr = msgstrs[0];
  if (!msgstr || !msgstr.trim() || msgid === msgstr.trim()) {
    return undefined;
  }
  return msgstr;
};

export function poToJson(src: string, lang: string): string {
  // parse gettext file
  const gettext = po.parse(src);
  // build JSON file from gettext
  const json: {
    [lang: string]: {
      [msgid: string]: Translation | { [msgctxt: string]: Translation };
    };
  } = {};
  for (const msgctxt in gettext.translations) {
    const values = gettext.translations[msgctxt];
    for (const key in values) {
      const msgid = key.trim();
      if (!msgid) {
        // skip artifactory empty key
        continue;
      }
      const { msgid_plural: msgidPlural, msgstr: msgstrs } = values[key]!;
      const translation = translationOf(msgid, msgidPlural, msgstrs);
      if (translation === undefined) {
        continue;
      }

      const jsonLang = json[lang] || {};
      const current = jsonLang[msgid];
      const isContexts = (value: typeof current): value is { [msgctxt: string]: Translation } =>
        typeof value === 'object' && !Array.isArray(value);
      if (msgctxt !== '') {
        const contexts = isContexts(current) ? current : current === undefined ? {} : { $$noContext: current };
        contexts[msgctxt] = translation;
        jsonLang[msgid] = contexts;
      } else if (isContexts(current)) {
        current['$$noContext'] = translation;
      } else {
        jsonLang[msgid] = translation;
      }
      json[lang] = jsonLang;
    }
  }
  return JSON.stringify(sort(json), null, 2);
}
