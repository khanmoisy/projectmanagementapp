import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load .env file
const envContent = readFileSync(join(__dirname, '.env'), 'utf-8');
envContent.split('\n').forEach(line => {
  const [key, ...val] = line.split('=');
  if (key && val.length) {
    process.env[key.trim()] = val.join('=').trim();
  }
});

// Now start the server
async function start() {
  await import('file://' + join(__dirname, '.output/server/index.mjs'));
}

start();
