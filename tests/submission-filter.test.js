import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function createInterceptorSandbox(initialPath = '/problems/two-sum/') {
  const code = fs.readFileSync(path.join(__dirname, '../src/injected/interceptor.js'), 'utf8');
  const postedMessages = [];
  const customEvents = [];

  const mockWindow = {
    location: {
      pathname: initialPath,
      href: `https://leetcode.com${initialPath}`,
      origin: 'https://leetcode.com'
    },
    fetch: async (_url, options = {}) => {
      const mockData = options._mockResponse || {};
      return {
        clone: () => ({
          json: async () => mockData
        })
      };
    },
    postMessage: (msg, _target) => {
      postedMessages.push(msg);
    },
    addEventListener: () => {}
  };

  const mockXHR = function() {
    this._listeners = {};
  };
  mockXHR.prototype.open = function(method, url) {
    this._method = method;
    this._url = url;
  };
  mockXHR.prototype.send = function() {};
  mockXHR.prototype.addEventListener = function(evt, fn) {
    this._listeners[evt] = fn;
  };

  const context = vm.createContext({
    window: mockWindow,
    document: {
      dispatchEvent: (evt) => {
        customEvents.push(evt);
      }
    },
    CustomEvent: function(type, opts = {}) {
      this.type = type;
      this.detail = opts.detail;
    },
    XMLHttpRequest: mockXHR,
    Request: function(url, init = {}) {
      this.url = url;
      this.method = init.method || 'GET';
    },
    URL,
    console,
    Map,
    WeakMap,
    Date,
    String
  });

  vm.runInContext(code, context);

  return {
    window: mockWindow,
    postedMessages,
    customEvents,
    async simulateFetch(url, method, responseData) {
      await mockWindow.fetch(url, {
        method,
        _mockResponse: responseData
      });
      // Allow microtask resolution
      await new Promise(r => setTimeout(r, 15));
    }
  };
}

test('Submission Filter: Accepted submission (status_code 10) correctly triggers event', async () => {
  const sandbox = createInterceptorSandbox();

  // 1. Submit code
  await sandbox.simulateFetch(
    'https://leetcode.com/problems/two-sum/submit/',
    'POST',
    { submission_id: 1001 }
  );

  // 2. Poll check: In progress
  await sandbox.simulateFetch(
    'https://leetcode.com/submissions/detail/1001/check/',
    'GET',
    { state: 'PENDING' }
  );
  assert.equal(sandbox.postedMessages.length, 0, 'Must not notify during PENDING state');

  // 3. Poll check: Finished Accepted
  await sandbox.simulateFetch(
    'https://leetcode.com/submissions/detail/1001/check/',
    'GET',
    {
      state: 'SUCCESS',
      status_code: 10,
      status_msg: 'Accepted',
      status_runtime: '2 ms',
      status_memory: '16.2 MB',
      lang: 'cpp'
    }
  );

  assert.equal(sandbox.postedMessages.length, 1, 'Must notify on genuine Accepted verdict');
  assert.equal(sandbox.postedMessages[0].type, 'LEETREPEAT_SUBMISSION_ACCEPTED');
  assert.equal(sandbox.postedMessages[0].payload.slug, 'two-sum');
  assert.equal(sandbox.postedMessages[0].payload.submissionId, '1001');
  assert.equal(sandbox.postedMessages[0].payload.runtime, '2 ms');
  assert.equal(sandbox.customEvents.length, 1);
});

test('Submission Filter: Wrong Answer (status_code 11) is strictly REJECTED with zero notifications', async () => {
  const sandbox = createInterceptorSandbox();

  // 1. Submit code
  await sandbox.simulateFetch(
    'https://leetcode.com/problems/two-sum/submit/',
    'POST',
    { submission_id: 2001 }
  );

  // 2. Poll check: Finished with Wrong Answer
  await sandbox.simulateFetch(
    'https://leetcode.com/submissions/detail/2001/check/',
    'GET',
    {
      state: 'SUCCESS',
      status_code: 11,
      status_msg: 'Wrong Answer',
      total_correct: 14,
      total_testcases: 50,
      run_success: true
    }
  );

  assert.equal(sandbox.postedMessages.length, 0, 'Wrong Answer must NEVER trigger solve notification');
  assert.equal(sandbox.customEvents.length, 0, 'Custom DOM event must not fire on Wrong Answer');
});

test('Submission Filter: Time Limit Exceeded (status_code 14) is strictly REJECTED', async () => {
  const sandbox = createInterceptorSandbox();

  await sandbox.simulateFetch(
    'https://leetcode.com/problems/two-sum/submit/',
    'POST',
    { submission_id: 2002 }
  );

  await sandbox.simulateFetch(
    'https://leetcode.com/submissions/detail/2002/check/',
    'GET',
    {
      state: 'SUCCESS',
      status_code: 14,
      status_msg: 'Time Limit Exceeded'
    }
  );

  assert.equal(sandbox.postedMessages.length, 0, 'TLE must NEVER trigger solve notification');
});

