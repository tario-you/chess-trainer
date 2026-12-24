// Progress goes to GitHub by itself and comes back on a Mac that has none: on a branch of its own, never the user's.
(async () => {
  if (window.__checking) return
  window.__checking = true
  const { send, log, until, text, errors, rows, wait } = window.checkTools
  const kept = () => JSON.parse(localStorage.getItem('oc-github') ?? '{}')
  const hint = () => [...document.querySelectorAll('main button')].find((b) => b.innerText.trim() === 'Hint' && !b.disabled)
  try {
    // the app first: it makes its own tables
    await until('a puzzle', hint, 30000)
    if (window.__part !== 'first') {
      // a Mac with nothing saved: the tries made in the first run are fetched
      if ((await rows('puzzleAttempts')).length) throw new Error('this run should start empty')
      await until('the tries from GitHub', async () => (await rows('puzzleAttempts')).length === 1, 30000)
      const [a] = await rows('puzzleAttempts')
      await until('the fetch to be over', () => kept().head, 20000)
      await log(`back from GitHub: ${a.puzzleId}, ${a.solved ? 'solved' : 'missed'}`)
    }
    // the first save of all, with nothing in it, is not the try's
    await until('the first sync to be over', () => kept().head, 20000)
    const had = (await rows('puzzleAttempts')).length
    hint().click()
    await until('the try to be saved here', async () => (await rows('puzzleAttempts')).length === had + 1, 5000)
    await until('the skills to show it', () => /−\d/.test(document.querySelector('[data-testid=skills]').innerText), 3000)
    const head = kept().head
    const since = Date.now()
    await log(`one try made, GitHub at ${head?.slice(0, 7) ?? 'nothing yet'}`)
    // nothing pressed: it goes by itself
    await until('the try to reach GitHub', () => kept().head && kept().head !== head && Object.keys(kept().files).length === 5, 50000)
    await log(`saved by itself after ${Math.round((Date.now() - since) / 1000)} s: commit ${kept().head.slice(0, 7)}`)
    location.hash = '#/profile'
    await until('the panel', () => document.querySelector('[data-testid=github]'))
    await until('it to say so', () => /Last saved/.test(document.querySelector('[data-testid=github]').innerText), 20000)
    await wait(300)
    document.querySelector('[data-testid=github]').scrollIntoView({ block: 'center' })
    await wait(300)
    await send({ shot: 'github' })
    await log(errors.length ? 'errors: ' + errors.join('; ') : 'no page errors')
    await send({ exit: errors.length ? 1 : 0 })
  } catch (e) {
    await log('FAILED ' + e.message + ' · ' + JSON.stringify(kept()) + ' · ' + errors.join('; '))
    await log(text().replace(/\s+/g, ' ').slice(0, 300))
    await send({ shot: 'github-failed' })
    await send({ exit: 1 })
  }
})()
