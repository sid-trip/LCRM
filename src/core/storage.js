/**
 * Local Database / Storage Layer for LeetRecall
 * Backed by chrome.storage.local with automatic fallback for tests and development.
 */

import { calculateNextReview, reconstructScheduleFromHistory, disperseBacklog, DEFAULT_SETTINGS, RECALL_RATINGS } from './srs.js';
import { isDue, calculateStreak, isReviewedToday, isSameDay } from './dateUtils.js';
import {
  fetchAllSolvedProblemsFromSession,
  fetchUserSubmissionHistory,
  fetchUserRecentSubmissions,
  fetchProblemDetails
} from './leetcode.js';

const STORAGE_KEYS = {
  PROBLEMS: 'leetrepeat_problems',
  SETTINGS: 'leetrepeat_settings',
  REVIEWS: 'leetrepeat_reviews_history'
};

// In-memory fallback storage for unit tests or environments without chrome.storage
const memoryStore = {
  [STORAGE_KEYS.PROBLEMS]: {},
  [STORAGE_KEYS.SETTINGS]: { ...DEFAULT_SETTINGS },
  [STORAGE_KEYS.REVIEWS]: []
};

/**
 * Checks if chrome.storage.local is available
 */
function isChromeStorageAvailable() {
  return typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;
}

/**
 * Low-level getter
 */
export async function getFromStorage(key) {
  if (isChromeStorageAvailable()) {
    return new Promise((resolve) => {
      chrome.storage.local.get([key], (result) => {
        resolve(result[key]);
      });
    });
  }
  return memoryStore[key];
}

/**
 * Low-level setter
 */
export async function setToStorage(key, value) {
  if (isChromeStorageAvailable()) {
    return new Promise((resolve) => {
      chrome.storage.local.set({ [key]: value }, () => {
        resolve();
      });
    });
  }
  memoryStore[key] = value;
}

/**
 * Get all tracked problems map: { [slug]: ProblemRecord }
 */
export async function getProblems() {
  const data = await getFromStorage(STORAGE_KEYS.PROBLEMS);
  return data || {};
}

/**
 * Get all tracked problems as a flat array
 */
export async function getAllProblemsList() {
  const problemsMap = await getProblems();
  return Object.values(problemsMap);
}

/**
 * Get a single problem by slug
 */
export async function getProblem(slug) {
  if (!slug) return null;
  const problems = await getProblems();
  return problems[slug.toLowerCase()] || null;
}

/**
 * Save or update a problem
 */
export async function saveProblem(problem) {
  if (!problem || !problem.slug) {
    throw new Error('Problem must have a valid slug');
  }
  const slug = problem.slug.toLowerCase();
  const problems = await getProblems();

  const existing = problems[slug] || {};
  const updated = {
    ...existing,
    ...problem,
    slug,
    updatedAt: new Date().toISOString()
  };

  problems[slug] = updated;
  await setToStorage(STORAGE_KEYS.PROBLEMS, problems);

  // Notify background script to update badge
  notifyBackgroundUpdate();

  return updated;
}

/**
 * Delete a problem from the database
 */
export async function deleteProblem(slug) {
  if (!slug) return false;
  const cleanSlug = slug.toLowerCase();
  const problems = await getProblems();
  if (problems[cleanSlug]) {
    delete problems[cleanSlug];
    await setToStorage(STORAGE_KEYS.PROBLEMS, problems);
    notifyBackgroundUpdate();
    return true;
  }
  return false;
}

/**
 * Get problems currently due for review today (capped at maxDailyReviews to avoid backlog overwhelm)
 */
export async function getDueProblems(referenceDate = new Date(), applyLimit = true) {
  const problemsList = await getAllProblemsList();
  const settings = await getSettings();
  const maxDaily = settings?.maxDailyReviews !== undefined ? settings.maxDailyReviews : 10;

  const dueList = problemsList
    .filter(p => isDue(p.nextReviewDate, referenceDate))
    .sort((a, b) => new Date(a.nextReviewDate).getTime() - new Date(b.nextReviewDate).getTime());

  if (applyLimit && maxDaily > 0 && dueList.length > maxDaily) {
    return dueList.slice(0, maxDaily);
  }

  return dueList;
}

/**
 * Returns total count of all problems currently due/overdue (unfiltered by daily quota)
 */
export async function getTotalDueCount(referenceDate = new Date()) {
  const problemsList = await getAllProblemsList();
  return problemsList.filter(p => isDue(p.nextReviewDate, referenceDate)).length;
}

/**
 * Get user settings
 */
export async function getSettings() {
  const settings = await getFromStorage(STORAGE_KEYS.SETTINGS);
  return { ...DEFAULT_SETTINGS, ...(settings || {}) };
}

/**
 * Update user settings
 */
