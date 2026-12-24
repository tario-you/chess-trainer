// Plays the trainer the way a person does: moves by pressing squares, some right and some wrong.
(async () => {
  if (window.__checking) return
  window.__checking = true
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
    await Promise.all(Object.keys(idx.buckets).map(async (b) => (await (await fetch(`data/puzzles/r${b}.json`)).json()).forEach((p) => bank.set(key(afterSetup(p), p[1].includes(' w ')), p))))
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
  const press = async (sq) => {
    const before = released
    trace.push(sq)
    await send({ press: at(sq) })
    // a hand lets go of one square before it presses the next: on a busy Mac the events can lag behind
    await until(`the press on ${sq}`, () => released > before, 5000)
    // and an eye sees what the press did only once it is drawn
    for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r))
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
  const used = new Set()
  /** which puzzle is on the board, by what is on it */
  const find = () => bank.get(key(pieces(), black()))
  const button = (t) => [...document.querySelectorAll('main button')].find((b) => b.innerText.trim().startsWith(t))
  const tiles = () => document.querySelector('[data-testid=today]').innerText.split('/')[0].trim()

  const solve = async (p, wrongFirst) => {
    const moves = p[2].split(' ')
    if (wrongFirst) {
      // any legal move that isn't the answer: the king or a pawn has one nearly always, the marks on the board say which
      const side = black() ? 'b' : 'w'
      for (const [sq, v] of Object.entries(pieces())) {
        if (v[1] !== side) continue
        await press(sq)
        const dest = [...board().querySelectorAll('square.move-dest')].map(squareOf)
        const to = dest.find((d) => sq + d !== moves[1].slice(0, 4))
        if (to && !(v.endsWith('pawn') && /[18]$/.test(to))) { await press(to); break }
        await press(sq)
      }
      await until('the miss', () => /Not that one|Solved!/.test(text()), 4000)
      // any mate wins a mate in 1, so there the other move can be right as well
      if (/Solved!/.test(text())) return false
      await until('the board back', () => /to move/.test(text()), 4000)
    }
    for (let i = 1; i < moves.length; i += 2) {
      if (i > 1) await until('the move to be taken', () => /keep going/.test(text()), 4000)
      await until('my turn', () => /to move/.test(text()), 6000)
      await wait(120)
      await press(moves[i].slice(0, 2))
      await press(moves[i].slice(2, 4))
      if (moves[i][4]) {
        await wait(150)
        const names = { q: 'queen', r: 'rook', b: 'bishop', n: 'knight' }
        const choice = document.querySelector(`[data-piece=${moves[i][4]}], .promo [aria-label*=${names[moves[i][4]]} i], button[aria-label*=${names[moves[i][4]]} i]`)
        choice?.click()
      }
      await wait(60)
    }
    await until('the verdict', () => /Solved!|Failed/.test(text()), 6000)
    return wrongFirst
  }

  try {
    await log('page ' + location.href)
    let frames = 0
    const count = () => requestAnimationFrame(() => {
      frames++
      count()
    })
    count()
    await wait(1000)
    await log(`page is ${document.visibilityState}, ${frames} frames in a second`)
    await until('the trainer', () => /Finding your level/.test(text()))
    await load()
    await log(`puzzles in the app: ${bank.size}`)
    const N = window.__puzzles ?? 24
    let known
    for (let n = 0; n < N; n++) {
      const p = await until('a puzzle on the board', () => !/Next puzzle/.test(text()) && /to move/.test(text()) && board() && find(), 12000)
      solve.before = tiles()
      if (/Weak spot|Measuring|missed this/.test(text())) throw new Error('the tactic is given away before the answer')
      const again = used.has(p[0])
      used.add(p[0])
      const wrong = await solve(p, [2, 5, 9, 12, 16].includes(n))
      const t = text()
      if (wrong !== /Failed/.test(t)) throw new Error(`puzzle ${p[0]}: wrong=${wrong} but the screen says otherwise`)
      if (tiles() !== String(n + 1)) throw new Error(`day count is ${tiles()} after ${n + 1}`)
      const why = document.querySelector('[data-testid=why]').innerText.replace(/\n+/g, ' | ')
      await log(`${String(n + 1).padStart(2)} ${wrong ? 'missed' : 'solved'} ${p[3]}${again ? ' (seen before)' : ''} · ${why} · ${/Level \d+/.exec(t)?.[0] ?? 'finding ' + /\d+%/.exec(t)?.[0]}`)
      if (n === 2) await send({ shot: 'missed' })
      if (/Level \d+/.test(t) && !known) {
        known = n + 1
        await send({ shot: 'level-found' })
      }
      if (n === N - 1) await send({ shot: 'training' })
      if (n % 2) button('Next puzzle').click()
      else document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      await until('the next one', () => !/Next puzzle/.test(text()), 5000)
    }
    if (!known) throw new Error('no level after ' + N)
    const saved = await rows('puzzleAttempts')
    const kv = (await rows('kv')).find((r) => r.id === 'puzzleRating')
    await log(`presses: ${released} landed, every move taken`)
    await log(`saved: ${saved.length} tries, ${saved.filter((a) => a.solved).length} solved; rating kept ${kv.value.rating}`)
    if (saved.length !== N) throw new Error('saved tries differ')
    const level = /Level \d+/.exec(text())[0]
    // away and back: the level is worked out again from what was saved
    location.hash = '#/puzzles'
    await until('the puzzles page', () => /Run modes/.test(text()))
    location.hash = '#/'
    await until('home', () => /What are we training/.test(text()))
    await wait(500)
    await send({ shot: 'home' })
    location.hash = '#/train'
    await until('the level again', () => text().includes(level))
    await log(`back after leaving: ${level}, ${tiles()} done today`)
    // Stockfish and the rest of the app inside the same web view
    location.hash = '#/analysis?fen=' + encodeURIComponent('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1')
    await until('Stockfish to find mate in 1', () => /M1|#1/.test(text()), 25000)
    await log('Stockfish runs: mate in 1 found')
    await log(errors.length ? 'errors: ' + errors.join('; ') : 'no page errors')
    await send({ exit: errors.length ? 2 : 0 })
  } catch (e) {
    await log('FAILED ' + e.message)
    await log('presses: ' + trace.slice(-18).join(' '))
    await log('errors: ' + errors.join('; '))
    await log(text().replace(/\s+/g, ' ').slice(0, 500))
    if (board()) await log('board: ' + key(pieces(), black()))
    await send({ shot: 'failed' })
    await send({ exit: 1 })
  }
})()
