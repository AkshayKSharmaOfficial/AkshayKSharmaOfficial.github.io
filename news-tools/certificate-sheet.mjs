import { createPrivateKey, sign } from 'node:crypto';

const fields = {
  id: ['certificateid', 'certid', 'id'],
  name: ['name', 'fullname', 'participantname', 'certificateholder'],
  phone: ['mobile', 'mobilenumber', 'phone', 'phonenumber'],
  quiz: ['quiz', 'quizname', 'quiztitle'],
  score: ['score', 'marks'],
  date: ['timestamp', 'date', 'dateutc', 'issuedate', 'issuedat', 'certificatedate']
};
const normalizeHeader = value => String(value).toLowerCase().replace(/[^a-z0-9]/g, '');
const idPattern = /^AKS-\d{8}-(?:[A-Z0-9]{6}|[0-9A-F]{24})$/;
export function certificateId(value) {
  const id = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (!idPattern.test(id)) return null;
  const ymd = id.slice(4, 12);
  const iso = ymd.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
  const date = new Date(iso);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === iso ? id : null;
}

function sheetDate(value) {
  if (typeof value === 'number' && value > 0 && value < 100000) {
    return new Date(Math.floor(value - 25569) * 86400000).toISOString().slice(0, 10);
  }
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(value)) return null;
  const date = new Date(value);
  return Number.isFinite(+date) && new Date(value.slice(0, 10)).toISOString().slice(0, 10) === value.slice(0, 10) ? value : null;
}

function readColumns(header, overrides) {
  const keys = header.map(normalizeHeader);
  const columns = {};
  for (const [name, aliases] of Object.entries({ ...fields, total: ['total', 'outof', 'totalmarks'] })) {
    const accepted = Object.hasOwn(overrides, name) ? [normalizeHeader(overrides[name])] : aliases;
    const matches = keys.flatMap((key, index) => accepted.includes(key) ? [index] : []);
    if (matches.length > 1 || (!matches.length && name !== 'total')) throw new Error('Certificate sheet header mismatch');
    columns[name] = matches[0];
  }
  const indices = Object.values(columns).filter(Number.isInteger);
  if (new Set(indices).size !== indices.length) throw new Error('Overlapping certificate sheet columns');
  return columns;
}

function recordFromRow(row, columns) {
  const cell = key => row[columns[key]];
  const id = certificateId(cell('id'));
  const name = String(cell('name') ?? '').trim();
  const quiz = String(cell('quiz') ?? '').trim();
  const date = sheetDate(cell('date'));
  const match = String(cell('score') ?? '').trim().match(/^(\d+)(?:\s*\/\s*(\d+))?$/);
  if (!id || !name || name.length > 200 || !quiz || quiz.length > 300 || !date || !match) return null;
  const score = Number(match[1]);
  const totalCell = cell('total');
  const total = totalCell !== undefined && totalCell !== '' ? Number(totalCell) : match[2] ? Number(match[2]) : null;
  if (!Number.isSafeInteger(score) || score < 0 || (total !== null && (!Number.isSafeInteger(total) || total < 1 || score > total))) return null;
  return { id, name, quiz, score, total, date };
}

