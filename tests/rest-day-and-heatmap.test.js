import test from 'node:test';
import assert from 'node:assert/strict';

import {
  clearAllData,
  saveProblem,
  logReview,
  getDueProblems,
  getDailySession,
  getRestDayStatus,
  unlockRestDay,
  getHeatmapData,
  saveSettings
} from '../src/core/storage.js';

test('Dynamic Rest Day: earns rest day when user solves >= 20 questions in past 3 days', async () => {
  await clearAllData();
  await saveSettings({ dynamicRestDaysEnabled: true, restDayThresholdCount: 20 });

  const day1 = new Date('2026-10-10T10:00:00Z');
  const day2 = new Date('2026-10-11T10:00:00Z');
  const day3 = new Date('2026-10-12T10:00:00Z');
  const day4 = new Date('2026-10-13T10:00:00Z'); // Today

  // Create problems to solve
  for (let i = 1; i <= 25; i++) {
    await saveProblem({
      slug: `momentum-${i}`,
      title: `Momentum ${i}`,
      nextReviewDate: '2026-10-09T00:00:00Z'
    });
  }

  // Day 1: 8 solves
  for (let i = 1; i <= 8; i++) {
    await logReview({ slug: `momentum-${i}`, rating: 3, baseDate: day1 });
  }

  // Day 2: 7 solves
  for (let i = 9; i <= 15; i++) {
    await logReview({ slug: `momentum-${i}`, rating: 3, baseDate: day2 });
  }

  // Day 3: 6 solves (Total in 3 days: 8 + 7 + 6 = 21 >= 20!)
  for (let i = 16; i <= 21; i++) {
    await logReview({ slug: `momentum-${i}`, rating: 3, baseDate: day3 });
  }

  // Day 4 arrives: Evaluate rest day status
  const restStatus = await getRestDayStatus(day4);
  assert.equal(restStatus.solvedInWindow, 21, 'Must count 21 solves in the 3-day window');
  assert.equal(restStatus.earnedRestDay, true, 'User earned a dynamic rest day');
  assert.equal(restStatus.isRestDay, true, 'Rest day is active today');

  // Daily session on a rest day has 0 due quests
  const session = await getDailySession(day4);
  assert.equal(session.isRestDay, true);
  assert.equal(session.activeProblems.length, 0, 'No quests forced on rest day');

  const due = await getDueProblems(day4, true);
  assert.equal(due.length, 0, 'Due list must be empty on rest day');
});

test('Dynamic Rest Day: does NOT earn rest day when solves in past 3 days are below threshold', async () => {
  await clearAllData();
  await saveSettings({ dynamicRestDaysEnabled: true, restDayThresholdCount: 20 });

  const day1 = new Date('2026-10-10T10:00:00Z');
  const day2 = new Date('2026-10-11T10:00:00Z');
  const day3 = new Date('2026-10-12T10:00:00Z');
  const day4 = new Date('2026-10-13T10:00:00Z'); // Today

  for (let i = 1; i <= 20; i++) {
    await saveProblem({
      slug: `lazy-${i}`,
      title: `Lazy ${i}`,
      nextReviewDate: '2026-10-09T00:00:00Z'
    });
  }

  // Day 1: 4 solves
  for (let i = 1; i <= 4; i++) {
    await logReview({ slug: `lazy-${i}`, rating: 3, baseDate: day1 });
  }

  // Day 2: 4 solves
  for (let i = 5; i <= 8; i++) {
    await logReview({ slug: `lazy-${i}`, rating: 3, baseDate: day2 });
  }

  // Day 3: 4 solves (Total in 3 days: 12 < 20)
  for (let i = 9; i <= 12; i++) {
    await logReview({ slug: `lazy-${i}`, rating: 3, baseDate: day3 });
  }

  const restStatus = await getRestDayStatus(day4);
  assert.equal(restStatus.solvedInWindow, 12);
  assert.equal(restStatus.earnedRestDay, false, 'Did not meet 20 solve threshold');
  assert.equal(restStatus.isRestDay, false);

  const session = await getDailySession(day4);
  assert.equal(session.isRestDay, false);
  assert.ok(session.activeProblems.length > 0, 'Workload is generated normally');
});

