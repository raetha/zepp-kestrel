#!/usr/bin/env bash
# start the new emulator (what simulator 2.1.4 runs through Docker) on this runner's display :99
set -euo pipefail
b=https://upload-cdn.zepp.com/zeppos/simulator/docker
mkdir -p /tmp/sim/logs /tmp/.X11-unix; cd /tmp/sim
(curl -fsSL -o i.zip $b/simulator.latest.zip && unzip -q i.zip && docker load -i simulator.img | tee load.txt) &
(curl -fsSL -o d.zip $b/${1:-2af575c0d60f140d92a0118adeddb9be}.zip && unzip -q d.zip -d dev) &
wait
dir=$(dirname "$(find "$PWD/dev" -name '*.elf')")
chmod -R a+rwX "$dir"; chmod a+x "$dir"/*.elf; ls -la "$dir"
docker run -d --name sim --privileged --security-opt seccomp=unconfined --shm-size 1g -p 17833:17833 -p 6080:6080 -p 5901:5901 \
  -v /tmp/.X11-unix:/tmp/.X11-unix -v "$dir":/opt/zepp-simulator/binary -v /tmp/sim/logs:/var/log/zepp-simulator \
  -e TZ=${SIM_TZ:-Asia/Tokyo} -e DISPLAY=:99 -e NOVNC_PORT=6080 -e VNC_PORT=5901 -e SCREEN_WIDTH=480 -e SCREEN_HEIGHT=500 -e SCREEN_DEPTH=24 \
  -e SIM_START_MAX_ATTEMPTS=3 -e SIM_START_RETRY_DELAY=2 -e SIM_WARMUP_I386=1 -e ENABLE_WINDOW_MANAGER=1 "$(grep -oE "sha256:[0-9a-f]+" load.txt)"
