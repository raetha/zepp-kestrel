// Texts in the wearer's language. The English text is the id: it's what the code says,
// what a translator sees (msgid in the .po files), and what shows when a language doesn't
// have a text yet. page/texts.js and setting/index.js give this the lookup of their side.
// tools/texts.mjs collects the ids: write them out in full, as t('...'), or behind a
// /* t */ mark where the text is only shown later through t().

/** Put values into a text: fill('{n} areas', { n: 3 }) -> '3 areas'. */
export function fill(text, values) {
  if (!values) return text
  return text.replace(/\{(\w+)\}/g, (all, k) => (k in values ? String(values[k]) : all))
}

/** lookup(id) -> the translation, or nothing. -> t(id, values) */
export function translator(lookup) {
  return (id, values) => {
    let found = null
    try {
      found = lookup(id)
    } catch (e) {
      // no translations here: English
    }
    return fill(typeof found === 'string' && found ? found : id, values)
  }
}

/**
 * A message from the phone or Home Assistant, which send English: translated when it's one
 * this version knows, else as it came. "Not reachable: timeout" is done part by part.
 */
export function translateMessage(t, message) {
  const text = String(message)
  const whole = t(text)
  const i = text.indexOf(': ')
  if (whole !== text || i < 0) return whole
  return `${t(text.slice(0, i))}: ${translateMessage(t, text.slice(i + 2))}`
}
