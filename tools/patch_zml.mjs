#!/usr/bin/env node
// Makes the installed ZML compile for the watch (package.json -> postinstall).
//
// Zepp's JavaScript compiler for watches (qjsc, 1.0.2) refuses a class field called set, get or
// async ("invalid property name"), and ZML 0.0.50 has one: `class { set = new Set() ... }`. Zeus
// compresses a release build first, which hides it, but not a preview: `zeus preview` failed, so
// test builds had no QR code for the Zepp app's Developer Mode. This renames that one field.
//
// Drop it once ZML or the compiler changes: watch/test/zml.test.mjs compiles the installed ZML.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const DIST = fileURLToPath(new URL('../node_modules/@zeppos/zml/dist', import.meta.url))
const FIELD = /class\{set=[^}]*new Set;add\(.*?this\.set\.clear\(\)\}\}/g // ZML's list of handlers, whole

for (const name of ['zml-app.js', 'zml-page.js', 'zml-side.js']) {
  const file = path.join(DIST, name)
  const code = fs.readFileSync(file, 'utf8')
  const fixed = code.replace(FIELD, (found) => found.replace('{set=', '{handlers=').replaceAll('this.set', 'this.handlers'))
  if (fixed === code) continue
  fs.writeFileSync(file, fixed)
  console.log(`${name}: field renamed for Zepp's compiler`)
}
