#!/usr/bin/env node
// Keeps the watch app's translation files in step with the code.
//
//   node tools/texts.mjs              update every language after changing a text in the code
//   node tools/texts.mjs --new de-DE  start a language
//   node tools/texts.mjs --show de-DE <project folder>
//                                     make a copy of the app show a language in place of English
//                                     (tools/store/make_demo.py); "pseudo" is a made-up one with
//                                     accents and longer texts, which shows what isn't translatable
//                                     and what doesn't fit
//   node tools/texts.mjs --check      say what's wrong, change nothing (npm test does this)
//
// The English text in the code is the id (watch/lib/texts.js). This collects each t('...') and
// /* t */ '...' into watch/page/i18n (the watch) and watch/setting/i18n (the settings page in
// the Zepp app), one .po file per language. An update keeps every translation whose English text
// is still there, adds new ones empty and drops the rest. An empty one shows in English.
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const WATCH = path.join(ROOT, 'watch')
const SOURCE = 'en-US'
// Zepp's language codes (docs.zepp.com, "Multilingual Mapping"); any other never shows on a watch
const CODES = `zh-CN zh-TW en-US es-ES ru-RU ko-KR fr-FR de-DE id-ID pl-PL it-IT ja-JP th-TH ar-EG vi-VN pt-PT nl-NL tr-TR
  uk-UA iw-IL pt-BR ro-RO cs-CZ el-GR sr-RS ca-ES fi-FI nb-NO da-DK sv-SE hu-HU ms-MY sk-SK hi-IN`.split(/\s+/)

const LITERAL = String.raw`('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*")`
const MARKED = new RegExp(String.raw`(?:(?<![\w$.])t\(\s*|/\* t \*/\s*)${LITERAL}`, 'g')
const PHONE_ERROR = new RegExp(String.raw`new Error\(${LITERAL}\)`, 'g')
const API_ERROR = /(?:_error\(|"error": |NOT_HOME = )("(?:[^"\\{\n]|\\.)*")/g

const files = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : e.name.endsWith('.js') ? [path.join(dir, e.name)] : []))

/** The two sets of texts: where their .po files are, and the code they come from. */
const PARTS = {
  page: () => [
    ...[...files(path.join(WATCH, 'page')), ...files(path.join(WATCH, 'lib'))].filter((f) => !f.endsWith('lib/texts.js')).map((f) => [f, MARKED]),
    [path.join(WATCH, 'lib/ha-client.js'), PHONE_ERROR],
    [path.join(ROOT, 'custom_components/kestrel/http.py'), API_ERROR],
  ],
  setting: () => files(path.join(WATCH, 'setting')).map((f) => [f, MARKED]),
}

/** Map of English text -> where it's used. */
export function collect(part) {
  const found = new Map()
  for (const [file, pattern] of PARTS[part]()) {
    const name = path.relative(ROOT, file).replaceAll(path.sep, '/')
    for (const m of fs.readFileSync(file, 'utf8').matchAll(pattern)) {
      const id = vm.runInNewContext(m[1])
      if (!found.has(id)) found.set(id, new Set())
      found.get(id).add(name)
    }
  }
  return found
}

const quote = (s) => `"${s.replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('\n', '\\n')}"`
const unquote = (s) => s.slice(1, -1).replace(/\\(.)/g, (_, c) => (c === 'n' ? '\n' : c === 't' ? '\t' : c))

