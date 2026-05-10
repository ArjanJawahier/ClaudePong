import { execSync } from 'child_process';
import { fileURLToPath } from 'url';
import { writeFileSync, unlinkSync } from 'fs';
import { join } from 'path';

const NGROK_API = 'http://localhost:4040/api/tunnels';

async function getNgrokUrl() {
  let res;
  try {
    res = await fetch(NGROK_API);
  } catch {
    console.error('ngrok not running. Start it first:\n  ngrok http 3001');
    process.exit(1);
  }
  const data = await res.json();
  const tunnel = data.tunnels?.find(t => t.proto === 'https');
  if (!tunnel) {
    console.error('No HTTPS ngrok tunnel found. Run: ngrok http 3001');
    process.exit(1);
  }
  return tunnel.public_url;
}

const ngrokUrl = await getNgrokUrl();
console.log(`ngrok URL: ${ngrokUrl}`);

const clientDir = fileURLToPath(new URL('../client', import.meta.url));
const envFile = join(clientDir, '.env');

console.log(`Writing ${envFile}`);
writeFileSync(envFile, `VITE_SERVER_URL=${ngrokUrl}\n`);

console.log('Building client...');
try {
  execSync(`npm run build`, {
    cwd: clientDir,
    stdio: 'inherit',
  });
} finally {
  unlinkSync(envFile);
}

console.log('Deploying to Netlify...');
execSync(`netlify deploy --prod --dir dist`, {
  cwd: clientDir,
  stdio: 'inherit',
});
