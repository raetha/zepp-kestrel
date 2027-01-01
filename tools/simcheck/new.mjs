// Talk to the new (Docker) emulator of simulator 2.1.4. node new.mjs level 5.0 | install zip appid(dec) | face appid | set json
import { createRequire } from 'node:module';
import fs from 'node:fs';
const WebSocket = createRequire(process.cwd() + '/package.json')('ws');
const [cmd, a, b] = process.argv.slice(2);
const ws = new WebSocket('ws://localhost:17833/SIMULATOR');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
ws.on('message', (m) => console.log('REPLY', String(m).slice(0, 300)));
ws.on('error', (e) => { console.error('ws', e.message); process.exit(3); });
await new Promise((r) => ws.on('open', r));
const hex = (n) => Number(n).toString(16).toUpperCase().padStart(8, '0');
if (cmd === 'level') ws.send(JSON.stringify({ method: 'API_LEVEL', value: a }));
if (cmd.startsWith('install')) {
  const f = fs.readFileSync(a);
  ws.send(Buffer.concat([Buffer.from(`{"method":"Project","type":"install","appid":"${hex(b)}","length":${f.length},"file":"`), f, Buffer.from('"}')]));
  await sleep(3000);
}
if (cmd === 'install' || cmd === 'face') ws.send(JSON.stringify({ method: 'ChangeWatchFace', appid: hex(cmd === 'face' ? a : b) }));
if (cmd === 'open' || cmd === 'install-app') ws.send(JSON.stringify({ method: 'OpenProject', appid: hex(cmd === 'open' ? a : b) }));
if (cmd === 'rest') ws.send(JSON.stringify({ method: 'ScreenRest' }));
if (cmd === 'set') { // the values Zepp's simulator sends (zepp-devkit emu.mjs has the full list)
  const v = { calorie: ['string', 486], heartrate: 72, walkstep: 12486, goal_walkstep: 15000, battery: 82, distance: 885, pai: 75, timeformat: ['bool', true], btcon: ['bool', true], weather: 0, temp: 18,
    tempmax: 29, tempmin: 12, f_temphl: ['bool', true], f_weather: ['bool', true], f_tempnow: ['bool', true], f_aqi: ['bool', true], aqi: 50, uvi: 4, humidity: 50, sunrise_h: 6, sunrise_m: 30, sunset_h: 18, sunset_m: 30,
    goal_calorie: 800, stand: 5, goal_stand: 12, floor: 7, stress: 31, fat_burn: 10, goal_fat_burn: 30, spo2: 98, baro: 1013 };
  const body = '{' + Object.entries(v).map(([k, x]) => `vcfg_${k}|${Array.isArray(x) ? x[0] : 'int32'}|${Array.isArray(x) ? x[1] : x}\r\n`).join('') + '}';
  ws.send(JSON.stringify({ method: 'Config', vconfig: 'buffer' }).replace('buffer', body));
}
await sleep(cmd === 'level' || cmd === 'rest' ? 1000 : 2000); ws.close(); process.exit(0);
