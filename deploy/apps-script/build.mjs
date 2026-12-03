import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const out = resolve(process.argv[2] || '/tmp/aks-apps-script-staging');
const read = name => readFile(join(repo, name), 'utf8');
const write = (name, value) => writeFile(join(out, name), value);
const dataSource = await readFile(process.argv[3] || join(repo, 'assets/quiz-data.js'), 'utf8');
const match = dataSource.match(/window\.AKS_QUIZ\s*=\s*({[^]*});\s*$/);
assert.ok(match, 'Expected generated quiz data');
const data = JSON.parse(match[1]);
assert.ok(Object.keys(data.quizzes).length);
await mkdir(out, { recursive: true });
await copyFile(join(repo, 'deploy/apps-script/Code.gs'), join(out, 'Code.gs'));
await write('QuizData.gs', 'function quizData_() { return ' + JSON.stringify(data).replace(/\u2028|\u2029/g, c => c === '\u2028' ? '\\u2028' : '\\u2029') + '; }\n');
await write('appsscript.json', JSON.stringify({
  timeZone: 'Asia/Kolkata', runtimeVersion: 'V8', exceptionLogging: 'NONE',
  oauthScopes: ['https://www.googleapis.com/auth/spreadsheets', 'https://www.googleapis.com/auth/script.external_request'],
  webapp: { executeAs: 'USER_DEPLOYING', access: 'ANYONE_ANONYMOUS' }
}, null, 2) + '\n');

function replace(source, old, value) {
  assert.ok(source.includes(old), 'Expected client integration point: ' + old);
  return source.replace(old, value);
}
const quiz = await read('assets/quiz.js');
const verify = await read('assets/verify.js');
const signature = await read('assets/signatures.js');
const app = await read('assets/app.js');
const quizClient = replace(replace(replace(quiz,
  'showQuestion();\n  }\n\n  function showQuestion()', 'window.AKS_begin(root.getAttribute("data-quiz"));\n    showQuestion();\n  }\n\n  function showQuestion()'),
  'await fetch((window.AKS_CERTIFICATE_API_ORIGIN || "") + "/api/certificate",', 'await window.AKS_rpc("/api/certificate",'),
  'var origin = location.protocol.indexOf("http") === 0 ? location.origin : "";\n    var link = origin ? origin + (verifiedId ? "/verify/?id=" + encodeURIComponent(verifiedId) : "/quiz/") : "";',
  'var link = verifiedId ? window.AKS_WEB_APP + "?id=" + encodeURIComponent(verifiedId) : window.AKS_SITE + "/quiz/";');
const verifyClient = replace(replace(verify,
  'fetch((window.AKS_CERTIFICATE_API_ORIGIN || "") + "/api/verify?id=" + encodeURIComponent(id),', 'window.AKS_rpc("/api/verify?id=" + encodeURIComponent(id),'),
  'new URLSearchParams(location.search).get("id")', 'window.AKS_INITIAL_ID');
const bridge = await read('deploy/apps-script/bridge.js');
for (const content of [quizClient, verifyClient, signature, app, bridge]) assert.doesNotMatch(content, /<\/script/i);
await write('Client.html', '<script>\n' + [bridge, signature, quizClient, verifyClient, app].join('\n') + '\n</script>\n');

for (const [name, file] of [['Quiz', 'quiz/ai-based-scams/index.html'], ['Verify', 'verify/index.html']]) {
  let page = await read(file);
  page = page.replace(/<script\b[^>]*>[^]*?<\/script>\s*/gi, '');
  page = page.replace(/\b(href|src)="((?:\.\.\/)+)([^"]+)"/g, '$1="<?= site ?>/$3"');
  page = page.replace('<head>', '<head>\n<base target="_top">');
  if (name === 'Quiz') {
    page = replace(page, 'data-quiz="ai-based-scams"', 'data-quiz="<?= quizId ?>"');
    page = page.replaceAll('AI-Based Scams', 'Daily Cyber Quiz').replaceAll('AI आधारित ठगी', 'दैनिक साइबर क्विज़');
    page = page.replaceAll('Understand deepfakes and voice cloning, and how to verify what you see and hear.', 'Test your practical cyber security knowledge.')
      .replaceAll('डीपफ़ेक और आवाज़ की नक़ल को समझें, और जो देखें-सुनें उसकी पुष्टि करना सीखें।', 'अपने व्यावहारिक साइबर सुरक्षा ज्ञान की जाँच करें।');
  }
  page = replace(page, '</body>', `<script>
window.AKS_QUIZ = <?!= publicData ?>;
window.AKS_WEB_APP = <?= webAppUrl ?>;
window.AKS_SITE = <?= site ?>;
window.AKS_INITIAL_ID = <?!= initialId ?>;
</script>
<?!= client ?>
</body>`);
  await write(name + '.html', page);
}
console.log('Apps Script staging files written to ' + out);
