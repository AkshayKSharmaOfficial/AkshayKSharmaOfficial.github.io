import { createHmac } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import { isIP } from 'node:net';
import { normalizePhone } from './certs.mjs';
import { certificateId, createGoogleSheetTransport, createSheetStore } from './certificate-sheet.mjs';

const issueKeys = ['quizId', 'name', 'phone', 'answers', 'attemptId'];
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const safeName = /^[\p{L}\p{M}][\p{L}\p{M} .'’\-\u200c\u200d]{1,49}$/u;

function limiter(perClient, globalMax, interval = 60_000) {
  let window = -1, total = 0;
  const clients = new Map();
  return (ip, now) => {
    const period = Math.floor(now / interval);
    if (period !== window) {
      window = period;
      total = 0;
      clients.clear();
    }
    const used = clients.get(ip) || 0;
    if (total >= globalMax || used >= perClient) return false;
    total++;
    clients.set(ip, used + 1);
    return true;
  };
}

function send(res, status, value, headers = {}) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'x-robots-tag': 'noindex, nofollow',
    'referrer-policy': 'no-referrer',
    ...headers
  }).end(JSON.stringify(value));
}

function body(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let length = 0;
    req.on('data', chunk => {
      length += chunk.length;
      if (length <= 4096) chunks.push(chunk);
    });
    req.on('end', () => {
      if (length > 4096) return reject(Object.assign(new Error('Too large'), { status: 413 }));
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch (error) { reject(error); }
    });
    req.on('error', reject);
  });
}

export async function readAnswerKeys(siteDir) {
  const source = await readFile(path.join(siteDir, 'assets', 'quiz-data.js'), 'utf8');
  const window = {};
  runInNewContext(source, { window }, { timeout: 1000 });
  return window.AKS_QUIZ.quizzes;
}

export function createSheetCertificateApi({
  siteDir, store, legacyStore, origin, secret, trustedProxy,
  now = () => new Date(), getQuizzes = () => readAnswerKeys(siteDir), quizCacheMs = Infinity
}) {
  const verifyLimit = limiter(20, 180);
  const issueLimit = limiter(5, 25);
  let quizLoad, quizExpires = 0, refresh;
  function quizzes() {
    if (quizLoad && +now() < quizExpires) return quizLoad;
    return refresh ||= Promise.resolve().then(getQuizzes).then(value => {
      quizLoad = value;
      quizExpires = +now() + quizCacheMs;
      return value;
    }).finally(() => { refresh = null; });
  }

  return async (req, res, url) => {
    const issue = url.pathname === '/api/certificate';
    if (!issue && url.pathname !== '/api/verify') return false;
    const method = issue ? 'POST' : 'GET';
    const requestOrigin = req.headers.origin;
    if (requestOrigin) {
      res.setHeader('Vary', 'Origin');
      if (requestOrigin !== origin) {
        send(res, 403, { error: 'origin' });
        return true;
      }
      res.setHeader('Access-Control-Allow-Origin', origin);
    }
    if (req.method === 'OPTIONS' && requestOrigin === origin && origin &&
        req.headers['access-control-request-method'] === method) {
      res.writeHead(204, {
        'access-control-allow-methods': method,
        'access-control-allow-headers': 'Content-Type',
        'access-control-max-age': '300',
        vary: 'Origin, Access-Control-Request-Method, Access-Control-Request-Headers'
      }).end();
      return true;
    }
    if (req.method !== method) {
      send(res, 405, { error: 'method' }, { allow: method });
      return true;
    }
    const peer = req.socket.remoteAddress || '?';
    const forwarded = req.headers['x-real-ip'];
    const ip = trustedProxy && peer === trustedProxy && typeof forwarded === 'string' && isIP(forwarded) ? forwarded : peer;
    if (!(issue ? issueLimit : verifyLimit)(ip, +now())) {
      send(res, 429, { error: 'rate' }, { 'retry-after': '60' });
      return true;
    }
    if (!store) {
      send(res, 503, { error: 'unavailable' });
      return true;
    }

    try {
      if (!issue) {
        const id = certificateId(url.searchParams.get('id'));
        if (!id || url.searchParams.getAll('id').length !== 1) {
          send(res, 400, { valid: false, error: 'format' });
          return true;
        }
        const registry = id.length === 19 && legacyStore ? legacyStore : store;
        const record = await registry.find(id);
        if (!record) {
          send(res, 404, { valid: false });
          return true;
        }
        const { name, quiz, score, total, date } = record;
        send(res, 200, { valid: true, id, name, quiz, score, total, date, pct: total ? Math.round(score / total * 100) : null });
        return true;
      }

      if (!secret || !origin) {
        send(res, 503, { error: 'unavailable' });
        return true;
      }
      if (req.headers.origin !== origin) {
        send(res, 403, { error: 'origin' });
        return true;
      }
      if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) {
        send(res, 415, { error: 'content-type' });
        return true;
      }
      let input;
      try { input = await body(req); }
      catch (error) {
        send(res, error.status || 400, { error: 'bad-body' });
        return true;
      }
      if (!input || Array.isArray(input) || typeof input !== 'object' ||
          Object.keys(input).length !== issueKeys.length || !issueKeys.every(key => Object.hasOwn(input, key))) {
        send(res, 400, { error: 'invalid' });
        return true;
      }
      const { quizId, answers, attemptId } = input;
      const name = typeof input.name === 'string' ? input.name.normalize('NFC').trim().replace(/\s+/g, ' ') : '';
      const phone = typeof input.phone === 'string' && normalizePhone(input.phone);
      if (!safeName.test(name) || !phone || typeof quizId !== 'string' || typeof attemptId !== 'string' || !uuid.test(attemptId) || !Array.isArray(answers)) {
        send(res, 400, { error: 'invalid' });
        return true;
      }
      const bank = await quizzes();
      const quiz = Object.hasOwn(bank, quizId) ? bank[quizId] : null;
      if (!quiz || answers.length !== quiz.questions.length ||
          !answers.every((value, index) => Number.isInteger(value) && value >= 0 && value < quiz.questions[index].o.length)) {
        send(res, 400, { error: 'answers' });
        return true;
      }
      const total = quiz.questions.length;
      const score = answers.reduce((sum, answer, index) => sum + Number(answer === quiz.questions[index].a), 0);
      if (score < quiz.pass) {
        send(res, 422, { error: 'not-passed', score, total });
        return true;
      }
      const date = now().toISOString();
      const digest = createHmac('sha256', secret).update(JSON.stringify([attemptId, quizId, name, phone, answers])).digest('hex').slice(0, 24).toUpperCase();
      const id = 'AKS-' + date.slice(0, 10).replaceAll('-', '') + '-' + digest;
      const saved = await store.issue({ id, date, name, phone, score, total, quiz: quiz.title[0] });
      send(res, 201, { id: saved.id, date: saved.date, score: saved.score, total: saved.total });
      return true;
    } catch {
      send(res, 503, { error: 'unavailable' }, { 'retry-after': '30' });
      return true;
    }
  };
}

