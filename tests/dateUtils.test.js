import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isDue,
  isOverdue,
  getDueCategory,
  formatRelative,
  getForecast,
  calculateStreak,
  isSameDay,
  isReviewedToday
} from '../src/core/dateUtils.js';

test('isDue correctly detects today and overdue dates', () => {
  const ref = new Date('2026-10-11T10:00:00Z');
  
  // Past date
  assert.equal(isDue('2026-10-09T00:00:00Z', ref), true);
  // Same day
  assert.equal(isDue('2026-10-11T12:00:00Z', ref), true);
  // Tomorrow (explicitly +1 day)
  assert.equal(isDue('2026-10-12T12:00:00Z', ref), false);
});

test('isOverdue correctly detects yesterday or older', () => {
  const ref = new Date('2026-10-11T10:00:00Z');

  assert.equal(isOverdue('2026-10-10T12:00:00Z', ref), true);
  assert.equal(isOverdue('2026-10-11T00:00:00Z', ref), false);
  assert.equal(isOverdue('2026-10-12T00:00:00Z', ref), false);
});

test('getDueCategory returns correct bucket', () => {
  const ref = new Date('2026-10-11T10:00:00Z');

  assert.equal(getDueCategory('2026-10-08T00:00:00Z', ref), 'overdue');
  assert.equal(getDueCategory('2026-10-11T18:00:00Z', ref), 'today');
  assert.equal(getDueCategory('2026-10-12T05:00:00Z', ref), 'tomorrow');
  assert.equal(getDueCategory('2026-10-15T00:00:00Z', ref), 'upcoming');
});

test('formatRelative returns intuitive labels', () => {
  const ref = new Date('2026-10-11T10:00:00Z');

  assert.equal(formatRelative('2026-10-11T00:00:00Z', ref), 'Due today');
  assert.equal(formatRelative('2026-10-12T00:00:00Z', ref), 'Tomorrow');
  assert.equal(formatRelative('2026-10-10T00:00:00Z', ref), 'Yesterday (Overdue)');
  assert.equal(formatRelative('2026-10-14T00:00:00Z', ref), 'In 3 days');
});

test('getForecast groups problems across days', () => {
  const ref = new Date('2026-10-11T10:00:00Z');
  const problems = [
    { slug: 'two-sum', nextReviewDate: '2026-10-11T05:00:00Z' },
    { slug: '3sum', nextReviewDate: '2026-10-10T00:00:00Z' }, // overdue -> groups in today
    { slug: 'lru-cache', nextReviewDate: '2026-10-12T15:00:00Z' }, // tomorrow
    { slug: 'word-break', nextReviewDate: '2026-10-14T00:00:00Z' } // in 3 days
  ];

  const forecast = getForecast(problems, 5, ref);
  assert.equal(forecast.length, 5);
  assert.equal(forecast[0].count, 2); // two-sum + 3sum
  assert.equal(forecast[1].count, 1); // lru-cache
  assert.equal(forecast[2].count, 0);
  assert.equal(forecast[3].count, 1); // word-break
});

test('calculateStreak counts consecutive active days', () => {
  const ref = new Date('2026-10-11T12:00:00Z');
  const reviews = [
    { date: '2026-10-11T08:00:00Z' },
    { date: '2026-10-10T14:00:00Z' },
    { date: '2026-10-09T18:00:00Z' },
    { date: '2026-10-07T12:00:00Z' } // broke streak on Oct 8
  ];

  const streak = calculateStreak(reviews, ref);
  assert.equal(streak, 3);
});

test('isSameDay correctly identifies same calendar day regardless of time', () => {
  const refDay = new Date(2026, 9, 11, 12, 0, 0); // Oct 11 noon
  const d1 = new Date(2026, 9, 11, 2, 30, 0);   // Oct 11 early morning
  const d2 = new Date(2026, 9, 11, 23, 45, 0);  // Oct 11 late night
  const d3 = new Date(2026, 9, 12, 0, 1, 0);    // Oct 12 tomorrow

  assert.equal(isSameDay(d1, refDay), true);
  assert.equal(isSameDay(d2, refDay), true);
  assert.equal(isSameDay(d3, refDay), false);
  assert.equal(isSameDay(null, refDay), false);
});

test('isReviewedToday returns true if problem was already reviewed today', () => {
  const today = new Date(2026, 9, 11, 12, 0, 0);

  // Case 1: lastReviewedDate is today
  const prob1 = {
    slug: 'two-sum',
    lastReviewedDate: new Date(2026, 9, 11, 9, 30, 0).toISOString()
  };
  assert.equal(isReviewedToday(prob1, today), true);

  // Case 2: lastReviewedDate is yesterday
  const prob2 = {
    slug: 'two-sum',
    lastReviewedDate: new Date(2026, 9, 10, 15, 0, 0).toISOString()
  };
  assert.equal(isReviewedToday(prob2, today), false);

  // Case 3: reviews array has entry from today
  const prob3 = {
    slug: 'two-sum',
    lastReviewedDate: new Date(2026, 9, 9, 0, 0, 0).toISOString(),
    reviews: [{ date: new Date(2026, 9, 11, 8, 0, 0).toISOString() }]
  };
  assert.equal(isReviewedToday(prob3, today), true);

  // Case 4: No reviews
  const prob4 = { slug: 'new-problem' };
  assert.equal(isReviewedToday(prob4, today), false);
  assert.equal(isReviewedToday(null, today), false);
});
