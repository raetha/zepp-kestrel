# helpers for the new emulator (source it)
export DISPLAY=:99; LOG=/tmp/sim/logs/simulator.log
size() { stat -c %s $LOG; }
since() { tail -c +$(($1 + 1)) $LOG | tr -d '\000\r'; }
n5() { node tools/simcheck/new.mjs "$@"; }
tap() { xdotool mousemove "$1" "$2" mousedown 1; sleep "${3:-0.12}"; xdotool mouseup 1; sleep 1.2; }
swipe() { xdotool mousemove "$1" "$2" mousedown 1; for i in 1 2 3 4 5 6 7 8 9 10; do xdotool mousemove $(($1 + ($3 - $1) * i / 10)) $(($2 + ($4 - $2) * i / 10)); sleep 0.02; done; xdotool mouseup 1; sleep 1.2; }
shot() { import -window root -crop 480x480+0+0 +repage /tmp/n.png; python3 tools/simcheck/pic.py /tmp/n.png "$1"; }
pkg() { # dir source out [--raw]: the package for one watch, with PNGs swapped in unless --raw
  if [ "${4:-}" = --raw ]; then zepp-devkit extract-zpk "$1/dist" /tmp/x.zpk --device-source "$2" --device-zip "$3" >/dev/null
  else python3 "$(python3 -c 'import zepp_devkit,os;print(os.path.dirname(zepp_devkit.__file__))')/emu/prepare.py" "$1" "$3" --device-source "$2" >/dev/null; fi; }
errs() { since "$1" | grep -aE 'TypeError|ReferenceError|SyntaxError|PERMISSION DENIED|JS_ERR|Mini Program Error|minVersion|api_?level|API_LEVEL' | cut -c1-200 | sort | uniq -c | head -12; }
boot() { for i in $(seq 1 25); do sleep 1.5; n5 level "$1" 2>/dev/null | grep REPLY && break; done; sleep 6; }
