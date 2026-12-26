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
  /** a position that is in two puzzles, with each of them */
  const twins = new Map()
  const load = async () => {
    const idx = await (await fetch('data/puzzles/index.json')).json()
    await Promise.all(Object.keys(idx.buckets).map(async (b) => (await (await fetch(`data/puzzles/r${b}.json`)).json()).forEach((p) => {
      const k = key(afterSetup(p), p[1].includes(' w '))
      const had = bank.get(k)
      if (had) twins.set(k, [...(twins.get(k) ?? [had]), p])
      // a few positions are in two puzzles: the longer line covers both where one is the start of the other
      if ((had?.[2].length ?? 0) < p[2].length) bank.set(k, p)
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
  const pressAt = async (point) => {
    const before = released
    await send({ press: point })
    // a hand lets go of one square before it presses the next: on a busy Mac the events can lag behind
    await until(`the press at ${point.map(Math.round)}`, () => released > before, 5000)
    await drawn()
  }
  const press = (sq) => (trace.push(sq), pressAt(at(sq)))
  /** the pieces on the board as square to piece, read off the screen */
  const pieces = () => {
    const out = {}
    for (const p of (board() ?? document.createElement("i")).querySelectorAll('piece:not(.ghost):not(.fading)')) out[squareOf(p)] = p.classList[1][0].replace('k', 'x') + p.classList[0][0] + p.classList[1]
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
  /**
   * Which puzzle is on the board, by what is on it. Two puzzles with one position can part ways at the other side's
   * reply (22Dl4 and 0ykfH): there the trainer's own word on the one it gave decides, and until it has said, nothing does.
   */
  const find = () => {
    const k = key(pieces(), black())
    const all = twins.get(k)
    if (!all || !location.hash.startsWith('#/train')) return bank.get(k)
    try {
      const id = JSON.parse(localStorage.getItem('oc-puzzle:train')).pick.puzzle.id
      return all.find((p) => p[0] === id)
    } catch {
      // not kept yet: asked again
    }
  }
  /** the marks on the board: chessground hides the squares it no longer needs rather than remove them */
  const marked = (cls) => [...(board() ?? document.createElement("i")).querySelectorAll('square.' + cls)].filter((el) => el.style.display !== 'none')
  /** the panel that says how a puzzle stands */
  const coach = () => document.querySelector('[data-testid=coach]')
  const status = () => coach()?.dataset.status
  /** the answers to "Did your mouse slip?", asked when a move lands one square off: on the panel, or on the bar without it */
  const slip = (word) => [...document.querySelectorAll('main button')].find((b) => b.innerText.trim() === word && b.getClientRects().length)
  /** a wrong move of a check is meant, wherever it lands */
  const meant = () => status() === 'slip' && slip('No')?.click()
  /** the opponent's answer to the wrong move just made, once it is on the board: what the panel says, checked against the board */
  const answered = async (from) => {
    await until('the answer to a wrong move', () => (meant(), ['refuted', 'solved'].includes(status())), 12000)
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
  /** what the bar at the foot of the board says: whose move it is ('w' or 'b'), or the verdict ('right' or 'wrong') */
  const turnBar = () => document.querySelector('[data-testid=turn]')
  /** a real key press, as the keyboard makes it */
  const KEYS = { Left: [123, '\uF702'], Right: [124, '\uF703'], Down: [125, '\uF701'], Up: [126, '\uF700'], Enter: [36, '\r'], Z: [6, 'z'], A: [0, 'a'], D: [2, 'd'], H: [4, 'h'], L: [37, 'l'] }
  const strike = async (name) => {
    const owner = await send({ key: KEYS[name] })
    await drawn()
    return owner
  }
  /** the chess words marked on the screen, and the meaning shown when the mouse rests on one */
  const terms = () => [...document.querySelectorAll('main [data-term]')]
  const meaning = async (word) => {
    const find = () => terms().find((x) => x.textContent === word && x.getClientRects().length)?.getBoundingClientRect()
    // what loads above it moves it: where it stands once it has stood still
    let r = find()
    for (let still = 0; still < 3; still++) {
      await wait(100)
      const now = find()
      if (now?.top !== r?.top) still = -1
      r = now
    }
    if (!r) throw new Error(`${word} has no dotted line`)
    const tip = () => document.querySelector('[data-testid=term]')
    await send({ hover: [r.left + r.width / 2, r.top + r.height / 2] })
    const said = await until('the meaning of ' + word, () => tip()?.matches(':popover-open') && tip().innerText, 2000)
    const b = tip().getBoundingClientRect()
    if (b.left < 0 || b.right > innerWidth || b.top < 0 || b.bottom > innerHeight || (b.top < r.bottom && b.bottom > r.top)) throw new Error('the meaning of ' + word + ' is out of place')
    if (!meaning.shot) await send({ shot: 'term' })
    meaning.shot = true
    await send({ hover: [r.left + r.width / 2, 4] })
    await until('the meaning to go', () => !tip(), 2000)
    return said
  }
  /** the skills panel: null while they are not told, else each with the rating and the points */
  const skills = () => {
    const rows = [...document.querySelectorAll('[data-testid=skills] li')]
    if (!rows.length) throw new Error('no skills on the panel')
    return rows[0].hasAttribute('aria-hidden') ? null : rows.map((li) => li.innerText.split('\n').map((x) => x.trim()))
  }
  /** what a board's side panel leaves off the page, on whichever screen is up: it is as tall as the page and nothing in it scrolls */
  const offPage = () => {
    const main = document.querySelector('main'), side = main?.querySelector('.bl-side')
    if (!side) return null
    if (innerWidth < 1024) {
      // a phone: the page stands still, and a puzzle's panel holds all it says
      const fit = side.querySelector('.fit-room')
      for (const el of [main, ...(fit ? [side, fit] : [])]) if (el.scrollHeight - el.clientHeight > 1) return `the phone's ${el === main ? 'page' : 'panel'} scrolls by ${el.scrollHeight - el.clientHeight}`
      return null
    }
    const room = innerHeight - 32, box = side.getBoundingClientRect(), over = (el) => el.scrollHeight - el.clientHeight
    if (over(main) > 1) return `the page scrolls by ${over(main)}`
    // whose move it is stands at the foot of the board, on the page, as wide as the board
    const turn = main.querySelector('[data-testid=turn]')?.getBoundingClientRect(), wide = main.querySelector('.cg-wrap, .vboard')?.getBoundingClientRect()
    if (turn && (turn.bottom > innerHeight || turn.top < wide.bottom - 1 || Math.abs(turn.width - wide.width) > 2)) return `the turn bar is at ${Math.round(turn.top)} to ${Math.round(turn.bottom)}`
    if (!box.width) return null
    if (Math.abs(box.height - room) > 1 || box.bottom > innerHeight) return `the panel is ${Math.round(box.height)} tall on a page with ${room}`
    for (const el of [side, ...side.children]) if (over(el) > 1) return `the panel scrolls by ${over(el)}`
    return null
  }
  /** a part of the panel left out although the page had room for it */
  const leftOut = () => {
    const parts = [...document.querySelectorAll('.bl-side [data-drop][hidden]')].filter((p) => !p.parentElement.closest('[hidden]'))
    const next = parts.sort((x, y) => x.dataset.drop - y.dataset.drop)[0]
    if (!next) return null
    const panel = next.closest('.bl-side').firstElementChild
    panel.style.overflowY = 'hidden'
    next.hidden = false
    const fits = panel.scrollHeight - panel.clientHeight <= 1
    next.hidden = true
    panel.style.overflowY = ''
    return fits ? next.innerText.replace(/\s+/g, ' ').slice(0, 80) || 'a part' : null
  }
  // looked at all the time, so every screen a check goes through counts; one look can fall in the middle of a change
  let before = null
  setInterval(() => {
    const now = offPage()
    if (now && now === before) {
      const said = `${location.hash.split('?')[0]}: ${now}`
      if (!errors.includes(said)) {
        errors.push(said)
        log('OFF THE PAGE ' + said + ' | ' + document.querySelector('.bl-side').innerText.replace(/\s+/g, ' ').slice(0, 300))
      }
    }
    before = now
  }, 150)
  return { terms, meaning, skills, turnBar, offPage, leftOut, marked, coach, status, slip, meant, answered, reasons, arrows, draw, send, log, wait, until, text, errors, rows, bank, find, load, board, black, squareOf, at, trace, press, pressAt, pieces, key, strike, count: () => released }
})()
