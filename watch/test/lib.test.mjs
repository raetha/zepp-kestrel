import { test } from 'node:test'
import assert from 'node:assert/strict'

import { wrap360, angleDiff, circularMean } from '../lib/circular.js'
import { fit } from '../lib/label.js'
import { percentile, summarize } from '../lib/stats.js'
import { RateMeter } from '../lib/rate.js'

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} !~ ${b}`)

test('wrap360 and angleDiff', () => {
  assert.equal(wrap360(-10), 350)
  assert.equal(wrap360(725), 5)
  assert.equal(angleDiff(1, 359), 2)
  assert.equal(angleDiff(359, 1), -2)
  assert.equal(angleDiff(180, 0), 180)
})

test('circularMean averages across north', () => {
  const m = circularMean([359, 1])
  near(angleDiff(m.mean, 0), 0)
  assert.ok(m.r > 0.99)
  assert.ok(m.spread < 2)
})

test('circularMean respects weights and reports spread', () => {
  near(circularMean([10, 20], [3, 1]).mean, 12.5, 0.2)
  assert.ok(circularMean([0, 60, 120]).spread > circularMean([0, 10, 20]).spread)
  assert.equal(circularMean([]), null)
  assert.equal(circularMean([0, 180]), null)
})

test('percentile and summarize', () => {
  assert.equal(percentile([1, 2, 3, 4, 5], 0.5), 3)
  assert.equal(percentile([10, 20], 0.5), 15)
  assert.deepEqual(summarize([1, 2, 3]), { n: 3, min: 1, p50: 2, p90: 2.8, max: 3 })
  assert.deepEqual(summarize([]), { n: 0 })
})

test('RateMeter counts calls and distinct readings', () => {
  const m = new RateMeter()
  for (let i = 0; i < 50; i++) m.tick(i * 20, { x: Math.floor(i / 2) })
  const r = m.report(1000)
  assert.equal(r.calls, 50)
  assert.equal(r.hz, 50)
  assert.equal(r.distinctHz, 25)
  assert.equal(r.intervalMs.p50, 20)
})

test('tiltBetween: degrees between two gravity directions', async () => {
  const { tiltBetween } = await import('../lib/aim.js')
  assert.equal(Math.round(tiltBetween({ x: 0, y: 0, z: 1 }, { x: 1, y: 0, z: 0 })), 90)
  assert.equal(tiltBetween({ x: 0, y: 0, z: 9.8 }, { x: 0, y: 0, z: 9.8 }), 0)
  assert.equal(tiltBetween({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }), 0)
})

import { readFileSync } from 'node:fs'
import { BUILD, RELAY, RELAY_NEEDED, relayOf } from '../lib/version.js'

test('lib/version.js matches app.json (both halves of the app report it)', () => {
  const app = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8'))
  assert.equal(BUILD, app.app.version.name)
})

test('relay protocol: a phone side that reports none is protocol 1, and this build offers what it needs', () => {
  assert.equal(relayOf({ build: '0.1.0-dev.85' }), 1) // phone sides from before the number existed
  assert.equal(relayOf({ build: 'x', relay: 3 }), 3)
  assert.equal(relayOf(null), 1)
  assert.equal(relayOf({ relay: '2' }), 1) // only a whole number counts
  assert.ok(Number.isInteger(RELAY) && RELAY >= RELAY_NEEDED && RELAY_NEEDED >= 1)
})

test('fit keeps both ends of a long name, so names that start alike stay apart', () => {
  assert.equal(fit('Floor lamp', 19), 'Floor lamp')
  const names = [1, 2, 12].map((i) => fit(`Upstairs hallway ceiling light ${i}`, 19))
  assert.deepEqual(names, ['Upstairs ha…light 1', 'Upstairs ha…light 2', 'Upstairs ha…ight 12'])
  assert.ok(names.every((n) => n.length <= 19))
  assert.equal(fit('Home Assistant did not answer', 15, 0), 'Home Assistant…')
  assert.equal(fit(undefined), '')
})
