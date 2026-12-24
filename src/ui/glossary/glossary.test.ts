import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup as html } from 'react-dom/server'
import en from '../../i18n/en.json'
import zh from '../../i18n/zh.json'
import { LESSONS } from '../../features/lessons/lessonData'
import { MOTIFS } from '../../features/train/skill'
import { EN } from './en'
import { ZH } from './zh'
import { finder, learnWords } from '.'
import { Fragment, jsx, jsxs } from './jsx-runtime'

const strings = (o: object): string[] => Object.values(o).flatMap((v) => (typeof v === 'string' ? [v] : strings(v as object)))
const said = (text: string, find = finder(EN, true)) => find(text).map((f) => f.entry[0])
/** theme names that are plain words */
const PLAIN = ['short', 'long', 'veryLong', 'oneMove']

describe('the glossary', () => {
  for (const [lang, words, find] of [['en', en, finder(EN, true)], ['zh', zh, finder(ZH, false)]] as const) {
    it(`explains every tactic and theme by its whole name (${lang})`, () => {
      const themes: Record<string, string> = words.themes
      for (const m of MOTIFS) expect(themes[m], m).toBeTruthy()
      for (const [key, name] of Object.entries(themes)) {
        if (PLAIN.includes(key)) continue
        const found = find(name)
        expect(found.map((f) => name.slice(f.start, f.end)), `${key}: ${name}`).toEqual([name])
      }
    })
  }

  it('knows a chess word from a plain one', () => {
    expect(said('A check that sets up Qxb5.')).toEqual(['Check'])
    expect(said('A fork: it attacks the rook on a8 and the king on e8 at once.')).toEqual(['Fork'])
    expect(said('Checkmate: the knight on c6 is pinned, so it can’t take the rook on c1.')).toEqual(['Checkmate', 'Pin'])
    expect(said('Back-rank mate: the king has no escape square.')).toEqual(['Back rank mate'])
    for (const plain of ['Check your connection and try again', 'Checking your move…', 'Couldn’t check that move. Try again.', 'Save the file', 'Exports your data to a file', 'You missed this one on Dec 24', 'Your next rival', 'It takes the rook on b5'])
      expect(said(plain), plain).toEqual([])
  })

  it('uses every word it explains, and explains none with itself', () => {
    const text = [...strings(en), ...LESSONS.flatMap((l) => [l.title.en, l.intro.en, ...l.steps.map((s) => s.text.en)])]
    if (process.env.LIST) for (const s of text) if (said(s).length) console.log(said(s).join(', ') + ' <- ' + s.slice(0, 150))
    const used = new Set(text.flatMap((s) => said(s)))
    // in the names of openings, which come from a file of their own
    const elsewhere = ['Gambit', 'Fianchetto', 'En passant', 'Tempo']
    expect(EN.map((e) => e[0]).filter((n) => !used.has(n) && !elsewhere.includes(n))).toEqual([])
    for (const [name, , meaning] of [...EN, ...ZH]) expect(meaning.toLowerCase(), name).not.toContain(name.toLowerCase())
  })

  it('marks the words where text becomes elements, whatever holds them', async () => {
    await learnWords('en')
    const fork = '<span data-term="Fork">fork</span>'
    expect(html(jsx('p', { children: 'A fork: it attacks the queen.' }))).toBe(`<p><span>A ${fork}: it attacks the queen.</span></p>`)
    expect(html(jsx('button', { children: 'Fork' }))).toBe('<button><span data-term="Fork">Fork</span></button>')
    expect(html(jsxs('p', { children: [jsx('b', { children: 'Nc7+' }), ' is a fork'] }))).toBe(`<p><b>Nc7+</b><span> is a ${fork}</span></p>`)
    expect(html(jsx(Fragment, { children: 'A fork' }))).toBe(`<span>A ${fork}</span>`)
    expect(html(jsx('option', { children: 'Fork' }))).toBe('<option>Fork</option>')
    expect(html(jsx('p', { children: 'Your next rival' }))).toBe('<p>Your next rival</p>')
    await learnWords('fr')
    expect(html(jsx('p', { children: 'A fork' }))).toBe('<p>A fork</p>')
  })
})
