import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import vm from 'node:vm';

const source = new URL('../../', import.meta.url);
const runner = readFileSync(new URL('assets/quiz.js', source), 'utf8');

function readQuizData(dir) {
  const window = {};
  vm.runInNewContext(readFileSync(join(dir, 'assets/quiz-data.js'), 'utf8'), { window });
  return JSON.parse(JSON.stringify(window.AKS_QUIZ));
}

test('daily publishing preserves old quizzes, follows bank order and is idempotent', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'daily-quiz-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const folder of ['assets', 'news-tools', 'quiz/ai-based-scams']) {
    mkdirSync(join(dir, folder), { recursive: true });
  }
  for (const file of ['assets/quiz-data.js', 'news-tools/daily-quiz.mjs', 'news-tools/question-bank.json',
    'quiz/index.html', 'quiz/ai-based-scams/index.html']) {
    copyFileSync(new URL(file, source), join(dir, file));
  }
  const generate = (...args) => execFileSync(process.execPath, ['news-tools/daily-quiz.mjs', ...args], {
    cwd: dir, encoding: 'utf8'
  });
  const workflow = readFileSync(new URL('.github/workflows/daily-quiz.yml', source), 'utf8');
  const cron = workflow.match(/cron: '(\d+) (\d+) \* \* \*'/);
  assert.ok(cron, 'publisher has a daily UTC schedule');
  const ist = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  });
  assert.equal(ist.format(new Date(Date.UTC(2099, 0, 1, Number(cron[2]), Number(cron[1])))), '09:00');

  const old = readQuizData(dir);
  const bank = JSON.parse(readFileSync(join(dir, 'news-tools/question-bank.json'), 'utf8'));
  assert.match(generate('--validate-bank'), /Validated/);
  const dataPath = join(dir, 'assets/quiz-data.js');
  const indexPath = join(dir, 'quiz/index.html');
  const beforePreview = readFileSync(dataPath, 'utf8');
  const indexBeforePreview = readFileSync(indexPath, 'utf8');
  assert.match(generate('--date=2099-01-01', '--dry-run'), /Validated daily-2099-01-01/);
  assert.equal(readFileSync(dataPath, 'utf8'), beforePreview);
  assert.equal(readFileSync(indexPath, 'utf8'), indexBeforePreview);

  for (const [i, entry] of bank.quizzes.entries()) {
    const date = new Date(Date.UTC(2099, 0, i + 1)).toISOString().slice(0, 10);
    const id = 'daily-' + date;
    assert.match(generate('--date=' + date), /Generated/);
    const current = readQuizData(dir);
    for (const [slug, quiz] of Object.entries(old.quizzes)) assert.deepEqual(current.quizzes[slug], quiz);
    assert.equal(Object.keys(current.quizzes).length, Object.keys(old.quizzes).length + i + 1);
    assert.deepEqual(current.quizzes[id].questions, entry.questions);
    assert.equal(current.quizzes[id].pass, 15);
    assert.match(readFileSync(join(dir, 'quiz', id, 'index.html'), 'utf8'), new RegExp('data-quiz="' + id + '"'));
    assert.ok(readFileSync(indexPath, 'utf8').includes('../quiz/' + id + '/index.html'));
    const snapshots = [dataPath, indexPath].map(file => readFileSync(file, 'utf8'));
    assert.match(generate('--date=' + date), /Already published/);
    assert.deepEqual([dataPath, indexPath].map(file => readFileSync(file, 'utf8')), snapshots);
  }

  const snapshots = [dataPath, indexPath].map(file => readFileSync(file, 'utf8'));
  assert.match(generate('--date=2101-01-01'), /No unused quiz available/);
  assert.deepEqual([dataPath, indexPath].map(file => readFileSync(file, 'utf8')), snapshots);

  const data = readQuizData(dir);
  const id = 'daily-2099-01-01';
  const quiz = data.quizzes[id];
  await t.test('14/20 does not register or display a certificate', async () => {
    const result = await play(data, id, 14);
    assert.match(result.root.innerHTML, /is-fail/);
    assert.doesNotMatch(result.root.innerHTML, /id="cert-canvas"/);
    assert.equal(result.requests.length, 0);
  });
  await t.test('15/20 submits selected answers to the certificate backend and displays the registered certificate', async () => {
    const result = await play(data, id, 15);
    assert.match(result.root.innerHTML, /is-pass/);
    assert.equal(result.requests.length, 1);
    const [{ url, options }] = result.requests;
    assert.equal(url, "/api/certificate");
    assert.equal(options.method, 'POST');
    assert.equal(options.headers['Content-Type'], 'application/json');
    assert.deepEqual(JSON.parse(options.body), {
      quizId: id, name: 'Quiz Test', phone: '6000000000',
      answers: quiz.questions.map((question, index) => index < 15 ? question.a : (question.a + 1) % 4),
      attemptId: '46553c85-121b-412f-84a3-7baddfd6f534'
    });
    assert.match(result.elements.get('cert-status').innerHTML, /certificate is registered/);
    assert.equal(result.elements.get('cert-canvas').hidden, false);
    assert.ok(result.labels.includes('Certificate ID: AKS-20990101-0123456789ABCDEF12345678'));
    assert.ok(result.labels.includes('Score: 15 / 20 (75%)   ·   Pass mark: 15 / 20'));
    result.elements.get('dl-png').handlers.click();
    result.elements.get('dl-pdf').handlers.click();
    const [png, pdf] = result.downloads;
    assert.equal(png.filename, 'certificate-daily-2099-01-01-quiz-test.png');
    assert.equal(png.blob.type, 'image/png');
    assert.equal(pdf.filename, 'certificate-daily-2099-01-01-quiz-test.pdf');
    assert.equal(pdf.blob.type, 'application/pdf');
    const body = await pdf.blob.text();
    assert.ok(body.startsWith('%PDF-1.4'));
    assert.match(body, /\/Count 1/);
    assert.ok(body.trimEnd().endsWith('%%EOF'));
  });
  await t.test('an unavailable backend cannot issue a downloadable certificate', async () => {
    const result = await play(data, id, 15, false);
    assert.equal(result.requests.length, 1);
    assert.match(result.elements.get('cert-status').innerHTML, /could not be issued/);
    assert.equal(result.elements.has('dl-png'), false);
  });
});

