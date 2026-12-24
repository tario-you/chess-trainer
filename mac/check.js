// Plays the trainer the way a person does: moves by pressing squares, some right and some wrong.
(async () => {
  if (window.__checking) return
  window.__checking = true
  const { send, log, wait, until, text, errors, terms, meaning, skills, turnBar, leftOut, rows, bank, load, board, black, squareOf, trace, press, pieces, key, marked, strike, status, coach, answered, reasons, count: released } = window.checkTools
  const used = new Set()
  let misses = 0, flashes = 0
  /** which puzzle is on the board, by what is on it */
  const find = () => bank.get(key(pieces(), black()))
  const button = (t) => [...document.querySelectorAll('main button')].find((b) => b.innerText.trim().startsWith(t))
  const label = (th) => ({ hangingPiece: 'Hanging piece', mateIn1: 'Mate in 1', mateIn2: 'Mate in 2', mateIn3: 'Mate in 3' })[th] ?? th.replace(/[A-Z]/g, (c) => ' ' + c.toLowerCase()).replace(/^./, (c) => c.toUpperCase())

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

  const here = () => key(pieces(), black())
  const arrow = async (k) => {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
    await wait(260)
  }
  /** Once a puzzle is over: back to its start, another move than the solution's, the engine's answer, and back. */
  const whatIf = async (p) => {
    const over = here()
    const moves = p[2].split(' ')
    await arrow('Home')
    for (let i = 0; i < 12; i++) await arrow('ArrowLeft')
    await arrow('ArrowRight')
    const start = here()
    const side = black() ? 'b' : 'w'
    let went = null
    for (const [sq, v] of Object.entries(pieces())) {
      if (v[1] !== side) continue
      await press(sq)
      const to = marked('move-dest').map(squareOf).find((d) => sq + d !== moves[1].slice(0, 4))
      if (to && !(v.endsWith('pawn') && /[18]$/.test(to))) { await press(to); went = sq + to; break }
      await press(sq)
    }
    const panel = () => document.querySelector('[data-testid=whatif]')
    await until('what if', () => /^What if .+\?/.test(coach().innerText) && panel(), 3000)
    const said = await until('the engine to answer', () => (/answers|mate|draw/i.test(panel().innerText) && !/Back to the solution/.test(panel().innerText.split('\n')[0]) ? panel().innerText.split('\n').filter((x) => x.trim()) : null), 6000)
    if (!/(White|Black) is (winning|better)|about even|mate|draw/.test(said.join(' '))) throw new Error('what if does not say who stands better: ' + said)
    await log(`   what if ${went}: ${coach().innerText.split('\n')[0]} ${said.slice(0, 2).join('. ')}`)
    if (turnBar().dataset.turn !== (black() ? 'b' : 'w')) throw new Error('the bar does not say whose turn it is after ' + went)
    if (went && document.querySelector('[data-testid=tactics]') && leftOut()) throw new Error('left out though it fits: ' + leftOut())
    await send({ shot: 'whatif' })
    const tried = here()
    await arrow('a')
    if (here() === tried) throw new Error('the keys do not walk the moves tried')
    await arrow('d')
    if (here() !== tried) throw new Error('the keys do not come back to the move tried')
    button('Back to the solution').click()
    await wait(350)
    if (panel() || here() !== start) throw new Error('back is not where the move was made')
    // the solution's own move from here is the solution
    await press(moves[1].slice(0, 2))
    await press(moves[1].slice(2, 4))
    await wait(350)
    if (panel() || here() === start) throw new Error("the solution's own move is taken for another")
    for (let i = 0; i < 12; i++) await arrow('ArrowRight')
    if (here() !== over) throw new Error('the solution does not end where it did')
  }
  /** Explain: written as it comes, closed and opened again, about this puzzle. */
  const explained = async () => {
    const words = () => document.querySelector('[data-testid=explanation]')?.innerText
    const line = [...document.querySelectorAll('[data-testid=solution] b')].map((b) => b.textContent)
    button('Explain').click()
    await until('Claude at work', () => /Claude is looking/.test(words()), 1500)
    await until('the first words', () => /was loose/.test(words()) && document.querySelector('[data-testid=explanation]').dataset.busy, 9000)
    await until('all of it', () => !document.querySelector('[data-testid=explanation]').dataset.busy, 5000)
    if (!line.every((san) => words().includes(san))) throw new Error(`explained ${words()} for ${line}`)
    if (!terms().some((x) => x.textContent === 'fork' && x.closest('[data-testid=explanation]'))) throw new Error('chess words in the explanation are not explained')
    if (leftOut()) throw new Error('left out though it fits: ' + leftOut())
    await send({ shot: 'explained' })
    button('Hide').click()
    await wait(150)
    if (words() || !reasons().length) throw new Error('the explanation does not close')
    button('Explain').click()
    await wait(150)
    if (!/was loose/.test(words())) throw new Error('an explanation given once is asked for again')
    button('Hide').click()
    await wait(150)
    await log('   explained: ' + line.join(' '))
  }
  /** Back over the last puzzles and forward again, to the one on the board, with nothing recorded. */
  const lookBack = async (past, n) => {
    const before = (await rows('puzzleAttempts')).length
    const now = past.at(-1), text0 = coach().dataset.end
    for (let i = 1; i <= n; i++) {
      button('Previous').click()
      const was = past.at(-1 - i)
      await until('puzzle ' + was.id, () => here() === was.at && /Next puzzle/.test(text()), 5000)
      const told = skills()?.map((x) => x.join(' ')).join()
      if (told !== was.told) throw new Error(`${was.id} looked back at shows ${told}, it was ${was.told}`)
      if (!reasons().length) throw new Error('a puzzle looked back at has no solution')
    }
    await send({ shot: 'previous' })
    for (let i = n - 1; i >= 0; i--) {
      button('Next puzzle').click()
      await until('puzzle ' + past.at(-1 - i).id, () => here() === past.at(-1 - i).at, 5000)
    }
    await wait(300)
    if (coach().dataset.end !== text0 || skills()?.map((x) => x.join(' ')).join() !== now.told) throw new Error('the puzzle come back to is not as it was')
    if ((await rows('puzzleAttempts')).length !== before) throw new Error('looking back was recorded')
    await log(`   back over ${n} puzzles and forward again`)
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
    await until('the trainer', () => /Skills tested/.test(text()))
    await load()
    await log(`puzzles in the app: ${bank.size}`)
    const N = window.__puzzles ?? 24
    const rating = new Map()
    /** what each puzzle said when it was over */
    const past = []
    const NOT = /^(crushing|advantage|equality|short|long|veryLong|oneMove|master|masterVsMaster|superGM|opening|middlegame|endgame|mate|mateIn[45]|clearance|smotheredMate|promotion|discoveredCheck|doubleCheck|queensideAttack|capturingDefender|interference|attackingF2F7|xRayAttack|enPassant|castling|underPromotion|zugzwang|(bishop|knight|queen|queenRook)Endgame|\w+Mate)$/
    for (let n = 0; n < N; n++) {
      const p = await until('a puzzle on the board', () => !/Next puzzle/.test(text()) && /to move/.test(text()) && board() && find(), 12000)
      if (skills() || /missed this/.test(text()) || reasons().length) throw new Error('the tactic is given away before the answer')
      const again = used.has(p[0])
      used.add(p[0])
      const wrong = await solve(p, [2, 5, 9, 12, 16].includes(n))
      const t = text()
      if (wrong !== (coach().dataset.end === 'found') || wrong !== /Correct, you got it!/.test(t)) throw new Error(`puzzle ${p[0]}: wrong=${wrong} but the screen says otherwise`)
      if (leftOut()) throw new Error('left out though it fits: ' + leftOut())
      // every skill the puzzle tests, by name, with the rating on it and what this try did to that rating
      const told = skills()
      const asked = p[4].split(' ').filter((th) => th === 'backRankMate' || !NOT.test(th)).map(label).sort()
      if (told.map((x) => x[0]).sort().join() !== asked.join()) throw new Error(`the skills are ${told.map((x) => x[0])}, the puzzle tests ${asked}`)
      for (const [name, now, points] of told) {
        if (!/^\d{3,4}$/.test(now)) throw new Error(`no rating for ${name}: ${now}`)
        if (again ? points : !(wrong ? /^−\d+$/ : /^\+\d+$/).test(points)) throw new Error(`${name} shows ${points} after a ${wrong ? 'miss' : 'right answer'}${again ? ' on a puzzle seen before' : ''}`)
        const [was, when] = rating.get(name) ?? []
        if (again && when === n - 1 && was !== now) throw new Error(`${name} moved on a puzzle seen before`)
        rating.set(name, [now, n])
        const inList = [...document.querySelectorAll('[data-testid=tactics] li')].map((li) => li.innerText.split('\n').filter((x) => x.trim())).find((x) => x[0].trim() === name)
        if (inList && inList.at(-1).trim() !== now) throw new Error(`${name} is ${now} above and ${inList.at(-1)} in the list`)
        if (!terms().some((x) => x.textContent === name && getComputedStyle(x).textDecorationStyle === 'dotted')) throw new Error(`${name} has no dotted line`)
      }
      if (n === 0) await log('   ' + (await meaning(told[0][0])))
      if (wrong && !/only your first try counts/.test(t)) throw new Error('points are lost under a right answer with no word of why')
      if (/Level|Today/.test(t)) throw new Error('the level or the day is back on the panel')
      const why = document.querySelector('[data-testid=why]').innerText.replace(/\n+/g, ' | ')
      await log(`${String(n + 1).padStart(2)} ${wrong ? 'missed' : 'solved'} ${p[3]}${again ? ' (seen before)' : ''} · ${told.map((x) => x.join(' ')).join(', ')} · ${why}`)
      past.push({ id: p[0], told: told.map((x) => x.join(' ')).join(), at: key(pieces(), black()) })
      if (n === 2) await send({ shot: 'missed' })
      if (n === 3 || n === 7) await whatIf(p)
      if (n === 4) await explained()
      if (n === 6) await lookBack(past, 3)
      if (n === N - 1) await send({ shot: 'training' })
      if (n % 2) button('Next puzzle').click()
      else document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      await until('the next one', () => !/Next puzzle/.test(text()), 5000)
    }
    if (flashes < N - 2) throw new Error(`the turn flashed on ${flashes} boards of ${N}`)
    const saved = await rows('puzzleAttempts')
    const kv = (await rows('kv')).find((r) => r.id === 'puzzleRating')
    await log(`presses: ${released()} landed, every move taken`)
    await log(`saved: ${saved.length} tries, ${saved.filter((a) => a.solved).length} solved; rating kept ${kv.value.rating}`)
    if (saved.length !== N) throw new Error('saved tries differ')
    // away and back: the same puzzle, not another one
    const early = key(pieces(), black())
    await until('the opponent to move first', () => status() === 'playing')
    await wait(400)
    const given = key(pieces(), black())
    const kept = () => JSON.parse(localStorage.getItem('oc-puzzle:train')).pick.puzzle.id
    const id = kept()
    // the one before, from a puzzle not answered yet, and back to it
    button('Previous').click()
    await until('the last one', () => here() === past.at(-1).at, 5000)
    button('Next puzzle').click()
    await until('the unanswered one', () => here() === given && status() === 'playing', 5000)
    if (kept() !== id) throw new Error('looking back changed the puzzle given')
    await log(`given ${id}${early === given ? '' : ', first seen before its opening move'}`)
    for (const [away, there] of [['#/puzzles', /Run modes/], ['#/', /What are we training/]]) {
      location.hash = away
      await until(away, () => there.test(text()))
      await send({ shot: away === '#/' ? 'home' : 'puzzles' })
      location.hash = '#/train'
      await until('the trainer again', () => board() && status() === 'playing')
      await wait(700)
      if (key(pieces(), black()) !== given) throw new Error(`another puzzle after leaving for ${away}: ${id}, then ${kept()}`)
    }
    localStorage.setItem('check-given', given)
    await log('the same puzzle after leaving twice')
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
