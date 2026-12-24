// Plays the phone's page for ios/check.sh, a part each launch (window.__part), and says what it saw.
;(async () => {
  const say = (s) => window.webkit.messageHandlers.check.postMessage(s)
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  const until = async (what, f, ms = 30000) => {
    for (const end = Date.now() + ms; ; await wait(100)) {
      const v = await f()
      if (v) return v
      if (Date.now() > end) throw new Error('waited for: ' + what + ' · ' + document.querySelector('main')?.innerText.replace(/\s+/g, ' ').slice(0, 200))
    }
  }
  const head = () => JSON.parse(localStorage.getItem('oc-github') ?? '{}').head
  const button = (t) => [...document.querySelectorAll('main button')].find((b) => (b.innerText.trim() || b.ariaLabel || '').startsWith(t) && !b.disabled)
  const tries = () =>
    new Promise((ok) => {
      const r = indexedDB.open('open-chess')
      r.onsuccess = () => {
        const q = r.result.transaction('puzzleAttempts').objectStore('puzzleAttempts').count()
        q.onsuccess = () => (r.result.close(), ok(q.result))
      }
    })
  const explained = () => document.querySelector('[data-testid=explanation]:not([data-busy])')?.innerText.replace(/\s+/g, ' ')
  const panel = () => document.querySelector('[data-testid=github]')
  const saves = async (at) => {
    const t = Date.now()
    await until('the save', () => head() && head() !== at, 60000)
    say(`saved ${Math.round((Date.now() - t) / 1000)} s after: ${head().slice(0, 7)}, ${await tries()} tries here`)
  }
  const solve = async () => {
    ;(await until('a puzzle to play', () => button('Show solution') || (button('Next puzzle')?.click(), null))).click()
    ;(await until('Explain', () => button('Explain'))).click()
    say('explained: ' + (await until('the explanation', explained)))
  }
  const profile = async (words) => {
    location.hash = '#/profile'
    await until('the panel', () => words.test(panel()?.innerText))
    panel().scrollIntoView({ block: 'center' })
    say('profile: ' + panel().parentElement.innerText.replace(/\s+/g, ' '))
  }
  try {
    if (window.__part === 'near') {
      // until their progress is in, no screen may show numbers that are not theirs
      const t = performance.now()
      const page = () => document.querySelector('main h1')
      const waits = () => document.querySelector('[data-testid=arriving]')
      await until('the app', () => waits() || page())
      if (!waits()) throw new Error('a page is shown before their progress is in')
      await until('the first page', page, 40000)
      if (!(await tries())) throw new Error('the first page is shown without their progress')
      say(`their progress on screen after ${Math.round(performance.now() - t)} ms`)
    } else if (!head()) {
      // no Mac and nothing from it ever: it says so, and they may start all the same
      ;(await until('the way in', () => button('Start without it'), 40000)).click()
    }
    await until('the page', () => button('Show solution') || button('Next puzzle'))
    const at = head()
    if (window.__part === 'near') {
      await until('the tries from GitHub', head, 40000)
      say(`${await tries()} tries came through the Mac`)
      const then = head()
      await solve()
      await saves(then)
    } else if (window.__part === 'back') {
      await until("the Mac's try", async () => (await tries()) > window.__tries, 40000)
      say(`the Mac's try is here: ${await tries()} tries`)
      await profile(/Last saved/)
    } else {
      // no Mac: with a key it saves all the same, without one it says what it needs
      await solve()
      if (window.__part === 'key') await saves(at)
      else await profile(/Not saved/)
    }
    await wait(400)
    say('done')
  } catch (e) {
    say('FAILED ' + e.message)
  }
})()