const publishedQuizData = 'https://raw.githubusercontent.com/AkshayKSharmaOfficial/AkshayKSharmaOfficial.github.io/main/assets/quiz-data.js';

export async function fetchPublishedQuizKeys(fetcher = fetch) {
  const response = await fetcher(publishedQuizData, {
    redirect: 'error', signal: AbortSignal.timeout(8000)
  });
  if (!response.ok || !response.body) throw new Error('Published quiz data is unavailable');
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 4 * 1024 * 1024) throw new Error('Published quiz data exceeds pilot limit');
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }
  const source = Buffer.concat(chunks).toString('utf8').trim();
  const match = source.match(/^(?:\/\*[^]*?\*\/\s*)?window\.AKS_QUIZ\s*=\s*({[^]*});$/);
  if (!match) throw new Error('Unexpected published quiz data format');
  const quizzes = JSON.parse(match[1]).quizzes;
  if (!quizzes || typeof quizzes !== 'object' || Array.isArray(quizzes) || !Object.keys(quizzes).length) {
    throw new Error('Published quiz data has no quizzes');
  }
  return quizzes;
}

export function configureSheetCertificateApi(siteDir, env) {
  if (!env.CERTIFICATE_SHEET_ID) return createSheetCertificateApi({ siteDir });
  const origin = new URL(env.CERTIFICATE_ORIGIN);
  if (origin.origin !== env.CERTIFICATE_ORIGIN ||
      !(origin.protocol === 'https:' || (origin.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(origin.hostname)))) {
    throw new Error('Configure a valid certificate origin');
  }
  if (typeof env.CERTIFICATE_ID_SECRET !== 'string' || !/^[\da-f]{64}$/i.test(env.CERTIFICATE_ID_SECRET)) {
    throw new Error('Configure a 32-byte hexadecimal certificate ID secret');
  }
  if (!env.CERTIFICATE_LEGACY_SHEET_ID || env.CERTIFICATE_LEGACY_SHEET_ID === env.CERTIFICATE_SHEET_ID) {
    throw new Error('Use a separate read-only legacy certificate snapshot');
  }
  const writer = JSON.parse(env.CERTIFICATE_GOOGLE_CREDENTIALS);
  const reader = JSON.parse(env.CERTIFICATE_LEGACY_GOOGLE_CREDENTIALS);
  if (writer.client_email === reader.client_email) throw new Error('Use separate certificate service accounts');
  const transport = createGoogleSheetTransport({
    credentials: writer,
    sheetId: env.CERTIFICATE_SHEET_ID,
    range: env.CERTIFICATE_SHEET_RANGE
  });
  const store = createSheetStore({ transport, overrides: JSON.parse(env.CERTIFICATE_SHEET_HEADERS || '{}') });
  const legacyStore = createSheetStore({
    transport: createGoogleSheetTransport({
      credentials: reader, sheetId: env.CERTIFICATE_LEGACY_SHEET_ID,
      range: env.CERTIFICATE_LEGACY_SHEET_RANGE, readOnly: true
    }),
    overrides: JSON.parse(env.CERTIFICATE_LEGACY_SHEET_HEADERS || '{}')
  });
  return createSheetCertificateApi({
    siteDir, store, legacyStore, origin: origin.origin, secret: Buffer.from(env.CERTIFICATE_ID_SECRET, 'hex'),
    trustedProxy: env.CERTIFICATE_TRUSTED_PROXY,
    ...(env.CERTIFICATE_USE_PUBLISHED_QUIZZES === '1'
      ? { getQuizzes: fetchPublishedQuizKeys, quizCacheMs: 30_000 } : {})
  });
}
