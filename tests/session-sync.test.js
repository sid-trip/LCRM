import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fetchAllSolvedProblemsFromSession,
  fetchUserSubmissionHistory
} from '../src/core/leetcode.js';
import {
  syncAuthenticatedAccount,
  clearAllData,
  getAllProblemsList,
  getSettings,
  getDueProblems,
  saveProblem,
  redisperseExistingBacklog
} from '../src/core/storage.js';

test('fetchAllSolvedProblemsFromSession: parses all 309+ AC problems from authenticated session', async () => {
  // Generate 309 mock problems
  const mockStatPairs = [];
  for (let i = 1; i <= 309; i++) {
    mockStatPairs.push({
      status: 'ac',
      stat: {
        question_id: i,
        frontend_question_id: i,
        question__title: `Problem ${i}`,
        question__title_slug: `problem-${i}`,
        total_acs: 1000 + i
      },
      difficulty: {
        level: i % 3 === 1 ? 1 : i % 3 === 2 ? 2 : 3
      }
    });
  }
  // Add some unsolved problems
  for (let i = 310; i <= 350; i++) {
    mockStatPairs.push({
      status: null,
      stat: {
        question_id: i,
        frontend_question_id: i,
        question__title: `Unsolved ${i}`,
        question__title_slug: `unsolved-${i}`,
        total_acs: 50
      },
      difficulty: { level: 2 }
    });
  }

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes('api/problems/all')) {
      return {
        ok: true,
        json: async () => ({
          user_name: 'leetcode_master',
          num_solved: 309,
          num_total: 3500,
          stat_status_pairs: mockStatPairs
        })
      };
    }
    return { ok: false, status: 404 };
  };

  try {
    const result = await fetchAllSolvedProblemsFromSession();
    assert.equal(result.username, 'leetcode_master');
    assert.equal(result.numSolved, 309);
    assert.equal(result.solvedProblems.length, 309);

    // Verify first problem
    const first = result.solvedProblems[0];
    assert.equal(first.slug, 'problem-1');
    assert.equal(first.difficulty, 'Easy');
    assert.equal(first.frontendId, '1');

    // Verify hard problem
    const third = result.solvedProblems[2];
    assert.equal(third.slug, 'problem-3');
    assert.equal(third.difficulty, 'Hard');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('fetchAllSolvedProblemsFromSession: throws descriptive error if not logged in', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes('api/problems/all')) {
      return {
        ok: true,
        json: async () => ({
          user_name: '',
          num_solved: 0,
          stat_status_pairs: []
        })
      };
    }
    // GraphQL fallback userStatus check
    return {
      ok: true,
      json: async () => ({
        data: {
          userStatus: {
            isSignedIn: false,
            username: ''
          }
        }
      })
    };
  };

  try {
    await assert.rejects(
      async () => {
        await fetchAllSolvedProblemsFromSession();
      },
      /Not logged into LeetCode/
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('syncAuthenticatedAccount: syncs all 309 problems into storage with SRS dates', async () => {
  await clearAllData();

  const mockStatPairs = [];
  for (let i = 1; i <= 309; i++) {
    mockStatPairs.push({
      status: 'ac',
      stat: {
        question_id: i,
        frontend_question_id: i,
        question__title: `Problem ${i}`,
        question__title_slug: `problem-${i}`
      },
      difficulty: { level: 2 }
    });
  }

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    const urlStr = String(url);
    if (urlStr.includes('api/problems/all')) {
      return {
        ok: true,
        json: async () => ({
          user_name: 'sky_coder',
          num_solved: 309,
          stat_status_pairs: mockStatPairs
        })
      };
    }
    // GraphQL submissionList or userStatus
    if (urlStr.includes('graphql')) {
      return {
        ok: true,
        json: async () => ({
          data: {
            userStatus: { isSignedIn: true, username: 'sky_coder' },
            submissionList: {
              hasNext: false,
              submissions: [
                {
                  id: '12345',
                  statusDisplay: 'Accepted',
                  titleSlug: 'problem-1',
                  timestamp: '1700000000'
                }
              ]
            }
          }
        })
      };
    }
    return { ok: false };
  };

  try {
    const result = await syncAuthenticatedAccount();
    assert.equal(result.username, 'sky_coder');
    assert.equal(result.totalSolved, 309);
    assert.equal(result.syncedCount, 309);

    const allProblems = await getAllProblemsList();
    assert.equal(allProblems.length, 309);

    // Problem 1 should have timestamp from submissionList
    const p1 = allProblems.find(p => p.slug === 'problem-1');
    assert(p1);
    assert(p1.pastSolveDates.length > 0);
    assert.equal(p1.pastSolveDates[0], new Date(1700000000 * 1000).toISOString());

    // Settings should have username saved
    const settings = await getSettings();
    assert.equal(settings.leetcodeUsername, 'sky_coder');

    // Due problems should be capped at daily quota (10) instead of all 309 being due today!
    const dueToday = await getDueProblems(new Date(), true);
    assert(dueToday.length <= 10, 'Daily quota must cap due problems at 10 to prevent flood');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('redisperseExistingBacklog: spreads 50 flooded overdue problems evenly into 10 per day', async () => {
  await clearAllData();
  const pastDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  // Create 50 overdue problems
  for (let i = 1; i <= 50; i++) {
    await saveProblem({
      slug: `flood-${i}`,
      title: `Flood Problem ${i}`,
      nextReviewDate: pastDate
    });
  }

  // Before dispersion: all 50 are overdue!
  const allProblemsBefore = await getAllProblemsList();
  assert.equal(allProblemsBefore.length, 50);

  // Re-disperse into 10 per day
  await redisperseExistingBacklog(10);

  // Now, only 10 problems should be due today!
  const dueToday = await getDueProblems(new Date(), false);
  const dueTodayOnly = dueToday.filter(p => {
    const d = new Date(p.nextReviewDate);
    const now = new Date();
    return d.toDateString() === now.toDateString();
  });
  assert.equal(dueTodayOnly.length, 10, 'Exactly 10 problems should be scheduled for today');
});

