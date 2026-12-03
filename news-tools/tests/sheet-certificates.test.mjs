import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import { createGoogleSheetTransport, createSheetStore } from '../certificate-sheet.mjs';
import { createSheetCertificateApi, readAnswerKeys } from '../sheet-certificate-api.mjs';
import { fileURLToPath } from 'node:url';

const siteDir = fileURLToPath(new URL('../../', import.meta.url));
const origin = 'https://pilot.example';
const slug = 'password-and-account-security';
const id = 'AKS-20261203-ABC234';
const date = '2026-12-03T03:30:00.000Z';
const header = ['Timestamp', 'Name', 'Mobile', 'Quiz Name', 'Score', 'Certificate ID'];
const previous = [date, 'पहला टेस्ट', '6999999999', 'Existing quiz', '17/20', id];

async function setup(t, { rows = [header, previous], fail = false, enabled = true } = {}) {
  const quizzes = await readAnswerKeys(siteDir);
  const recorded = structuredClone(rows);
  const appends = [];
  const store = createSheetStore({ transport: {
    async read() { if (fail) throw new Error('private database trouble'); return structuredClone(recorded); },
    async append(row) { appends.push(row); recorded.push(row); }
  } });
  const api = createSheetCertificateApi({
    siteDir, store: enabled ? store : undefined, secret: 'test-only-secret', origin,
    now: () => new Date(date)
  });
  const server = createServer(async (req, res) => {
    if (!await api(req, res, new URL(req.url, origin))) res.writeHead(404).end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const sample = {
    name: 'Pilot Tester', phone: '6000000000', quizId: slug,
    answers: Array.from(quizzes[slug].questions, q => q.a),
    attemptId: '46553c85-121b-412f-84a3-7baddfd6f534'
  };
  const issue = (payload = sample, headers = {}) => fetch(base + '/api/certificate', {
    method: 'POST', headers: { origin, 'content-type': 'application/json', ...headers },
    body: typeof payload === 'string' ? payload : JSON.stringify(payload)
  });
  return { appends, recorded, sample, issue, lookup: value => fetch(base + '/api/verify?id=' + encodeURIComponent(value)) };
}

test('public lookups preserve and project legacy certificates only', async t => {
  const { lookup, recorded } = await setup(t);
  const response = await lookup(id.toLowerCase());
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.deepEqual(await response.json(), {
    valid: true, id, name: previous[1], quiz: previous[3], score: 17, total: 20, pct: 85, date
  });
  assert.equal((await lookup('AKS-20260230-AAAAAA')).status, 400);
  assert.equal((await lookup('invalid')).status, 400);
  assert.equal((await lookup('AKS-20261203-AAAAAA')).status, 404);
  assert.deepEqual(recorded, [header, previous]);
});

test('graded issuance persists once under concurrent submissions and omits private fields', async t => {
  const { issue, lookup, sample, appends, recorded } = await setup(t);
  const responses = await Promise.all([issue(), issue()]);
  assert.deepEqual(responses.map(r => r.status), [201, 201]);
  const [first, second] = await Promise.all(responses.map(r => r.json()));
  assert.deepEqual(first, second);
  assert.match(first.id, /^AKS-20261203-[0-9A-F]{24}$/);
  assert.deepEqual(Object.keys(first).sort(), ['date', 'id', 'score', 'total']);
  assert.equal(first.score, sample.answers.length);
  assert.equal(appends.length, 1);
  assert.deepEqual(recorded.slice(0, 2), [header, previous]);
  assert.equal(appends[0][2], sample.phone);
  const publicResult = await (await lookup(first.id)).json();
  assert.equal(publicResult.valid, true);
  assert.equal(publicResult.name, sample.name);
  assert.ok(!JSON.stringify(publicResult).includes(sample.phone));
});

test('wrong answers, malformed submissions and unsolicited origins do not append', async t => {
  const { issue, sample, appends } = await setup(t);
  const wrong = sample.answers.map(value => (value + 1) % 4);
  const fail = await issue({ ...sample, answers: wrong });
  assert.equal(fail.status, 422);
  assert.equal((await fail.json()).score, 0);
  assert.equal((await issue({ ...sample, score: 20 })).status, 400);
  assert.equal((await issue({ ...sample, answers: sample.answers.slice(1) })).status, 400);
  assert.equal((await issue({ ...sample, name: '=FORMULA()' })).status, 400);
  assert.equal((await issue(sample, { origin: 'https://untrusted.example' })).status, 403);
  assert.equal(appends.length, 0);
});

test('request limits reject oversized JSON and ignore spoofed forwarding headers', async t => {
  const { appends, issue } = await setup(t);
  assert.equal((await issue('x'.repeat(4100))).status, 413);
  for (let i = 0; i < 4; i++) {
    assert.equal((await issue('{}', { 'x-real-ip': '192.0.2.' + i })).status, 400);
  }
  const limited = await issue();
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get('retry-after'), '60');
  assert.equal(appends.length, 0);
});

test('lookup rate limit blocks automated guessing', async t => {
  const { lookup } = await setup(t);
  for (let i = 0; i < 20; i++) assert.equal((await lookup('AKS-20261203-AAAAAA')).status, 404);
  assert.equal((await lookup(id)).status, 429);
});

test('ambiguous IDs, malformed records and missing backends fail closed', async t => {
  const duplicate = await setup(t, { rows: [header, previous, [...previous]] });
  assert.equal((await duplicate.lookup(id)).status, 404);
  const invalid = await setup(t, { rows: [header, [date, 'Invalid', '6000000000', 'Quiz', '23/20', id]] });
  assert.equal((await invalid.lookup(id)).status, 404);
  const offline = await setup(t, { fail: true });
  const response = await offline.lookup(id);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: 'unavailable' });
  const unconfigured = await setup(t, { enabled: false });
  assert.equal((await unconfigured.lookup(id)).status, 503);
});

