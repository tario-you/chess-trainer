// What the checks share: reading the app's board off the screen, and pressing it and the keyboard as a person does.
window.checkTools = (() => {
  const send = (m) => window.webkit.messageHandlers.check.postMessage(m)
  const log = (s) => send({ log: String(s) })
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  const until = async (what, f, ms = 15000) => {
    const end = Date.now() + ms
    for (;;) {
      const v = await f()
      if (v) return v
      if (Date.now() > end) throw new Error('waited for: ' + what)
      await wait(40)
    }
  }
  const text = () => document.querySelector('main')?.innerText ?? ''
  const errors = []
  addEventListener('error', (e) => errors.push(e.message))
  addEventListener('unhandledrejection', (e) => errors.push(String(e.reason)))
  addEventListener('securitypolicyviolation', (e) => errors.push('blocked ' + e.violatedDirective + ' ' + e.blockedURI))
  const rows = (store) =>
    new Promise((ok, no) => {
      const r = indexedDB.open('open-chess')
      r.onerror = () => no(r.error)
      r.onsuccess = () => {
        // asked before the app made its tables: an open connection here would keep it from making them
        if (!r.result.objectStoreNames.contains(store)) return r.result.close(), ok([])
        const q = r.result.transaction(store).objectStore(store).getAll()
        q.onsuccess = () => {
          r.result.close()
          ok(q.result)
        }
      }
    })
  const bank = new Map()
  const load = async () => {
    const idx = await (await fetch('data/puzzles/index.json')).json()
    await Promise.all(Object.keys(idx.buckets).map(async (b) => (await (await fetch(`data/puzzles/r${b}.json`)).json()).forEach((p) => {
      const k = key(afterSetup(p), p[1].includes(' w '))
      // a few positions are in two puzzles: the longer line covers both
      if ((bank.get(k)?.[2].length ?? 0) < p[2].length) bank.set(k, p)
    })))
  }
  const board = () => document.querySelector('cg-board')
  const black = () => board().closest('.cg-wrap').classList.contains('orientation-black')
  const turn = (x, y) => (black() ? [7 - x, 7 - y] : [x, y])
  /** the square a piece or a mark sits on */
  const squareOf = (el) => {
    const r = el.getBoundingClientRect(), b = board().getBoundingClientRect()
    const [x, y] = turn(Math.round((r.left - b.left) / (b.width / 8)), Math.round((r.top - b.top) / (b.height / 8)))
    return 'abcdefgh'[x] + (8 - y)
  }
  const at = (sq) => {
    const r = board().getBoundingClientRect()
    const [x, y] = turn(sq.charCodeAt(0) - 97, 8 - Number(sq[1]))
    return [r.left + ((x + 0.5) * r.width) / 8, r.top + ((y + 0.5) * r.height) / 8]
  }
  /** the presses as the page got them, to tell one that never came from one the board ignored */
  const trace = []
  let released = 0
  for (const kind of ['mousedown', 'mouseup'])
    addEventListener(
      kind,
      (e) => {
        trace.push(`${kind} ${Math.round(e.clientX)},${Math.round(e.clientY)}`)
        if (kind === 'mouseup') released++
      },
      true,
    )
  /** an eye sees what a press did only once it is drawn */
  const drawn = async () => {
    for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r))
  }
  const press = async (sq) => {
    const before = released
    trace.push(sq)
    await send({ press: at(sq) })
    // a hand lets go of one square before it presses the next: on a busy Mac the events can lag behind
    await until(`the press on ${sq}`, () => released > before, 5000)
    await drawn()
  }
  /** the pieces on the board as square to piece, read off the screen */
  const pieces = () => {
    const out = {}
    for (const p of board().querySelectorAll('piece:not(.ghost):not(.fading)')) out[squareOf(p)] = p.classList[1][0].replace('k', 'x') + p.classList[0][0] + p.classList[1]
    return out
  }
  const ofFen = (fen) => {
    const names = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }, out = {}
    fen.split(' ')[0].split('/').forEach((row, y) => {
      let x = 0
      for (const c of row) {
        if (c >= '1' && c <= '8') { x += +c; continue }
        const n = names[c.toLowerCase()]
        out['abcdefgh'[x++] + (8 - y)] = n[0].replace('k', 'x') + (c < 'a' ? 'w' : 'b') + n
      }
    })
    return out
  }
  /** the position the solver sees: the puzzle's own with the opponent's first move played */
  const afterSetup = (p) => {
    const at = ofFen(p[1]), m = p[2].slice(0, 5).trim()
    const from = m.slice(0, 2), to = m.slice(2, 4), piece = at[from]
    if (piece.endsWith('pawn') && from[0] !== to[0] && !at[to]) delete at[to[0] + from[1]]
    if (piece.endsWith('king') && Math.abs(from.charCodeAt(0) - to.charCodeAt(0)) === 2) {
      const [a, b] = to[0] === 'g' ? ['h', 'f'] : ['a', 'd']
      at[b + to[1]] = at[a + to[1]]
      delete at[a + to[1]]
    }
    delete at[from]
    at[to] = m[4] ? { q: 'q', r: 'r', b: 'b', n: 'n' }[m[4]] + piece[1] + { q: 'queen', r: 'rook', b: 'bishop', n: 'knight' }[m[4]] : piece
    return at
  }
  const key = (at, blackToMove) => (blackToMove ? 'b ' : 'w ') + Object.keys(at).sort().map((k) => k + at[k][0] + at[k][1]).join('')
  /** the marks on the board: chessground hides the squares it no longer needs rather than remove them */
  const marked = (cls) => [...board().querySelectorAll('square.' + cls)].filter((el) => el.style.display !== 'none')
  /** the panel that says how a puzzle stands */
  const coach = () => document.querySelector('[data-testid=coach]')
  const status = () => coach()?.dataset.status
  /** the opponent's answer to the wrong move just made, once it is on the board: what the panel says, checked against the board */
  const answered = async (from) => {
    await until('the answer to a wrong move', () => ['refuted', 'solved'].includes(status()), 12000)
    if (status() === 'solved') return null
    await drawn()
    const said = document.querySelector('[data-testid=answer]').innerText.replace(/\n+/g, ' ')
    const reply = /(White|Black) answers (\S+)/.exec(said)
    if (!reply && !/draw/.test(said)) throw new Error('no answer to the wrong move: ' + said)
    if (reply && said.trim() === reply[0]) throw new Error('an answer without a reason: ' + said)
    if (!/ is wrong/.test(coach().innerText)) throw new Error('the panel does not say the move is wrong')
    if (!marked('wrong').length) throw new Error('the wrong move is not marked')
    const at = marked('wrong')[0]?.cgKey
    if (reply && pieces()[at] && !reply[2].includes('x') && !document.querySelector('main [data-verdict=wrong]')) throw new Error('no cross on the wrong move')
    if (reply && !arrows().includes('#f85544')) throw new Error('no red arrow for the answer: ' + arrows())
    if (reply && Object.keys(pieces()).length && key(pieces(), black()) === from) throw new Error('the answer is not on the board')
    return said
  }
  /** every move of the solution with its reason, as the panel tells them */
  const reasons = () => [...document.querySelectorAll('[data-testid=solution] li > button:first-child')].map((b) => b.innerText.replace(/\s+/g, ' ').trim())
  const arrows = () => [...document.querySelectorAll('main .cg-shapes [stroke]')].map((l) => l.getAttribute('stroke'))
  /** the right button: a drag draws an arrow, a press marks a square */
  const draw = async (a, b = a) => {
    await send({ right: [...at(a), ...at(b)] })
    await drawn()
  }
  /** a real key press, as the keyboard makes it */
  const KEYS = { Left: [123, '\uF702'], Right: [124, '\uF703'], Down: [125, '\uF701'], Up: [126, '\uF700'], Enter: [36, '\r'] }
  const strike = async (name) => {
    const owner = await send({ key: KEYS[name] })
    await drawn()
    return owner
  }
  return { marked, coach, status, answered, reasons, arrows, draw, send, log, wait, until, text, errors, rows, bank, load, board, black, squareOf, at, trace, press, pieces, key, strike, count: () => released }
})()
