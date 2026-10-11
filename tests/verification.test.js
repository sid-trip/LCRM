import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const DIST_DIR = path.resolve('dist');

test('Verification: dist/manifest.json is valid Manifest V3', () => {
  assert(fs.existsSync(path.join(DIST_DIR, 'manifest.json')), 'manifest.json must exist in dist');
  const content = fs.readFileSync(path.join(DIST_DIR, 'manifest.json'), 'utf8');
  const manifest = JSON.parse(content);

  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.name, 'LeetRecall - 8-Bit LeetCode Practice Reminder');
  assert(manifest.action && manifest.action.default_popup === 'popup/popup.html');
  assert(manifest.background && manifest.background.service_worker === 'background/background.js');
  assert(Array.isArray(manifest.permissions) && manifest.permissions.includes('storage'));
  assert(Array.isArray(manifest.content_scripts) && manifest.content_scripts.length > 0);

  // Check icons exist
  for (const size of ['16', '32', '48', '128']) {
    const iconPath = path.join(DIST_DIR, manifest.icons[size]);
    assert(fs.existsSync(iconPath), `Icon ${size} must exist at ${iconPath}`);
  }
});

test('Verification: dist/background/background.js runs with zero syntax errors', () => {
  const code = fs.readFileSync(path.join(DIST_DIR, 'background/background.js'), 'utf8');

  // Verify no illegal export statements exist
  assert.doesNotMatch(code, /\bexport\s+\{/, 'No export statements allowed in classic background script');
  assert.doesNotMatch(code, /\bexport\s+default\b/, 'No export default allowed in classic background script');

  // Create simulated Chrome Extension context
  let alarmCreated = false;
  let listenerRegistered = false;

  const mockChrome = {
    runtime: {
      onInstalled: { addListener: (fn) => {} },
      onStartup: { addListener: (fn) => {} },
      onMessage: { addListener: (fn) => { listenerRegistered = true; } }
    },
    alarms: {
      get: (name, cb) => cb(null),
      create: (name, opts) => { alarmCreated = true; },
      onAlarm: { addListener: (fn) => {} }
    },
    action: {
      setBadgeText: () => {},
      setBadgeBackgroundColor: () => {}
    },
    notifications: {
      create: () => {},
      onClicked: { addListener: () => {} }
    },
    storage: {
      local: {
        get: (keys, cb) => cb({}),
        set: (items, cb) => { if (cb) cb(); }
      }
    }
  };

  const context = vm.createContext({
    chrome: mockChrome,
    console,
    Date,
    Promise,
    Set,
    Map,
    setTimeout,
    clearTimeout
  });

  // Execute the bundled script in VM
  assert.doesNotThrow(() => {
    vm.runInContext(code, context);
  }, 'Bundled background.js must execute without syntax or runtime errors');

  assert(listenerRegistered, 'Message listener should be registered');
});

test('Verification: dist/injected/interceptor.js runs with zero syntax errors', () => {
  const code = fs.readFileSync(path.join(DIST_DIR, 'injected/interceptor.js'), 'utf8');

  let postMessageCalled = false;
  const mockWindow = {
    location: { pathname: '/problems/two-sum/', href: 'https://leetcode.com/problems/two-sum/', origin: 'https://leetcode.com' },
    fetch: async () => ({ clone: () => ({ json: async () => ({}) }) }),
    postMessage: () => { postMessageCalled = true; },
    addEventListener: () => {}
  };

  const mockXHR = function() {};
  mockXHR.prototype.open = function() {};
  mockXHR.prototype.send = function() {};
  mockXHR.prototype.addEventListener = function() {};

  const context = vm.createContext({
    window: mockWindow,
    document: { dispatchEvent: () => {} },
    XMLHttpRequest: mockXHR,
    Request: function(url) { this.url = url; },
    URL,
    console,
    Map,
    WeakMap
  });

  assert.doesNotThrow(() => {
    vm.runInContext(code, context);
  }, 'Bundled interceptor.js must execute cleanly');
});

test('Verification: dist/popup/popup.js has valid IIFE structure and no top-level export errors', () => {
  const code = fs.readFileSync(path.join(DIST_DIR, 'popup/popup.js'), 'utf8');

  // Check it starts and ends as IIFE
  assert(code.trim().startsWith('(() => {'), 'popup.js should be bundled as an IIFE');
  assert(code.trim().endsWith('})();'), 'popup.js should close the IIFE');

  // Ensure no unbundled import / export keywords
  assert.doesNotMatch(code, /^\s*import\s+/m, 'No import statements allowed in bundled popup');
  assert.doesNotMatch(code, /^\s*export\s+\{/m, 'No export statements allowed in bundled popup');
});

test('Verification: dist/content/content.js has valid IIFE structure and no top-level export errors', () => {
  const code = fs.readFileSync(path.join(DIST_DIR, 'content/content.js'), 'utf8');

  assert(code.trim().startsWith('(() => {'), 'content.js should be bundled as an IIFE');
  assert(code.trim().endsWith('})();'), 'content.js should close the IIFE');
  assert.doesNotMatch(code, /^\s*import\s+/m, 'No import statements allowed in bundled content script');
  assert.doesNotMatch(code, /^\s*export\s+\{/m, 'No export statements allowed in bundled content script');
});