test('Submission Filter: Memory Limit Exceeded (MLE, status_code 12) is strictly REJECTED', async () => {
  const sandbox = createInterceptorSandbox();

  await sandbox.simulateFetch(
    'https://leetcode.com/problems/two-sum/submit/',
    'POST',
    { submission_id: 2005 }
  );

  await sandbox.simulateFetch(
    'https://leetcode.com/submissions/detail/2005/check/',
    'GET',
    {
      state: 'SUCCESS',
      status_code: 12,
      status_msg: 'Memory Limit Exceeded'
    }
  );

  assert.equal(sandbox.postedMessages.length, 0, 'Memory Limit Exceeded (MLE) must NEVER trigger solve notification');
});

test('Submission Filter: Output Limit Exceeded (OLE, status_code 13) is strictly REJECTED', async () => {
  const sandbox = createInterceptorSandbox();

  await sandbox.simulateFetch(
    'https://leetcode.com/problems/two-sum/submit/',
    'POST',
    { submission_id: 2006 }
  );

  await sandbox.simulateFetch(
    'https://leetcode.com/submissions/detail/2006/check/',
    'GET',
    {
      state: 'SUCCESS',
      status_code: 13,
      status_msg: 'Output Limit Exceeded'
    }
  );

  assert.equal(sandbox.postedMessages.length, 0, 'Output Limit Exceeded (OLE) must NEVER trigger solve notification');
});

test('Submission Filter: Runtime Error (status_code 15) is strictly REJECTED', async () => {
  const sandbox = createInterceptorSandbox();

  await sandbox.simulateFetch(
    'https://leetcode.com/problems/two-sum/submit/',
    'POST',
    { submission_id: 2003 }
  );

  await sandbox.simulateFetch(
    'https://leetcode.com/submissions/detail/2003/check/',
    'GET',
    {
      state: 'SUCCESS',
      status_code: 15,
      status_msg: 'Runtime Error'
    }
  );

  assert.equal(sandbox.postedMessages.length, 0, 'Runtime Error must NEVER trigger solve notification');
});

test('Submission Filter: Compile Error (status_code 16/20) is strictly REJECTED', async () => {
  const sandbox = createInterceptorSandbox();

  await sandbox.simulateFetch(
    'https://leetcode.com/problems/two-sum/submit/',
    'POST',
    { submission_id: 2004 }
  );

  await sandbox.simulateFetch(
    'https://leetcode.com/submissions/detail/2004/check/',
    'GET',
    {
      state: 'SUCCESS',
      status_code: 20,
      status_msg: 'Compile Error'
    }
  );

  assert.equal(sandbox.postedMessages.length, 0, 'Compile Error must NEVER trigger solve notification');
});

test('Submission Filter: "Run Code" (interpret_solution) test runs NEVER trigger an accepted solve', async () => {
  const sandbox = createInterceptorSandbox();

  // "Run Code" hits /interpret_solution/ instead of /submit/
  await sandbox.simulateFetch(
    'https://leetcode.com/problems/two-sum/interpret_solution/',
    'POST',
    { interpret_id: 'test_sample_999' }
  );

  // The test run check returns status_code 10 "Accepted" for passing sample tests
  await sandbox.simulateFetch(
    'https://leetcode.com/submissions/detail/test_sample_999/check/',
    'GET',
    {
      state: 'SUCCESS',
      status_code: 10,
      status_msg: 'Accepted',
      run_success: true
    }
  );

  assert.equal(sandbox.postedMessages.length, 0, 'Passing sample testcases with Run Code must NEVER be recorded as problem solve');
});

test('Submission Filter: Browsing past submissions (submissionDetails GraphQL) NEVER triggers solve', async () => {
  const sandbox = createInterceptorSandbox();

  // User opens previous accepted submission in Submissions tab
  await sandbox.simulateFetch(
    'https://leetcode.com/graphql',
    'POST',
    {
      data: {
        submissionDetails: {
          id: 555555,
          statusDisplay: 'Accepted',
          runtime: '40 ms',
          memory: '17 MB'
        }
      }
    }
  );

  assert.equal(sandbox.postedMessages.length, 0, 'Viewing past accepted submissions must NEVER trigger solve notification');
});

test('Submission Filter: Submitting Wrong Answer then Accepted sequentially', async () => {
  const sandbox = createInterceptorSandbox();

  // Attempt 1: Wrong Answer
  await sandbox.simulateFetch('https://leetcode.com/problems/two-sum/submit/', 'POST', { submission_id: 3001 });
  await sandbox.simulateFetch('https://leetcode.com/submissions/detail/3001/check/', 'GET', {
    state: 'SUCCESS',
    status_code: 11,
    status_msg: 'Wrong Answer'
  });
  assert.equal(sandbox.postedMessages.length, 0, 'Attempt 1 must not notify');

  // Attempt 2: Fixed and Accepted!
  await sandbox.simulateFetch('https://leetcode.com/problems/two-sum/submit/', 'POST', { submission_id: 3002 });
  await sandbox.simulateFetch('https://leetcode.com/submissions/detail/3002/check/', 'GET', {
    state: 'SUCCESS',
    status_code: 10,
    status_msg: 'Accepted',
    status_runtime: '0 ms',
    status_memory: '15.9 MB'
  });

  assert.equal(sandbox.postedMessages.length, 1, 'Only attempt 2 must notify');
  assert.equal(sandbox.postedMessages[0].payload.submissionId, '3002');
});
