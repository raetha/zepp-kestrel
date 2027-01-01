// Pair with Home Assistant: the phone looks for HA on the local network, HA shows
// a 6-digit code as a notification, and the code is typed in here.

import { BasePage } from '@zeppos/zml/base-page'
import { tracked, deviceId } from './trail.js'
import { replace } from '@zos/router'
import { getDeviceInfo } from '@zos/device'
import { text, setText, button, clear, ask, phoneMismatch, PHONE_MISMATCH, COLOR, SIZE } from './ui.js'
import { fit } from '../lib/label.js'
import { t, message } from './texts.js'
import { METHOD } from '../lib/protocol.js'
import { saveTargets } from './store.js'
import * as haptics from './haptics.js'

const NAMES = {
  11141376: 'Amazfit Balance 3',
  11141377: 'Amazfit Balance 3',
  11141379: 'Amazfit Balance 3',
  11145475: 'Amazfit Balance 3 Ti',
}

function watchName() {
  try {
    const { deviceSource } = getDeviceInfo()
    if (NAMES[deviceSource]) return NAMES[deviceSource]
  } catch (e) {
    // fall through
  }
  return 'Amazfit watch'
}

Page(
  BasePage(
    tracked('pair', {
      onInit() {
        this.widgets = []
        this.code = ''
        this.alive = true
      },

      onDestroy() {
        this.alive = false
      },

      /** ask(), dropping an answer that comes after this page closed: it would draw on the next one. */
      request(method, params) {
        return new Promise((resolve, reject) => {
          ask(this, method, params, 15000).then(
            (r) => this.alive && resolve(r),
            (e) => this.alive && reject(e),
          )
        })
      },

      build() {
        this.titleW = text({ y: 32, h: 44, size: SIZE.title, value: t('Pair') })
        this.msgW = text({ x: 56, y: 80, w: 368, h: 210, value: '' })
        this.discover()
      },

      add(w) {
        this.widgets.push(w)
        return w
      },

      // ------------------------------------------------------------ step 1: find HA
      discover(address) {
        clear(this.widgets)
        setText(this.titleW, t('Pair'))
        setText(this.msgW, address ? t('Looking for Home Assistant at {address}…', { address }) : t('Looking for Home Assistant on your network…'))
        this.request(METHOD.DISCOVER, address ? { address } : undefined)
          .then((r) => {
            const found = (r && r.found) || []
            if (phoneMismatch(r)) return this.nothing(PHONE_MISMATCH)
            if (r && r.error) return this.nothing(r.error)
            if (!found.length) return this.nothing()
            clear(this.widgets)
            setText(this.msgW, found.length === 1 ? t('Found:') : t('Choose your Home Assistant:'))
            found.slice(0, 3).forEach((ha, i) =>
              this.add(button({ x: 90, w: 300, y: 150 + i * 70, h: 58, label: fit(ha.haName, 20), primary: true, onClick: () => this.start(ha) })),
            )
            this.add(button({ x: 64, w: 172, y: 366, h: 54, size: SIZE.small, label: t('Search again'), onClick: () => this.discover() }))
            this.add(button({ x: 244, w: 172, y: 366, h: 54, size: SIZE.small, label: t('Type address'), onClick: () => this.addressPad() }))
          })
          .catch(() => this.nothing(t('Phone not reachable. Is the Zepp app open and connected?')))
      },

      /** error: in English, or already translated. */
      nothing(error) {
        clear(this.widgets)
        setText(
          this.msgW,
          error
            ? message(error)
            : t('No Home Assistant with Kestrel found. Is the phone on the home Wi-Fi, and the integration added in HA? Or type its address.'),
        )
        this.add(button({ x: 110, w: 260, y: 300, h: 58, label: t('Try again'), primary: true, onClick: () => this.discover() }))
        this.add(button({ x: 120, w: 240, y: 368, h: 54, size: SIZE.body, label: t('Type address'), onClick: () => this.addressPad() }))
      },

      // ------------------------------------------------------------ typed address, e.g. 192.168.1.20:8123
      addressPad() {
        clear(this.widgets)
        this.address = this.address || ''
        setText(this.titleW, t('HA address'))
        setText(this.msgW, '')
        this.add(text({ y: 74, h: 30, size: SIZE.small, color: COLOR.quiet, value: t('IP, and :port if unusual') }))
        this.addrW = this.add(text({ x: 50, y: 100, w: 380, h: 40, size: 28, value: this.address || '_' }))
        const keys = ['1', '2', '3', '.', '4', '5', '6', ':', '7', '8', '9', 'Del', '0', 'OK']
        keys.forEach((k, i) => {
          const col = i % 4
          const row = Math.floor(i / 4)
          const wide = k === 'OK'
          this.add(
            button({
              x: 72 + col * 86,
              y: 148 + row * 62,
              w: wide ? 164 : 78,
              h: 54,
              size: k.length > 1 ? SIZE.body : 30,
              label: k === 'Del' ? t('Del') : k,
              primary: wide,
              onClick: () => this.addrKey(k),
            }),
          )
        })
      },

      addrKey(k) {
        if (k === 'Del') this.address = this.address.slice(0, -1)
        else if (k === 'OK') return this.address && this.discover(this.address)
        else if (this.address.length < 21) this.address += k
        setText(this.addrW, this.address || '_')
      },

      // ------------------------------------------------------------ step 2: code
      start(ha) {
        clear(this.widgets)
        setText(this.msgW, t('Asking {home} for a code…', { home: ha.haName }))
        this.request(METHOD.PAIR_START, { url: ha.url, watchName: watchName(), deviceId: deviceId() })
          .then((r) => {
            if (!r || r.error || !r.pairingId) return this.nothing((r && r.error) || t('Home Assistant did not answer'))
            this.ha = ha
            this.pairingId = r.pairingId
            this.keypad()
          })
          .catch(() => this.nothing(t('Phone not reachable')))
      },

      keypad() {
        clear(this.widgets)
        this.code = ''
        setText(this.titleW, t('Enter the code'))
        setText(this.msgW, '')
        this.add(text({ y: 74, h: 30, size: SIZE.small, color: COLOR.quiet, value: t('shown in Home Assistant') }))
        this.codeW = this.add(text({ y: 98, h: 40, size: 34, value: this.codeText() }))
        const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Del', '0', 'OK']
        keys.forEach((k, i) => {
          const col = i % 3
          const row = Math.floor(i / 3)
          this.add(
            button({
              x: 86 + col * 106,
              y: 146 + row * 70,
              w: 96,
              h: 60,
              size: 30,
              label: k === 'Del' ? t('Del') : k,
              primary: k === 'OK',
              onClick: () => this.key(k),
            }),
          )
        })
      },

      codeText() {
        return (this.code + '______').slice(0, 6).split('').join(' ')
      },

      key(k) {
        if (k === 'Del') this.code = this.code.slice(0, -1)
        else if (k === 'OK') return this.confirm()
        else if (this.code.length < 6) this.code += k
        setText(this.codeW, this.codeText())
      },

      confirm() {
        if (this.code.length !== 6) return
        setText(this.codeW, t('Checking…'))
        this.request(METHOD.PAIR_CONFIRM, { url: this.ha.url, pairingId: this.pairingId, code: this.code })
          .then((r) => {
            if (r && r.ok) return r.setups && r.setups.length ? this.offerSetups(r.haName, r.setups) : this.paired(r.haName)
            haptics.failed()
            const err = (r && r.error) || t('Failed')
            if (!/wrong code/i.test(err)) return this.nothing(`${message(err)}.`) // expired, or Home Assistant can't be reached
            this.code = ''
            setText(this.codeW, t('Wrong code'))
            setTimeout(() => this.codeW && setText(this.codeW, this.codeText()), 1200)
          })
          .catch(() => setText(this.codeW, t('Phone not reachable')))
      },

      // ------------------------------------------------------------ step 3: an earlier setup?
      // Paired again (or a new watch): offer the paints, rooms and settings Home Assistant
      // already has, from a paired watch or one removed in the last 30 days.
      offerSetups(haName, setups) {
        haptics.done()
        clear(this.widgets)
        setText(this.titleW, t('Paired'))
        setText(this.msgW, t('Use an earlier setup?\n(devices painted)'))
        setups.slice(0, 3).forEach((s, i) => {
          // a removed watch's setup is marked; the number is its painted devices
          const name = s.removed ? t('Removed: {watch}', { watch: fit(s.name, 10) }) : fit(s.name, 16)
          this.add(
            button({
              x: 60,
              w: 360,
              y: 160 + i * 66,
              h: 58,
              size: SIZE.small,
              label: `${name} (${s.paints})`,
              primary: i === 0,
              onClick: () => this.takeOver(haName, s),
            }),
          )
        })
        this.add(button({ x: 120, w: 240, y: 160 + Math.min(3, setups.length) * 66, h: 54, size: SIZE.small, label: t('Start fresh'), onClick: () => this.paired(haName, true) }))
      },

      takeOver(haName, s) {
        clear(this.widgets)
        setText(this.msgW, t('Taking over {watch}…', { watch: s.name }))
        this.request(METHOD.TAKE_OVER, { from: s.id })
          .then((r) => {
            if (r && r.ok) return this.paired(haName, true)
            this.nothingAfterPairing(haName, (r && r.error) || t('Home Assistant did not answer'))
          })
          .catch(() => this.nothingAfterPairing(haName, t('Phone not reachable')))
      },

      nothingAfterPairing(haName, error) {
        clear(this.widgets)
        setText(this.msgW, t("Paired, but the setup wasn't taken over: {error}.", { error: message(error) }))
        this.add(button({ x: 120, w: 240, y: 320, h: 56, label: t('Continue'), primary: true, onClick: () => this.paired(haName) }))
      },

      // ------------------------------------------------------------ step 4: done
      paired(haName, tookOver = false) {
        if (!tookOver) haptics.done()
        clear(this.widgets)
        setText(this.titleW, t('Paired'))
        setText(this.msgW, t('Connected to {home}. Getting your devices…', { home: haName }))
        this.request(METHOD.SYNC, undefined)
          .then((r) => {
            if (r && r.targets) saveTargets(r.targets)
            setText(this.msgW, t('Connected to {home}. {n} devices ready to paint.', { home: haName, n: r && r.targets ? r.targets.length : 0 }))
          })
          .catch(() => setText(this.msgW, t('Connected to {home}. Sync devices from the home screen.', { home: haName })))
          .finally(() =>
            this.add(button({ x: 120, w: 240, y: 320, h: 56, label: t('Done'), primary: true, onClick: () => replace({ url: 'page/home' }) })),
          )
      },
    }),
  ),
)