test('Dynamic Rest Day: unlockRestDay allows voluntary practice on an earned rest day', async () => {
  await clearAllData();
  await saveSettings({ dynamicRestDaysEnabled: true, restDayThresholdCount: 5 });

  const day1 = new Date('2026-10-12T10:00:00Z');
  const day2 = new Date('2026-10-13T10:00:00Z');

  for (let i = 1; i <= 15; i++) {
    await saveProblem({
      slug: `hero-${i}`,
      title: `Hero ${i}`,
      nextReviewDate: '2026-10-10T00:00:00Z'
    });
  }

  // Solved 6 on Day 1 (threshold is 5)
  for (let i = 1; i <= 6; i++) {
    await logReview({ slug: `hero-${i}`, rating: 4, baseDate: day1 });
  }

  // Day 2 is a rest day
  let session = await getDailySession(day2);
  assert.equal(session.isRestDay, true);

  // User decides to practice anyway
  session = await unlockRestDay(day2);
  assert.equal(session.isRestDay, false);
  assert.equal(session.activeProblems.length, 9, 'Remaining problems unlocked for practice');

  const due = await getDueProblems(day2, true);
  assert.equal(due.length, 9);
});

test('Heatmap: intensity level reflects ONLY revision questions and separates new vs revised in day details', async () => {
  await clearAllData();
  const day1 = new Date('2026-10-10T10:00:00Z');
  const day2 = new Date('2026-10-11T10:00:00Z');

  // Day 1: User tracks 5 NEW problems
  for (let i = 1; i <= 5; i++) {
    await logReview({
      slug: `prob-${i}`,
      problemDetails: { frontendId: String(i), title: `Problem ${i}`, difficulty: 'Easy' },
      baseDate: day1
    });
  }

  // Day 2: User revises 3 of those problems (REVISIONS) + adds 2 brand NEW problems
  // 3 Revisions:
  await logReview({ slug: 'prob-1', baseDate: day2 });
  await logReview({ slug: 'prob-2', baseDate: day2 });
  await logReview({ slug: 'prob-3', baseDate: day2 });

  // 2 Brand new:
  await logReview({
    slug: 'prob-brand-new-1',
    problemDetails: { frontendId: '101', title: 'Brand New 1', difficulty: 'Medium' },
    baseDate: day2
  });
  await logReview({
    slug: 'prob-brand-new-2',
    problemDetails: { frontendId: '102', title: 'Brand New 2', difficulty: 'Hard' },
    baseDate: day2
  });

  const heatmap = await getHeatmapData(4, day2);
  assert.ok(heatmap.weeks.length >= 4);

  // Flatten all days in heatmap
  const allDays = heatmap.weeks.flat();

  const day1Str = '2026-10-10';
  const day2Str = '2026-10-11';

  const day1Data = allDays.find(d => d.date === day1Str);
  const day2Data = allDays.find(d => d.date === day2Str);

  assert.ok(day1Data, 'Day 1 must exist in heatmap');
  assert.ok(day2Data, 'Day 2 must exist in heatmap');

  // Day 1: 5 new problems, 0 revisions -> level must be 0 (since level reflects ONLY revisions!)
  assert.equal(day1Data.revisionCount, 0, 'Day 1 has 0 revisions');
  assert.equal(day1Data.newCount, 5, 'Day 1 has 5 new solves');
  assert.equal(day1Data.totalCount, 5);
  assert.equal(day1Data.level, 0, 'Heatmap level must be 0 because 0 revisions were done');

  // Day 2: 3 revisions, 2 new -> level must be 2 (reflects 3 revisions)
  assert.equal(day2Data.revisionCount, 3, 'Day 2 has exactly 3 revisions');
  assert.equal(day2Data.newCount, 2, 'Day 2 has exactly 2 new solves');
  assert.equal(day2Data.totalCount, 5);
  assert.equal(day2Data.level, 2, 'Heatmap level must be 2 for 3 revisions');

  // Check problem items on Day 2
  const revItems = day2Data.problems.filter(p => p.isRevision);
  const newItems = day2Data.problems.filter(p => !p.isRevision);
  assert.equal(revItems.length, 3, 'Day 2 problems array must label exactly 3 as revisions');
  assert.equal(newItems.length, 2, 'Day 2 problems array must label exactly 2 as new');
});
