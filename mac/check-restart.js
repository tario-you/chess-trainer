// Run twice in a row: asks for one hint, which counts as a miss, and says how many tries the day started with.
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
  hint()?.click()
  const counted = ready && (await until(() => today() === before + 1))
  await new Promise((r) => setTimeout(r, 700))
  await send({ log: `  the day started with ${before} done, now ${today()}` })
  await send({ exit: counted ? 0 : 1 })
})()
