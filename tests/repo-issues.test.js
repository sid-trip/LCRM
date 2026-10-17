import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Basic static analysis tests to verify repository health
test('Repository Health Checks', async (t) => {
  await t.test('package.json exists and is valid', () => {
    assert.ok(fs.existsSync('package.json'));
    const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
    assert.ok(pkg.name);
    assert.ok(pkg.version);
  });

  await t.test('manifest.json exists and has correct version', () => {
    assert.ok(fs.existsSync('src/manifest.json'));
    const manifest = JSON.parse(fs.readFileSync('src/manifest.json', 'utf8'));
    assert.equal(manifest.manifest_version, 3);
  });

  await t.test('Required build scripts exist', () => {
    assert.ok(fs.existsSync('build.js'));
  });

  await t.test('Source directory structure is valid', () => {
    assert.ok(fs.existsSync('src'));
    assert.ok(fs.existsSync('src/popup'));
    assert.ok(fs.existsSync('src/background'));
    assert.ok(fs.existsSync('src/core'));
  });
});
