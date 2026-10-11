/**
 * LeetRecall Injected Network Interceptor
 * Runs in the LeetCode webpage context (window) to observe fetch and XMLHttpRequest.
 * Accurately pairs POST /problems/{slug}/submit/ with GET /submissions/detail/{id}/check/
 * to detect Accepted submissions with status_code === 10.
 */
(() => {
  if (window.__LEETREPEAT_INTERCEPTOR_LOADED__) return;
  window.__LEETREPEAT_INTERCEPTOR_LOADED__ = true;

  const NOTIFY_EVENT = 'LEETREPEAT_SUBMISSION_ACCEPTED';
  const SUBMISSION_URL_PATTERN = /\/(submit|check)\/?(?:\?|$)/;
  const pendingSubmissions = new Map(); // submissionId -> slug

  function extractSlugFromUrl(url) {
    if (!url) return '';
    const match = url.match(/problems\/([a-zA-Z0-9-]+)/);
    return match ? match[1].toLowerCase() : '';
  }

  function getCurrentProblemSlug() {
    return extractSlugFromUrl(window.location.pathname);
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

    console.log('[LeetRecall] 🎯 Accepted submission detected:', payload);
  }

  function inspectResponse(rawUrl, method, data) {
    try {
      if (!data || typeof data !== 'object') return;
      const url = new URL(rawUrl, window.location.href);
      if (url.origin !== window.location.origin) return;

      const currentSlug = getCurrentProblemSlug();

      // 1. Check for initial submit request: POST /problems/<slug>/submit/
      const submitSlug = url.pathname.match(/^\/problems\/([^/]+)\/submit\/?$/)?.[1]?.toLowerCase();
      if (method.toUpperCase() === 'POST' && submitSlug && 'submission_id' in data) {
        const id = data.submission_id;
        if (id !== undefined && id !== null) {
          if (pendingSubmissions.size >= 100) pendingSubmissions.clear();
          pendingSubmissions.set(String(id), submitSlug);
        }
        return;
      }

      // 2. Check for polling check request: GET /submissions/detail/<id>/(v2/)?check/
      const checkIdMatch = url.pathname.match(/^\/submissions\/detail\/(\d+)\/(?:v2\/)?check\/?$/);
      if (checkIdMatch && checkIdMatch[1]) {
        const id = checkIdMatch[1];
        const pairedSlug = pendingSubmissions.get(id) || currentSlug;

        if (data.state === 'SUCCESS') {
          pendingSubmissions.delete(id);

          // status_code 10 means "Accepted" on LeetCode
          if (data.status_code === 10 || data.status_msg === 'Accepted') {
            notifyAccepted({
              slug: pairedSlug,
              submissionId: id,
              runtime: data.status_runtime || (data.runtime ? `${data.runtime} ms` : ''),
              memory: data.status_memory || (data.memory ? `${data.memory} MB` : ''),
              lang: data.lang || '',
              timestamp: new Date().toISOString()
            });
          }
        }
        return;
      }

      // 3. Fallback for GraphQL submission status mutations or responses
      if (data?.data?.submissionStatus?.statusMsg === 'Accepted' || data?.data?.submissionDetails?.statusDisplay === 'Accepted') {
        const sub = data.data.submissionStatus || data.data.submissionDetails;
        notifyAccepted({
          slug: currentSlug,
          submissionId: sub.id,
          runtime: sub.runtimeDisplay || sub.runtime,
          memory: sub.memoryDisplay || sub.memory,
          lang: sub.lang?.name || sub.lang,
          timestamp: new Date().toISOString()
        });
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