test('Google OAuth and Sheets mock verify the signed assertion, RAW append and token reuse', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const calls = [];
  const transport = createGoogleSheetTransport({
    credentials: { client_email: 'test@example.invalid', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) },
    sheetId: 'mock-spreadsheet-id', range: "'Certificates'!A:F",
    fetcher: async (url, options) => {
      calls.push(url);
      if (url === 'https://oauth2.googleapis.com/token') {
        const [head, payload, signature] = options.body.get('assertion').split('.');
        assert.ok(verify('RSA-SHA256', Buffer.from(head + '.' + payload), publicKey, Buffer.from(signature, 'base64url')));
        assert.equal(JSON.parse(Buffer.from(payload, 'base64url')).scope, 'https://www.googleapis.com/auth/spreadsheets');
        return Response.json({ access_token: 'mock-token', expires_in: 3600 });
      }
      assert.equal(options.headers.authorization, 'Bearer mock-token');
      assert.equal(options.redirect, 'error');
      assert.ok(url.startsWith('https://sheets.googleapis.com/v4/spreadsheets/mock-spreadsheet-id/values/'));
      if (url.includes(':append')) {
        assert.equal(options.method, 'POST');
        assert.match(url, /valueInputOption=RAW&insertDataOption=INSERT_ROWS/);
        assert.deepEqual(JSON.parse(options.body), { values: [previous] });
        return Response.json({ updates: { updatedRows: 1 } });
      }
      return Response.json({ values: [header, previous] });
    }
  });
  assert.deepEqual(await transport.read(), [header, previous]);
  await transport.append(previous);
  assert.equal(calls.length, 3);
});

test('verification UI renders escaped holder data and rejects an unverified response', async () => {
  const source = await readFile(new URL('../../assets/verify.js', import.meta.url), 'utf8');
  const fixture = response => {
    const nodes = new Map(['verify-root', 'vf', 'vid', 'vout'].map(key => [key, { addEventListener() {} }]));
    vm.runInNewContext(source, {
      document: { getElementById: key => nodes.get(key) },
      URLSearchParams, AbortSignal, location: { search: '?id=' + id },
      fetch: async () => response
    });
    return nodes.get('vout');
  };
  const record = { valid: true, id, name: '<b>Sample</b>', quiz: 'Quiz', score: 16, total: 20, pct: 80, date };
  const valid = fixture(Response.json(record));
  const invalid = fixture(Response.json({ ...record, id: 'AKS-20261203-AAAAAA' }));
  await new Promise(resolve => setImmediate(resolve));
  assert.match(valid.innerHTML, /Genuine certificate/);
  assert.match(valid.innerHTML, /&lt;b&gt;Sample&lt;\/b&gt;/);
  assert.doesNotMatch(valid.innerHTML, /<b>Sample<\/b>/);
  assert.doesNotMatch(invalid.innerHTML, /Genuine certificate/);
});
