import test from 'node:test';
import assert from 'node:assert/strict';
import {
  saveProblem,
  getProblem,
  getAllProblemsList,
  deleteProblem,
  logReview,
  getDueProblems,
  getStats,
  exportData,
  importData,
  clearAllData,
  getSettings
} from '../src/core/storage.js';
import { RECALL_RATINGS } from '../src/core/srs.js';

test('Storage CRUD operations', async () => {
  await clearAllData();

  // Save new problem
  const saved = await saveProblem({
    slug: 'two-sum',
    frontendId: '1',
    title: 'Two Sum',
    difficulty: 'Easy',
    nextReviewDate: new Date('2026-10-10T12:00:00Z').toISOString()
  });
  assert.equal(saved.slug, 'two-sum');

  // Retrieve problem
  const retrieved = await getProblem('two-sum');
  assert.equal(retrieved.title, 'Two Sum');

  // List problems
  const list = await getAllProblemsList();
  assert.equal(list.length, 1);

  // Delete problem
  const deleted = await deleteProblem('two-sum');
  assert.equal(deleted, true);
  const afterDelete = await getProblem('two-sum');
  assert.equal(afterDelete, null);
});

test('logReview updates spaced repetition schedule and creates review log', async () => {
  await clearAllData();
  const baseDate = new Date('2026-10-11T12:00:00Z');

  const { problem, reviewEntry, srsUpdate } = await logReview({
    slug: 'reverse-linked-list',
    rating: RECALL_RATINGS.GOOD,
    notes: 'Remember pointer manipulation: prev, curr, next',
    problemDetails: {
      frontendId: '206',
      title: 'Reverse Linked List',
      difficulty: 'Easy'
    },
    baseDate
  });

  assert.equal(problem.slug, 'reverse-linked-list');
  assert.equal(problem.repetitions, 1);
  assert.equal(problem.interval, 1);
  assert.equal(problem.reviews.length, 1);
  assert.equal(problem.notes, 'Remember pointer manipulation: prev, curr, next');

  // Second review on due date
  const nextDate = new Date('2026-10-12T12:00:00Z');
  const review2 = await logReview({
    slug: 'reverse-linked-list',
    rating: RECALL_RATINGS.GOOD,
    baseDate: nextDate
  });

  assert.equal(review2.problem.repetitions, 2);
  assert.equal(review2.problem.interval, 4);
  assert.equal(review2.problem.reviews.length, 2);
});

test('getDueProblems correctly filters due items', async () => {
  await clearAllData();
  const ref = new Date('2026-10-11T12:00:00Z');

  await saveProblem({
    slug: 'p1',
    title: 'Problem 1',
    nextReviewDate: '2026-10-10T00:00:00Z' // Overdue
  });
  await saveProblem({
    slug: 'p2',
    title: 'Problem 2',
    nextReviewDate: '2026-10-11T05:00:00Z' // Due today
  });
  await saveProblem({
    slug: 'p3',
    title: 'Problem 3',
    nextReviewDate: '2026-10-15T00:00:00Z' // Future
  });

  const due = await getDueProblems(ref);
  assert.equal(due.length, 2);
  assert.equal(due[0].slug, 'p1');
  assert.equal(due[1].slug, 'p2');
});

test('Export and import backup data', async () => {
  await clearAllData();

  await saveProblem({ slug: 'two-sum', title: 'Two Sum' });
  const exported = await exportData();
  assert(exported.includes('two-sum'));

  await clearAllData();
  assert.equal((await getAllProblemsList()).length, 0);

  await importData(exported);
  const restored = await getProblem('two-sum');
  assert.equal(restored.title, 'Two Sum');
});

test('logReview preserves pastSolveDates and records history', async () => {
  await clearAllData();
  const pastDates = ['2026-09-01T10:00:00.000Z', '2026-09-15T10:00:00.000Z'];

  const { problem } = await logReview({
    slug: '3sum',
    rating: RECALL_RATINGS.GOOD,
    pastSolveDates: pastDates,
    baseDate: new Date('2026-10-11T12:00:00.000Z')
  });

  assert.equal(problem.pastSolveDates.length, 3);
  assert(problem.pastSolveDates.includes('2026-09-01T10:00:00.000Z'));
  assert(problem.pastSolveDates.includes('2026-10-11T12:00:00.000Z'));
});

test('Settings includes autoScheduleDefault and defaultRecallRating defaults', async () => {
  const settings = await getSettings();
  assert.equal(settings.autoScheduleDefault, true);
  assert.equal(settings.defaultRecallRating, 3);
});

