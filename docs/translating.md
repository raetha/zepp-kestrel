# Translating Kestrel

Kestrel is written in English, and anyone can add another language. You don't need to know how to program, and you don't have to translate everything: a text without a translation shows in English. Only add a language you speak well, since nobody else here may be able to check it.

Kestrel has two parts, each with its own translation files. Please do both if you can, but one is welcome too.

| Part | Files | Language it shows |
| --- | --- | --- |
| Home Assistant integration | `custom_components/kestrel/translations/<language>.json` | The one you chose in Home Assistant (texts Kestrel puts together itself, such as the pairing notification, use the server's language) |
| Watch app: the watch | `watch/page/i18n/<language>.po` | The watch's |
| Watch app: its settings page in the Zepp app | `watch/setting/i18n/<language>.po` | The Zepp app's |

## The integration

1. Copy `custom_components/kestrel/translations/en.json` to the same folder under your language's code, such as `de.json` or `pt-BR.json` ([Home Assistant's list](https://github.com/home-assistant/core/blob/dev/homeassistant/generated/languages.py)).
2. Translate the texts to the right of each colon. Leave the keys on the left as they are.
3. Delete any line you don't translate.

## The watch app

1. Run `node tools/texts.mjs --new de-DE` with your language's code from [Zepp's list](https://github.com/zepp-health/zeppos-docs/blob/main/docs/reference/related-resources/language-list.mdx). It makes both `.po` files and adds the language to `watch/app.json`. Without Node.js, copy both `en-US.po` files and add your language under `i18n` in `watch/app.json`, next to `en-US`.
2. Each entry has the English text (`msgid`) and a place for yours (`msgstr`). Fill in `msgstr`, in a text editor or in an app for `.po` files such as [Poedit](https://poedit.net). Leave it empty to show the English text.

```po
#: watch/page/home.js
msgid "Paint a device"
msgstr "Gerät malen"
```

**Keep it short.** The watch's screen is small and round, and texts don't scroll. A button's text needs to be about as long as the English one.

## In both parts

- Words in braces, such as `{n}` or `{device}`, are filled in by Kestrel. Keep them exactly as they are, in the order your language needs.
- `\n` is a line break. Keep them.
- **Paint**, **Point** and **Sync** are the names of things on the watch: use the same word everywhere, in both parts. `Kestrel` stays as it is.
- There's one form for every number, so word it to fit any: "Devices: {n}" rather than "{n} device(s)".
- The Probes screens (More → Probes) are in English only. They're measurements for bug reports.

## Sending it in

Open a pull request against the `dev` branch. Its checks say if something doesn't fit, such as a missing `{n}`. Say whether you've seen it on a watch. If you haven't, we can post pictures of every screen in your language from the emulator.

## For whoever changes the code

- **Watch app:** write the English text in the code as `t('...')` (`watch/page/texts.js`; the settings page has its own `t`), with `{names}` for what's filled in, and never build a sentence from pieces. A text in a table that only later goes through `t()` gets a `/* t */` mark in front. Then run `node tools/texts.mjs`, which updates every language; `npm test` fails until you do. The English text is the key: changing it makes every language show the new English until it's translated again, which is right when the meaning changed. For a typo, move the translations to the new text by hand.
- **Messages to the watch** from Home Assistant (`_error()` in `http.py`) and the phone part stay in English. The watch translates the ones it knows (`message()` in `watch/page/texts.js`), so an old phone part works in every language.
- **Integration:** texts go in `strings.json`, copied to `translations/en.json`. What code puts together goes under `common` and is read with `async_texts()` (`texts.py`).
- **Checking a language on the emulator:** `python3 tools/store/make_demo.py --language de-DE`, then install `watch-store`. `--language pseudo` is a made-up language with accents and texts a quarter longer: what shows without accents isn't translatable yet, and what's cut off has no room to grow. The Emulator check workflow shows every screen in `pseudo` and in each language Kestrel has.
- **The store:** list a language there only once it's complete, with its own listing text and screenshots ([store.md](store.md)).
