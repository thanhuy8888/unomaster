'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createServerApp } = require('../server/index');

test('HTTP Server: serves frontend assets and handles guest + register/login auth', async () => {
  const { server, io } = createServerApp();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // 0. Healthcheck for Render / Railway
    const healthRes = await fetch(`${base}/healthz`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.ok, true);
    assert.ok(['postgres', 'json'].includes(health.db));

    // 1. Static index.html
    const htmlRes = await fetch(`${base}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes('UnoMaster'));
    assert.ok(html.includes('/uno-ui.js'));

    // 2. Register & Login persistence check
    const uniqueUser = 'u_' + Date.now().toString(36);
    const regRes = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: uniqueUser, password: 'password123', displayName: 'Uno Tester' }),
    });
    assert.equal(regRes.status, 200);
    const regData = await regRes.json();
    assert.equal(regData.ok, true);
    assert.equal(regData.account.username, uniqueUser);

    const loginRes = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: uniqueUser, password: 'password123' }),
    });
    assert.equal(loginRes.status, 200);
    const loginData = await loginRes.json();
    assert.equal(loginData.ok, true);
    assert.equal(loginData.account.id, regData.account.id);

    // 3. Guest login
    const guestRes = await fetch(`${base}/api/auth/guest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'TestPlayer' }),
    });
    assert.equal(guestRes.status, 200);
    const guestData = await guestRes.json();
    assert.equal(guestData.ok, true);
    assert.equal(guestData.account.displayName, 'TestPlayer');
    assert.ok(guestData.token);

    // 3. Auth /me with token
    const meRes = await fetch(`${base}/api/auth/me`, {
      headers: { 'X-Auth-Token': guestData.token },
    });
    const meData = await meRes.json();
    assert.equal(meData.ok, true);
    assert.equal(meData.account.id, guestData.account.id);
  } finally {
    io.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
