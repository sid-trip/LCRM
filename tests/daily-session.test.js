import test from 'node:test';
import assert from 'node:assert/strict';

import {
  clearAllData,
  saveProblem,
  getDueProblems,
  getDailySession,
  getStats,
  logReview,
  addExtraQuestsToDailySession
} from '../src/core/storage.js';

test('Daily session: locks exactly maxDailyReviews quests even when many more are due', async () => {
  await clearAllData();
  const day1 = new Date('2026-10-13T10:00:00Z');

  // Create 25 overdue problems
  for (let i = 1; i <= 25; i++) {
    await saveProblem({
      slug: `problem-${i}`,
      title: `Problem ${i}`,
      nextReviewDate: '2026-10-10T09:00:00Z'
    });
  }

  const dueProblems = await getDueProblems(day1, true);
  assert.equal(dueProblems.length, 10, 'Due list for today must strictly cap at 10');

  const stats = await getStats(day1);
  assert.equal(stats.dueTodayCount, 10, 'Active due count must be exactly 10');
  assert.equal(stats.sessionTotal, 10, 'Session total must be 10');
  assert.equal(stats.sessionCompleted, 0, 'No quests completed yet');
});

test('Daily session: solving a problem decreases due count without pulling new problems into same-day session', async () => {
  await clearAllData();
  const day1 = new Date('2026-10-13T10:00:00Z');

  // Create 20 overdue problems
  for (let i = 1; i <= 20; i++) {
    await saveProblem({
      slug: `task-${i}`,
      title: `Task ${i}`,
      nextReviewDate: '2026-10-10T09:00:00Z'
    });
  }

  let due = await getDueProblems(day1, true);
  assert.equal(due.length, 10);
  const firstSlug = due[0].slug;

  // Solve the first problem today
  await logReview({ slug: firstSlug, rating: 3, baseDate: day1 });

  // Check due problems again on same day
  due = await getDueProblems(day1, true);
  assert.equal(due.length, 9, 'Solving 1 problem must reduce active due count to 9');
  assert.ok(!due.some(p => p.slug === firstSlug), 'Solved problem must no longer be in due list');
  assert.ok(!due.some(p => p.slug === 'task-11'), 'Problem #11 must NOT sneak into today\'s session');

  const stats = await getStats(day1);
  assert.equal(stats.dueTodayCount, 9);
  assert.equal(stats.sessionTotal, 10);
  assert.equal(stats.sessionCompleted, 1);
});

test('Daily session: completing all session quests leaves 0 due and marks raid complete', async () => {
  await clearAllData();
  const day1 = new Date('2026-10-13T10:00:00Z');

  for (let i = 1; i <= 15; i++) {
    await saveProblem({
      slug: `raid-${i}`,
      title: `Raid ${i}`,
      nextReviewDate: '2026-10-10T09:00:00Z'
    });
  }

  let due = await getDueProblems(day1, true);
  assert.equal(due.length, 10);

  // Solve all 10 problems in today's session
  for (const prob of due) {
    await logReview({ slug: prob.slug, rating: 3, baseDate: day1 });
  }

  const remainingDue = await getDueProblems(day1, true);
  assert.equal(remainingDue.length, 0, 'All quests completed: active due count must be 0');

  const stats = await getStats(day1);
  assert.equal(stats.dueTodayCount, 0);
  assert.equal(stats.sessionTotal, 10);
  assert.equal(stats.sessionCompleted, 10);
});

