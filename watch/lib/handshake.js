// Gets ZML's handshake with the phone moving again after a page left it pending.
//
// ZML greets the phone (a "shake") before requests, and gives up after 5 s
// with a timer. Zepp OS cancels a page's timers when the page closes, so
// leaving a page while the phone hadn't answered yet leaves the handshake
// pending forever, and every later request, on any page, waits behind it
// (seen on the emulator: Home stuck on "Checking…"). A handshake still
// pending well past its own limit lost its timer: mark it failed so the next
// request starts a fresh one.
//
// This reads ZML's own state (the transport's shakeStatus, shakeTask and fork), so
// watch/test/zml.test.mjs runs it against the installed ZML.

const PENDING = 2 // ZML's shakeStatus
const FAILED = 4
const STUCK_MS = 5500 // ZML's handshake gives up after 5 s

/** `onReset` is called when a stuck handshake was given up. */
export function unstickHandshake(page, onReset, now = Date.now()) {
  const m = page.globalData && page.globalData.messaging
  const tr = m && m.transport
  if (!tr || typeof tr.fork !== 'function') return
  if (!tr.kestrelWatched) {
    const fork = tr.fork.bind(tr)
    tr.fork = (ms) => {
      if (tr.shakeStatus !== PENDING) tr.kestrelShakeAt = Date.now() // a new handshake starts
      return fork(ms)
    }
    tr.kestrelWatched = true
  }
  if (tr.shakeStatus === PENDING && tr.kestrelShakeAt && now - tr.kestrelShakeAt > STUCK_MS) {
    onReset()
    tr.shakeStatus = FAILED
    try {
      if (tr.shakeTask) tr.shakeTask.reject(new Error('handshake abandoned'))
    } catch (e) {
      // nothing waited on it
    }
  }
}