export function createSheetStore({ transport, overrides = {}, ttlMs = 30_000 }) {
  let snapshot, loading;
  async function read() {
    if (snapshot && snapshot.expires > Date.now()) return snapshot;
    loading ||= (async () => {
      const rows = await transport.read();
      const header = rows[0];
      if (!Array.isArray(header)) throw new Error('Missing certificate sheet header');
      const columns = readColumns(header, overrides);
      const index = new Map();
      const seen = new Set();
      const byAttempt = new Map();
      for (const row of rows.slice(1)) {
        const id = certificateId(row[columns.id]);
        if (!id) continue;
        if (seen.has(id)) index.set(id, null);
        else index.set(id, recordFromRow(row, columns));
        seen.add(id);
      }
      for (const [id, record] of index) {
        if (id.length !== 37) continue;
        const key = id.slice(13);
        byAttempt.set(key, byAttempt.has(key) ? null : record);
      }
      snapshot = { columns, index, byAttempt, width: header.length, expires: Date.now() + ttlMs };
      return snapshot;
    })().finally(() => { loading = null; });
    return loading;
  }
  let pending = Promise.resolve();
  function run(operation) {
    const task = pending.then(operation);
    pending = task.catch(() => {});
    return task;
  }
  return {
    find: id => run(async () => (await read()).index.get(id) ?? null),
    issue(record) {
      return run(async () => {
        const s = await read();
        const attempt = record.id.slice(13);
        if (s.byAttempt.has(attempt)) {
          const existing = s.byAttempt.get(attempt);
          if (!existing) throw new Error('Ambiguous certificate ID');
          return existing;
        }
        const row = Array(s.width).fill('');
        const { columns } = s;
        for (const field of ['id', 'name', 'quiz', 'date']) row[columns[field]] = record[field];
        row[columns.phone] = record.phone;
        row[columns.score] = columns.total === undefined ? record.score + '/' + record.total : record.score;
        if (columns.total !== undefined) row[columns.total] = record.total;
        try { await transport.append(row); }
        catch (error) { snapshot = null; throw error; }
        const { phone: unused, ...publicRecord } = record;
        s.index.set(record.id, publicRecord);
        s.byAttempt.set(attempt, publicRecord);
        return publicRecord;
      });
    }
  };
}

export function createGoogleSheetTransport({ credentials, sheetId, range, readOnly = false, fetcher = fetch, now = Date.now }) {
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(sheetId) || !range || !credentials.client_email || !credentials.private_key) {
    throw new Error('Incomplete Google Sheets certificate configuration');
  }
  const key = createPrivateKey(credentials.private_key);
  const resource = 'https://sheets.googleapis.com/v4/spreadsheets/' + sheetId + '/values/' + encodeURIComponent(range);
  const tokenUrl = 'https://oauth2.googleapis.com/token';
  let token, expires = 0, refreshing;
  async function tokenRequest() {
    const second = Math.floor(now() / 1000);
    const b64 = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
    const jwt = b64({ alg: 'RS256', typ: 'JWT' }) + '.' + b64({
      iss: credentials.client_email, aud: tokenUrl, iat: second, exp: second + 3600,
      scope: 'https://www.googleapis.com/auth/spreadsheets' + (readOnly ? '.readonly' : '')
    });
    const response = await fetcher(tokenUrl, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt + '.' + sign('RSA-SHA256', Buffer.from(jwt), key).toString('base64url') })
    });
    if (!response.ok) throw new Error('Google authorization failed');
    const data = await response.json();
    if (typeof data.access_token !== 'string' || !data.access_token || !Number.isFinite(data.expires_in)) throw new Error('Invalid Google authorization response');
    token = data.access_token;
    expires = now() + data.expires_in * 1000;
    return token;
  }
  async function request(suffix, options) {
    const access = now() + 60_000 < expires ? token :
      await (refreshing ||= tokenRequest().finally(() => { refreshing = null; }));
    const response = await fetcher(resource + suffix, {
      ...options, redirect: 'error', signal: AbortSignal.timeout(8000),
      headers: { authorization: 'Bearer ' + access, 'content-type': 'application/json' }
    });
    if (response.status === 401) expires = 0;
    if (!response.ok) throw new Error('Google Sheets request failed');
    return response.json();
  }
  return {
    async read() {
      const data = await request('?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER');
      if (!Array.isArray(data.values)) throw new Error('Invalid Google Sheets response');
      return data.values;
    },
    async append(row) {
      if (readOnly) throw new Error('Read-only certificate registry');
      const data = await request(':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS', {
        method: 'POST', body: JSON.stringify({ values: [row] })
      });
      if (data.updates?.updatedRows !== 1) throw new Error('Certificate append was not confirmed');
    }
  };
}