async function play(data, id, score, registered = true) {
  const nodes = new Map();
  const requests = [];
  const labels = [];
  const downloads = [];
  const blobs = new Map();
  function node() {
    return {
      handlers: {}, style: {}, classList: { add() {} }, focus() {},
      addEventListener(type, callback) { this.handlers[type] = callback; }
    };
  }
  const root = {
    getAttribute: () => id,
    querySelector: node,
    querySelectorAll() {
      return Array.from({ length: 4 }, (_, index) => ({ ...node(), getAttribute: () => index }));
    }
  };
  const canvasContext = new Proxy({
    measureText: text => ({ width: text.length * 10 }),
    fillText: text => labels.push(text)
  }, { get: (target, key) => target[key] ?? (() => {}) });
  const document = {
    body: { appendChild() {} },
    createElement(tag) {
      assert.equal(tag, 'a');
      return { click() { downloads.push({ filename: this.download, blob: blobs.get(this.href) }); }, remove() {} };
    },
    getElementById(key) {
      if (key === 'quiz-root') return root;
      if (!nodes.has(key)) nodes.set(key, node());
      return nodes.get(key);
    }
  };
  const options = [];
  const queryOptions = root.querySelectorAll;
  root.querySelectorAll = () => {
    const buttons = queryOptions();
    options.push(buttons);
    return buttons;
  };
  Object.assign(document.getElementById('cert-canvas'), {
    width: 1754, height: 1240, getContext: () => canvasContext,
    toBlob(callback, type) { callback(new Blob([Uint8Array.of(137, 80, 78, 71)], { type })); },
    toDataURL() { return 'data:image/jpeg;base64,/9j/2Q=='; }
  });
  vm.runInNewContext(runner, {
    window: { AKS_QUIZ: data, crypto: { randomUUID: () => "46553c85-121b-412f-84a3-7baddfd6f534" } }, document, Blob, TextEncoder, atob, AbortSignal,
    setTimeout(callback) { callback(); },
    URL: {
      createObjectURL(blob) {
        const url = 'blob:mock-' + blobs.size;
        blobs.set(url, blob);
        return url;
      },
      revokeObjectURL(url) { blobs.delete(url); }
    },
    location: { protocol: 'https:', origin: 'https://quiz.example' },
    fetch: async (url, options) => {
      requests.push({ url, options });
      if (!registered) throw new Error('Mock connection failure');
      return { ok: true, json: async () => ({ id: 'AKS-20990101-0123456789ABCDEF12345678', date: '2099-01-01', score, total: 20 }) };
    }
  });
  nodes.get('quiz-name').value = 'Quiz Test';
  nodes.get('quiz-phone').value = '6000000000';
  nodes.get('quiz-start').handlers.submit({ preventDefault() {} });
  for (const [index, question] of data.quizzes[id].questions.entries()) {
    options[index][index < score ? question.a : (question.a + 1) % 4].handlers.click();
    nodes.get('quiz-next').handlers.click();
  }
  await new Promise(resolve => setImmediate(resolve));
  return { root, requests, labels, downloads, elements: nodes };
}
