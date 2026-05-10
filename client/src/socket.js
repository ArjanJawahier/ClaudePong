import { io } from 'socket.io-client';
import { DEV_SERVER_PORT } from '@shared/dev.config.js';

const SERVER_URL = import.meta.env.VITE_SERVER_URL ||
  (import.meta.env.DEV ? `http://localhost:${DEV_SERVER_PORT}` : 'http://localhost:3001');
export const socket = io(SERVER_URL, {
  autoConnect: false,
  extraHeaders: { 'ngrok-skip-browser-warning': 'true' },
});
