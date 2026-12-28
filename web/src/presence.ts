// Tells the server that this session is still connected (#93). The signal has no content: neither the
// page nor the project is sent. The server groups every tab and device of the same person.
export const presenceIntervalMs = 30_000
const minimumGapMs = 5_000

type Listen = Pick<EventTarget, 'addEventListener' | 'removeEventListener'>
type Options = {
  send: () => Promise<unknown>
  page?: Listen & { hidden: boolean }
  host?: Listen
  now?: () => number
}

// Being idle doesn't matter: the signal continues until the page closes, sleeps or signs out.
export function startPresence({ send, page = document, host = window, now = Date.now }: Options) {
  let last = -Infinity
  function beat() {
    // Reconnecting, returning to the tab and the timer can coincide.
    if (now() - last < minimumGapMs) return
    last = now()
    // A lost signal is not an error for the person; allow the next event to try again.
    send().catch(() => { last = -Infinity })
  }
  const visible = () => { if (!page.hidden) beat() }
  const timer = setInterval(beat, presenceIntervalMs)
  host.addEventListener('online', beat)
  host.addEventListener('pageshow', beat)
  page.addEventListener('visibilitychange', visible)
  beat()
  return function stop() {
    clearInterval(timer)
    host.removeEventListener('online', beat)
    host.removeEventListener('pageshow', beat)
    page.removeEventListener('visibilitychange', visible)
  }
}
