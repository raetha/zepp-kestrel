// More: the Home Assistant address in use, the gesture trigger, instant
// toggle, what the app opens on, how long screens stay on, rooms, the M0
// probes, and unpairing.

import { BasePage } from '@zeppos/zml/base-page'
import { tracked } from './trail.js'
import { push, back } from '@zos/router'
import { text, setText, setLabel, button, ask, listenKeys, COLOR, SIZE } from './ui.js'
import { t, gestureName } from './texts.js'
import { METHOD } from '../lib/protocol.js'
import { fit } from '../lib/label.js'
import { gesture, rooms, settings, setSetting } from './store.js'
import { syncSoon } from './sync.js'
import { SCREEN_STEPS, holdScreen } from './screen.js'

// Instant toggle: Off, then these delays in seconds (any value can be set in Home Assistant)
const DWELL_STEPS = [2, 3, 5]

Page(
  BasePage(
    tracked('more', {
      onInit() {
        this.alive = true
      },

      build() {
        this.unkeys = listenKeys()
        const g = gesture()
        const nRooms = Object.keys(rooms()).length
        text({ y: 34, h: 44, size: SIZE.title, value: t('More') })
        // the address the phone reaches Home Assistant at (the last one that answered)
        this.statusW = text({ x: 70, y: 76, w: 340, h: 58, size: SIZE.small, color: COLOR.quiet, value: '' })
        ask(this, METHOD.STATUS, undefined, 5000)
          .then((st) => this.alive && st && st.url && setText(this.statusW, fit(st.url.replace(/^http:\/\//, ''), 26)))
          .catch(() => null)
        const btn = (i, label, onClick) => button({ x: 110, w: 260, y: 126 + i * 46, h: 42, size: SIZE.small, label, onClick })
        btn(0, g.enabled ? t('Gesture: {gesture}', { gesture: gestureName(g.kind) }) : t('Gesture: off'), () => push({ url: 'page/gesture' }))
        this.dwellW = btn(1, this.dwellLabel(), () => this.nextDwell())
        this.startW = btn(2, this.startLabel(), () => this.toggleStart())
        this.screenW = btn(3, this.screenLabel(), () => this.nextScreen())
        btn(4, nRooms ? t('Rooms ({n})', { n: nRooms }) : t('Rooms'), () => push({ url: 'page/rooms' }))
        btn(5, t('Probes'), () => push({ url: 'page/probes' }))
        btn(6, t('Unpair'), () => this.unpair())
      },

      startLabel() {
        return settings().start.point ? t('Open on: Point') : t('Open on: Home')
      },

      // Open on Point: for launching Kestrel from the watch's shortcut key
      toggleStart() {
        const point = !settings().start.point
        setSetting('start', { point })
        setLabel(this.startW, this.startLabel())
        setText(this.statusW, point ? t('Opens on Point; back for Home') : t('Opens on Home'))
        syncSoon((m, p, ms) => ask(this, m, p, ms), 'settings')
      },

      screenLabel() {
        return t('Screen: {n} s', { n: settings().screen.seconds })
      },

      // how long Kestrel's screens stay on: 10 -> 20 -> 30 -> 60 -> 10 s
      nextScreen() {
        const now = settings().screen.seconds
        const next = SCREEN_STEPS.find((s) => s > now) || SCREEN_STEPS[0]
        setSetting('screen', { seconds: next })
        holdScreen()
        setLabel(this.screenW, this.screenLabel())
        setText(this.statusW, t('Screens stay on {n} s', { n: next }))
        syncSoon((m, p, ms) => ask(this, m, p, ms), 'settings')
      },

      dwellLabel() {
        const d = settings().dwell
        return d.enabled ? t('Instant: {n} s', { n: d.seconds }) : t('Instant: off')
      },

      // Off -> 2 s -> 3 s -> 5 s -> Off
      nextDwell() {
        const d = settings().dwell
        const next = d.enabled ? DWELL_STEPS.find((s) => s > d.seconds) : DWELL_STEPS[0]
        setSetting('dwell', next ? { enabled: true, seconds: next } : { enabled: false })
        setLabel(this.dwellW, this.dwellLabel())
        setText(this.statusW, next ? t('Hold {n} s on a device', { n: next }) : t('Instant toggle off'))
        syncSoon((m, p, ms) => ask(this, m, p, ms), 'settings')
      },

      unpair() {
        setText(this.statusW, t('Unpairing…'))
        ask(this, METHOD.UNPAIR)
          .then(() => this.alive && back())
          .catch(() => this.alive && setText(this.statusW, t('Phone not reachable')))
      },

      onDestroy() {
        this.alive = false
        this.unkeys && this.unkeys()
      },
    }),
  ),
)
