// ZML's two halves (the watch's and the phone's) talking to each other, with Kestrel's phone
// side behind them: a new ZML has to keep working with lib/side.js, with lib/handshake.js, which
// reads ZML's own state, and with itself across Bluetooth messages in parts.
//
// An iPhone keeps the phone part of the first Kestrel it installed, ZML included. To run an older
// one against the installed watch half: ZML_PHONE=<an unpacked @zeppos/zml package> npm test
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

import { sideService } from '../lib/side.js'
import { METHOD } from '../lib/protocol.js'
import { RELAY_MAX_BODY } from '../lib/ha-api.js'
import { unstickHandshake } from '../lib/handshake.js'

const ZML = fileURLToPath(new URL('../../node_modules/@zeppos/zml', import.meta.url))
const ZML_PHONE = process.env.ZML_PHONE || ZML
const APP_ID = 1132466
const HA = 'http://192.168.1.20'
const noLog = { getLogger: () => new Proxy({}, { get: () => () => {} }) }
const tick = () => new Promise((r) => setImmediate(r))
const view = (data) => (ArrayBuffer.isView(data) ? Buffer.from(data.buffer, data.byteOffset, data.byteLength) : Buffer.from(data))
const copy = (data) => new Uint8Array(view(data)).buffer

/** One ZML entry file, run as its host would: its own globals, sharing Node's buffers. */
function load(dir, file, name, globals) {
  const code = fs.readFileSync(path.join(dir, 'dist', file), 'utf8')
  const exported = new RegExp(`(\\w+) as ${name}\\b`).exec(code.slice(code.lastIndexOf('export')))[1]
  const body = `${code.slice(0, code.lastIndexOf('export'))}\n;globalThis.__out = ${exported}`
  const context = vm.createContext({ Buffer, ArrayBuffer, Uint8Array, DataView, Promise, Error, Object, Map, Set, setTimeout, clearTimeout, URL, console, ...globals })
  vm.runInContext(body, context)
  return context.__out
}

/** A watch and a phone with Bluetooth between them. */
function pair(t, { answers = true, homeAssistant = () => ({ status: 200, body: {} }) } = {}) {
  const timers = new Set()
  const world = { phone: null, connected: true, answers, port: 7, timers, sent: 0, listeners: [] }
  let receive = null // the watch's end
  const outer = (type, payload) => {
    const b = Buffer.alloc(16 + payload.byteLength)
    b.writeUInt8(1, 0), b.writeUInt8(1, 1), b.writeUInt16LE(type, 2), b.writeUInt16LE(20, 4), b.writeUInt16LE(world.port, 6), b.writeUInt32LE(APP_ID, 8)
    view(payload).copy(b, 16)
    return b
  }
  const toWatch = (type, payload) => setImmediate(() => world.connected && receive(0, copy(outer(type, payload)), 16 + payload.byteLength))

  world.startPhone = () => {
    const sockets = []
    const store = { 'kestrel.pairing': JSON.stringify({ token: 'tok', watchId: 'w1', haName: 'Home', urls: [HA] }) }
    const Base = load(ZML_PHONE, 'zml-side.js', 'BaseSideService', {
      Logger: noLog,
      sideService: { appInfo: { app: { appName: 'Kestrel' } }, launchReasons: {} },
      transferFile: { inbox: { on() {}, off() {}, getNextFile: () => null } },
      settings: { settingsStorage: { addListener() {}, removeListener() {}, getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = v) } },
      messaging: { peerSocket: { addListener: (type, fn) => type === 'message' && sockets.push(fn), removeListener() {}, send: (data) => toWatch(4, view(data)) } },
      getApp: () => ({ port2: world.port }),
      fetch: async (req) => homeAssistant(req),
    })
    const service = Base(sideService())
    const log = console.log
    console.log = () => {}
    try {
      service.onInit()
    } finally {
      console.log = log
    }
    world.phone = { receive: (data) => sockets.forEach((fn) => fn(copy(data))) }
  }
  world.startPhone()

  // Zepp OS cancels a page's timers when it closes: closePage() does that here
  const later = (fn, ms) => {
    const id = setTimeout(fn, ms)
    id.unref()
    timers.add(id)
    return id
  }
  const bus = {}
  const modules = {
    '@zos/utils': { log: noLog, px: (v) => v, EventBus: EventEmitter },
    '@zos/timer': { setTimeout: later, clearTimeout },
    '@zos/app': {
      getPackageInfo: () => ({ appId: APP_ID }),
      onMessage: (k, fn) => void (bus[k] = fn),
      offMessage: (k) => void delete bus[k],
      postMessage: (k, v) => void (bus[k] && bus[k](k, v)),
    },
    '@zos/ble': {
      createConnect: (fn) => (receive = fn),
      disConnect() {},
      addListener: (fn) => world.listeners.push(fn),
      removeListener() {},
      connectStatus: () => world.connected,
      send: (data) => {
        world.sent += 1
        const b = view(data)
        const type = b.readUInt16LE(2)
        if (type === 1 && world.answers) toWatch(1, Buffer.from([0]))
        if (type === 4) {
          const payload = Buffer.from(b.subarray(16))
          setImmediate(() => world.phone && world.phone.receive(payload))
        }
        return true
      },
    },
  }
  const scoped = {}
  const device = {
    __$$R$$__: (name) => modules[name] || {},
    __$$app$$__: { __globals__: { __scopedGlobals__: scoped } },
    __$$module$$__: { id: 1 },
  }
  const app = load(ZML, 'zml-app.js', 'BaseApp', device)({ globalData: {} })
  const getApp = () => ({ _options: app })
  app.onCreate()
  const Page = load(ZML, 'zml-page.js', 'BasePage', { ...device, getApp })
  world.openPage = () => {
    const page = Page({})
    page.onInit()
    return page
  }
  world.closePage = (page) => {
    for (const id of timers) clearTimeout(id)
    page.onDestroy()
  }
  t.after(() => timers.forEach(clearTimeout))
  return world
}

