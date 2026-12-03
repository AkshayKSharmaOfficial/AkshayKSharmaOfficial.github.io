import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import test from 'node:test';

const source = new URL('../../deploy/apps-script/Code.gs', import.meta.url);
const header = ['Timestamp','Name','Mobile','Quiz Name','Score','Certificate ID'];
const old = [new Date('2026-12-03T03:30:00Z'),'Legacy Holder','6999999999','Legacy','17/20','AKS-20261203-ABC234'];
const planted = [...old.slice(0,5), 'AKS-20261203-FAKE22', 20];

function setup() {
  const past = [header, old];
  const current = [[...header,'Total'], planted];
  const props = new Map(Object.entries({
    LEGACY_SHEET_ID:'legacy', ISSUED_SHEET_ID:'issued', CERTIFICATE_KEY:'ab'.repeat(32),
    STAGING_SITE_ORIGIN:'https://staging.example'
  }));
  let locked = false;
  const quiz = { title: ['Sample quiz','क्विज़'], pass: 15, questions: Array.from({length:20}, () => ({a:0,o:[0,1,2,3]})) };
  const sheet = (rows, writable) => ({
    getLastRow: () => rows.length,
    getRange(row, col, number, width) {
      return {
        getValues: () => [Array.from({length: width || 1}, (_, i) => rows[row-1]?.[col-1+i] ?? '')],
        createTextFinder(id) {
          return { matchEntireCell() {return this;}, matchCase() {return this;},
            findAll: () => rows.slice(1).flatMap((r,i) => r[5] === id ? [{getRow: () => i+2}] : []) };
        }
      };
    },
    appendRow(row) { assert.ok(writable && locked); rows.push(row); }
  });
  const context = vm.createContext({
    Date,
    PropertiesService: { getScriptProperties: () => ({
      getProperties: () => Object.fromEntries(props), getProperty: key => props.get(key),
      setProperty: (key,value) => props.set(key,value)
    }) },
    LockService: { getScriptLock: () => ({
      tryLock() { assert.equal(locked,false); locked=true; return true; },
      releaseLock() { locked=false; }
    }) },
    Utilities: {
      getUuid: randomUUID,
      computeHmacSha256Signature: (data,key) => Array.from(createHmac('sha256',key).update(data).digest()),
      base64EncodeWebSafe: value => Buffer.from(value).toString('base64url'),
      formatDate: date => date.toISOString().slice(0,10)
    },
    SpreadsheetApp: {
      openById(id) { return { getSheetByName(tab) {
        assert.equal(tab, id === 'legacy' ? 'Legacy' : 'Issued');
        return id === 'legacy' ? sheet(past,false) : sheet(current,true);
      } }; },
      flush() { assert.ok(locked); }
    },
    quizData_: () => ({ quizzes: { sample: quiz } })
  });
  vm.runInContext(readFileSync(source,'utf8'),context);
  return { context, past, current, props };
}
test('Apps Script enforces passing boundary, token integrity and retry deduplication', () => {
  const {context:c,past,current} = setup();
  const sample = { quizId:'sample', name:'Test User',phone:'6000000000',
    answers:Array.from({length:20}, (_,i) => i<15 ? 0 : 1) };
  const low = c.beginAttempt('sample').body.token;
  assert.equal(c.issueCertificate({...sample,attempt:low+'x'}).status,403);
  assert.equal(c.issueCertificate({...sample,attempt:low,score:20}).status,400);
  assert.equal(c.issueCertificate({...sample,name:'=formula',attempt:low}).status,400);
  assert.equal(c.issueCertificate({...sample,answers:sample.answers.map((a,i)=>i===14?1:a),attempt:low}).status,422);
  assert.equal(c.issueCertificate({...sample,attempt:low}).status,409);
  const good = c.beginAttempt('sample').body.token;
  const issued = c.issueCertificate({...sample,attempt:good});
  assert.equal(issued.status,201);
  assert.equal(issued.body.score,15);
  assert.equal(c.issueCertificate({...sample,attempt:good}).body.id,issued.body.id);
  assert.equal(c.issueCertificate({...sample,name:'Other Name',attempt:good}).status,409);
  assert.equal(current.length,3);
  assert.equal(past.length,2);
  const verified = c.verifyCertificate(issued.body.id);
  assert.equal(verified.status,200);
  assert.equal(verified.body.name,'Test User');
  assert.ok(!JSON.stringify(verified).includes(sample.phone));
});

test('Apps Script legacy verification fails closed on spoofed writer ID and duplicate legacy ID', () => {
  const {context:c,past,props} = setup();
  assert.equal(c.verifyCertificate(old[5].toLowerCase()).body.score,17);
  assert.equal(c.verifyCertificate(planted[5]).status,404);
  assert.equal(c.verifyCertificate('AKS-20260231-ABC234').status,400);
  past.push(old);
  assert.equal(c.verifyCertificate(old[5]).status,404);
  props.set('rate_verify', Math.floor(Date.now()/60000)+':180');
  assert.equal(c.verifyCertificate(old[5]).status,429);
  props.set('ISSUED_SHEET_ID','legacy');
  assert.equal(c.beginAttempt('sample').status,503);
});

test('Apps Script staging bundle reuses signed certificate artwork and export functions', t => {
  const out = mkdtempSync(join(tmpdir(),'aks-apps-test-'));
  t.after(() => rmSync(out,{recursive:true,force:true}));
  execFileSync(process.execPath, [new URL('../../deploy/apps-script/build.mjs', import.meta.url).pathname,out]);
  const client = readFileSync(join(out,'Client.html'),'utf8');
  assert.match(client,/google\.script\.run/);
  assert.ok(client.includes(readFileSync(new URL('../../assets/signatures.js',import.meta.url),'utf8')));
  assert.match(client,/function buildPdf\(/);
  assert.match(client,/canvas\.toBlob\(/);
  assert.match(client,/function drawCertificate\(/);
  assert.match(readFileSync(join(out,'Quiz.html'),'utf8'),/data-quiz="<\?= quizId \?>"/);
  assert.doesNotMatch(client,/https:\/\/script\.google\.com\/macros\/s\//);
});
