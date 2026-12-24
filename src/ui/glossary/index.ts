/** A chess word: its name, how it is written in the app's text, and what it means in plain words. */
export type Entry = [name: string, written: RegExp, meaning: string]

export interface Found {
  start: number
  end: number
  entry: Entry
}

/** Languages written without spaces have no word ends to look for. */
const WORDS: Record<string, () => Promise<{ entries: Entry[]; spaced: boolean }>> = {
  en: () => import('./en').then((m) => ({ entries: m.EN, spaced: true })),
  zh: () => import('./zh').then((m) => ({ entries: m.ZH, spaced: false })),
}

export type Finder = (text: string) => Found[]

/** Finds the chess words of a text, the longest where two overlap. The answers are kept: the same words come up on every screen. */
export function finder(entries: Entry[], spaced: boolean): Finder {
  const all = entries.map((entry) => ({ entry, re: new RegExp(spaced ? `(?<![\\w-])(?:${entry[1].source})(?![\\w])` : entry[1].source, 'gi') }))
  const known = new Map<string, Found[]>()
  return (text) => {
    let out = known.get(text)
    if (out) return out
    const hits: Found[] = []
    for (const { entry, re } of all) for (const m of text.matchAll(re)) if (m[0]) hits.push({ start: m.index, end: m.index + m[0].length, entry })
    hits.sort((a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start)
    out = []
    for (const h of hits) if (!out.some((o) => h.start < o.end && o.start < h.end)) out.push(h)
    if (known.size > 4000) known.clear()
    known.set(text, out)
    return out
  }
}

/** the words of the language on screen; none for one with no glossary yet */
let now: { find: Finder; meanings: Map<string, string> } | null = null

/** Has to be done before the language's first text is drawn. */
export async function learnWords(lang: string) {
  const words = await WORDS[lang]?.()
  now = words ? { find: finder(words.entries, words.spaced), meanings: new Map(words.entries.map(([name, , meaning]) => [name, meaning])) } : null
}

export const chessWords = (text: string): Found[] => now?.find(text) ?? []
export const meaningOf = (name: string): string | undefined => now?.meanings.get(name)
