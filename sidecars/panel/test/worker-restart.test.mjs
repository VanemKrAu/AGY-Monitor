import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { stripModuleSyntax } from '../scripts/build-bundle.mjs';
import { BRIDGE_API_ROUTE_DEFS } from '../shared/window-bridge-protocol.mjs';

const mainUrl = new URL('../main.mjs', import.meta.url);
const source = stripModuleSyntax(readFileSync(mainUrl, 'utf8'))
  .replaceAll('import.meta.url', JSON.stringify(mainUrl.href));

function startSidecar(t) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  const workers = [];
  const routes = new Map();
  class Worker extends EventEmitter {
    constructor() {
      super();
      workers.push(this);
    }
    postMessage(msg) {
      if (msg.type === 'shutdown') {
        this.emit('message', { type: 'shutdown_ack', id: msg.id });
      } else if (!this.emit('api', msg)) {
        this.emit('message', { type: 'api_result', id: msg.id, ok: true, response: { status: 200, body: '{}' } });
      }
    }
    terminate() {
      this.emit('exit', 0);
    }
  }
  class SidecarApp {
    page() {}
    run() {}
    api(path, handler, method) { routes.set(`${method} ${path}`, handler); }
  }
  runInNewContext(source, {
    Worker, SidecarApp, BRIDGE_API_ROUTE_DEFS, isLocalHostRequest: () => true,
    URL, Response, Date, setTimeout, clearTimeout, process: { env: {}, once() {} },
  });
  return {
    workers,
    tick: (ms) => t.mock.timers.tick(ms),
    get: () => routes.get('GET /api/telemetry')(),
    post: () => routes.get('POST /api/settings')({}),
  };
}

test('rapid worker exits double the restart delay from 120 ms up to 10 seconds', (t) => {
  const { workers, tick } = startSidecar(t);
  for (const delay of [120, 240, 480, 960, 1920, 3840, 7680, 10_000, 10_000]) {
    const spawned = workers.length;
    workers.at(-1).emit('exit', 1);
    tick(delay - 1);
    assert.equal(workers.length, spawned);
    tick(1);
    assert.equal(workers.length, spawned + 1);
  }
});

test('GET retry and incoming API requests share the automatic restart cooldown', async (t) => {
  const { workers, tick, get, post } = startSidecar(t);
  workers[0].emit('exit', 1);
  tick(120);
  const worker = workers[1];
  worker.once('api', () => worker.emit('exit', 1));
  const retry = await get();
  assert.equal(retry.status, 503);
  assert.match((await retry.json()).error, /restarting/i);
  tick(239);
  const requests = await Promise.all([get(), post(), get()]);
  assert.deepEqual(requests.map((r) => r.status), [503, 503, 503]);
  assert.equal(workers.length, 2);
  tick(1);
  assert.equal((await get()).status, 200);
  assert.equal(workers.length, 3);
});

test('stable worker uptime and a successful API response each reset the restart delay', async (t) => {
  const { workers, tick, post } = startSidecar(t);
  workers[0].emit('exit', 1);
  tick(120);
  tick(30_000);
  workers[1].emit('exit', 1);
  tick(120);
  assert.equal(workers.length, 3);
  assert.equal((await post()).status, 200);
  workers[2].emit('exit', 1);
  tick(120);
  assert.equal(workers.length, 4);
});

test('an intentional hot reload swaps the recovering worker immediately and serves queued requests', async (t) => {
  const { workers, tick, post } = startSidecar(t);
  workers[0].emit('exit', 1);
  tick(120);
  workers[1].emit('message', { type: 'reload_request' });
  assert.equal((await post()).status, 200);
  assert.equal(workers.length, 3);
  tick(30_000);
  assert.equal(workers.length, 3);
});
