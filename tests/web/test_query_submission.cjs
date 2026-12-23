const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.resolve(__dirname, '../../src/interview_intelligence/web/assets/app.js'), 'utf8');
const querySource = source.slice(source.indexOf('async function agentQuery('), source.indexOf('\nconst preferenceOptions='));

test('cancel works while the first status read is pending, before an SSE watcher exists', async () => {
  const controller = new AbortController(), calls = [], nodes = new Map();
  let started, release;
  const statusStarted = new Promise(resolve => { started = resolve; });
  const context = vm.createContext({ DOMException, performance, URL,
    state: {chatConversation: {id: 'conversation', version: 0}},
    sessionStorage: {setItem() {}, removeItem() {}},
    document: {baseURI: 'http://localhost:8011/'},
    $: id => {if (!nodes.has(id)) nodes.set(id, {}); return nodes.get(id);},
    window: {InterviewQueryStream: {watchQueryRun() {throw new Error('watcher must not start after cancellation');}}},
    api: async (path, options = {}) => {
      calls.push(path);
      if (path.endsWith('/messages')) return {data: {run_id: 'run'}};
      if (path.endsWith('/cancel')) return {data: {status: 'CANCELLED'}};
      if (path === 'api/runs/run') return new Promise((resolve, reject) => {
        release = () => resolve({data: {status: 'RUNNING'}});
        options.signal?.addEventListener('abort', () => reject(new DOMException('cancelled', 'AbortError')), {once: true});
        started();
      });
      throw new Error(`unexpected request: ${path}`);
    }
  });
  vm.runInContext(querySource, context);
  const pending = context.agentQuery({message: '列出题目', request_id: 'request', conversation_id: 'conversation'}, controller.signal, 'chat');
  const rejected = assert.rejects(pending, {name: 'AbortError'});
  await statusStarted;
  controller.abort();
  try {
    // Drain promise callbacks without releasing the blocked status response.
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(calls.filter(path => path.endsWith('/cancel')).length, 1,
      'the accepted run must be cancelled before a blocked status request finishes');
  } finally {
    release();
    await rejected;
  }
});

test('friendlyErrorReason maps normalized upstream HTTP codes without raw truncation', () => {
  const fnStart = source.indexOf('function friendlyErrorReason(');
  const fnEnd = source.indexOf('\nfunction appendStoredTurns(');
  const ctx = vm.createContext({});
  vm.runInContext(source.slice(fnStart, fnEnd), ctx);
  assert.match(ctx.friendlyErrorReason('MODEL_PROVIDER_HTTP_401'), /HTTP 401/);
  assert.match(ctx.friendlyErrorReason('MODEL_PROVIDER_HTTP_503'), /HTTP 503/);
  assert.match(ctx.friendlyErrorReason('QUERY_RELEVANCE_UNAVAILABLE'), /语义核验未完成/);
});
