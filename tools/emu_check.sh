#!/usr/bin/env bash
# Walk the watch app through its screens on the emulator and print each screen (a small
# JPEG as base64, "SHOT <name> <data>") and the firmware's errors, so a run can be read
# from its log alone (.github/workflows/emulator.yml; docs/development.md).
#   1. watch-store (tools/store/make_demo.py): a pretend phone, so every screen has content
#   2. the same with 1000 devices, 24 rooms and long names
#   3. the same as 1 in a made-up language with accents and longer texts (tools/texts.mjs),
#      and in every language Kestrel has besides English
#   4. watch-dev: no phone, so requests fail the way they do with the Zepp app closed
set -euo pipefail
emu() { zepp-devkit emu "$@" >/dev/null; }
shot() {
  emu shot "/tmp/$1.png"
  python3 - "$1" <<'PY'
import base64, io, sys
from PIL import Image
im = Image.open(f"/tmp/{sys.argv[1]}.png").convert("RGB").resize((300, 300), Image.LANCZOS)
b = io.BytesIO(); im.save(b, "JPEG", quality=72)
print(f"SHOT {sys.argv[1]} {base64.b64encode(b.getvalue()).decode()}")
PY
}
tap() { emu tap "$1" "$2"; sleep "$3"; }
back() { emu swipe 5 240 300 240; sleep 2; }
errors=0
finish() {
  grep -a I18NPROBE tools/.emu/serial.log | head -3 || true
  # ZML's startup line comes with every launch and stops nothing (docs/development.md)
  local found
  found=$(grep -aE 'Mini Program Error|PERMISSION DENIED|TypeError|ReferenceError|configASSERT' tools/.emu/serial.log | grep -av "cannot set property 'exports' of undefined" | sort | uniq -c || true)
  echo "--- $1: errors in the firmware log"
  echo "${found:-none}"
  [ -z "$found" ] || errors=1
  zepp-devkit emu stop; sleep 3
  rm -f tools/.emu/flash.bin tools/.emu/serial.log
}

# every screen; $1: the letter its shots start with
walk() {
  emu apps; tap 240 362 4; shot "${1}01-home"
  tap 240 174 5; shot "${1}02-point"
  tap 240 200 2; shot "${1}03-triggered"; sleep 6
  emu key home; sleep 1; shot "${1}03-button"; sleep 6; back # the image's upper button sends HOME
  tap 240 238 5; shot "${1}04-paint-rooms"
  tap 240 170 2; shot "${1}05-paint-devices"
  tap 240 108 2; shot "${1}06-paint-ready"
  tap 240 355 8; shot "${1}07-paint-running"; sleep 18; shot "$108-paint-saved"; back
  tap 240 302 3; shot "${1}09-synced"
  tap 240 366 3; shot "${1}10-more"
  tap 240 147 2; shot "${1}11-gesture"; back
  emu tap 240 285; tap 240 285 2; shot "${1}12-screen-time"
  tap 240 331 2; shot "${1}13-rooms"
  tap 240 108 1; shot "${1}14-room"; back
  tap 240 377 2; shot "${1}15-probes"; back; back; shot "$116-home"
}

zepp-devkit emu setup
python3 - <<'PY'
import os, zepp_devkit
p = os.path.join(os.path.dirname(zepp_devkit.__file__), "emu/prepare.py")
s = open(p).read()
old = '        if info.filename.startswith("assets/"):\n'
assert old in s
s = s.replace(old, '        if info.filename.startswith("assets/"):\n            print("ASSET", info.filename, file=__import__("sys").stderr)\n        if info.filename.startswith("assets/") and (src_assets / info.filename[7:]).is_file():\n')
open(p, "w").write(s)
PY

for language in pseudo $(cd watch/page/i18n && ls -- *.po | sed 's/\.po$//' | grep -vx en-US || true); do
  python3 tools/store/make_demo.py --language "$language"
  zepp-devkit emu start
  python3 $(python3 -c "import zepp_devkit,os;print(os.path.dirname(zepp_devkit.__file__))")/emu/prepare.py --help >/dev/null; zepp-devkit emu install watch-store
  walk "$language-"
  finish "watch-store, $language"
done

exit "$errors"
