// The Mac's side of ios/check.sh: a puzzle played on the phone comes in by itself, then one is played here.
(async () => {
  if (window.__checking) return
  window.__checking = true
  const { send, log, until, rows } = window.checkTools
  const head = () => JSON.parse(localStorage.getItem('oc-github') ?? '{}').head
  const tries = async () => (await rows('puzzleAttempts')).length
  const hint = () => [...document.querySelectorAll('main button')].find((b) => b.innerText.trim() === 'Hint' && !b.disabled)
  try {
    await until('a puzzle and the tries from GitHub', async () => hint() && head() && (await tries()), 45000)
    const [had, at] = [await tries(), head()]
    await log(`ready with ${had} tries`)
    await until("the phone's try", async () => head() !== at && (await tries()) > had, 110000)
    await log("the phone's try came in by itself")
    const then = head()
    hint().click()
    await until('the try made here to reach GitHub', () => head() !== then, 60000)
    await log('one played here is saved')
    // ios/check.sh ends it
  } catch (e) {
    await log('FAILED ' + e.message)
    await send({ exit: 1 })
  }
})()
