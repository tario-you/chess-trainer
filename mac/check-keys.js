// Presses the arrow keys on every board of the app, as a person at the keyboard: back a move, on again, to the start and to the end.
(async () => {
  if (window.__checking) return
  window.__checking = true
  const { send, log, wait, until, text, errors, bank, load, board, press, pieces, key, black, strike } = window.checkTools
  /** what stands on the board, chess or a variant */
  const placed = () => {
    const v = document.querySelector('.vboard')
    if (v) return [...v.querySelectorAll('[data-sq]')].filter((s) => s.querySelector('.vpiece')).map((s) => s.dataset.sq + s.querySelector('.vpiece').innerHTML.length).join()
    return [...document.querySelectorAll('main cg-board piece:not(.ghost):not(.fading)')].map((p) => p.cgKey + p.classList[0][0] + p.classList[1]).sort().join()
  }
  const button = (t) => [...document.querySelectorAll('main button')].find((b) => b.innerText.trim().startsWith(t) && !b.disabled)
  const click = async (t) => (await until(`the button ${t}`, () => button(t))).click()
  const go = async (hash) => {
    location.hash = '#/'
    await until('home', () => /What are we training/.test(text()))
    location.hash = hash
    await until('the board of ' + hash, () => !/What are we training/.test(text()) && document.querySelector('main cg-board, main .vboard'))
  }
  const failures = []
  let boards = 0
  const check = async (name, f) => {
    try {
      await f()
      boards++
      await log(`ok   ${name}`)
    } catch (e) {
      failures.push(name)
      await log(`FAILED ${name}: ${e.message}`)
      await send({ shot: 'keys-' + name.replace(/\W+/g, '-') })
    }
  }
  const changed = (was, what) => until(what, () => placed() !== was, 1500)
  const back = (to, what) => until(what, () => placed() === to, 1500)
  /** every way through the moves of the board on screen, which has at least `least` of them; ends where it began */
  const walk = async (least) => {
    const here = placed()
    const trail = [here]
    for (let i = 0; i < least; i++) {
      await strike('Left')
      await changed(trail[i], `Left to go back (${i + 1})`)
      trail.push(placed())
    }
    for (let i = least - 1; i >= 0; i--) {
      await strike('Right')
      await back(trail[i], `Right to go on (${i + 1})`)
    }
    await strike('Up')
    await changed(here, 'Up to go to the start')
    const first = placed()
    await strike('Left')
    await wait(60)
    if (placed() !== first) throw new Error('Left moved before the start')
    await strike('Down')
    await back(here, 'Down to go to the end')
  }
  const find = () => bank.get(key(pieces(), black()))
  const ready = () => until('a puzzle', () => /to move/.test(text()) && board() && find(), 12000)
  const move = async (uci) => {
    await press(uci.slice(0, 2))
    await press(uci.slice(2, 4))
  }
  /** a legal move that isn't the answer */
  const miss = async (answer) => {
    const side = black() ? 'b' : 'w'
    for (const [sq, v] of Object.entries(pieces())) {
      if (v[1] !== side || v.endsWith('pawn')) continue
      await press(sq)
      const dest = [...board().querySelectorAll('square.move-dest')].map((el) => el.cgKey)
      const to = dest.find((d) => sq + d !== answer.slice(0, 4))
      if (to) return press(to)
      await press(sq)
    }
    throw new Error('no wrong move to make')
  }
  const seed = (store, row) =>
    new Promise((ok, no) => {
      const r = indexedDB.open('open-chess')
      r.onerror = () => no(r.error)
      r.onsuccess = () => {
        const tx = r.result.transaction(store, 'readwrite')
        tx.objectStore(store).put({ updatedAt: Date.now(), ...row })
        tx.oncomplete = () => (r.result.close(), ok())
        tx.onerror = () => no(tx.error)
      }
    })
  /** a puzzle screen: its keys before the first move, over a wrong one, and through the whole solution */
  const puzzle = async () => {
    const p = await ready()
    const answer = p[2].split(' ')
    await walk(1)
    // browsed back, a press on the board returns to the move to find
    const here = placed()
    await strike('Left')
    await changed(here, 'Left before solving')
    await press('e4')
    await back(here, 'a press on the board to return')
    await miss(answer[1])
    await until('the board back', () => /to move|Solved!/.test(text()) || /Failed/.test(text()), 5000)
    if (/to move/.test(text())) await click('Show solution')
    // straight over the solution playing itself
    await until('the verdict', () => /Failed|Solved!/.test(text()), 3000)
    await strike('Down')
    await wait(80)
    const last = placed()
    await wait(700)
    if (placed() !== last) throw new Error('the solution kept moving after a key')
    await walk(/Solved!/.test(text()) ? 2 : answer.length)
  }

  try {
    await until('the trainer', () => /Finding your level/.test(text()))
    await load()
    await check('Train, before any click', async () => {
      await ready()
      const here = placed()
      const owner = await strike('Left')
      await changed(here, `Left on a fresh window (the keyboard is with ${owner})`)
      await strike('Right')
      await back(here, 'Right on a fresh window')
    })
    await check('Train', puzzle)
    await send({ shot: 'keys-train' })
    await check('Train, analyzed', async () => {
      // the puzzle as the solver first sees it: where the analysis opens
      await strike('Up')
      await wait(100)
      await strike('Right')
      await wait(100)
      const start = placed()
      await click('Analyze')
      await until('the analysis', () => /Engine|Stockfish/.test(text()))
      await until('the position', () => board() && placed() === start, 5000)
      const here = placed()
      await strike('Right')
      await changed(here, 'Right into the solution')
      await strike('Left')
      await back(here, 'Left out of it')
      // a switch pressed on the panel leaves the keys with the board
      document.querySelector('main [role=switch]').focus()
      await strike('Right')
      await changed(here, 'Right with a switch focused')
    })
    for (const path of ['/puzzles/rated', '/puzzles/daily', '/puzzles/rated?theme=fork'])
      await check(path, async () => {
        await go(path)
        await puzzle()
      })
    await check('Sprint, running, over and reviewed', async () => {
      await go('/puzzles/rush/survival')
      await click('Start')
      let answer
      for (let i = 0; i < 3; i++) {
        const p = await ready()
        answer = p[2].split(' ')
        if (i === 0) await walk(1)
        const here = placed()
        await miss(answer[1])
        if (i < 2) await until('the next one', () => /to move/.test(text()) && board() && find() && placed() !== here, 8000)
      }
      await until('the end', () => /Play again/.test(text()), 8000)
      const wrong = placed()
      await strike('Left')
      await changed(wrong, 'Left from the move that ended it')
      await strike('Down')
      await wait(80)
      await walk(answer.length)
      document.querySelector('main ul button').click()
      await puzzle()
    })
    await check('Lesson', async () => {
      await go('/lessons/forks')
      await until('the lesson', () => /knight/i.test(text()))
      await press('b5')
      await press('c7')
      await until('the reply', () => pieces().c7 && !button('Hint')?.disabled && placed(), 3000)
      await wait(700)
      await walk(2)
    })
    await check('Lesson against the engine', async () => {
      await go('/lessons/kq-vs-k')
      await until('the practice', () => /Practice/i.test(text()))
      await wait(300)
      const side = black() ? 'b' : 'w'
      const [king] = Object.entries(pieces()).find(([, v]) => v === 'x' + side + 'king')
      const start = placed()
      await press(king)
      const to = await until('its moves', () => board().querySelector('square.move-dest')?.cgKey)
      await press(to)
      await changed(start, 'my move')
      const mine = placed()
      await changed(mine, 'the reply').catch(() => until('the reply', () => placed() !== mine, 8000))
      await wait(300)
      await walk(2)
    })
    await check('Openings explorer', async () => {
      await go('/openings')
      await move('e2e4')
      await wait(200)
      await move('e7e5')
      await wait(200)
      await walk(2)
    })
    await check('Opening card', async () => {
      const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'
      await seed('repertoire', { id: 'card', color: 'w', epd: fen.split(' ').slice(0, 4).join(' '), fen, san: 'Nf3', uci: 'g1f3', line: 'e4 e5 Nf3', ease: 2.5, interval: 0, reps: 0, due: Date.now() - 1000 })
      await go('/openings/trainer/w')
      await until('the card', () => pieces().e5)
      await walk(2)
      await move('g1f3')
      await until('Next', () => button('Next'))
      await walk(3)
    })
    await check('Two players, to the mate and its dialog', async () => {
      await go('/play/local')
      await click('Play')
      await wait(400)
      for (const m of ['f2f3', 'e7e5', 'g2g4', 'd8h4']) {
        await move(m)
        await wait(350)
      }
      await until('the end', () => document.querySelector('dialog[open]'), 4000)
      const here = placed()
      await strike('Left')
      await changed(here, 'Left with the result on screen')
      await strike('Right')
      await back(here, 'Right')
      await until('the dialog to go', () => !document.querySelector('dialog[open]'))
      await walk(4)
    })
    await check('Against a bot', async () => {
      await go('/play/bot/pip')
      await until('my side', () => pieces().e2 && !black())
      const start = placed()
      await move('e2e4')
      await changed(start, 'my move')
      const mine = placed()
      await until('the reply', () => placed() !== mine, 15000)
      await wait(200)
      await walk(2)
      const field = [...document.querySelectorAll('main input')].find((i) => /move/i.test(i.placeholder + i.getAttribute('aria-label')))
      field.focus()
      const here = placed()
      await strike('Left')
      await changed(here, 'Left with the empty move field focused')
      await strike('Right')
      await back(here, 'Right with the empty move field focused')
    })
    await check('Variant', async () => {
      await go('/variants/atomic/play?vs=human')
      await until('the variant board', () => document.querySelector('.vboard .vpiece'), 15000)
      const sq = async (s) => {
        const r = document.querySelector(`[data-sq=${s}]`).getBoundingClientRect()
        await send({ press: [r.left + r.width / 2, r.top + r.height / 2] })
        await wait(150)
      }
      const start = placed()
      await sq('e2')
      await sq('e4')
      await changed(start, 'my move')
      await wait(1500)
      await walk(1)
    })
    const mv = (ply, color, quality, bestUci = null) => ({ ply, san: '?', uci: '', color, quality, loss: 0, accuracy: 0, bestUci, bestSan: null, scoreAfter: { cp: 0 } })
    await seed('games', {
      id: 'game', source: 'bot', pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 *', white: 'Bot', black: 'You', result: '*', userColor: 'b', date: Date.now(),
      review: { depth: 12, accuracy: { white: 90, black: 70 }, moves: [mv(1, 'w', 'book'), mv(2, 'b', 'book'), mv(3, 'w', 'best'), mv(4, 'b', 'best'), mv(5, 'w', 'best'), mv(6, 'b', 'mistake', 'g8f6')], curve: [50, 50, 50, 50, 50, 50, 50] },
    })
    await check('Game review', async () => {
      await go('/review/game?ply=6')
      await until('the game', () => pieces().d4)
      await walk(6)
    })
    await check('My mistakes', async () => {
      await go('/puzzles/mistakes')
      // the bishop's move is drawn a frame after the buttons come alive
      await until('my turn', () => button('Hint') && pieces().c4, 12000)
      await walk(1)
      await click('Show solution')
      await wait(900)
      await walk(2)
    })
    await log(`${boards} boards answer the arrow keys${failures.length ? ', not: ' + failures.join('; ') : ''}`)
    await log(errors.length ? 'errors: ' + errors.join('; ') : 'no page errors')
    await send({ exit: failures.length || errors.length ? 1 : 0 })
  } catch (e) {
    await log('FAILED ' + e.message)
    await send({ shot: 'failed' })
    await send({ exit: 1 })
  }
})()
