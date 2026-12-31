// Names on a small screen.

/**
 * Shorten a name to n characters, cutting in the middle: names in a home often share their
 * beginning ("Upstairs hallway ceiling 1", "… 2"), so the end is what tells them apart.
 * With tail 0 it's cut at the end instead (sentences).
 */
export function fit(s, n = 18, tail = Math.floor(n * 0.4)) {
  s = String(s || '')
  if (s.length <= n) return s
  const end = tail > 0 ? s.slice(-tail).trimStart() : ''
  return `${s.slice(0, n - 1 - end.length).trimEnd()}…${end}`
}