export async function saveSettings(newSettings) {
  const current = await getSettings();
  const updated = { ...current, ...newSettings };
  await setToStorage(STORAGE_KEYS.SETTINGS, updated);
  return updated;
}

/**
 * Get review log history
 */
export async function getReviewHistory() {
  const history = await getFromStorage(STORAGE_KEYS.REVIEWS);
  return Array.isArray(history) ? history : [];
}

/**
 * Records submission metadata for a problem without advancing or altering its SRS schedule.
 * Used when resubmitting a problem already recorded on the same day.
 */
export async function recordSubmissionOnly(slug, submissionMeta, baseDate = new Date()) {
  if (!slug) return null;
  const cleanSlug = slug.toLowerCase();
  const problem = await getProblem(cleanSlug);
  if (!problem) return null;

  if (submissionMeta) {
    if (!Array.isArray(problem.submissions)) problem.submissions = [];
    problem.submissions.push({
      date: baseDate.toISOString(),
      ...submissionMeta
    });
    await saveProblem(problem);
  }
  return problem;
}

/**
 * Records a review / solve event and updates the SRS schedule
 */
export async function logReview({
  slug,
  rating = RECALL_RATINGS.GOOD,
  notes = '',
  submissionMeta = null,
  problemDetails = null,
  pastSolveDates = null,
  baseDate = new Date(),
  preventDuplicateDailyReview = false
}) {
  if (!slug) throw new Error('Cannot log review without problem slug');
  const cleanSlug = slug.toLowerCase();

  const settings = await getSettings();
  let problem = await getProblem(cleanSlug);

  // If problem was already reviewed today and deduplication is requested, do not advance schedule
  if (preventDuplicateDailyReview && isReviewedToday(problem, baseDate)) {
    if (submissionMeta) {
      await recordSubmissionOnly(cleanSlug, submissionMeta, baseDate);
    }
    return {
      problem,
      alreadyReviewedToday: true,
      srsUpdate: {
        interval: problem.interval,
        nextReviewDate: problem.nextReviewDate,
        repetitions: problem.repetitions,
        easeFactor: problem.easeFactor
      }
    };
  }

  // If problem is not tracked yet, initialize it
  if (!problem) {
    problem = {
      slug: cleanSlug,
      frontendId: problemDetails?.frontendId || '?',
      title: problemDetails?.title || cleanSlug.replace(/-/g, ' '),
      difficulty: problemDetails?.difficulty || 'Medium',
      topicTags: problemDetails?.topicTags || [],
      url: problemDetails?.url || `https://leetcode.com/problems/${cleanSlug}/`,
      notes: '',
      patterns: [],
      submissions: [],
      reviews: [],
      createdAt: baseDate.toISOString()
    };
  } else if (problemDetails) {
    // Refresh any missing metadata
    if (problemDetails.title) problem.title = problemDetails.title;
    if (problemDetails.difficulty) problem.difficulty = problemDetails.difficulty;
    if (problemDetails.frontendId) problem.frontendId = problemDetails.frontendId;
    if (problemDetails.topicTags && problemDetails.topicTags.length) problem.topicTags = problemDetails.topicTags;
  }

  // Calculate new spaced repetition state
  const srsUpdate = calculateNextReview(problem, rating, settings, baseDate);

  // Create review history entry
  const ratingLabels = { 1: 'Again', 2: 'Hard', 3: 'Good', 4: 'Easy' };
  const reviewEntry = {
    id: `rev_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
    date: baseDate.toISOString(),
    rating,
    ratingLabel: ratingLabels[rating] || 'Good',
    interval: srsUpdate.interval,
    easeFactor: srsUpdate.easeFactor,
    notes: notes || ''
  };

  if (!Array.isArray(problem.reviews)) problem.reviews = [];
  problem.reviews.push(reviewEntry);

  if (notes) {
    problem.notes = notes;
  }

  if (pastSolveDates && Array.isArray(pastSolveDates)) {
    const combined = Array.from(new Set([...(problem.pastSolveDates || []), ...pastSolveDates, baseDate.toISOString()]));
    problem.pastSolveDates = combined;
  } else {
    const combined = Array.from(new Set([...(problem.pastSolveDates || []), baseDate.toISOString()]));
    problem.pastSolveDates = combined;
  }

  if (submissionMeta) {
    if (!Array.isArray(problem.submissions)) problem.submissions = [];
    problem.submissions.push({
      date: baseDate.toISOString(),
      ...submissionMeta
    });
  }

  // Apply updated SRS fields to problem
  Object.assign(problem, srsUpdate);

  // Save updated problem
  await saveProblem(problem);

  // Record into global review history for streak computation
  const history = await getReviewHistory();
  history.push({
    slug: cleanSlug,
    date: baseDate.toISOString(),
    rating
  });
  await setToStorage(STORAGE_KEYS.REVIEWS, history);

  return { problem, reviewEntry, srsUpdate };
}

/**
 * Bulk syncs user's recent accepted LeetCode submissions and reconstructs SRS schedules
 */
/**
 * Fully syncs ALL solved problems directly from the active logged-in LeetCode session in the browser.
 * Extracts every problem with status === 'ac' (e.g. 309+ problems), fetches submission timestamps,
 * and sets up progressive spaced repetition schedules.
 */
export async function syncAuthenticatedAccount(onProgress = null) {
  if (onProgress) {
    onProgress({ stage: 'CONNECTING', message: 'Detecting logged-in LeetCode session...' });
  }

  // 1. Fetch all solved problems from active session
  const { username, numSolved, solvedProblems } = await fetchAllSolvedProblemsFromSession();

  if (!solvedProblems || solvedProblems.length === 0) {
    return {
      username,
      totalSolved: numSolved || 0,
      syncedCount: 0,
      problems: []
    };
  }

  if (onProgress) {
    onProgress({
      stage: 'FETCHING_DATES',
      total: solvedProblems.length,
      username,
      message: `Found ${solvedProblems.length} solved problems for [${username}]. Syncing timestamps...`
    });
  }

  // 2. Fetch authenticated user's submission timestamps across pages
  let submissionsBySlug = new Map();
  try {
    submissionsBySlug = await fetchUserSubmissionHistory(15, 50);
  } catch (err) {
    console.warn('[LeetRecall] Could not fetch detailed submission timestamps:', err);
  }

  const settings = await getSettings();
  const defaultRating = settings.defaultRecallRating || RECALL_RATINGS.GOOD;

  // 3. Batch save all solved problems with SRS schedule
  const updatedList = [];
  const existingMap = await getProblems();
  let count = 0;

  for (const prob of solvedProblems) {
    count++;
    const slug = prob.slug.toLowerCase();
    const existing = existingMap[slug];

    const fetchedDates = submissionsBySlug.get(slug) || [];
    const allDates = Array.from(new Set([
      ...(existing?.pastSolveDates || []),
      ...fetchedDates
    ]));

    const srsState = reconstructScheduleFromHistory(allDates, settings, defaultRating);

    const problemToSave = {
      ...(existing || {}),
      slug,
      title: prob.title,
      frontendId: prob.frontendId,
      difficulty: prob.difficulty,
      topicTags: existing?.topicTags || [],
      url: prob.url,
      pastSolveDates: allDates.length > 0 ? allDates : [new Date().toISOString()],
      ...srsState
    };

    existingMap[slug] = problemToSave;
    updatedList.push(problemToSave);

    if (onProgress && (count % 25 === 0 || count === solvedProblems.length)) {
      onProgress({
        stage: 'SAVING',
        current: count,
        total: solvedProblems.length,
        username,
        message: `Importing ${count} / ${solvedProblems.length} quests...`
      });
    }
  }

  // Smoothly stagger the imported backlog across upcoming days so the user is never flooded with 100+ items on day 1
  const maxDaily = settings.maxDailyReviews || 10;
  disperseBacklog(updatedList, maxDaily);
  for (const p of updatedList) {
    existingMap[p.slug] = p;
  }

  // Batch persist all problems in one operation for performance
  await setToStorage(STORAGE_KEYS.PROBLEMS, existingMap);
  await saveSettings({ leetcodeUsername: username });

  return {
    username,
    totalSolved: solvedProblems.length,
    syncedCount: updatedList.length,
    problems: updatedList
  };
}

/**
 * Syncs user history - prefers authenticated session sync, with optional username fallback.
 */
export async function syncUserHistory(username = null, onProgress = null) {
  try {
    return await syncAuthenticatedAccount(onProgress);
  } catch (err) {
    if (!username) throw err;
    const cleanUsername = username.trim();
    const recent = await fetchUserRecentSubmissions(cleanUsername, 50);
    if (!recent || recent.length === 0) {
      return { syncedCount: 0, problems: [] };
    }

    const settings = await getSettings();
    const defaultRating = settings.defaultRecallRating || RECALL_RATINGS.GOOD;

    const grouped = new Map();
    for (const item of recent) {
      if (!item.slug) continue;
      const slug = item.slug.toLowerCase();
      if (!grouped.has(slug)) {
        grouped.set(slug, {
          title: item.title,
          dates: []
        });
      }
      grouped.get(slug).dates.push(item.date);
    }

    const updatedList = [];
    const existingMap = await getProblems();

    for (const [slug, { title, dates }] of grouped.entries()) {
      let existing = existingMap[slug];
      let problemMeta = null;

      if (!existing) {
        try {
          problemMeta = await fetchProblemDetails(slug);
        } catch {
          problemMeta = { slug, title: title || slug, difficulty: 'Medium' };
        }
      }

      const allDates = Array.from(new Set([...(existing?.pastSolveDates || []), ...dates]));
      const srsState = reconstructScheduleFromHistory(allDates, settings, defaultRating);

      const problemToSave = {
        ...(existing || {}),
        slug,
        title: existing?.title || problemMeta?.title || title || slug,
        frontendId: existing?.frontendId || problemMeta?.frontendId || '?',
        difficulty: existing?.difficulty || problemMeta?.difficulty || 'Medium',
        topicTags: existing?.topicTags || problemMeta?.topicTags || [],
        url: existing?.url || problemMeta?.url || `https://leetcode.com/problems/${slug}/`,
        pastSolveDates: allDates,
        ...srsState
      };

      existingMap[slug] = problemToSave;
      updatedList.push(problemToSave);
    }

    const maxDaily = settings.maxDailyReviews || 10;
    disperseBacklog(updatedList, maxDaily);
    for (const p of updatedList) {
      existingMap[p.slug] = p;
    }

    await setToStorage(STORAGE_KEYS.PROBLEMS, existingMap);
    await saveSettings({ leetcodeUsername: cleanUsername });

    return { syncedCount: updatedList.length, problems: updatedList };
  }
}

