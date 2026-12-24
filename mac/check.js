// Plays the trainer the way a person does: moves by pressing squares, some right and some wrong.
(async () => {
  if (window.__checking) return
  window.__checking = true
  const { send, log, wait, until, text, errors, rows, bank, load, board, black, squareOf, trace, press, pieces, key, count: released } = window.checkTools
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
    const draw = () => requestAnimationFrame(() => {
      frames++
      draw()
    })
    draw()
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
    await log(`presses: ${released()} landed, every move taken`)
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
