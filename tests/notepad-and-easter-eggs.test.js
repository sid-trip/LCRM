import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  getNotepad,
  saveNotepad,
  getNotepadButtonPos,
  saveNotepadButtonPos,
  updateProblemNotes,
  getProblem,
  exportData,
  importData,
  clearAllData
} from '../src/core/storage.js';
import {
  ANIME_EASTER_EGGS,
  getRandomEasterEgg,
  matchEasterEggByText,
  createKonamiTracker
} from '../src/core/easterEggs.js';

test('Notepad Storage: saves and retrieves universal notes for all things', async () => {
  await clearAllData();

  // Initially empty
  const initial = await getNotepad();
  assert.equal(initial.content, '');
  assert.equal(initial.updatedAt, null);

  // Save new notepad content
  const testNotes = 'Universal scratchpad: Remember graph BFS queue vs DFS recursion stack.\nEdge cases: null root, single node, cycles.';
  await saveNotepad({ content: testNotes });

  const retrieved = await getNotepad();
  assert.equal(retrieved.content, testNotes);
  assert.ok(retrieved.updatedAt);
});

test('Notepad Button: saves and retrieves draggable position coordinates', async () => {
  await clearAllData();

  const initialPos = await getNotepadButtonPos();
  assert.equal(initialPos, null);

  // Save dragged position
  const draggedPos = { left: '150px', top: '45px' };
  await saveNotepadButtonPos(draggedPos);

  const savedPos = await getNotepadButtonPos();
  assert.deepEqual(savedPos, draggedPos);
});

test('Problem Notes: updates notes for a specific problem', async () => {
  await clearAllData();

  await updateProblemNotes('3sum', 'Two-pointer approach after sorting array. Watch out for duplicates: nums[i] == nums[i-1].');
  const problem = await getProblem('3sum');
  assert.ok(problem);
  assert.equal(problem.notes, 'Two-pointer approach after sorting array. Watch out for duplicates: nums[i] == nums[i-1].');
});

test('Export and Import: preserves notepad and notes across backup cartridge', async () => {
  await clearAllData();

  await saveNotepad({ content: 'Important algorithmic reminder: Kadane algorithm max subarray sum.' });
  const exportedJson = await exportData();
  const parsed = JSON.parse(exportedJson);
  assert.ok(parsed.notepad);
  assert.equal(parsed.notepad.content, 'Important algorithmic reminder: Kadane algorithm max subarray sum.');

  // Clear data
  await clearAllData();
  const cleared = await getNotepad();
  assert.equal(cleared.content, '');

  // Import
  await importData(exportedJson);
  const restored = await getNotepad();
  assert.equal(restored.content, 'Important algorithmic reminder: Kadane algorithm max subarray sum.');
});

test('Anime Easter Eggs: collection contains over 30 easter eggs and covers all required franchises', () => {
  // Requirement: at least 20-30 easter eggs
  assert.ok(ANIME_EASTER_EGGS.length >= 30, `Expected at least 30 easter eggs, found ${ANIME_EASTER_EGGS.length}`);

  // Required franchises:
  // 1. Dragon Ball Z
  // 2. Black Clover
  // 3. Naruto
  // 4. Welcome to Demon School! Iruma-kun (Mairimashita! Iruma-kun)
  // 5. Tensura (That Time I Got Reincarnated as a Slime)
  // 6. Mushoku Tensei (Jobless Reincarnation)
  const franchises = new Set(ANIME_EASTER_EGGS.map(e => e.anime.toLowerCase()));

  assert.ok(franchises.has('dragon ball z'), 'Must include Dragon Ball Z');
  assert.ok(franchises.has('black clover'), 'Must include Black Clover');
  assert.ok(franchises.has('naruto'), 'Must include Naruto');
  assert.ok(franchises.has('mairimashita! iruma-kun'), 'Must include Iruma Demon School');
  assert.ok(franchises.has('tensura'), 'Must include Tensura');
  assert.ok(franchises.has('mushoku tensei'), 'Must include Mushoku Tensei');

  // Verify structure of every easter egg
  for (const egg of ANIME_EASTER_EGGS) {
    assert.ok(egg.id, 'Every easter egg must have an id');
    assert.ok(egg.anime, 'Every easter egg must have an anime title');
    assert.ok(egg.icon, 'Every easter egg must have an icon');
    assert.ok(egg.quote, 'Every easter egg must have a quote');
    assert.ok(egg.themeColor, 'Every easter egg must have a themeColor');
  }
});

test('Anime Easter Eggs: getRandomEasterEgg returns a valid item', () => {
  const egg = getRandomEasterEgg();
  assert.ok(egg);
  assert.ok(egg.quote);
  assert.ok(egg.anime);

  // Filter test
  const dbzEgg = getRandomEasterEgg(e => e.anime === 'Dragon Ball Z');
  assert.equal(dbzEgg.anime, 'Dragon Ball Z');
});

test('Anime Easter Eggs: matchEasterEggByText detects keywords in user notes', () => {
  const egg1 = matchEasterEggByText('Today I finally mastered Kamehameha in 0ms');
  assert.ok(egg1);
  assert.equal(egg1.anime, 'Dragon Ball Z');

  const egg2 = matchEasterEggByText('Remember: captain yami said surpass your limits');
  assert.ok(egg2);
  assert.equal(egg2.anime, 'Black Clover');

  const egg3 = matchEasterEggByText('Just normal text without any keywords');
  assert.equal(egg3, null);
});