/**
 * Get aggregated dashboard statistics
 */
export async function getStats(referenceDate = new Date()) {
  const problems = await getAllProblemsList();
  const reviews = await getReviewHistory();
  const dueProblems = await getDueProblems(referenceDate);
  const totalDueCount = await getTotalDueCount(referenceDate);

  const difficultyCounts = {
    Easy: 0,
    Medium: 0,
    Hard: 0
  };

  const statusCounts = {
    learning: 0,
    review: 0,
    mastered: 0
  };

  for (const p of problems) {
    if (p.difficulty && difficultyCounts[p.difficulty] !== undefined) {
      difficultyCounts[p.difficulty]++;
    }
    const status = p.status || 'learning';
    if (statusCounts[status] !== undefined) {
      statusCounts[status]++;
    }
  }

  const streak = calculateStreak(reviews, referenceDate);

  return {
    totalProblems: problems.length,
    dueTodayCount: dueProblems.length,
    totalDueCount,
    streak,
    totalReviews: reviews.length,
    difficultyCounts,
    statusCounts
  };
}

/**
 * Full database JSON export
 */
export async function exportData() {
  const problems = await getProblems();
  const settings = await getSettings();
  const reviews = await getReviewHistory();

  return JSON.stringify({
    version: '1.0.0',
    exportedAt: new Date().toISOString(),
    problems,
    settings,
    reviews
  }, null, 2);
}

