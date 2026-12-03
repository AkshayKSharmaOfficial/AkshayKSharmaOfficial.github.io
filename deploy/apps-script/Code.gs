/* Standalone Apps Script project. Keep helper names private with a trailing underscore. */
function doGet(event) {
  var config = config_();
  var quizId = String(event && event.parameter && event.parameter.quiz || '');
  var data = quizData_();
  var selected = quizId ? quiz_(quizId) : null;
  if (quizId && !selected) {
    return HtmlService.createHtmlOutput('Quiz unavailable.');
  }
  var page = HtmlService.createTemplateFromFile(quizId ? 'Quiz' : 'Verify');
  page.publicData = json_(quizId ? Object.assign({}, data, { quizzes: { [quizId]: selected } }) : {});
  page.quizId = quizId;
  page.site = config.site;
  page.webAppUrl = ScriptApp.getService().getUrl();
  page.initialId = json_(validId_(event && event.parameter && event.parameter.id) || '');
  page.client = HtmlService.createHtmlOutputFromFile('Client').getContent();
  return page.evaluate().setTitle(quizId ? 'Cyber Awareness Quiz' : 'Verify a Certificate')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function beginAttempt(quizId) {
  return safe_(function () {
    var config = config_();
    if (!quiz_(quizId)) return result_(400);
    return locked_(function () {
      if (!limit_('begin', 90)) return result_(429);
      var token = Utilities.getUuid() + '.' + Date.now() + '.' + quizId;
      return result_(200, { token: token + '.' + mac_(token, config.key) });
    });
  });
}

function issueCertificate(input) {
  return safe_(function () {
    var config = config_();
    if (!input || Object.keys(input).sort().join(',') !== 'answers,attempt,name,phone,quizId') return result_(400);
    var quiz = quiz_(input.quizId);
    var name = typeof input.name === 'string' ? input.name.normalize('NFC').trim().replace(/\s+/g, ' ') : '';
    if (!quiz || !/^[\p{L}\p{M}][\p{L}\p{M} .'’\-\u200c\u200d]{1,49}$/u.test(name) ||
        typeof input.phone !== 'string' || !/^[6-9]\d{9}$/.test(input.phone) ||
        !Array.isArray(input.answers) || input.answers.length !== quiz.questions.length ||
        !input.answers.every(function (a, i) { return Number.isInteger(a) && a >= 0 && a < quiz.questions[i].o.length; })) return result_(400);
    var attempt = attempt_(input.attempt, input.quizId, config.key);
    if (!attempt) return result_(403);
    return locked_(function () {
      if (!limit_('issue', 35)) return result_(429);
      var priorStamp = new Date(attempt.time).toISOString().slice(0, 10).replace(/-/g, '');
      var priorId = 'AKS-' + priorStamp + '-' + hexMac_(attempt.raw, config.key).slice(0, 24);
      var attemptKey = hexMac_('issued-attempt:' + attempt.raw, config.key);
      var sheet = sheet_(config.issued, 'Issued', true);
      var header = sheet.getRange(1, 8).getValues()[0][0];
      if (header && header !== 'Attempt Key') return result_(503);
      var existing = header ? findIssuedRows_(sheet, attemptKey, 8, 8) : [];
      if (!existing.length) existing = rows_(sheet, priorId);
      if (existing.length > 1) return result_(503);
      if (existing.length) {
        var row = existing[0];
        if (String(row[1]) !== name || String(row[2]) !== input.phone || row[3] !== quiz.title[0]) return result_(409);
        var saved = record_(row, validId_(row[5]));
        return saved ? issued_(saved) : result_(503);
      }
      var failKey = 'failed_' + (Math.floor(attempt.time / 60000) % 31);
      var properties = PropertiesService.getScriptProperties();
      var bucket = JSON.parse(properties.getProperty(failKey) || '{}');
      var attemptMinute = Math.floor(attempt.time / 60000);
      if (bucket.minute !== attemptMinute) bucket = { minute: attemptMinute, ids: [] };
      if (bucket.ids.indexOf(priorId) !== -1) return result_(409);
      var total = quiz.questions.length;
      var score = input.answers.reduce(function (sum, a, i) { return sum + Number(a === quiz.questions[i].a); }, 0);
      if (score < quiz.pass) {
        bucket.ids.push(priorId);
        properties.setProperty(failKey, JSON.stringify(bucket));
        return result_(422, { score: score, total: total });
      }
      var issuedAt = new Date();
      var date = issuedAt.toISOString();
      var stamp = Utilities.formatDate(issuedAt, 'Asia/Kolkata', 'yyyyMMdd');
      if (/^[=+@-]/.test(quiz.title[0])) return result_(503);
      var id;
      for (var probe = 0; probe < 32; probe++) {
        var suffix = hexMac_('certificate-id:' + attemptKey + ':' + stamp + ':' + probe, config.key).slice(0, 8);
        var candidate = 'AKS-' + stamp + '-' + suffix;
        if (!rows_(sheet, candidate).length) { id = candidate; break; }
      }
      if (!id) return result_(503);
      if (!header) sheet.getRange(1, 8).setValue('Attempt Key');
      sheet.appendRow([date, name, input.phone, quiz.title[0], score, id, total, attemptKey]);
      SpreadsheetApp.flush();
      return issued_({ id: id, date: date, score: score, total: total });
    });
  });
}

function verifyCertificate(value) {
  return safe_(function () {
    var config = config_(), id = validId_(value);
    if (!id) return result_(400);
    var allowed = locked_(function () { return limit_('verify', 180); });
    if (!allowed) return result_(429);
    var isLegacy = id.length === 19;
    var matches = rows_(sheet_(isLegacy ? config.legacy : config.issued, isLegacy ? 'Legacy' : 'Issued', !isLegacy), id);
    var found = matches.length === 1 && record_(matches[0], id);
    return found ? result_(200, found) : result_(404, { valid: false });
  });
}

function config_() {
  var p = PropertiesService.getScriptProperties().getProperties();
  var site = p.STAGING_SITE_ORIGIN;
  if (!p.LEGACY_SHEET_ID || !p.ISSUED_SHEET_ID || p.LEGACY_SHEET_ID === p.ISSUED_SHEET_ID ||
      !/^[0-9a-f]{64}$/i.test(p.CERTIFICATE_KEY || '') || !/^https:\/\/[a-z0-9][a-z0-9.-]+$/i.test(site || '')) throw Error('Staging configuration missing');
  return { legacy: p.LEGACY_SHEET_ID, issued: p.ISSUED_SHEET_ID, key: p.CERTIFICATE_KEY, site: site };
}
function quiz_(id) {
  if (typeof id !== 'string' || !/^[a-z0-9-]{1,90}$/.test(id)) return null;
  var published = PropertiesService.getScriptProperties().getProperty('STAGING_QUIZ_DATA_URL');
  if (published) {
    if (!/^https:\/\/raw\.githubusercontent\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/main\/assets\/quiz-data\.js$/.test(published)) throw Error('Invalid staging quiz source');
    var cache = CacheService.getScriptCache();
    var cacheKey = 'quiz:' + hexMac_(published + ':' + id, config_().key).slice(0, 32);
    var cached = cache.get(cacheKey);
    if (cached) return JSON.parse(cached);
    var response = UrlFetchApp.fetch(published, { followRedirects: false, muteHttpExceptions: true });
    var source = response.getContentText();
    if (response.getResponseCode() !== 200 || source.length > 4000000) throw Error('Staging bank unavailable');
    var match = source.match(/window\.AKS_QUIZ\s*=\s*({[^]*});\s*$/);
    if (!match) throw Error('Staging bank format');
    var available = JSON.parse(match[1]).quizzes;
    if (!Object.prototype.hasOwnProperty.call(available, id)) return null;
    cache.put(cacheKey, JSON.stringify(available[id]), 30);
    return available[id];
  }
  var quizzes = quizData_().quizzes;
  return Object.prototype.hasOwnProperty.call(quizzes, id) ? quizzes[id] : null;
}
function attempt_(token, quizId, key) {
  if (typeof token !== 'string' || token.length > 200) return null;
  var parts = token.split('.');
  var time = Number(parts[1]), age = Date.now() - time;
  if (parts.length !== 4 || !/^[a-f0-9-]{36}$/i.test(parts[0]) || !/^\d{13}$/.test(parts[1]) ||
      age < 0 || age > 30 * 60 * 1000 || parts[2] !== quizId) return null;
  var raw = parts.slice(0, 3).join('.');
  var expected = mac_(raw, key), actual = parts[3];
  if (expected.length !== actual.length) return null;
  var mismatch = 0;
  for (var i = 0; i < expected.length; i++) mismatch |= expected.charCodeAt(i) ^ actual.charCodeAt(i);
  return mismatch ? null : { raw: raw, time: time };
}
function mac_(input, key) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(input, key)).replace(/=+$/, '');
}
function hexMac_(input, key) {
  return Utilities.computeHmacSha256Signature(input, key).map(function (b) {
    return ((b & 255) + 256).toString(16).slice(-2);
  }).join('').toUpperCase();
}
function limit_(action, max) {
  var store = PropertiesService.getScriptProperties();
  var window = Math.floor(Date.now() / 60000);
  var last = String(store.getProperty('rate_' + action) || '').split(':');
  var count = Number(last[0]) === window ? Number(last[1]) : 0;
  if (count >= max) return false;
  store.setProperty('rate_' + action, window + ':' + (count + 1));
  return true;
}
function locked_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(3000)) throw Error('Staging registry busy');
  try { return fn(); } finally { lock.releaseLock(); }
}
function result_(status, body) { return { status: status, body: body || {} }; }
function safe_(fn) { try { return fn(); } catch (error) { return result_(503); } }
function validId_(value) {
  var id = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (!/^AKS-\d{8}-(?:[A-Z0-9]{6}|[0-9A-F]{8}|[0-9A-F]{24})$/.test(id)) return null;
  var date = id.slice(4, 8) + '-' + id.slice(8, 10) + '-' + id.slice(10, 12);
  var parsed = new Date(date);
  return !isNaN(parsed) && parsed.toISOString().slice(0, 10) === date ? id : null;
}
function sheet_(id, tab, requireTotal) {
  var sheet = SpreadsheetApp.openById(id).getSheetByName(tab);
  var expected = ['Timestamp', 'Name', 'Mobile', 'Quiz Name', 'Score', 'Certificate ID'];
  var actual = sheet.getRange(1, 1, 1, requireTotal ? 7 : 6).getValues()[0];
  if (requireTotal) expected.push('Total');
  if (expected.some(function (key, i) { return key !== actual[i]; })) throw Error('Staging header mismatch');
  return sheet;
}
function rows_(sheet, id) {
  var hasTotal = sheet.getRange(1, 7).getValues()[0][0] === 'Total';
  return findIssuedRows_(sheet, id, 6, hasTotal ? 7 : 6);
}
function findIssuedRows_(sheet, value, column, width) {
  var count = sheet.getLastRow() - 1;
  if (count <= 0) return [];
  var matches = sheet.getRange(2, column, count, 1).createTextFinder(value).matchEntireCell(true).matchCase(false).findAll();
  if (matches.length > 1) return [null, null];
  if (!matches.length) return [];
  return [sheet.getRange(matches[0].getRow(), 1, 1, width).getValues()[0]];
}
function record_(row, id) {
  if (!id) return null;
  var rawDate = row[0];
  var date = rawDate instanceof Date && !isNaN(rawDate)
    ? Utilities.formatDate(rawDate, 'Asia/Kolkata', 'yyyy-MM-dd') : String(rawDate);
  if (!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z)?$/.test(date) ||
      !validId_('AKS-' + date.slice(0, 10).replace(/-/g, '') + '-AAAAAA') || isNaN(new Date(date))) return null;
  var score = String(row[4]).match(/^(\d+)(?:\s*\/\s*(\d+))?$/);
  var total = row[6] || (score && score[2]) || null;
  if (!score || !Number.isSafeInteger(Number(score[1])) ||
      (total !== null && (!Number.isSafeInteger(Number(total)) || Number(total) < 1 || Number(score[1]) > Number(total))) ||
      typeof row[1] !== 'string' || !row[1].trim() || row[1].length > 200 ||
      typeof row[3] !== 'string' || !row[3].trim() || row[3].length > 300) return null;
  return { valid: true, id: id, name: row[1], quiz: row[3], date: date, score: Number(score[1]),
    total: total === null ? null : Number(total), pct: total ? Math.round(Number(score[1]) / Number(total) * 100) : null };
}
function issued_(saved) {
  return result_(201, { id: saved.id, date: saved.date, score: saved.score, total: saved.total });
}
function json_(obj) { return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029'); }
