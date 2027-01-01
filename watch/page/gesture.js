// The gesture trigger: pick a wrist flick, a finger snap or a finger tap,
// calibrate it, or turn it off. Each gesture keeps its own calibration, so
// switching here or in Home Assistant (the watch's Gesture select) is instant.
// Calibration records five gestures and a few seconds of ordinary aiming
// movement, then sets thresholds between them
// (lib/gesture.js). The result goes to Home Assistant (settings, adjustable
// in the integration's options) and, in full, with the probe results.

import { BasePage } from '@zeppos/zml/base-page'
import { tracked } from './trail.js'
import { pauseDropWristScreenOff, resetDropWristScreenOff } from '@zos/display'
import { text, setText, button, setLabel, ask, listenKeys, SIZE } from './ui.js'
import { accel, gyro } from './sensors.js'
import { gesture, setGesture } from './store.js'
import { sync } from './sync.js'
import { calibrateGesture, peakRate, peakJolt, gestureThresholds } from '../lib/gesture.js'
import { t } from './texts.js'
import { METHOD } from '../lib/protocol.js'
import * as haptics from './haptics.js'

const KINDS = ['flick', 'snap', 'tap']
const LABEL = { flick: /* t */ 'Wrist flick', snap: /* t */ 'Finger snap', tap: /* t */ 'Finger tap' }
const HOW = {
  flick: /* t */ 'On Point, aim, then flick your wrist once to trigger.',
  snap: /* t */ 'On Point, aim, then snap your fingers once to trigger.',
  tap: /* t */ 'On Point, aim, then tap your thumb and finger together once to trigger.',
}
const AFTER_BUZZ = {
  flick: /* t */ 'After each buzz, flick your wrist once. {n} times.',
  snap: /* t */ 'After each buzz, snap your fingers once. {n} times.',
  tap: /* t */ 'After each buzz, tap your thumb and finger together once. {n} times.',
}
const NONE_NOW = { flick: /* t */ 'No wrist flicks.', snap: /* t */ 'No finger snaps.', tap: /* t */ 'No finger taps.' }
const SHARPER = { flick: /* t */ 'Try sharper wrist flicks.', snap: /* t */ 'Try sharper finger snaps.', tap: /* t */ 'Try sharper finger taps.' }
const COUNT = 5
const WINDOW_MS = 1500
const MOVEMENT_MS = 8000

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function describe(g) {
  if (!g.enabled) return t('Gesture trigger is off.\n\nOn Point, press the select button or tap the circle instead.')
  const th = gestureThresholds(g)
  const gesture = LABEL[g.kind] ? t(LABEL[g.kind]) : g.kind
  if (!th) return t("{gesture} isn't calibrated yet: press Calibrate so the watch learns yours.", { gesture })
  const calibrated = !!(g.calibrations || {})[g.kind]
  const limits =
    th.gyro && th.jolt
      ? t('turn over {turn}°/s or jolt over {jolt}', { turn: th.gyro, jolt: th.jolt })
      : th.gyro
        ? t('turn over {turn}°/s', { turn: th.gyro })
        : t('jolt over {jolt}', { jolt: th.jolt })
  const state = calibrated ? t('{gesture}: calibrated ({limits}).', { gesture, limits }) : t('{gesture}: standard setting ({limits}).', { gesture, limits })
  return HOW[g.kind] ? `${state}\n\n${t(HOW[g.kind])}` : state
}

