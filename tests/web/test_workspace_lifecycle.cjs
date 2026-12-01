const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.resolve(__dirname, '../../src/interview_intelligence/web/assets/app.js'), 'utf8');
const apiSource = source.slice(source.indexOf('async function api('), source.indexOf('\nfunction filters()'));
const expiredSource = source.slice(source.indexOf('window.addEventListener("interview:tenant-expired"'), source.lastIndexOf('\ninit();'));

function workspace() {
  const nodes = new Map(), listeners = new Map(), errors = [];
  const node = id => {
    if (!nodes.has(id)) nodes.set(id, {
      innerHTML: `previous ${id}`, textContent: `previous ${id}`, value: 'previous input', open: true,
      replaceChildren() { this.innerHTML = ''; this.textContent = ''; },
      close() { this.open = false; }
    });
    return nodes.get(id);
  };
  let release;
  const response = new Promise(resolve => { release = resolve; });
  const context = vm.createContext({ URL, performance, DOMException,
    state: { workspaceEpoch: 0, searchSequence: 4, detailSequence: 8, sourceSequence: 3,
      libraryCandidatePage: true, nextCursor: 'old-cursor', listRequest: {company: 'old-company'} },
    window: { addEventListener: (name, callback) => listeners.set(name, callback),
      InterviewTenant: {handleApiError: (...args) => errors.push(args)} },
    document: {baseURI: 'http://localhost:8011/'}, $: node,
    fetch: async () => response,
    searchController: new AbortController(), chatController: new AbortController(),
    historySequence: 0, historyOpenSequence: 0, usageSequence: 0,
    usageSnapshot: {}, usageOffset: 20, workspaceInitialized: true, libraryInitialized: true
  });
  vm.runInContext(apiSource + '\n' + expiredSource, context);
  return {context, node, errors, release, expire: () => listeners.get('interview:tenant-expired')()};
}

test('a private response received after account expiry cannot return to a renderer', async () => {
  const h = workspace();
  const pending = h.context.api('api/review/state');
  h.expire();
  h.release({ok: true, json: async () => ({data: {note: 'previous account private note'}})});
  await assert.rejects(pending, {name: 'AbortError'});
  assert.equal(h.errors.length, 0);
});

test('a stale auth failure cannot reopen the account dialog or affect a later session', async () => {
  const h = workspace();
  const pending = h.context.api('api/preferences');
  h.expire();
  h.release({ok: false, status: 401, json: async () => ({error: {code: 'TENANT_AUTH_REQUIRED'}})});
  await assert.rejects(pending, {name: 'AbortError'});
  assert.equal(h.errors.length, 0);
});

test('expiry clears source and diagnostic content and invalidates pending detail callbacks', () => {
  const h = workspace();
  h.node('source-content'); h.node('diagnostics-content');
  h.expire();
  assert.equal(h.context.state.detailSequence, 9);
  assert.equal(h.context.state.sourceSequence, 4);
  assert.equal(h.context.state.libraryCandidatePage, false);
  assert.equal(h.context.state.nextCursor, null);
  assert.equal(h.context.state.listRequest, null);
  assert.equal(h.node('source-content').textContent, '');
  assert.equal(h.node('diagnostics-content').textContent, '');
  assert.equal(h.node('query').value, '');
  assert.equal(h.node('source-dialog').open, false);
});

test('a response in the active account still reaches its renderer', async () => {
  const h = workspace();
  const pending = h.context.api('api/review/state');
  h.release({ok: true, json: async () => ({data: {note: 'current note'}})});
  assert.equal((await pending).data.note, 'current note');
});

test('expiry during response body reading also suppresses the previous account data', async () => {
  const h = workspace();
  let started, releaseBody;
  const reading = new Promise(resolve => {started = resolve;});
  const body = new Promise(resolve => {releaseBody = resolve;});
  const pending = h.context.api('api/review/state');
  h.release({ok: true, json: () => {started(); return body;}});
  await reading;
  h.expire();
  releaseBody({data: {note: 'previous account private note'}});
  await assert.rejects(pending, {name: 'AbortError'});
});

test('a user cancellation while reading the response body stays an abort instead of a parse failure', async () => {
  const h = workspace();
  const pending = h.context.api('api/runs/run');
  h.release({ok: true, json: async () => {throw new DOMException('cancelled', 'AbortError');}});
  await assert.rejects(pending, {name: 'AbortError'});
});