/** A .po file's entries: [{ id, text, notes }]. Only what these files use: no contexts, no plurals. */
export function parse(po) {
  const entries = []
  let notes = []
  let entry = null
  let field = null
  for (const line of po.split(/\r?\n/)) {
    const m = /^\s*(?:(msgid|msgstr)\s+)?(".*")\s*$/.exec(line)
    if (m) {
      if (m[1] === 'msgid') {
        entry = { id: '', text: '', notes }
        entries.push(entry)
        notes = []
      }
      if (m[1]) field = m[1] === 'msgid' ? 'id' : 'text'
      if (!entry) throw new Error(`text before the first msgid: ${line}`)
      entry[field] += unquote(m[2])
    } else if (/^#(?![.:,])/.test(line)) notes.push(line) // a translator's own comment
    else if (line.trim() && !line.startsWith('#')) throw new Error(`can't read: ${line}`)
  }
  return entries
}

const isHeader = (e) => e.id === ''

function write(language, ids, old) {
  const have = new Map(old.map((e) => [e.id, e]))
  const header = have.get('') || {
    notes:
      language === SOURCE
        ? ["# Kestrel's texts, in English. Made by tools/texts.mjs from the code: change a text there, not here.", '# To translate Kestrel: docs/translating.md']
        : ['# How to translate Kestrel: docs/translating.md'],
    text: `Language: ${language.replace('-', '_')}\nMIME-Version: 1.0\nContent-Type: text/plain; charset=UTF-8\nContent-Transfer-Encoding: 8bit\n`,
  }
  const head = [...header.notes, 'msgid ""', 'msgstr ""', ...header.text.split('\n').slice(0, -1).map((l) => quote(`${l}\n`))]
  const body = [...ids].map(([id, used]) => {
    const e = have.get(id) || { notes: [], text: '' }
    return [...e.notes, `#: ${[...used].join(' ')}`, `msgid ${quote(id)}`, `msgstr ${quote(e.text)}`].join('\n')
  })
  return `${[head.join('\n'), ...body].join('\n\n')}\n`
}

const placeholders = (s) => [...new Set(s.match(/\{\w+\}/g) || [])].sort().join(' ')

/** What's wrong with a language's entries. Texts not translated yet aren't: they show in English. */
export function problems(entries, ids) {
  const out = []
  const seen = new Set()
  for (const e of entries.filter((x) => !isHeader(x))) {
    if (seen.has(e.id)) out.push(`twice: ${quote(e.id)}`)
    seen.add(e.id)
    if (!ids.has(e.id)) out.push(`no longer in the code (run node tools/texts.mjs): ${quote(e.id)}`)
    else if (e.text && placeholders(e.text) !== placeholders(e.id)) out.push(`needs the same {placeholders} as the English, ${placeholders(e.id) || 'none'}: ${quote(e.text)}`)
  }
  for (const id of ids.keys()) if (!seen.has(id)) out.push(`missing (run node tools/texts.mjs): ${quote(id)}`)
  return out
}

const poFile = (part, language) => path.join(WATCH, part, 'i18n', `${language}.po`)
const languagesOf = (part) => fs.readdirSync(path.join(WATCH, part, 'i18n')).filter((f) => f.endsWith('.po')).map((f) => f.slice(0, -3)).sort()
const manifest = () => JSON.parse(fs.readFileSync(path.join(WATCH, 'app.json'), 'utf8'))

/** Everything wrong with the files as they are. */
export function check() {
  const out = []
  const listed = Object.keys(manifest().i18n).sort()
  for (const part of Object.keys(PARTS)) {
    const ids = collect(part)
    const languages = languagesOf(part)
    if (languages.join() !== listed.join()) out.push(`watch/${part}/i18n has ${languages.join(', ')}, but i18n in watch/app.json lists ${listed.join(', ')}`)
    for (const language of languages) {
      const name = path.relative(ROOT, poFile(part, language))
      if (!CODES.includes(language)) out.push(`${name}: not one of Zepp's language codes (${CODES.join(' ')})`)
      try {
        const entries = parse(fs.readFileSync(poFile(part, language), 'utf8'))
        out.push(...problems(entries, ids).map((p) => `${name}: ${p}`))
      } catch (e) {
        out.push(`${name}: ${e.message}`)
      }
    }
  }
  return out
}

function update(added = null) {
  for (const part of Object.keys(PARTS)) {
    const ids = collect(part)
    fs.mkdirSync(path.join(WATCH, part, 'i18n'), { recursive: true })
    for (const language of new Set([SOURCE, ...languagesOf(part), ...(added ? [added] : [])])) {
      const file = poFile(part, language)
      const old = fs.existsSync(file) ? parse(fs.readFileSync(file, 'utf8')) : []
      fs.writeFileSync(file, write(language, ids, old))
      const done = old.filter((e) => e.text && ids.has(e.id) && !isHeader(e)).length
      console.log(`${path.relative(ROOT, file)}: ${ids.size} texts${language === SOURCE ? '' : `, ${done} translated`}`)
    }
  }
}

function start(language) {
  if (!CODES.includes(language)) throw new Error(`${language} isn't one of Zepp's language codes: ${CODES.join(' ')}`)
  const app = manifest()
  app.i18n[language] = app.i18n[language] || { appName: app.i18n[SOURCE].appName }
  fs.writeFileSync(path.join(WATCH, 'app.json'), `${JSON.stringify(app, null, 2)}\n`)
  update(language)
}

const ACCENTS = { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú', A: 'Á', E: 'É', I: 'Í', O: 'Ó', U: 'Ú' }
/** An English text with accents, and about a quarter longer, as many languages are. */
export const pseudo = (id) =>
  id.replace(/\{\w+\}|[aeiouAEIOU]/g, (m) => ACCENTS[m] || m) + '~'.repeat(Math.ceil(id.replace(/\{\w+\}/g, '').length / 4))

function show(language, project) {
  for (const part of Object.keys(PARTS)) {
    const ids = collect(part)
    const entries = language === 'pseudo' ? [...ids.keys()].map((id) => ({ id, text: pseudo(id), notes: [] })) : parse(fs.readFileSync(poFile(part, language), 'utf8')).filter((e) => !isHeader(e))
    fs.writeFileSync(path.join(project, part, 'i18n', `${SOURCE}.po`), write(SOURCE, ids, entries))
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [flag, language, project] = process.argv.slice(2)
  if (flag === '--check') {
    const found = check()
    for (const p of found) console.error(p)
    process.exitCode = found.length ? 1 : 0
  } else if (flag === '--new' && language) start(language)
  else if (flag === '--show' && project) show(language, project)
  else if (!flag) update()
  else {
    console.error('usage: node tools/texts.mjs [--check | --new <language> | --show <language> <project folder>]')
    process.exitCode = 2
  }
}
