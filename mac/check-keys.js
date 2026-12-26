// Presses the arrow keys on every board of the app, as a person at the keyboard: back a move, on again, to the start and to the end.
(async () => {
  if (window.__checking) return
  window.__checking = true
  const { send, log, wait, until, text, errors, rows, find, load, board, press, pressAt, pieces, key, black, strike, status, slip, meant, answered, arrows, draw, marked, offPage, turnBar, terms, meaning, skills } = window.checkTools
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
  /** the screens this window goes through: the puzzles, or the rest; both when not split */
  let group = 'puzzles'
  const check = async (name, f) => {
    if (window.__step ? !new RegExp(window.__step, 'i').test(name) : window.__part && window.__part !== group) return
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
  let turns = 0
  /** every way through the moves of the board on screen, which has at least `least` of them; ends where it began */
  const walk = async (least) => {
    const here = placed()
    const trail = [here]
    // the arrows and the letters that do the same, each in its turn
    const names = { back: ['Left', 'A', 'H'], on: ['Right', 'D', 'L'] }
    for (let i = 0; i < least; i++) {
      const by = names.back[turns++ % 3]
      await strike(by)
      await changed(trail[i], `${by} to go back (${i + 1})`)
      trail.push(placed())
    }
    for (let i = least - 1; i >= 0; i--) {
      const by = names.on[turns++ % 3]
      await strike(by)
      await back(trail[i], `${by} to go on (${i + 1})`)
    }
    await strike('Up')
    await changed(here, 'Up to go to the start')
    const first = placed()
    await strike('Left')
    if (placed() !== first) throw new Error('Left moved before the start')
    await strike('Down')
    await back(here, 'Down to go to the end')
  }
  const ready = () => until('a puzzle', () => /to move/.test(text()) && board() && find(), 12000)
  const move = async (uci) => {
    await press(uci.slice(0, 2))
    await press(uci.slice(2, 4))
  }
  /** a piece and a square it may go to that isn't the answer, the piece in hand; null when only pawns, or only the answer, can move */
  const other = async (answer) => {
    const side = black() ? 'b' : 'w'
    for (const [sq, v] of Object.entries(pieces())) {
      if (v[1] !== side || v.endsWith('pawn')) continue
      await press(sq)
      const to = marked('move-dest').map((el) => el.cgKey).find((d) => sq + d !== answer.slice(0, 4))
      if (to) return [sq, to]
      await press(sq)
    }
    return null
  }
  /** a legal move that isn't the answer */
  const miss = async (answer) => {
    const found = await other(answer)
    if (!found) throw new Error('no wrong move to make')
    await press(found[1])
    meant()
  }
  /** a puzzle where a wrong move can be made: past the ones that leave no choice */
  const choice = async () => {
    for (;;) {
      const p = await ready()
      const found = await other(p[2].split(' ')[1])
      if (found) {
        await press(found[0])
        return p
      }
      await click('Show solution')
      await click('Next puzzle')
      await wait(700)
    }
  }
  /** the right button draws in yellow and marks in red, and the next left press wipes both */
  const marks = async () => {
    const [a, b] = ['e4', 'c6']
    await draw(a, b)
    if (!arrows().includes('#ffaa00')) throw new Error('an arrow drawn is not yellow: ' + arrows())
    await draw('d5')
    const [el] = marked('mark-red')
    if (el?.cgKey !== 'd5' || !getComputedStyle(el).backgroundColor.startsWith('rgba(235, 70, 55')) throw new Error('the square marked is not red')
    if (!arrows().includes('#ffaa00')) throw new Error('marking a square lost the arrow')
    if (!marks.shot) await send({ shot: 'marks' })
    marks.shot = true
    await draw('d5')
    if (marked('mark-red').length) throw new Error('marking it again does not clear it')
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
    const p = await choice()
    const answer = p[2].split(' ')
    await walk(1)
    // browsed back, a press on the board returns to the move to find
    const here = placed()
    await strike('Left')
    await changed(here, 'Left before solving')
    await press('e4')
    await back(here, 'a press on the board to return')
    await marks()
    await miss(answer[1])
    if (await answered(key(pieces(), black()) && null)) {
      // back over the answer and the wrong move, and on again
      const shown = placed()
      await strike('Left')
      await changed(shown, 'Left from the answer')
      const wrong = placed()
      await strike('Left')
      await back(here, 'Left to where the wrong move was made')
      await strike('Right')
      await back(wrong, 'Right to the wrong move')
      await strike('Down')
      await back(shown, 'Down to the answer')
      await strike('Enter')
      await back(here, 'Enter to take it back')
      await click('Show solution')
    }
    // straight over the solution playing itself
    await until('the verdict', () => ['solved', 'failed'].includes(status()), 3000)
    await strike('Down')
    const last = placed()
    await wait(700)
    if (placed() !== last) throw new Error(`the solution kept moving after a key: ${last} then ${placed()}`)
    await walk(status() === 'solved' ? 2 : answer.length)
  }

  try {
    await until('the trainer', () => /Skills tested/.test(text()))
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
    await check('Train, a solution of eight moves', async () => {
      const id = '094TE', motifs = ['advancedPawn', 'pawnEndgame'], days = (n) => Date.now() - n * 86_400_000
      // missed three days ago: it comes back first, after a history that fills the list of tactics
      const seen = ['fork', 'pin', 'skewer', 'mateIn1', 'mateIn2', 'deflection', 'sacrifice', 'exposedKing']
      for (let i = 0; i < 32; i++) await seed('puzzleAttempts', { id: 'seed' + i, puzzleId: 'seed' + i, rating: 1200, solved: i % 3 > 0, mode: 'train', date: days(4) + i * 1000, motifs: [seen[i % 8]] })
      await seed('puzzleAttempts', { id: 'long', puzzleId: id, rating: 1230, solved: false, mode: 'train', date: days(3), motifs })
      for (let i = 0; i < 6; i++) await seed('puzzleAttempts', { id: 'later' + i, puzzleId: 'later' + i, rating: 1200, solved: true, mode: 'train', date: days(3) + 1000 + i, motifs: ['fork'] })
      // the puzzle left on the board gives way to the one planted here
      localStorage.removeItem('oc-puzzle:train')
      await go('/train')
      const p = await ready()
      if (p[0] !== id) throw new Error('another puzzle came: ' + p[0])
      await wait(400)
      await send({ shot: 'train-asked' })
      await click('Show solution')
      await until('the whole solution', () => ['solved', 'failed'].includes(status()) && document.querySelectorAll('[data-testid=solution] li').length === 8, 15000)
      // a reason that comes late can take another line
      await until('every reason', () => !/Checking/.test(document.querySelector('[data-testid=solution]').innerText), 15000)
      await wait(300)
      await send({ shot: 'train-long' })
      if (offPage()) throw new Error(offPage())
      // asking for the answer is a miss: it costs points and the puzzle comes back
      if (!/Lesson: /.test(text())) throw new Error('no lesson after the solution was asked for')
      const kept = (await rows('puzzleAttempts')).filter((a) => a.puzzleId === id)
      if (kept.length !== 2 || kept.some((a) => a.solved)) throw new Error('the solution asked for is not kept as a miss')
    })
    await check('One puzzle at a time', async () => {
      const leave = async (path) => {
        await go(path)
        await until('the board', () => board() && ['playing', 'solved', 'failed'].includes(status()), 8000)
        await wait(700)
      }
      for (const path of ['/train', '/puzzles/rated', '/puzzles/rated?theme=pin']) {
        if (path !== '/train') await go(path)
        if (button('Next puzzle')) await click('Next puzzle')
        const p = await choice()
        const here = placed()
        await leave(path)
        if (placed() !== here) throw new Error(path + ': another puzzle after leaving it')
        // a wrong move made, then away: the same puzzle to find, its miss counted once
        const tries = (await rows('puzzleAttempts')).length
        await miss(p[2].split(' ')[1])
        const said = await answered(null)
        await leave(path)
        if (said && (placed() !== here || status() !== 'playing')) throw new Error(path + ': the puzzle missed is not the one to go on with')
        if (said && path === '/train' && !skills()?.every((x) => x[2].startsWith('−'))) throw new Error('the points of the miss are gone')
        if (said) await click('Show solution')
        await until('the end', () => ['solved', 'failed'].includes(status()), 8000)
        await strike('Down')
        const end = placed()
        await wait(300)
        if (placed() !== end) throw new Error('the solution goes on by itself')
        // finished, then away: still there with its solution, until the next one is asked for
        await leave(path)
        if (placed() !== end || !document.querySelector('[data-testid=solution] li')) throw new Error(path + ': the finished puzzle is gone')
        const kept = (await rows('puzzleAttempts')).length - tries
        if (kept !== 1) throw new Error(`${path}: one puzzle counted ${kept} times`)
        await walk(1)
        await click('Next puzzle')
        await until('another one', () => find() && find()[0] !== p[0] && /to move/.test(text()), 8000)
      }
    })
    await check('Rated: what if, explained, and the one before', async () => {
      const path = '/puzzles/rated'
      await go(path)
      const p = await choice()
      const start = placed()
      await click('Show solution')
      await until('the end', () => status() === 'failed', 8000)
      await strike('Down')
      await wait(300)
      const end = placed()
      const shown = () => document.querySelector('[data-testid=whatif]')
      await strike('Up')
      await strike('Right')
      await wait(300)
      await back(start, 'to the start')
      // Explain, the moment the engine's answer is drawn: a press that early was once dropped
      let after = null
      new MutationObserver((_, o) => {
        if (!shown() || !/(White|Black) (answers|is)|even|Checkmate|draw/.test(shown().innerText)) return
        o.disconnect()
        button('Explain').click()
        after = true
      }).observe(document.querySelector('main'), { subtree: true, childList: true, characterData: true })
      await miss(p[2].split(' ')[1])
      await until('the engine', () => after, 6000)
      await wait(400)
      after = placed()
      await until('the moves tried explained', () => /Now you ask/.test(document.querySelector('[data-testid=explanation]')?.innerText) && !document.querySelector('[data-testid=explanation]').dataset.busy, 9000)
      if (placed() !== after) throw new Error('explaining moved the pieces')
      if (offPage()) throw new Error(offPage())
      await click('Back to the solution')
      await wait(300)
      if (shown() || document.querySelector('[data-testid=explanation]')) throw new Error('the move tried is still told')
      await strike('Down')
      await click('Next puzzle')
      const q = await ready()
      const fresh = placed()
      const tries = (await rows('puzzleAttempts')).length
      await click('Previous')
      await until('the one before', () => placed() === end && button('Next puzzle'), 5000)
      // tried again it is practice
      await click('Retry')
      await until('it from its start', () => status() === 'playing' && placed() === start, 4000)
      await click('Show solution')
      await until('its end', () => status() === 'failed' && placed() === end, 8000)
      await click('Next puzzle')
      await until('the one to solve', () => status() === 'playing' && placed() === fresh, 5000)
      if (find()?.[0] !== q[0] || (await rows('puzzleAttempts')).length !== tries) throw new Error('looking back counted, or changed the puzzle')
    })
    await check('Every chess word explained', async () => {
      await go('/puzzles/daily')
      location.hash = '#/puzzles'
      await until('the themes', () => /Zugzwang/.test(text()) && terms().length > 25)
      const words = new Set(terms().map((x) => x.textContent))
      for (const w of ['Intermezzo', 'Fork', 'Skewer', 'Zugzwang', 'X-ray attack', 'Back rank mate', 'Attacking f2/f7']) if (!words.has(w)) throw new Error(w + ' has no dotted line')
      document.querySelector('main').scrollTop = 1e6
      await wait(300)
      if (!(await meaning('Intermezzo')).startsWith('Intermezzo. A surprise move')) throw new Error('intermezzo is not explained')
    })
    await check('A phone, where nothing scrolls', async () => {
      const root = document.documentElement.style
      const fits = async (what) => {
        await wait(350)
        if (offPage()) throw new Error(`${what}: ${offPage()}`)
        const bar = [...document.querySelectorAll('nav')].at(-1).getBoundingClientRect().top
        for (const b of document.querySelectorAll('.acts .btn')) {
          const r = b.getBoundingClientRect()
          if (r.bottom > bar + 1 || r.width < 36 || b.scrollWidth > b.clientWidth + 1) throw new Error(`${what}: ${b.innerText} is cut off`)
        }
      }
      try {
        for (const [phone, w, h, top, foot] of [['plus', 430, 932, 59, 34], ['small', 375, 667, 20, 0]]) {
          await send({ size: [w, h] })
          root.setProperty('--safe-area-inset-top', top + 'px')
          root.setProperty('--safe-area-inset-bottom', foot + 'px')
          for (const path of ['/train', '/puzzles/rated']) {
            const shot = (n) => send({ shot: `phone-${phone}-${path.slice(1).replace('/', '-')}-${n}` })
            await go(path)
            await wait(500)
            if (button('Next')) await click('Next')
            const p = await choice()
            await fits('asked')
            await shot('asked')
            await miss(p[2].split(' ')[1])
            await until('the answer', () => ['refuted', 'solved'].includes(status()), 12000)
            await fits('wrong')
            await shot('wrong')
            if (status() === 'refuted') await click('Show solution')
            await until('the end, its reasons in', () => ['failed', 'solved'].includes(status()) && !/Checking/.test(document.querySelector('[data-testid=coach]').innerText), 15000)
            await fits('done')
            await shot('done')
            const moves = document.querySelectorAll('[data-testid=line] button').length
            for (let i = 0; i < moves; i++) {
              document.querySelectorAll('[data-testid=line] button')[i].click()
              await fits('move ' + (i + 1))
            }
            // the next check finds one to solve
            await click('Next')
            await wait(500)
          }
          await go('/lessons/forks')
          await until('the lesson', () => button('Show solution'))
          await fits('a lesson')
          await send({ shot: `phone-${phone}-lesson` })
          await click('Show solution')
          await wait(1500)
          await fits('a lesson, solved')
          await send({ shot: `phone-${phone}-lesson-done` })
          if (phone === 'small') continue
          await go('/play/bot/pip?color=w')
          await until('the game', () => pieces().e2)
          await fits('a game')
          const side = document.querySelector('.bl-side')
          if (side.scrollHeight - side.clientHeight > 1) throw new Error(`a game: what is under the board scrolls by ${side.scrollHeight - side.clientHeight}`)
          await send({ shot: `phone-${phone}-game` })
        }
      } finally {
        root.removeProperty('--safe-area-inset-top')
        root.removeProperty('--safe-area-inset-bottom')
        await send({ size: [1360, 900] })
        await wait(400)
      }
    })
    await check('Each sidebar by itself', async () => {
      await go('/train')
      await until('a puzzle', () => board() && document.querySelector('.panel-button'))
      await wait(500)
      const w = (q) => document.querySelector(q)?.getBoundingClientRect().width || 0
      const state = () => `${w('nav') ? 'menu' : ''}+${w('.bl-side') ? 'panel' : ''}`
      const press = async (label, want, shot) => {
        const was = w('main cg-board')
        const el = [...document.querySelectorAll('button')].find((b) => b.innerText.trim() === label || b.getAttribute('aria-label') === label)
        if (!el) throw new Error('no button ' + label)
        const r = el.getBoundingClientRect()
        if (document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('button') !== el) throw new Error(label + ' is covered')
        const side = document.querySelector('.bl-side').getBoundingClientRect()
        if (/panel/.test(label) && side.width && r.left < side.right) throw new Error(`${label} is over the panel: ${r.left} < ${side.right}`)
        el.click()
        await until(`${label}: ${want}`, () => state() === want, 1500)
        await wait(300)
        if (shot) await send({ shot })
        const now = w('main cg-board')
        if (/Hide/.test(label) ? now < was : now > was) throw new Error(`${label}: the board went from ${was} to ${now}`)
      }
      if (state() !== 'menu+panel') throw new Error('starts as ' + state())
      await press('Hide panel', 'menu+', 'side-menu')
      await press('Show panel', 'menu+panel')
      await press('Hide menu', '+panel', 'side-panel')
      await press('Hide panel', '+', 'side-none')
      await press('Show menu', 'menu+')
      await press('Hide menu', '+')
      await press('Show panel', '+panel')
      await press('Show menu', 'menu+panel', 'side-both')
    })
    await check('Both sidebars hidden', async () => {
      await go('/train')
      await wait(700)
      if (button('Next puzzle')) await click('Next puzzle')
      const nav = () => document.querySelector('nav')?.getBoundingClientRect().width || 0, panel = () => document.querySelector('.bl-side').getBoundingClientRect().width
      const wide = () => board().getBoundingClientRect().width
      let p = await choice()
      const was = wide()
      await strike('Z')
      await until('both gone', () => !nav() && !panel(), 1500)
      if (wide() <= was) throw new Error(`the board is ${wide()} wide, it was ${was}`)
      await wait(1200)
      await send({ shot: 'focus-asked' })
      const bar = (t) => [...turnBar().querySelectorAll('button')].find((b) => (b.innerText + (b.getAttribute('aria-label') ?? '')).includes(t))
      // a wrong move: answered on the bar, and taken back there
      const here = placed()
      await miss(p[2].split(' ')[1])
      if (await answered(null)) {
        if (!/ is wrong[\s\S]*−\d+\s+([^\n]+\. )?(White|Black) answers \S+/.test(turnBar().innerText)) throw new Error('the bar does not answer: ' + turnBar().innerText)
        if (!/ is wrong(.+ \d{3,4}−\d+)+.*(White|Black) answers/.test(turnBar().textContent)) throw new Error('the bar does not name the skills: ' + turnBar().textContent)
        await send({ shot: 'focus-wrong' })
        bar('Try again').click()
        await back(here, 'Try again on the bar')
        bar('Show solution').click()
      }
      await until('the verdict on the bar', () => ['right', 'shown'].includes(turnBar().dataset.turn) && !/Checking/.test(turnBar().innerText), 12000)
      await wait(700)
      if (!/\S+: .+\./.test(turnBar().innerText)) throw new Error('the bar gives no reason: ' + turnBar().innerText)
      await strike('Down')
      await send({ shot: 'focus-done' })
      bar('Explain').click()
      const card = await until('the explanation beside the board', () => document.querySelector('.explain-card [data-testid=explanation]:not([data-busy])') && document.querySelector('.explain-card'), 9000)
      const c = card.getBoundingClientRect(), b = board().getBoundingClientRect()
      if (c.left < b.right || c.right > innerWidth || c.bottom > innerHeight) throw new Error(`the explanation is at ${Math.round(c.left)} to ${Math.round(c.right)}, the board ends at ${Math.round(b.right)} of ${innerWidth}`)
      await send({ shot: 'focus-explained' })
      bar('Explain').click()
      await wait(200)
      // the arrow keys work here too, the bar telling each move
      await walk(1)
      if (offPage()) throw new Error(offPage())
      bar('Next puzzle').click()
      await until('the next one', () => ['w', 'b'].includes(turnBar()?.dataset.turn) && board() && find(), 8000)
      // Z brings them back, and hides them again; the choice outlives the page
      await strike('Z')
      await until('both back', () => nav() && panel(), 1500)
      await strike('Z')
      await until('both gone again', () => !nav() && !panel(), 1500)
      if (!JSON.parse(localStorage['oc-settings']).state.noPanel) throw new Error('the choice is not kept')
      // where the panel is the screen, it stays
      await go('/lessons/forks')
      await until('the lesson and its text', () => /knight/i.test(text()) && !nav() && panel())
      await strike('Z')
      await until('both back', () => nav() && panel(), 1500)
    })
    // after the screens that count on which puzzle Train gives next: it plays one more
    await check('A slip of the mouse', async () => {
      // Qf1+ mates in two more; e1 and g1 touch f1, d2 does not
      const puzzle = { id: '0C5wP', fen: 'r4r1k/1pp1n1p1/p2p1q1p/3QpN2/1P2P3/P1P3R1/5PPP/R5K1 w - - 5 22', moves: 'f5e7 f6f2 g1h1 f2f1 a1f1 f8f1'.split(' '), rating: 1014, themes: ['backRankMate', 'mateIn3', 'sacrifice'] }
      const tries = async () => (await rows('puzzleAttempts')).filter((a) => a.puzzleId === puzzle.id)
      const asked = () => status() === 'slip' && /Did your mouse slip\?/.test(turnBar().innerText) && slip('Yes') && slip('No')
      const mine = (what) => until(what, () => status() === 'playing', 4000)
      location.hash = '#/'
      await until('home', () => /What are we training/.test(text()))
      localStorage.setItem('oc-puzzle:train', JSON.stringify({ pick: { puzzle, motif: 'backRankMate', why: 'weak', chance: 0.75 }, result: null, progress: { played: 3, misses: 0, failed: false, end: null } }))
      await go('/train')
      await mine('the puzzle')
      await strike('Z')
      await wait(1300)
      const here = placed()
      // the hand slips: the question on the bar, and yes undoes the move for nothing
      for (const [to, yes] of [['e1', () => slip('Yes').click()], ['g1', () => strike('Enter')]]) {
        await move('f2' + to)
        await until('the question after ' + to, asked, 1500)
        if (marked('wrong').length || document.querySelector('main [data-verdict=wrong]')) throw new Error('marked wrong before it is known')
        await wait(300)
        for (const b of [slip('Yes'), slip('No')]) if (b.scrollWidth > b.clientWidth + 1) throw new Error(b.innerText + ' is cut off')
        const said = turnBar().querySelector('.truncate')
        if (said.scrollWidth > said.clientWidth) throw new Error('the question is cut off')
        await send({ shot: 'slip-' + to })
        await yes()
        await back(here, 'the board before ' + to)
        if (status() !== 'playing' || (await tries()).length) throw new Error('a slip was counted')
      }
      await move('f2f1')
      await until('the rook to take', () => status() === 'playing' && placed() !== here, 4000)
      await move('f8f1')
      await until('the verdict', () => status() === 'solved', 4000)
      const [done, more] = await until('the try kept', async () => ((await tries()).length ? tries() : null), 4000)
      if (more || !done.solved) throw new Error('solved after a slip is not a first try')
      // meant: wrong like any other. The panel asks too when it is there
      await strike('Z')
      await click('Retry')
      await mine('it from its start')
      await move('f6f2')
      await until('the king to step aside', () => status() === 'playing' && placed() === here, 4000)
      await move('f2e1')
      await until('the question again', asked, 1500)
      await wait(300)
      await send({ shot: 'slip-panel' })
      slip('No').click()
      if (!(await answered(null))) throw new Error('a move that was meant is not wrong')
      await click('Try again')
      await back(here, 'the board before it')
      // two squares off is no slip
      await move('f2d2')
      if (status() !== 'wrong' && status() !== 'refuted') throw new Error('two squares off reads as ' + status())
      await answered(null)
      await click('Show solution')
      await until('the end', () => status() === 'failed', 4000)
      await click('Next puzzle')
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
    group = 'rest'
    await check('Lesson', async () => {
      await go('/lessons/forks')
      await until('the lesson', () => /knight/i.test(text()) && status() === 'playing')
      await wait(400)
      await press('b5')
      await press('c7')
      await until('the reply', () => pieces().c7 && !button('Hint')?.disabled && placed(), 3000)
      await wait(700)
      if (!/is correct\s+\S+ \S+/.test(text())) throw new Error('the right move is not told as right, with its reason')
      await walk(2)
      // a wrong move in a lesson is answered too
      const here = placed()
      const mine = Object.keys(pieces()).find((sq) => sq === 'c7')
      await press(mine)
      const to = marked('move-dest').map((el) => el.cgKey).find((d) => d !== 'e8' && d !== 'a8')
      await press(to)
      if (await answered(null)) {
        await send({ shot: 'lesson-wrong' })
        await click('Try again')
        await back(here, 'Try again to take it back')
      }
    })
    await check('A lesson left halfway', async () => {
      const at = () => document.querySelector('main').innerText.match(/Step (\d+) of/)?.[1]
      await go('/lessons/hanging-pieces')
      await wait(500)
      const first = [placed(), at()]
      if (button('Show solution')) await click('Show solution')
      await until('the step done', () => button('Next') || button('Continue'), 8000)
      await click(button('Next') ? 'Next' : 'Continue')
      await until('the second step', () => placed() !== first[0] && at() !== first[1], 5000)
      await wait(400)
      const second = placed()
      await go('/lessons/hanging-pieces')
      await wait(600)
      if (placed() !== second) throw new Error('the lesson starts over')
    })
    await check('Explain, signed out', async () => {
      await go('/puzzles/rated')
      await ready()
      await click('Show solution')
      await click('Explain')
      await until('what to do', () => /Claude Code is signed out/.test(text()), 9000)
      await click('Hide')
      await click('Explain')
      await until('a second try', () => /Claude Code is signed out/.test(text()), 9000)
    })
    await check('Lesson against the engine', async () => {
      await go('/lessons/kq-vs-k')
      await until('the practice', () => /Practice/i.test(text()))
      await wait(300)
      const side = black() ? 'b' : 'w'
      const [king] = Object.entries(pieces()).find(([, v]) => v === 'x' + side + 'king')
      const start = placed()
      await press(king)
      const to = await until('its moves', () => marked('move-dest')[0]?.cgKey)
      await press(to)
      await changed(start, 'my move')
      const mine = placed()
      await changed(mine, 'the reply').catch(() => until('the reply', () => placed() !== mine, 8000))
      await wait(300)
      await walk(2)
      // the queen given away: the panel names the move, the answer to it and how the game ended
      await click('Retry')
      await until('the start again', () => placed() === start)
      await move('h1e4')
      await until('the end', () => /Qe4\+ is wrong/.test(text()) && /Black answers Kxe4/.test(text()) && /too few pieces are left/.test(text()), 8000)
      await until('the king on e4', () => pieces().e4?.endsWith('bking') && !pieces().e5, 1500)
      await wait(400)
      await send({ shot: 'practice-lost' })
    })
    await check('A goal met against the engine', async () => {
      await go('/lessons/rule-of-the-square')
      for (const [i, m] of ['e3d4', 'a4a5'].entries()) {
        // the pawn stands on a4 in both steps: the black king tells which board is up
        await until('my piece', () => text().includes(`Step ${i + 1} of 3`) && pieces()[['e3', 'f5'][i]] && button('Hint'))
        await wait(300)
        await move(m)
        await click('Next')
      }
      await until('the practice', () => pieces().f3 && pieces().c4)
      // Black's moves come from a Stockfish of the check's own
      const engine = new Worker('stockfish/stockfish-19-lite-single.js')
      const best = () => {
        const on = Object.fromEntries(Object.entries(pieces()).map(([sq, v]) => [sq, { wking: 'K', bking: 'k', wpawn: 'P' }[v.slice(1)]]))
        const rows = [8, 7, 6, 5, 4, 3, 2, 1].map((n) => [...'abcdefgh'].map((f) => on[f + n] ?? '1').join('').replace(/1+/g, (x) => x.length))
        return new Promise((ok) => {
          engine.onmessage = (e) => e.data.startsWith('bestmove') && ok(e.data.split(' ')[1])
          engine.postMessage(`position fen ${rows.join('/')} b - - 0 1`)
          engine.postMessage('go movetime 300')
        })
      }
      for (let i = 0; i < 14; i++) {
        await until('my turn', () => /Goal achieved/.test(text()) || button('Hint'), 8000)
        if (/Goal achieved/.test(text())) break
        await wait(350)
        const m = await best()
        const was = placed()
        await move(m)
        await changed(was, 'my move ' + m)
        await wait(150)
      }
      engine.terminate()
      if (document.querySelector('[data-testid=slip]')) throw new Error('a best move is called wrong')
      if (!/Goal achieved!\s+(A draw: |The engine sees no win)/.test(text())) throw new Error('the goal is met without its reason')
      await send({ shot: 'practice-held' })
    })
    await check('Openings explorer', async () => {
      await go('/openings?tab=explorer')
      await move('e2e4')
      await wait(200)
      await move('e7e5')
      await wait(200)
      await walk(2)
    })
    await check('Openings teacher', async () => {
      await go('/openings/learn/caro-kann/advance-g4')
      const line = ['c7c6', 'd7d5', 'c8f5', 'e7e6', 'f5g6', 'c6c5', 'b8c6']
      const names = ['c6', 'd5', 'Bf5', 'e6', 'Bg6', 'c5', 'Nc6']
      for (const [i, m] of line.entries()) {
        await until('to be shown ' + names[i], () => text().includes(`Play ${names[i]}\n`) && arrows().length)
        await wait(300)
        if (i === 3) await send({ shot: 'opening-learn' })
        await move(m)
      }
      await click('Now from memory')
      const before = ['e4', 'd4', 'e5', 'Nc3', 'g4', 'Nge2', 'Be3']
      for (const [i, m] of line.entries()) {
        await until('to be asked ' + names[i], () => text().includes(`White plays ${before[i]}\n`) && /What would you play here/.test(text()))
        if (arrows().length) throw new Error('the move to remember is on the board')
        await wait(300)
        if (i === 3) await walk(3)
        await move(m)
      }
      await until('the line learned', () => /Line learned!/.test(text()))
      await send({ shot: 'opening-learned' })
      const cards = (await rows('repertoire')).filter((r) => r.color === 'b' && !r.deleted)
      if (cards.length < 7) throw new Error(`${cards.length} cards of 7 kept for review`)
      await go('/openings')
      await until('the line ticked', () => /1\/8 learned/.test(text()))
      await send({ shot: 'openings-list' })
    })
    await check('Opening card', async () => {
      const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'
      await seed('repertoire', { id: 'card', color: 'w', epd: fen.split(' ').slice(0, 4).join(' '), fen, san: 'Nf3', uci: 'g1f3', line: 'e4 e5 Nf3', ease: 2.5, interval: 0, reps: 0, due: Date.now() - 1000 })
      await go('/openings/trainer/w')
      await until('the card', () => pieces().e5)
      await walk(2)
      const here = placed()
      await move('g2g4')
      await answered(null)
      await send({ shot: 'card-wrong' })
      await click('Try again')
      await back(here, 'Try again to take it back')
      if (!arrows().includes('#ffaa00')) throw new Error('the right move is not shown in yellow: ' + arrows())
      await move('g1f3')
      await until('Next', () => button('Next'))
      if (!/Nf3 is correct\s+It brings the knight on f3 into the game/.test(text())) throw new Error('the card does not say why its move is right')
      await send({ shot: 'card-right' })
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
      await go('/play/bot/pip?color=w')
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
      // a letter there is text: d is the start of d4, not a step
      await strike('A')
      if (placed() !== here || field.value !== 'a') throw new Error(`the letter A in the move field reads "${field.value}"`)
    })
    await check('Variant', async () => {
      await go('/variants/atomic/play?vs=human')
      await until('the variant board', () => document.querySelector('.vboard .vpiece'), 15000)
      const sq = async (s) => {
        const r = document.querySelector(`[data-sq=${s}]`).getBoundingClientRect()
        await pressAt([r.left + r.width / 2, r.top + r.height / 2])
        await wait(150)
      }
      const start = placed()
      await sq('e2')
      await sq('e4')
      await changed(start, 'my move')
      await wait(1500)
      await walk(1)
    })
    const mv = (ply, color, quality, best = {}) => ({ ply, san: '?', uci: '', color, quality, loss: 0, accuracy: 0, bestUci: null, bestSan: null, ...best, scoreAfter: { cp: 0 } })
    await seed('games', {
      id: 'game', source: 'bot', pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 *', white: 'Bot', black: 'You', result: '*', userColor: 'b', date: Date.now(),
      review: { depth: 12, accuracy: { white: 90, black: 70 }, moves: [mv(1, 'w', 'book'), mv(2, 'b', 'book'), mv(3, 'w', 'best'), mv(4, 'b', 'best'), mv(5, 'w', 'best'), mv(6, 'b', 'mistake', { san: 'Nd4', uci: 'c6d4', bestUci: 'g8f6', bestSan: 'Nf6' })], curve: [50, 50, 50, 50, 50, 50, 50] },
    })
    await check('Game review', async () => {
      await go('/review/game?ply=6')
      await until('the game', () => pieces().d4)
      await walk(6)
      // the mistake tried again: a wrong move is answered, the right one says why
      await click('Retry')
      await until('the position before it', () => !pieces().d4)
      const here = placed()
      await move('e8e7')
      await until('the answer', () => /Ke7 is wrong/.test(text()) && /White answers \S+/.test(text()), 12000)
      await until('the answer on the board', () => arrows().includes('#f85544') && marked('wrong')[0]?.cgKey === 'e7', 1500)
      await send({ shot: 'review-wrong' })
      await click('Try again')
      await back(here, 'Try again to take it back')
      await move('g8f6')
      await until('the reason', () => /Nf6 is correct\s+(?!The strongest)\S+ \S+/.test(text()), 5000)
      await send({ shot: 'review-right' })
    })
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
    await seed('games', {
      id: 'koth', source: 'local', variant: 'kingofthehill', startFen: start, moves: ['e2e4', 'e7e5', 'g1f3', 'a7a6'], white: 'White', black: 'Black', result: '*', date: Date.now(),
      pgn: `[White "White"]\n[Black "Black"]\n[Result "*"]\n[Variant "kingofthehill"]\n[SetUp "1"]\n[FEN "${start}"]\n\n1. e4 e5 2. Nf3 a6 *`,
      review: { depth: 12, accuracy: { white: 90, black: 70 }, moves: [mv(1, 'w', 'book'), mv(2, 'b', 'best'), mv(3, 'w', 'best'), mv(4, 'b', 'mistake', { san: 'a6', uci: 'a7a6', bestUci: 'b8c6', bestSan: 'Nc6' })], curve: [50, 50, 50, 50, 50] },
    })
    await check("A variant's review", async () => {
      await go('/review/koth?ply=4')
      const sq = async (s) => {
        const r = document.querySelector(`[data-sq=${s}]`).getBoundingClientRect()
        await pressAt([r.left + r.width / 2, r.top + r.height / 2])
        await wait(150)
      }
      await until('the variant board', () => document.querySelector('.vboard .vpiece'), 15000)
      await click('Retry')
      await wait(300)
      const here = placed()
      await sq('f8')
      await sq('a3')
      await until('the answer', () => /Ba3 is wrong\s+White answers \S+\s+\S+/.test(text()), 15000)
      await send({ shot: 'variant-wrong' })
      await click('Try again')
      await back(here, 'Try again to take it back')
      // the game's own mistake again is not left bare either
      await sq('a7')
      await sq('a6')
      await until('the answer to the same mistake', () => /a6 is wrong\s+White answers \S+\s+\S+/.test(text()), 15000)
      await click('Try again')
      await back(here, 'Try again after the same mistake')
      await sq('b8')
      await sq('c6')
      await until('the reason', () => /Nc6 is correct\s+It sets up \S+/.test(text()), 15000)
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