test('Rollover: unsolved problems from yesterday roll over and remaining space is filled with newer problems (total strictly 10)', async () => {
  await clearAllData();
  const day1 = new Date('2026-10-13T10:00:00Z');
  const day2 = new Date('2026-10-14T10:00:00Z');

  // Create 25 problems
  for (let i = 1; i <= 25; i++) {
    await saveProblem({
      slug: `item-${String(i).padStart(2, '0')}`,
      title: `Item ${i}`,
      nextReviewDate: '2026-10-12T09:00:00Z'
    });
  }

  // Day 1: User gets 10 problems
  const day1Due = await getDueProblems(day1, true);
  assert.equal(day1Due.length, 10);

  // User solves ONLY 3 of them on Day 1
  await logReview({ slug: day1Due[0].slug, rating: 3, baseDate: day1 });
  await logReview({ slug: day1Due[1].slug, rating: 3, baseDate: day1 });
  await logReview({ slug: day1Due[2].slug, rating: 3, baseDate: day1 });

  // 7 problems (day1Due[3..9]) were NOT solved on Day 1
  const expectedRollovers = day1Due.slice(3).map(p => p.slug);
  assert.equal(expectedRollovers.length, 7);

  // DAY 2 ARRIVES!
  const day2Due = await getDueProblems(day2, true);

  // Total for Day 2 must be EXACTLY 10 (not 17, not 20!)
  assert.equal(day2Due.length, 10, 'Day 2 total must be STRICTLY 10');

  // The first 7 problems MUST be the uncompleted rollover problems from Day 1
  for (let i = 0; i < 7; i++) {
    assert.equal(day2Due[i].slug, expectedRollovers[i], `Slot ${i} must be rollover problem ${expectedRollovers[i]}`);
  }

  // The remaining 3 slots must be newer problems
  const remaining3 = day2Due.slice(7);
  assert.equal(remaining3.length, 3);
  for (const p of remaining3) {
    assert.ok(!expectedRollovers.includes(p.slug), 'Remaining slots must be filled with newer questions');
  }

  const day2Stats = await getStats(day2);
  assert.equal(day2Stats.dueTodayCount, 10);
  assert.equal(day2Stats.sessionTotal, 10);
  assert.equal(day2Stats.sessionCompleted, 0);
});

test('Rollover: if 0 problems were solved yesterday, all 10 rollover and 0 newer problems are added', async () => {
  await clearAllData();
  const day1 = new Date('2026-10-13T10:00:00Z');
  const day2 = new Date('2026-10-14T10:00:00Z');

  for (let i = 1; i <= 20; i++) {
    await saveProblem({
      slug: `zero-${i}`,
      title: `Zero Problem ${i}`,
      nextReviewDate: '2026-10-12T09:00:00Z'
    });
  }

  const day1Due = await getDueProblems(day1, true);
  assert.equal(day1Due.length, 10);
  const day1Slugs = day1Due.map(p => p.slug);

  // User solves ZERO problems on Day 1!
  // Day 2 arrives:
  const day2Due = await getDueProblems(day2, true);

  assert.equal(day2Due.length, 10, 'Day 2 must still have strictly 10 problems');
  const day2Slugs = day2Due.map(p => p.slug);

  // All 10 must be the exact same rollover problems from Day 1
  assert.deepEqual(day2Slugs, day1Slugs, 'All 10 problems on Day 2 must be the uncompleted rollover problems');
});

test('Rollover: if all 10 were solved yesterday, 0 rollover and 10 newer problems are scheduled', async () => {
  await clearAllData();
  const day1 = new Date('2026-10-13T10:00:00Z');
  const day2 = new Date('2026-10-14T10:00:00Z');

  for (let i = 1; i <= 25; i++) {
    await saveProblem({
      slug: `all-${String(i).padStart(2, '0')}`,
      title: `All Problem ${i}`,
      nextReviewDate: '2026-10-12T09:00:00Z'
    });
  }

  const day1Due = await getDueProblems(day1, true);
  assert.equal(day1Due.length, 10);

  // User solves ALL 10 problems on Day 1
  for (const prob of day1Due) {
    await logReview({ slug: prob.slug, rating: 3, baseDate: day1 });
  }

  // Day 2 arrives:
  const day2Due = await getDueProblems(day2, true);
  assert.equal(day2Due.length, 10, 'Day 2 must have 10 problems');

  // None of the Day 1 solved problems should be in Day 2
  const day1Slugs = day1Due.map(p => p.slug);
  for (const p of day2Due) {
    assert.ok(!day1Slugs.includes(p.slug), 'Day 2 should have completely new problems');
  }
});

test('Extra quests: addExtraQuestsToDailySession voluntarily adds quests when user desires', async () => {
  await clearAllData();
  const day1 = new Date('2026-10-13T10:00:00Z');

  for (let i = 1; i <= 15; i++) {
    await saveProblem({
      slug: `extra-${i}`,
      title: `Extra ${i}`,
      nextReviewDate: '2026-10-10T09:00:00Z'
    });
  }

  // Day 1 has 10
  let due = await getDueProblems(day1, true);
  assert.equal(due.length, 10);

  // Solve all 10
  for (const prob of due) {
    await logReview({ slug: prob.slug, rating: 3, baseDate: day1 });
  }

  due = await getDueProblems(day1, true);
  assert.equal(due.length, 0);

  // User pulls 3 extra quests voluntarily
  await addExtraQuestsToDailySession(3, day1);

  due = await getDueProblems(day1, true);
  assert.equal(due.length, 3, 'Voluntarily pulled extra quests must appear');
});
