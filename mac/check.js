// Plays the trainer the way a person does: moves by pressing squares, some right and some wrong.
(async () => {
  if (window.__checking) return
  window.__checking = true
  const { send, log, wait, until, text, errors, turnBar, leftOut, rows, bank, load, board, black, squareOf, trace, press, pieces, key, marked, strike, status, coach, answered, reasons, count: released } = window.checkTools
  const used = new Set()
  let misses = 0, flashes = 0
  /** which puzzle is on the board, by what is on it */
  const find = () => bank.get(key(pieces(), black()))
  const button = (t) => [...document.querySelectorAll('main button')].find((b) => b.innerText.trim().startsWith(t))
  const tiles = () => document.querySelector('[data-testid=today]').innerText.split('/')[0].trim()

  const solve = async (p, wrongFirst) => {
    // whose move it is, at the foot of the board and across it: the side the pieces say
    const mover = black() ? 'b' : 'w', words = black() ? 'Black to move' : 'White to move'
    if (turnBar().dataset.turn !== mover || !turnBar().innerText.includes(words)) throw new Error(`the turn bar says ${turnBar().dataset.turn} ${turnBar().innerText} for ${mover}`)
    const flash = document.querySelector('[data-testid=turn-flash]')
    if (flash && !flash.innerText.includes(words)) throw new Error('the flash names the wrong side')
    if (flash) flashes++
    const moves = p[2].split(' ')
    const at0 = pieces()
    let inHand = false
    if (wrongFirst) {
      // any legal move that isn't the answer: the king or a pawn has one nearly always, the marks on the board say which
      const side = black() ? 'b' : 'w'
      for (const [sq, v] of Object.entries(pieces())) {
        if (v[1] !== side) continue
        await press(sq)
        const dest = marked('move-dest').map(squareOf)
        const to = dest.find((d) => sq + d !== moves[1].slice(0, 4))
        if (to && !(v.endsWith('pawn') && /[18]$/.test(to))) { await press(to); break }
        await press(sq)
      }
      const start = key(at0, black())
      const said = await answered(start)
      // any mate wins a mate in 1, so there the other move can be right as well
      if (!said) return false
      await log(`   ${document.querySelector('[data-testid=coach] .strong, [data-testid=coach]').innerText.split('\n')[0]}. ${said}`)
      if (turnBar().dataset.turn !== 'wrong') throw new Error('the turn bar does not turn red')
      await send({ shot: `wrong-${misses}` })
      // the three ways to take it back: the button, the keyboard, and just reaching for a piece
      if (misses % 3 === 0) button('Try again').click()
      else if (misses % 3 === 1) await strike('Enter')
      else {
        await press(moves[1].slice(0, 2))
        inHand = true
      }
      misses++
      await until('the board back', () => status() === 'playing' && key(pieces(), black()) === start, 4000)
    }
    let played = 0
    for (let i = 1; i < moves.length; i += 2) {
      const over = () => ['solved', 'failed'].includes(status())
      if (i > 1) await until('the move to be taken', () => / is correct/.test(coach().innerText) || over(), 4000)
      // the shorter of two puzzles with this position ends here
      if (i > 1 && over()) break
      played++
      await until('my turn', () => status() === 'playing', 6000)
      await wait(120)
      // the piece reached for to take the wrong move back is in hand already
      if (!inHand || i > 1) await press(moves[i].slice(0, 2))
      await press(moves[i].slice(2, 4))
      if (moves[i][4]) {
        await wait(150)
        const names = { q: 'queen', r: 'rook', b: 'bishop', n: 'knight' }
        const choice = document.querySelector(`[data-piece=${moves[i][4]}], .promo [aria-label*=${names[moves[i][4]]} i], button[aria-label*=${names[moves[i][4]]} i]`)
        choice?.click()
      }
      await wait(60)
    }
    await until('the verdict', () => ['solved', 'failed'].includes(status()), 6000)
    if (turnBar().dataset.turn !== 'right' || /−/.test(turnBar().innerText)) throw new Error('a right answer reads ' + turnBar().innerText)
    const why = await until('every reason', () => (reasons().length && !reasons().some((w) => /Checking/.test(w)) ? reasons() : null), 8000)
    const vague = why.find((w) => /The strongest move here/.test(w))
    if (vague) throw new Error(`puzzle ${p[0]}: a move with no real reason: ${vague}`)
    if (why.length !== played) throw new Error(`puzzle ${p[0]}: ${why.length} reasons for ${played} moves`)
    if (why.some((w) => !/ .+\.$/.test(w))) throw new Error(`puzzle ${p[0]}: a move without its reason: ${why}`)
    await log('   ' + why.join(' / '))
    const box = (sel) => document.querySelector(sel).getBoundingClientRect()
    if (box('[data-testid=why]').height && box('[data-testid=solution]').bottom > box('[data-testid=why]').top + 1) throw new Error('the solution runs over the lines below it')
    const next = button('Next puzzle').getBoundingClientRect()
    if (next.bottom > innerHeight || !button('Next puzzle').contains(document.elementFromPoint(next.x + 40, next.y + next.height / 2))) throw new Error('Next puzzle is out of sight')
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
      if (/Weak spot|Measuring|missed this/.test(text()) || reasons().length) throw new Error('the tactic is given away before the answer')
      const again = used.has(p[0])
      used.add(p[0])
      const wrong = await solve(p, [2, 5, 9, 12, 16].includes(n))
      const t = text()
      if (wrong !== (coach().dataset.end === 'found') || wrong !== /Correct, you got it!/.test(t)) throw new Error(`puzzle ${p[0]}: wrong=${wrong} but the screen says otherwise`)
      if (leftOut()) throw new Error('left out though it fits: ' + leftOut())
      // points: a first right answer gains some and shows no minus anywhere, a miss is the other way round
      const signs = [...document.querySelectorAll('main .bl-side .text-loss-text, main .bl-side .text-win-text')].map((e) => e.innerText.trim())
      if (!again && !signs.length && /Level \d+/.test(t)) throw new Error('no points shown after a first try')
      if (signs.some((x) => x.startsWith(wrong ? '+' : '−'))) throw new Error(`a ${wrong ? 'miss' : 'right answer'} shows ${signs}`)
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
    if (flashes < N - 2) throw new Error(`the turn flashed on ${flashes} boards of ${N}`)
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
