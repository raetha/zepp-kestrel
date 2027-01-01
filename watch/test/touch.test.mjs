import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isTap } from '../lib/touch.js'

test('a finger that stays put, or slides a little, taps', () => {
  assert.ok(isTap({ x: 240, y: 200 }, { x: 240, y: 200 }))
  assert.ok(isTap({ x: 240, y: 200 }, { x: 260, y: 220 }))
})

test('a swipe back is not a tap', () => {
  assert.ok(!isTap({ x: 5, y: 240 }, { x: 300, y: 240 }))
  assert.ok(!isTap({ x: 240, y: 400 }, { x: 240, y: 100 }))
})

test('firmware that gives no position still taps', () => {
  assert.ok(isTap(undefined, undefined))
  assert.ok(isTap({ x: 5, y: 240 }, undefined))
  assert.ok(isTap({}, {}))
})