test('the watch asks the phone part and gets its answers', async (t) => {
  const page = pair(t).openPage()
  const status = await page.request({ method: METHOD.STATUS }, { timeout: 500 })
  assert.equal(status.paired, true)
  assert.equal(status.haName, 'Home')
  assert.deepEqual({ ...(await page.request({ method: 'nonsense' }, { timeout: 500 })) }, { ok: false, error: 'unknown method nonsense' })
})

test('the largest requests and answers arrive whole, several at once', async (t) => {
  const names = Array.from({ length: 1000 }, (_, i) => ({ id: `light.l${i}`, name: `Küche ${i} 💡 ${'x'.repeat(150)}` }))
  const got = []
  const world = pair(t, {
    homeAssistant: (req) => {
      got.push(JSON.parse(req.body || 'null'))
      return { status: 200, body: { targets: names, asked: req.url } }
    },
  })
  const page = world.openPage()
  const text = 'é'.repeat(RELAY_MAX_BODY / 2 - 100)
  const [sync, save] = await Promise.all([
    page.request({ method: METHOD.RELAY, params: { path: '/api/kestrel/sync?have=1' } }, { timeout: 2000 }),
    page.request({ method: METHOD.RELAY, params: { path: '/api/kestrel/probe', method: 'POST', body: { test: 'trail', text } } }, { timeout: 2000 }),
  ])
  assert.equal(sync.relayed && save.relayed, true)
  assert.equal(JSON.stringify(sync.body.targets), JSON.stringify(names))
  assert.equal(got.find((body) => body && body.test).text, text)
})

test('a phone that never answers fails the request, and the next one works', async (t) => {
  const world = pair(t, { answers: false })
  const page = world.openPage()
  world.closePage(page) // its timers go, the handshake's included
  const next = world.openPage()
  const resets = []
  const unstick = (now) => unstickHandshake(next, () => resets.push(now), now)
  unstick(Date.now())
  const waiting = next.request({ method: METHOD.STATUS }, { timeout: 500 }).catch((e) => e)
  await tick()
  for (const id of world.timers) clearTimeout(id) // the page that asked closed
  unstick(Date.now() + 1000)
  assert.equal(resets.length, 0, 'still within its own limit')

  world.answers = true // the phone is back, but ZML still waits for the old handshake
  const stuck = next.request({ method: METHOD.STATUS }, { timeout: 500 }).catch((e) => e)
  await tick()
  assert.equal(world.sent, 1, 'no new handshake while one is pending: what lib/handshake.js is for')
  unstick(Date.now() + 6000)
  assert.equal(resets.length, 1)
  assert.ok((await waiting) instanceof Error || (await waiting).message)
  assert.ok((await stuck).message)
  assert.equal((await next.request({ method: METHOD.STATUS }, { timeout: 500 })).paired, true)
})

test('after the phone part restarted, the watch finds it again', async (t) => {
  const world = pair(t)
  const page = world.openPage()
  assert.equal((await page.request({ method: METHOD.STATUS }, { timeout: 500 })).paired, true)
  world.port = 8
  world.startPhone()
  assert.equal((await page.request({ method: METHOD.STATUS }, { timeout: 500 })).paired, true)
})

test('losing Bluetooth fails the request at once, and the next one connects again', async (t) => {
  let answer = null
  const world = pair(t, { homeAssistant: () => new Promise((r) => (answer = r)) })
  const page = world.openPage()
  const asked = page.request({ method: METHOD.RELAY, params: { path: '/api/kestrel/sync' } }, { timeout: 2000 }).catch((e) => e)
  while (!answer) await tick()
  const started = Date.now()
  world.connected = false
  world.listeners.forEach((fn) => fn(false))
  assert.match((await asked).message, /disconnect/)
  assert.ok(Date.now() - started < 500)
  world.connected = true
  assert.equal((await page.request({ method: METHOD.STATUS }, { timeout: 500 })).paired, true)
})

/** Zepp's compiler for watches, as Zeus brings it, or null. */
function compiler() {
  const root = spawnSync('npm', ['root', '-g'], { encoding: 'utf8' }).stdout.trim()
  const qjsc = path.join(root, '@zeppos/zeus-cli/node_modules/@zeppos/qjsc-linux-x64/bin/qjsc')
  return fs.existsSync(qjsc) ? qjsc : null
}

// zeus preview, which makes the test builds, compiles ZML as it is; zeus build compresses it first
test('the watch half compiles as it is installed', { skip: !compiler() && 'needs the Zeus CLI' }, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zml-'))
  t.after(() => fs.rmSync(dir, { recursive: true }))
  for (const name of ['zml-app.js', 'zml-page.js']) {
    const code = fs.readFileSync(path.join(ZML, 'dist', name), 'utf8')
    fs.writeFileSync(path.join(dir, name), code.slice(0, code.lastIndexOf('export')))
    const done = spawnSync(compiler(), ['-c', '-o', `${name}.c`, name], { cwd: dir, encoding: 'utf8' })
    assert.equal(done.status, 0, `${name}: ${done.stderr}`)
  }
})
