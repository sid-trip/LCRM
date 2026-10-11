import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateNextReview,
  calculateSM2Review,
  calculateLeitnerReview,
  getSchedulePreview,
  reconstructScheduleFromHistory,
  RECALL_RATINGS,
  DEFAULT_SETTINGS
} from '../src/core/srs.js';

test('SM-2: First solve with Good rating sets interval to 1 day', () => {
  const baseDate = new Date('2026-10-11T12:00:00Z');
  const result = calculateSM2Review({}, RECALL_RATINGS.GOOD, DEFAULT_SETTINGS, baseDate);

  assert.equal(result.repetitions, 1);
  assert.equal(result.interval, 1);
  assert.equal(result.status, 'review');
  const expectedNextDate = new Date('2026-10-12T12:00:00Z');
  assert.equal(result.nextReviewDate, expectedNextDate.toISOString());
});

test('SM-2: Second consecutive Good rating increases interval to 4 days', () => {
  const baseDate = new Date('2026-10-11T12:00:00Z');
  const firstRecord = { repetitions: 1, easeFactor: 2.5, interval: 1 };
  const result = calculateSM2Review(firstRecord, RECALL_RATINGS.GOOD, DEFAULT_SETTINGS, baseDate);

  assert.equal(result.repetitions, 2);
  assert.equal(result.interval, 4);
  const expectedNextDate = new Date('2026-10-15T12:00:00Z');
  assert.equal(result.nextReviewDate, expectedNextDate.toISOString());
});

test('SM-2: Third consecutive Good rating multiplies by ease factor', () => {
  const baseDate = new Date('2026-10-11T12:00:00Z');
  const record = { repetitions: 2, easeFactor: 2.5, interval: 4 };
  const result = calculateSM2Review(record, RECALL_RATINGS.GOOD, DEFAULT_SETTINGS, baseDate);

  assert.equal(result.repetitions, 3);
  assert.equal(result.interval, 10); // round(4 * 2.5) = 10
});

test('SM-2: Again rating resets repetitions to 0 and interval to 1 day with reduced ease factor', () => {
  const baseDate = new Date('2026-10-11T12:00:00Z');
  const record = { repetitions: 4, easeFactor: 2.5, interval: 25 };
  const result = calculateSM2Review(record, RECALL_RATINGS.AGAIN, DEFAULT_SETTINGS, baseDate);

  assert.equal(result.repetitions, 0);
  assert.equal(result.interval, 1);
  assert.equal(result.easeFactor, 2.3);
  assert.equal(result.status, 'learning');
});

test('SM-2: Easy rating gives interval and ease factor bonus', () => {
  const baseDate = new Date('2026-10-11T12:00:00Z');
  const record = { repetitions: 2, easeFactor: 2.5, interval: 4 };
  const result = calculateSM2Review(record, RECALL_RATINGS.EASY, DEFAULT_SETTINGS, baseDate);

  assert.equal(result.repetitions, 3);
  assert(result.interval > 10, 'Easy should produce longer interval than Good');
  assert(result.easeFactor > 2.5, 'Easy should increase ease factor');
});

test('SM-2: Minimum ease factor clamp at 1.3', () => {
  let record = { repetitions: 0, easeFactor: 1.35, interval: 1 };
  const result = calculateSM2Review(record, RECALL_RATINGS.AGAIN, DEFAULT_SETTINGS);
  assert.equal(result.easeFactor, 1.3);
});

test('Leitner: Advances box stages on Good rating', () => {
  const baseDate = new Date('2026-10-11T12:00:00Z');
  const settings = { algorithm: 'leitner', leitnerStages: [1, 3, 7, 14, 30] };

  // First solve
  const r1 = calculateLeitnerReview({}, RECALL_RATINGS.GOOD, settings, baseDate);
  assert.equal(r1.stage, 0);
  assert.equal(r1.interval, 1);

  // Second solve
  const r2 = calculateLeitnerReview(r1, RECALL_RATINGS.GOOD, settings, baseDate);
  assert.equal(r2.stage, 1);
  assert.equal(r2.interval, 3);

  // Third solve
  const r3 = calculateLeitnerReview(r2, RECALL_RATINGS.GOOD, settings, baseDate);
  assert.equal(r3.stage, 2);
  assert.equal(r3.interval, 7);

  // Again resets to stage 0
  const rAgain = calculateLeitnerReview(r3, RECALL_RATINGS.AGAIN, settings, baseDate);
  assert.equal(rAgain.stage, 0);
  assert.equal(rAgain.interval, 1);
});

test('Schedule preview returns all 4 options with days and labels', () => {
  const record = { repetitions: 2, easeFactor: 2.5, interval: 4 };
  const previews = getSchedulePreview(record, DEFAULT_SETTINGS);

  assert(previews[RECALL_RATINGS.AGAIN]);
  assert(previews[RECALL_RATINGS.HARD]);
  assert(previews[RECALL_RATINGS.GOOD]);
  assert(previews[RECALL_RATINGS.EASY]);

  assert.equal(previews[RECALL_RATINGS.AGAIN].days, 1);
  assert(previews[RECALL_RATINGS.GOOD].days > previews[RECALL_RATINGS.HARD].days);
  assert(previews[RECALL_RATINGS.EASY].days > previews[RECALL_RATINGS.GOOD].days);
});

test('reconstructScheduleFromHistory: builds progressive SRS state from historical timestamps', () => {
  const dates = [
    '2026-09-01T10:00:00Z',
    '2026-09-05T10:00:00Z',
    '2026-09-20T10:00:00Z'
  ];

  const state = reconstructScheduleFromHistory(dates, DEFAULT_SETTINGS, RECALL_RATINGS.GOOD);
  assert.equal(state.repetitions, 3);
  assert(state.interval >= 10);
  assert(new Date(state.nextReviewDate).getTime() > new Date('2026-09-20T10:00:00Z').getTime());
});

