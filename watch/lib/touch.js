// A tap or a swipe: a swipe across the screen (back, say) ends with the same
// "finger up" event as a tap, so compare where the finger came down and left.

export const TAP_MAX_MOVE = 40 // px: a tap at arm's length slides a little

/** down, up: { x, y } of the finger. Counts as a tap when either place is unknown. */
export function isTap(down, up, max = TAP_MAX_MOVE) {
  const d = down && up ? Math.hypot(up.x - down.x, up.y - down.y) : NaN
  return !(d > max)
}