Page(
  BasePage(
    tracked('gesture', {
      onInit() {
        this.alive = true
        this.busy = false
        this.awake = false
        this.kind = gesture().kind || 'flick'
      },

      build() {
        this.unkeys = listenKeys(() => this.calibrate())
        text({ y: 30, h: 44, size: SIZE.title, value: t('Gesture') })
        this.bodyW = text({ x: 50, y: 76, w: 380, h: 190, size: SIZE.small, value: '' })
        this.kindW = button({ x: 80, y: 268, w: 320, h: 54, size: SIZE.body, label: '', onClick: () => this.nextKind() })
        this.toggleW = button({ x: 80, y: 328, w: 320, h: 54, size: SIZE.body, label: '', onClick: () => this.toggle() })
        this.calW = button({ x: 125, y: 390, w: 230, h: 56, label: t('Calibrate'), primary: true, onClick: () => this.calibrate() })
        this.show()
      },

      show() {
        const g = gesture()
        setText(this.bodyW, describe(g))
        setLabel(this.kindW, t('Gesture: {gesture}', { gesture: LABEL[this.kind] ? t(LABEL[this.kind]) : this.kind }))
        setLabel(this.toggleW, g.enabled ? t('Turn off') : t('Turn on'))
      },

      push() {
        sync((m, p, ms) => ask(this, m, p, ms), ['paints']).catch(() => null) // sends the gesture first
      },

      nextKind() {
        if (this.busy) return
        this.kind = KINDS[(KINDS.indexOf(this.kind) + 1) % KINDS.length]
        setGesture({ kind: this.kind }) // its own calibration, if it has one, applies at once
        this.push()
        this.show()
      },

      toggle() {
        if (this.busy) return
        setGesture({ enabled: !gesture().enabled })
        this.push()
        this.show()
      },

      keepAwake(on) {
        this.awake = on
        try {
          if (on) pauseDropWristScreenOff({ duration: 0 })
          else resetDropWristScreenOff()
        } catch (e) {
          // not critical
        }
      },

      async calibrate() {
        if (this.busy) return
        this.busy = true
        this.keepAwake(true)
        const kind = this.kind
        const g = gyro()
        const a = accel()
        let gBuf = []
        let aBuf = []
        g.start('NORMAL', (s) => gBuf.push(s))
        a.start('NORMAL', (s) => aBuf.push(s))
        this.sensors = [g, a]
        try {
          setText(this.bodyW, `${t('Hold your arm out as if pointing at something.')}\n\n${t(AFTER_BUZZ[kind], { n: COUNT })}`)
          await sleep(3500)
          const peaks = []
          for (let i = 0; i < COUNT; i++) {
            if (!this.alive) return
            gBuf = []
            aBuf = []
            haptics.sent()
            setText(this.bodyW, t('{i} of {n}: now!', { i: i + 1, n: COUNT }))
            await sleep(WINDOW_MS)
            peaks.push({ gyro: Math.round(peakRate(gBuf)), jolt: Math.round(peakJolt(aBuf)) })
            setText(this.bodyW, t('{i}: turn {turn}°/s, jolt {jolt}', { i: i + 1, turn: peaks[i].gyro, jolt: peaks[i].jolt }))
            await sleep(800)
          }
          if (!this.alive) return
          setText(this.bodyW, `${t('Now point around slowly at a few things for {n} s, the way you aim.', { n: MOVEMENT_MS / 1000 })} ${t(NONE_NOW[kind])}`)
          await sleep(3000)
          if (!this.alive) return
          haptics.sent()
          gBuf = []
          aBuf = []
          setText(this.bodyW, t('Pointing around…'))
          await sleep(MOVEMENT_MS)
          if (!this.alive) return
          const movement = { gyro: Math.round(peakRate(gBuf)), jolt: Math.round(peakJolt(aBuf)) }
          haptics.long()

          const c = calibrateGesture(peaks, movement)
          if (c.ok) {
            const calibrations = { ...(gesture().calibrations || {}), [kind]: { gyro: c.gyro, jolt: c.jolt } }
            setGesture({ enabled: true, kind, calibrations })
            this.push()
          }
          const yours = [
            t('Yours: turn {turn}°/s; jolt {jolt}', { turn: peaks.map((p) => p.gyro).join(', '), jolt: peaks.map((p) => p.jolt).join(', ') }),
            t('Aiming: turn {turn}°/s, jolt {jolt}', { turn: movement.gyro, jolt: movement.jolt }),
          ].join('\n')
          setText(this.bodyW, c.ok ? `${t('Calibrated.')}\n${yours}` : `${t('Not calibrated: {reason}.', { reason: t(c.reason) })}\n${yours}\n${t(SHARPER[kind])}`)
          setLabel(this.calW, t('Again'))
          setLabel(this.toggleW, gesture().enabled ? t('Turn off') : t('Turn on'))
          ask(this, METHOD.PROBE_LOG, { test: 'gesture', at: Date.now(), kind, peaks, movement, ...c }, 15000).catch(() => null)
        } finally {
          this.stopSensors()
          this.busy = false
          this.keepAwake(false)
        }
      },

      stopSensors() {
        for (const s of this.sensors || []) s.stop()
        this.sensors = null
      },

      onDestroy() {
        this.alive = false
        this.stopSensors() // closing the page cancels its timers, so a calibration under way never reaches its end
        this.unkeys && this.unkeys()
        if (this.awake) this.keepAwake(false)
      },
    }),
  ),
)
