import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('Documentation files do not contain emojis', () => {
  const mdFiles = ['README.md', 'agent.md', 'CONTRIBUTING.md'];

  // Use unicode property escapes to find actual emojis, but allow some basic symbols if needed
  const emojiRegex = /[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu;

  for (const file of mdFiles) {
    const filePath = path.resolve(file);
    if (!fs.existsSync(filePath)) continue;

    const content = fs.readFileSync(filePath, 'utf8');

    const matches = content.match(emojiRegex);
    if (matches && matches.length > 0) {
        assert.fail(`Found disallowed emojis in ${file}: ${matches.join(', ')}`);
    }
  }
});
