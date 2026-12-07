// The build's version, baked into both halves of the app: the watch's pages and
// the phone's side service (Zepp bundles lib/ into each). Comparing them tells
// when the Zepp app runs a different build's side service than the watch runs,
// which happened on an iPhone after a test-build install.
//
// Matches app.json's version.name (watch/test checks); tools/make_dev_variant.py
// rewrites it for test builds.
export const BUILD = '0.1.0'

// The relay protocol: what the phone side (lib/side.js) can do for the watch. The
// iPhone Zepp app keeps the first phone side it installed for an app ID, so the
// builds of the two halves usually differ during development, and that alone is
// fine. What matters is whether the phone side knows every request the watch sends.
//
// RELAY is what this build's phone side offers; the phone side reports it in its
// status reply (`relay`). RELAY_NEEDED is the oldest the watch works with. Raise
// RELAY, and RELAY_NEEDED with it when the watch depends on the change, only when
// lib/side.js changes in a way the watch relies on (a new method, a new relayed
// capability); everything else needs no new phone side. Phone sides from before
// this number existed (test builds from Dec 2026 and earlier) report none: they
// relay, so they're protocol 1. One too old to relay answers "unknown method".
//
// 1: PING, HA_PING, STATUS, DISCOVER, PAIR_START, PAIR_CONFIRM, UNPAIR, RELAY.
export const RELAY = 1
export const RELAY_NEEDED = 1

/** The relay protocol a phone side's status reply says it offers. */
export const relayOf = (status) => (status && Number.isInteger(status.relay) ? status.relay : 1)