/**
 * Full database JSON import
 */
export async function importData(jsonString) {
  try {
    const data = typeof jsonString === 'string' ? JSON.parse(jsonString) : jsonString;
    if (!data || typeof data !== 'object') {
      throw new Error('Invalid JSON format');
    }

    if (data.problems && typeof data.problems === 'object') {
      await setToStorage(STORAGE_KEYS.PROBLEMS, data.problems);
    }
    if (data.settings && typeof data.settings === 'object') {
      await setToStorage(STORAGE_KEYS.SETTINGS, { ...DEFAULT_SETTINGS, ...data.settings });
    }
    if (data.reviews && Array.isArray(data.reviews)) {
      await setToStorage(STORAGE_KEYS.REVIEWS, data.reviews);
    }

    notifyBackgroundUpdate();
    return true;
  } catch (error) {
    console.error('[LeetRecall] Failed to import data:', error);
    throw error;
  }
}

/**
 * Clear all data (reset DB)
 */
export async function clearAllData() {
  await setToStorage(STORAGE_KEYS.PROBLEMS, {});
  await setToStorage(STORAGE_KEYS.REVIEWS, []);
  await setToStorage(STORAGE_KEYS.SETTINGS, { ...DEFAULT_SETTINGS });
  notifyBackgroundUpdate();
}

/**
 * Smoothly re-distributes any currently overdue backlog across upcoming days
 * to eliminate "100+ questions due today" floods.
 */
export async function redisperseExistingBacklog(maxDaily = 10) {
  const problems = await getAllProblemsList();
  const settings = await getSettings();
  const limit = maxDaily || settings.maxDailyReviews || 10;

  const dispersed = disperseBacklog(problems, limit);
  const existingMap = {};
  for (const p of dispersed) {
    existingMap[p.slug] = p;
  }

  await setToStorage(STORAGE_KEYS.PROBLEMS, existingMap);
  notifyBackgroundUpdate();
  return dispersed;
}

/**
 * Notifies the background service worker to recalculate badge count
 */
function notifyBackgroundUpdate() {
  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
    try {
      chrome.runtime.sendMessage({ action: 'UPDATE_BADGE' }, () => {
        if (chrome.runtime.lastError) { /* ignore */ }
      });
    } catch {
      // Ignore in non-extension context
    }
  }
}

