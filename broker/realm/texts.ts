import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/** Each locale's texts by message key: the realm's `localizationTexts`. */
export type Texts = Record<string, Record<string, string>>;

const TEXT_FILE = /^(?<key>.+)\.(?:html|txt)$/;

/** Finder leaves a `.DS_Store` in any folder it opens. */
const visibleIn = (folder: string) =>
  readdirSync(folder).filter((name) => !name.startsWith("."));

/** The texts in `<folder>/<locale>/<key>.txt` or `.html`. Why only the last
 *  newline goes: `broker/README.md`, "The texts of the pages and the mails". */
export function readTexts(folder = join(import.meta.dirname, "texts")): Texts {
  return Object.fromEntries(
    visibleIn(folder).map((locale) => [
      locale,
      readLocale(join(folder, locale), locale),
    ]),
  );
}

function readLocale(folder: string, locale: string): Record<string, string> {
  const texts: Record<string, string> = {};
  for (const name of visibleIn(folder)) {
    const key = TEXT_FILE.exec(name)?.groups?.["key"];
    if (key === undefined) {
      throw new Error(
        `texts/${locale}/${name} is not a text: a text is "<key>.txt", or "<key>.html" for HTML.`,
      );
    }
    if (key in texts) {
      throw new Error(
        `texts/${locale}/ has two files for "${key}". A text has one file.`,
      );
    }
    texts[key] = readFileSync(join(folder, name), "utf8").replace(/\n$/, "");
  }
  return texts;
}
