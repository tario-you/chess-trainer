// The app opened again after check.js: the day's 24 tries are still there, and one more (a hint is a miss) makes 25.
(async () => {
  if (window.__checking) return
  window.__checking = true
  const send = (m) => window.webkit.messageHandlers.check.postMessage(m)
  const today = () => Number(document.querySelector('[data-testid=today]')?.innerText.split('/')[0] ?? NaN)
  const until = async (f) => {
    for (let i = 0; i < 200; i++) {
      if (f()) return true
      await new Promise((r) => setTimeout(r, 50))
    }
    return false
  }
  const hint = () => [...document.querySelectorAll('main button')].find((b) => b.innerText.trim() === 'Hint' && !b.disabled)
  const ready = await until(hint)
  const before = today()
  const level = document.querySelector('h1').innerText
  hint()?.click()
  const counted = ready && (await until(() => today() === before + 1))
  await send({ log: `opened again: ${level}, ${before} done today, one more makes ${today()}` })
  await send({ exit: counted && before === 24 && /Level/.test(level) ? 0 : 1 })
})()
