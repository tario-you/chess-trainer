// The app opened again after check.js: the puzzle it was closed on is still the one on the board, and the 24 tries are
// there with one more (a hint is a miss).
(async () => {
  if (window.__checking) return
  window.__checking = true
  const { send, wait, until, board, black, pieces, key, status, skills, rows } = window.checkTools
  const hint = () => [...document.querySelectorAll('main button')].find((b) => b.innerText.trim() === 'Hint' && !b.disabled)
  try {
    await until('the board', () => board() && status() === 'playing' && hint())
    // a piece still on its way to its square reads as being on another
    let at
    do {
      at = key(pieces(), black())
      await wait(250)
    } while (at !== key(pieces(), black()))
    const same = key(pieces(), black()) === localStorage.getItem('check-given')
    const before = (await rows('puzzleAttempts')).length
    hint().click()
    await until('the hint to count', async () => (await rows('puzzleAttempts')).length === before + 1 && skills(), 5000)
    await send({ log: `opened again: ${same ? 'the same puzzle' : 'ANOTHER PUZZLE'}, ${before} tries kept, one more after a hint: ${skills().map((x) => x.join(' '))}` })
    await send({ exit: same && before === 24 && skills().every((x) => x[2].startsWith('−')) ? 0 : 1 })
  } catch (e) {
    await send({ log: 'FAILED ' + e.message })
    await send({ exit: 1 })
  }
})()
