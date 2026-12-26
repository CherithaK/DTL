import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
const base = 'http://localhost:4180';
for (let i = 0; i < 60; i++) {
  try { if ((await fetch(base + '/api/health')).ok) break; } catch {}
  await new Promise(resolve => setTimeout(resolve, 500));
}
const html = await (await fetch(base)).text();
assert.match(html, /id="root"/);
const script = html.match(/src="([^"]+\.js)"/)[1];
assert.match((await fetch(base + script)).headers.get('content-type'), /javascript/);
async function api(path, token, body) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetch(base + '/api/' + path, { method: body ? 'POST' : 'GET', headers, body: JSON.stringify(body) });
  assert.ok(res.ok, path + ' returned ' + res.status);
  return res.json();
}
const register = () => api('auth/register', null, {username: randomUUID(), password: randomUUID()});
const cook = await register();
const member = await register();
const { household } = await api('households', cook.token, {name: 'Demo kitchen'});
await api('households/join', member.token, {joiningCode: household.joiningCode});
const me = await api('auth/me', member.token);
assert.equal(me.household.id, household.id);
console.log('Website, JavaScript bundle and shared household verified.');
