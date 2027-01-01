#!/usr/bin/env bash
# Kestrel on the new emulator: as built (3.6/4.0), then target 5.0, then minVersion 5.0
set -euo pipefail
source tools/simcheck/lib.sh
python3 tools/compat/make_variant.py; rm -rf v; mkdir v; for v in asis t50 m50; do cp -r watch-compat v-$v; done; python3 tools/store/make_demo.py; cp -r watch-store v-store50
python3 - <<'PY'
import json
for d, t, m in (("v-t50", "5.0", "3.6"), ("v-m50", "5.0", "5.0"), ("v-store50", "5.0", "3.6")):
    p = f"{d}/app.json"; j = json.load(open(p)); j["runtime"]["apiVersion"] = {"compatible": m, "target": t, "minVersion": m}; json.dump(j, open(p, "w"), indent=2)
print("appIds", *(json.load(open(f"{d}/app.json"))["app"]["appId"] for d in ("v-asis", "v-store50")))
PY
bash tools/simcheck/new-start.sh ${IMAGE_ID} &
for d in v-asis v-t50 v-m50 v-store50; do (cd $d && zeus build >/tmp/$d.out 2>&1 || { echo "BUILD FAILED $d"; tail -5 /tmp/$d.out; }) & done; wait
boot 5.0; S=${SOURCE}; id() { python3 -c "import json;print(json.load(open('$1/app.json'))['app']['appId'])"; }
for d in v-asis v-t50 v-m50; do
  n=$(size); pkg $d $S /tmp/p.zip; echo "== $d $(n5 install-app /tmp/p.zip "$(id $d)" | tr '\n' ' ')"
  seen=""
  for i in $(seq 1 45); do sleep 1; now=$(since "$n" | grep -aoE 'KCOMPAT (shown [a-z]+|done)' | tail -1 || true)
    [ "$now" = "$seen" ] || { seen=$now; echo "  $now"; case "$now" in *shown*) sleep 2; shot "$d-${now##* }" ;; esac; }
    [[ "$now" = *done* ]] && break; done
  since "$n" | grep -aoE 'KCOMPAT (cap|back) .*' | cut -c1-120 | sort -u | tr '\n' ';' ; echo; errs "$n"
done
n=$(size); pkg v-store50 $S /tmp/p.zip; n5 install-app /tmp/p.zip "$(id v-store50)" >/dev/null; sleep 4; shot s50-home
tap 240 174; sleep 4; shot s50-point; tap 240 200; sleep 1; shot s50-triggered; sleep 6; swipe 5 240 300 240; sleep 2; tap 240 238; sleep 4; shot s50-paint; swipe 5 240 300 240; sleep 2; tap 240 366; sleep 2; shot s50-more; errs "$n"
