// Runs the API beside the site in one container. The API listens on its own
// port inside the container; the site listens on PORT and passes /api to it.
import { spawn } from 'node:child_process';

function log(level, message, extra = {}) {
  console.error(JSON.stringify({ level, message, component: 'start', ...extra }));
}

const apiPort = process.env.API_PORT;
if (!apiPort) {
  log('error', 'API_PORT is required');
  process.exit(1);
}

const apiEnv = { ...process.env, PORT: apiPort };

// The site passes the browser's Origin header on, so the API must allow the
// site's own public address. Render gives that address to the service.
if (!apiEnv.CORS_ALLOW_ORIGINS && process.env.RENDER_EXTERNAL_URL) {
  apiEnv.CORS_ALLOW_ORIGINS = process.env.RENDER_EXTERNAL_URL;
  log('info', 'CORS_ALLOW_ORIGINS taken from RENDER_EXTERNAL_URL', { origin: apiEnv.CORS_ALLOW_ORIGINS });
}

const api = spawn('/app/ecommerce-api', [], { stdio: 'inherit', env: apiEnv });

let stopping = false;

api.on('error', (error) => {
  log('error', 'the API process did not start', { error: String(error) });
  process.exit(1);
});

// A site without its API serves pages that cannot do anything. Stop the
// container instead, so that the platform starts a new one.
api.on('exit', (code, signal) => {
  if (stopping) return;
  log('error', 'the API process ended', { code, signal });
  process.exit(code === null || code === 0 ? 1 : code);
});

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    stopping = true;
    api.kill(signal);
  });
}

await import('./server.js');
