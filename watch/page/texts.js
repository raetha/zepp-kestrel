// The watch app's texts in the watch's language (page/i18n/<language>.po; lib/texts.js).

import { getText } from '@zos/i18n'
import { translator, translateMessage } from '../lib/texts.js'

export const t = translator(getText)

// An error from the phone or Home Assistant, translated when it's a known one. tools/texts.mjs
// finds them in lib/ha-client.js and http.py, except this one, which is put together there:
// /* t */ 'Home Assistant not reachable (Kestrel works on your home network or a VPN)'
export const message = (text) => translateMessage(t, text)

/** An area's name: the user's own as it is, Kestrel's ("All devices", lib/areas.js) translated. */
export const areaName = (area) => (String(area.id).startsWith('__') ? t(area.name) : area.name)

// The gestures, as small words in a button
const GESTURE = { flick: /* t */ 'flick', snap: /* t */ 'snap', tap: /* t */ 'tap' }
export const gestureName = (kind) => t(GESTURE[kind] || String(kind))
