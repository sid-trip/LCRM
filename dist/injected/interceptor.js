/**
 * LeetRecall Injected Network Interceptor
 * Runs in the LeetCode webpage context (window) to observe fetch and XMLHttpRequest.
 * Accurately pairs POST /problems/{slug}/submit/ with GET /submissions/detail/{id}/check/
 * to detect Accepted submissions with status_code === 10.
 *
 * CRITICAL FILTER: Under NO condition will non-accepted submissions (Wrong Answer,
 * Time Limit Exceeded, Runtime Error, Compile Error), "Run Code" test runs,
 * or passive viewing of past solutions trigger an accepted solve event.
 */
(() => {
  if (window.__LEETREPEAT_INTERCEPTOR_LOADED__) return;
  window.__LEETREPEAT_INTERCEPTOR_LOADED__ = true;

  const NOTIFY_EVENT = 'LEETREPEAT_SUBMISSION_ACCEPTED';
  const SUBMISSION_URL_PATTERN = /\/(submit|check)\/?(?:\?|$)/;
  // Map of submissionId -> { slug: string, timestamp: number }
  const pendingSubmissions = new Map();

  function extractSlugFromUrl(url) {
    if (!url) return '';
    const match = url.match(/problems\/([a-zA-Z0-9-]+)/);
    return match ? match[1].toLowerCase() : '';
  }

  function getCurrentProblemSlug() {
    return extractSlugFromUrl(window.location.pathname);
  }

  function cleanupStaleSubmissions() {
    const now = Date.now();
    for (const [id, info] of pendingSubmissions.entries()) {
      // Purge entries older than 5 minutes
      if (now - (info.timestamp || 0) > 300000) {
        pendingSubmissions.delete(id);
      }
    }
  }

  function notifyAccepted(payload) {
    // 1. Post to window for content script
    window.postMessage({ type: NOTIFY_EVENT, payload }, '*');

    // 2. Dispatch custom DOM event
    try {
      document.dispatchEvent(new CustomEvent('leetrepeat:accepted', { detail: payload }));
    } catch {
      // Ignore
    }

    console.log('[LeetRecall] 🎯 Genuine Accepted submission verified:', payload);
  }

  function inspectResponse(rawUrl, method, data) {
    try {
      if (!data || typeof data !== 'object') return;
      const url = new URL(rawUrl, window.location.href);
      if (url.origin !== window.location.origin) return;

      cleanupStaleSubmissions();
      const currentSlug = getCurrentProblemSlug();
      const now = Date.now();

      // 1. Track initial submit request: POST /problems/<slug>/submit/
      // Matches: /problems/two-sum/submit/ or /en/problems/two-sum/submit
      const submitMatch = url.pathname.match(/(?:^|\/)problems\/([^/]+)\/submit\/?$/);
      if (method.toUpperCase() === 'POST' && submitMatch) {
        const submitSlug = submitMatch[1].toLowerCase();
        const id = data.submission_id ?? data.submissionId;
        if (id !== undefined && id !== null) {
          pendingSubmissions.set(String(id), {
            slug: submitSlug,
            timestamp: now
          });
          console.log(`[LeetRecall] 📝 Tracked pending submission #${id} for '${submitSlug}'`);
        }
        return;
      }

      // Track GraphQL submitCode mutation if present
      if (method.toUpperCase() === 'POST' && url.pathname.includes('/graphql') && data?.data?.submitCode) {
        const id = data.data.submitCode.submissionId ?? data.data.submitCode.submission_id;
        if (id !== undefined && id !== null) {
          pendingSubmissions.set(String(id), {
            slug: currentSlug,
            timestamp: now
          });
          console.log(`[LeetRecall] 📝 Tracked pending GraphQL submission #${id}`);
        }
        return;
      }

      // 2. Check for polling check request: GET /submissions/detail/<id>/(v2/)?check/
      const checkIdMatch = url.pathname.match(/\/submissions\/detail\/(\d+)\/(?:v2\/)?check\/?$/);
      if (checkIdMatch && checkIdMatch[1]) {
        const id = checkIdMatch[1];

        // CRITICAL FILTER: Must be an explicitly tracked submission from this session!
        // This strictly rejects "Run Code" (/interpret_solution/), viewing old submissions, etc.
        if (!pendingSubmissions.has(id)) {
          return;
        }

        const submissionInfo = pendingSubmissions.get(id);

        // When judge finishes evaluation
        if (data.state === 'SUCCESS') {
          // Immediately remove from pending so it can never be processed twice
          pendingSubmissions.delete(id);

          // STRICT VERDICT VALIDATION:
          // LeetCode judge status codes:
          // 10: Accepted
          // 11: Wrong Answer
          // 12: Memory Limit Exceeded
          // 13: Output Limit Exceeded
          // 14: Time Limit Exceeded
          // 15: Runtime Error
          // 16, 20: Compile Error
          const statusCode = data.status_code ?? data.statusCode;
          const statusMsg = String(data.status_msg ?? data.statusMsg ?? '').trim();

          const isAccepted = (statusCode === 10 || statusCode === '10') &&
            statusMsg.toLowerCase() === 'accepted';

          if (!isAccepted) {
            console.warn(`[LeetRecall] ❌ Submission #${id} rejected by judge: [${statusCode}] ${statusMsg}`);
            return;
          }

          // Verified genuinely Accepted submission
          notifyAccepted({
            slug: submissionInfo.slug || currentSlug,
            submissionId: id,
            runtime: data.status_runtime || (data.runtime ? `${data.runtime} ms` : ''),
            memory: data.status_memory || (data.memory ? `${data.memory} MB` : ''),
            lang: data.lang || '',
            timestamp: new Date().toISOString()
          });
        }
        return;
      }

      // 3. GraphQL polling check (if submissionStatus query is used for polling)
      if (url.pathname.includes('/graphql') && data?.data?.submissionStatus) {
        const statusObj = data.data.submissionStatus;
        const id = String(statusObj.id ?? statusObj.submissionId ?? '');
        if (!id || !pendingSubmissions.has(id)) {
          return;
        }

        if (statusObj.state === 'SUCCESS') {
          const submissionInfo = pendingSubmissions.get(id);
          pendingSubmissions.delete(id);

          const statusCode = statusObj.statusCode ?? statusObj.status_code;
          const statusMsg = String(statusObj.statusMsg ?? statusObj.status_msg ?? '').trim();
          const isAccepted = (statusCode === 10 || statusCode === '10') &&
            statusMsg.toLowerCase() === 'accepted';

          if (!isAccepted) {
            console.warn(`[LeetRecall] ❌ GraphQL submission #${id} rejected by judge: [${statusCode}] ${statusMsg}`);
            return;
          }

          notifyAccepted({
            slug: submissionInfo.slug || currentSlug,
            submissionId: id,
            runtime: statusObj.runtimeDisplay || statusObj.runtime || '',
            memory: statusObj.memoryDisplay || statusObj.memory || '',
            lang: statusObj.lang?.name || statusObj.lang || '',
            timestamp: new Date().toISOString()
          });
        }
      }
    } catch {
      // Never break page execution
    }
  }

  // Intercept Fetch API
  const originalFetch = window.fetch;
  window.fetch = async function (...args) {
    const response = await originalFetch.apply(this, args);
    try {
      const url = typeof args[0] === 'string' ? args[0] : (args[0]?.url || '');
      const method = (args[1]?.method || (args[0] instanceof Request ? args[0].method : 'GET')).toUpperCase();

      if (SUBMISSION_URL_PATTERN.test(url) || url.includes('/graphql')) {
        const clone = response.clone();
        clone.json().then(data => {
          inspectResponse(url, method, data);
        }).catch(() => {});
      }
    } catch {
      // Safe fallback
    }
    return response;
  };

  // Intercept XMLHttpRequest
  const originalOpen = XMLHttpRequest.prototype.open;
  const originalSend = XMLHttpRequest.prototype.send;
  const xhrDetails = new WeakMap();

  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    xhrDetails.set(this, { method: String(method), url: String(url) });
    return originalOpen.apply(this, [method, url, ...rest]);
  };

  XMLHttpRequest.prototype.send = function (...args) {
    const details = xhrDetails.get(this);
    if (details && (SUBMISSION_URL_PATTERN.test(details.url) || details.url.includes('/graphql'))) {
      this.addEventListener('load', function () {
        try {
          const data = this.responseType === 'json' ? this.response : JSON.parse(this.responseText);
          inspectResponse(details.url, details.method, data);
        } catch {
          // Ignore non-json
        }
      }, { once: true });
    }
    return originalSend.apply(this, args);
  };
})();
