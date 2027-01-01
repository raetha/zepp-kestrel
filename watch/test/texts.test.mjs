// Texts in the wearer's language (lib/texts.js), and the .po files (tools/texts.mjs).
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

import { translator, translateMessage } from '../lib/texts.js'
import { check, collect, parse, problems, pseudo } from '../../tools/texts.mjs'

const NL = {
  'Sync ({n})': 'Synchroniseren ({n})',
  'Wrong code': 'Verkeerde code',
  'Not saved': 'Niet opgeslagen',
  'Gesture trigger': 'Gebaar',
}

test('the translation files match the code: after changing a text, run node tools/texts.mjs', () => {
  assert.deepEqual(check(), [])
})

test('a text is translated, filled in, and English where there is no translation', () => {
  const t = translator((id) => NL[id])
  assert.equal(t('Sync ({n})', { n: 3 }), 'Synchroniseren (3)')
  assert.equal(t('{n} of {total} devices', { n: 0, total: 9 }), '0 of 9 devices')
  assert.equal(t('Saved {x}', { y: 1 }), 'Saved {x}')
  assert.equal(translator(() => '')('Done'), 'Done') // what Zepp OS gives for one a language lacks
  assert.equal(
    translator(() => {
      throw new Error('no such API')
    })('Done'),
    'Done',
  )
})

test('messages from the phone and Home Assistant are translated when known', () => {
  const t = translator((id) => NL[id])
  assert.equal(translateMessage(t, 'Wrong code'), 'Verkeerde code')
  assert.equal(translateMessage(t, 'Not saved: Wrong code'), 'Niet opgeslagen: Verkeerde code')
  assert.equal(translateMessage(t, 'Not saved: HTTP 500: oops'), 'Niet opgeslagen: HTTP 500: oops')
  const ids = collect('page')
  for (const id of ['Wrong code', 'Kestrel only works on your home network', 'Too fast: one twist a second', 'Not paired with Home Assistant']) assert.ok(ids.has(id), id)
})

test('mistakes in a translation are found', () => {
  const ids = new Map([['Sync ({n})', []], ['Done', []]])
  const po = (...pairs) => parse(pairs.map(([id, text]) => `#: somewhere\nmsgid "${id}"\nmsgstr "${text}"\n`).join('\n'))
  assert.deepEqual(problems(po(['Sync ({n})', 'Sync. ({n})'], ['Done', '']), ids), []) // empty: shows in English
  assert.equal(problems(po(['Sync ({n})', 'Sync. ({m})'], ['Done', 'Klaar']), ids).length, 1)
  assert.equal(problems(po(['Done', 'Klaar'], ['Done', 'Gereed'], ['Gone', 'Weg']), ids).length, 3) // twice, not in the code, one missing
  assert.deepEqual(parse('msgid "a \\"b\\""\nmsgstr ""\n"één\\n"\n"twee"\n')[0], { id: 'a "b"', text: 'één\ntwee', notes: [] })
  assert.throws(() => parse('msgid Done'), /can't read/)
  assert.equal(pseudo('Sync ({n})'), 'Sync ({n})~~')
})

test('the settings page builds, in the language the Zepp app gives it', async () => {
  // Zeus provides 'i18n'; the Zepp app provides the components and AppSettingsPage
  registerHooks({
    resolve: (name, context, next) => (name === 'i18n' ? { url: 'data:text/javascript,export const gettext = (id) => globalThis.NL[id] || id', shortCircuit: true } : next(name, context)),
    load: (url, context, next) => next(url, url.endsWith('/setting/index.js') ? { ...context, format: 'module' } : context),
  })
  const shown = []
  const component = (props, children) => {
    for (const x of [props.label, ...[children].flat()]) if (typeof x === 'string') shown.push(x)
    return {}
  }
  let page = null
  Object.assign(globalThis, { NL, View: component, Text: component, Toggle: component, Select: component, Button: component, AppSettingsPage: (p) => (page = p) })
  await import('../setting/index.js')

  const build = (items) => {
    shown.length = 0
    page.build({ settingsStorage: { getItem: (k) => items[k] ?? null, setItem() {} } })
    return shown
  }
  assert.ok(build({}).includes('Watch settings')) // not paired yet
  const paired = build({
    'kestrel.settings': JSON.stringify({ gesture: { enabled: true, kind: 'snap' }, dwell: { seconds: 2 }, room: {} }),
    'kestrel.settingsResult': 'Not saved: Wrong code',
  })
  for (const text of ['Gebaar', 'Gesture: Finger snap', 'Current room from: not set', 'Niet opgeslagen: Verkeerde code']) assert.ok(paired.includes(text), text)
})