test('Anime Easter Eggs: createKonamiTracker triggers on full sequence', () => {
  let triggered = false;
  const tracker = createKonamiTracker(() => {
    triggered = true;
  });

  const keys = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
  for (const k of keys) {
    tracker(k);
  }

  assert.equal(triggered, true);
});

test('CSS Verification: notepad textarea specifies monospace and line-height 1.5', () => {
  const contentCss = fs.readFileSync(path.resolve('src/content/content.css'), 'utf8');

  // Verify draggable button styling exists
  assert.ok(contentCss.includes('#leetrepeat-notepad-button'), 'CSS must define #leetrepeat-notepad-button');
  assert.ok(contentCss.includes('#leetrepeat-notepad-modal'), 'CSS must define #leetrepeat-notepad-modal');

  // Verify line-height: 1.5 requirement
  assert.match(contentCss, /line-height:\s*1\.5\s*!important/, 'Textarea must strictly specify line-height: 1.5 !important');

  // Verify monospace font requirement
  assert.match(contentCss, /font-family:.*monospace/, 'Textarea must specify monospace font');
});

test('Anime FX Engine: screen attacks include Kamehameha, Getsuga, Chidori, Megiddo, Dimension Slash', async () => {
  const { SCREEN_ATTACKS, executeScreenAttack } = await import('../src/core/animeFx.js');

  assert.ok(SCREEN_ATTACKS.length >= 15, `Expected at least 15 screen attacks, got ${SCREEN_ATTACKS.length}`);

  const attackIds = SCREEN_ATTACKS.map(a => a.id);
  assert.ok(attackIds.includes('kamehameha'), 'Must include Kamehameha');
  assert.ok(attackIds.includes('chidori'), 'Must include Chidori');
  assert.ok(attackIds.includes('dimension-slash'), 'Must include Dimension Slash');
  assert.ok(attackIds.includes('getsuga-tensho'), 'Must include Getsuga Tensho');
  assert.ok(attackIds.includes('megiddo'), 'Must include Megiddo');
  assert.ok(attackIds.includes('za-warudo'), 'Must include Za Warudo');

  // Check render produces valid container
  const mockContainer = { className: '', innerHTML: '' };
  const kamehameha = SCREEN_ATTACKS.find(a => a.id === 'kamehameha');
  kamehameha.render(mockContainer);
  assert.ok(mockContainer.className.includes('lr-fx-kamehameha'));
  assert.ok(mockContainer.innerHTML.includes('KAMEHAMEHA'));
});

test('Anime FX Engine: notepad themes include Ichigo Bankai, Super Saiyan, Kurama, Slime', async () => {
  const { NOTEPAD_THEMES, applyNotepadTheme } = await import('../src/core/animeFx.js');

  assert.ok(NOTEPAD_THEMES.length >= 8, `Expected at least 8 themes, got ${NOTEPAD_THEMES.length}`);

  const themeIds = NOTEPAD_THEMES.map(t => t.id);
  assert.ok(themeIds.includes('theme-ichigo-bankai'), 'Must include Ichigo Bankai takeover');
  assert.ok(themeIds.includes('theme-super-saiyan'), 'Must include Super Saiyan takeover');
  assert.ok(themeIds.includes('theme-nine-tails'), 'Must include Nine-Tails Kurama takeover');
  assert.ok(themeIds.includes('theme-rimuru-slime'), 'Must include Rimuru Slime takeover');
  assert.ok(themeIds.includes('theme-iruma-wicked'), 'Must include Iruma Wicked Phase takeover');

  // Mock DOM modal element
  const titleEl = { textContent: '8-BIT NOTEPAD', getAttribute: () => null, setAttribute: () => {} };
  const statusEl = { textContent: 'SAVED 💾' };
  const mockModal = {
    classList: {
      classes: new Set(),
      add(cls) { this.classes.add(cls); },
      remove(cls) { this.classes.delete(cls); },
      contains(cls) { return this.classes.has(cls); }
    },
    querySelector(selector) {
      if (selector === '.lr-notepad-title') return titleEl;
      if (selector === '.lr-notepad-status') return statusEl;
      return null;
    }
  };

  const applied = applyNotepadTheme(mockModal, 'theme-ichigo-bankai', 100);
  assert.equal(applied.id, 'theme-ichigo-bankai');
  assert.ok(mockModal.classList.contains('theme-ichigo-bankai'));
  assert.ok(titleEl.textContent.includes('BANKAI'));
});

test('CSS Verification: includes styling for Kamehameha, Za Warudo, and Ichigo Bankai theme', () => {
  const contentCss = fs.readFileSync(path.resolve('src/content/content.css'), 'utf8');

  assert.ok(contentCss.includes('.lr-fx-kamehameha'), 'CSS must define Kamehameha styles');
  assert.ok(contentCss.includes('.lr-fx-za-warudo'), 'CSS must define Za Warudo styles');
  assert.ok(contentCss.includes('theme-ichigo-bankai'), 'CSS must define Ichigo Bankai takeover styles');
  assert.ok(contentCss.includes('theme-super-saiyan'), 'CSS must define Super Saiyan takeover styles');
  assert.ok(contentCss.includes('#lr-screen-attack-root'), 'CSS must define attack overlay root');
});
