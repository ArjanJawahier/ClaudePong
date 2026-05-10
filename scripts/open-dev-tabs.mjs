import { exec } from 'child_process';
import { setTimeout } from 'timers/promises';

const DEV_ROOM = process.env.DEV_ROOM_ID || 'DEVDEV';
const url = `http://localhost:5173/room/${DEV_ROOM}`;
const open = process.platform === 'win32'
  ? (u) => exec(`start "" "${u}"`)
  : (u) => exec(`open "${u}"`);

await setTimeout(3000);
open(url);
await setTimeout(800);
open(url);
