/**
 * Local Database / Storage Layer for LeetRecall
 * Backed by chrome.storage.local with automatic fallback for tests and development.
 */

import { calculateNextReview, reconstructScheduleFromHistory, disperseBacklog, DEFAULT_SETTINGS, RECALL_RATINGS } from './srs.js';
import { isDue, isOverdue, startOfDay, calculateStreak, isReviewedToday, isSameDay } from './dateUtils.js';
import {
  fetchAllSolvedProblemsFromSession,
  fetchUserSubmissionHistory,
  fetchUserRecentSubmissions,
  fetchProblemDetails
} from './leetcode.js';

const STORAGE_KEYS = {
  PROBLEMS: 'leetrepeat_problems',
  SETTINGS: 'leetrepeat_settings',
  REVIEWS: 'leetrepeat_reviews_history',
  DAILY_SESSION: 'leetrepeat_daily_session',
  NOTEPAD: 'leetrepeat_notepad'
};

// In-memory fallback storage for unit tests or environments without chrome.storage
const memoryStore = {
  [STORAGE_KEYS.PROBLEMS]: {},
  [STORAGE_KEYS.SETTINGS]: { ...DEFAULT_SETTINGS },
  [STORAGE_KEYS.REVIEWS]: [],
  [STORAGE_KEYS.DAILY_SESSION]: null,
  [STORAGE_KEYS.NOTEPAD]: { content: '', updatedAt: null }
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

    // Clean up daily session if it contained this problem
    const session = await getFromStorage(STORAGE_KEYS.DAILY_SESSION);
    if (session && Array.isArray(session.slugs) && session.slugs.includes(cleanSlug)) {
      session.slugs = session.slugs.filter(s => s !== cleanSlug);
      await setToStorage(STORAGE_KEYS.DAILY_SESSION, session);
    }

    notifyBackgroundUpdate();
    return true;
  }
  return false;
}

/**
 * Get notepad state (universal scratchpad for all things)
 */
export async function getNotepad() {
  const data = await getFromStorage(STORAGE_KEYS.NOTEPAD);
  if (!data || typeof data !== 'object') {
    return { content: '', updatedAt: null };
  }
  return {
    content: typeof data.content === 'string' ? data.content : '',
    updatedAt: data.updatedAt || null,
    buttonPos: data.buttonPos || null,
    windowPos: data.windowPos || null
  };
}

/**
 * Save notepad state
 */
export async function saveNotepad(notepadData) {
  const current = await getNotepad();
  const updated = {
    ...current,
    ...(typeof notepadData === 'string' ? { content: notepadData } : notepadData),
    updatedAt: new Date().toISOString()
  };
  await setToStorage(STORAGE_KEYS.NOTEPAD, updated);
  return updated;
}

/**
 * Get saved draggable position of top-right notepad button
 */
export async function getNotepadButtonPos() {
  const notepad = await getNotepad();
  return notepad.buttonPos || null;
}

/**
 * Save draggable position of top-right notepad button
 */
export async function saveNotepadButtonPos(pos) {
  const notepad = await getNotepad();
  return saveNotepad({ ...notepad, buttonPos: pos });
}

/**
 * Updates notes for a specific problem
 */
export async function updateProblemNotes(slug, notes) {
  if (!slug) return null;
  const problem = await getProblem(slug);
  if (!problem) {
    return saveProblem({ slug, notes });
  }
  return saveProblem({ ...problem, notes });
}

/**
 * Evaluates dynamic rest day eligibility based on 3-day review performance.
 * If user solved >= restDayThresholdCount (default: 20 out of 30) in the past 3 days (D-1, D-2, D-3),
 * today is an EARNED REST DAY.
 */
export async function getRestDayStatus(referenceDate = new Date()) {
  const settings = await getSettings();
  const enabled = settings.dynamicRestDaysEnabled !== false;
  const quota = settings.maxDailyReviews !== undefined ? settings.maxDailyReviews : 10;
  const windowDays = settings.restDayWindowDays || 3;
  const target3Day = quota * windowDays;
  const threshold = settings.restDayThresholdCount !== undefined ? settings.restDayThresholdCount : Math.round(target3Day * 0.67);

  if (!enabled) {
    return {
      enabled: false,
      isRestDay: false,
      earnedRestDay: false,
      solvedInWindow: 0,
      targetInWindow: target3Day,
      threshold,
      percentage: 0,
      windowDays
    };
  }

  const ref = startOfDay(referenceDate);
  const oneDayMs = 24 * 60 * 60 * 1000;
  const windowStart = ref.getTime() - (windowDays * oneDayMs);
  const windowEnd = ref.getTime(); // Excludes today's solves from qualification window

  const history = await getReviewHistory();

  let solvedInWindow = 0;
  for (const r of history) {
    const t = new Date(r.date || r.timestamp).getTime();
    if (t >= windowStart && t < windowEnd) {
      solvedInWindow++;
    }
  }

  const earnedRestDay = solvedInWindow >= threshold;
  const percentage = target3Day > 0 ? Math.round((solvedInWindow / target3Day) * 100) : 0;

  // Check if session has manual unlock for today
  const session = await getFromStorage(STORAGE_KEYS.DAILY_SESSION);
  const todayStr = `${ref.getFullYear()}-${String(ref.getMonth() + 1).padStart(2, '0')}-${String(ref.getDate()).padStart(2, '0')}`;
  const manuallyUnlocked = Boolean(session && session.date === todayStr && session.manuallyUnlocked);

  const isRestDay = earnedRestDay && !manuallyUnlocked;

  return {
    enabled,
    isRestDay,
    earnedRestDay,
    manuallyUnlocked,
    solvedInWindow,
    targetInWindow: target3Day,
    threshold,
    percentage,
    windowDays
  };
}

/**
 * Manually unlocks today's session if user wants to practice on an earned rest day.
 */
export async function unlockRestDay(referenceDate = new Date()) {
  const ref = startOfDay(referenceDate);
  const todayStr = `${ref.getFullYear()}-${String(ref.getMonth() + 1).padStart(2, '0')}-${String(ref.getDate()).padStart(2, '0')}`;
  const session = await getFromStorage(STORAGE_KEYS.DAILY_SESSION);

  if (session && session.date === todayStr) {
    session.manuallyUnlocked = true;
    session.isRestDay = false;
    session.isGenerated = false;
    session.slugs = [];
    await setToStorage(STORAGE_KEYS.DAILY_SESSION, session);
  }

  const unlockedSession = await getDailySession(referenceDate, true);
  notifyBackgroundUpdate();
  return unlockedSession;
}

/**
 * Retrieves or initializes today's locked Daily Session of problems.
 * Guarantees:
 * 1. Today's workload is STRICTLY capped at settings.maxDailyReviews.
 * 2. Unsolved problems from previous session roll over as highest priority.
 * 3. Remaining slots (quota - rolloverCount) are filled with newer due problems.
 * 4. Once locked for the day, solving a problem decrements the remaining count (10 -> 9 -> ... -> 0).
 *    No surprise hidden problems pop in from the backlog to replace solved ones on the same day.
 * 5. Respects dynamic rest days when earned.
 */
export async function getDailySession(referenceDate = new Date(), forceUnlock = false) {
  const ref = startOfDay(referenceDate);
  const todayStr = `${ref.getFullYear()}-${String(ref.getMonth() + 1).padStart(2, '0')}-${String(ref.getDate()).padStart(2, '0')}`;

  const settings = await getSettings();
  const quota = settings?.maxDailyReviews !== undefined ? settings.maxDailyReviews : 10;
  const problemsMap = await getProblems();
  const allProblems = Object.values(problemsMap);

  let session = await getFromStorage(STORAGE_KEYS.DAILY_SESSION);

  // Check Rest Day status
  const restStatus = await getRestDayStatus(referenceDate);

  if (!forceUnlock && restStatus.isRestDay) {
    const restSession = {
      date: todayStr,
      quota,
      slugs: [],
      rolloverSlugs: [],
      isRestDay: true,
      isGenerated: false,
      manuallyUnlocked: false
    };
    if (!session || session.date !== todayStr || !session.isRestDay) {
      await setToStorage(STORAGE_KEYS.DAILY_SESSION, restSession);
    }
    return {
      date: todayStr,
      quota,
      sessionSlugs: [],
      activeProblems: [],
      completedProblems: [],
      isRestDay: true,
      restStatus
    };
  }

  // If an active session already exists for today with questions populated:
  if (session && session.date === todayStr && Array.isArray(session.slugs) && !session.isRestDay && (session.isGenerated || session.slugs.length > 0)) {
    // Keep only valid existing problems
    const validSlugs = session.slugs.filter(slug => Boolean(problemsMap[slug]));

    const activeProblems = [];
    const completedProblems = [];

    for (const slug of validSlugs) {
      const prob = problemsMap[slug];
      if (isReviewedToday(prob, referenceDate)) {
        completedProblems.push(prob);
      } else {
        activeProblems.push(prob);
      }
    }

    return {
      date: todayStr,
      quota,
      sessionSlugs: validSlugs,
      activeProblems,
      completedProblems,
      isRestDay: false,
      restStatus
    };
  }

  // Today is a new day (or first run, or rest day unlocked). Build a fresh, locked daily session!
  const rolloverSlugs = [];
  const candidateRolloverSet = new Set();

  // 1. Uncompleted problems from previous session roll over with top priority
  const prevDate = session && session.date && session.date !== todayStr ? new Date(session.date + 'T12:00:00Z') : null;

  if (session && session.date !== todayStr && Array.isArray(session.slugs)) {
    for (const slug of session.slugs) {
      const prob = problemsMap[slug];
      if (!prob) continue;

      const wasReviewedInPrev = prevDate ? isReviewedToday(prob, prevDate) : false;
      const isReviewedNow = isReviewedToday(prob, referenceDate);

      // Must be an uncompleted problem from previous session
      if (!wasReviewedInPrev && !isReviewedNow && isDue(prob.nextReviewDate, referenceDate)) {
        if (!candidateRolloverSet.has(slug)) {
          candidateRolloverSet.add(slug);
          rolloverSlugs.push(slug);
        }
      }
    }
  }

  // Also include any other overdue problems (isOverdue) that weren't in previous session, up to quota
  const allOverdue = allProblems
    .filter(p => isOverdue(p.nextReviewDate, referenceDate) && !isReviewedToday(p, referenceDate) && !candidateRolloverSet.has(p.slug))
    .sort((a, b) => {
      const timeDiff = new Date(a.nextReviewDate).getTime() - new Date(b.nextReviewDate).getTime();
      if (timeDiff !== 0) return timeDiff;
      return (a.repetitions || 0) - (b.repetitions || 0);
    });

  for (const p of allOverdue) {
    if (rolloverSlugs.length >= quota) break;
    candidateRolloverSet.add(p.slug);
    rolloverSlugs.push(p.slug);
  }

  // 2. Cap rollover at quota
  const cappedRolloverSlugs = rolloverSlugs.slice(0, quota);
  const slotsLeft = Math.max(0, quota - cappedRolloverSlugs.length);

  // 3. Fill remaining space (if any) with newer problems due today
  const newerSlugs = [];
  if (slotsLeft > 0) {
    const dueTodayCandidates = allProblems
      .filter(p => isDue(p.nextReviewDate, referenceDate) && !candidateRolloverSet.has(p.slug) && !isReviewedToday(p, referenceDate))
      .sort((a, b) => {
        const timeDiff = new Date(a.nextReviewDate).getTime() - new Date(b.nextReviewDate).getTime();
        if (timeDiff !== 0) return timeDiff;
        return (a.repetitions || 0) - (b.repetitions || 0);
      });

    for (const p of dueTodayCandidates) {
      if (newerSlugs.length >= slotsLeft) break;
      newerSlugs.push(p.slug);
    }
  }

  const finalSessionSlugs = [...cappedRolloverSlugs, ...newerSlugs];

  // Persist the locked daily session
  const newSessionData = {
    date: todayStr,
    quota,
    slugs: finalSessionSlugs,
    rolloverSlugs: cappedRolloverSlugs,
    isRestDay: false,
    isGenerated: true,
    manuallyUnlocked: Boolean(forceUnlock || (session && session.manuallyUnlocked))
  };
  await setToStorage(STORAGE_KEYS.DAILY_SESSION, newSessionData);

  const activeProblems = [];
  const completedProblems = [];
  for (const slug of finalSessionSlugs) {
    const prob = problemsMap[slug];
    if (!prob) continue;
    if (isReviewedToday(prob, referenceDate)) {
      completedProblems.push(prob);
    } else {
      activeProblems.push(prob);
    }
  }

  return {
    date: todayStr,
    quota,
    sessionSlugs: finalSessionSlugs,
    activeProblems,
    completedProblems,
    isRestDay: false,
    restStatus
  };
}

/**
 * Allows the user to voluntarily pull extra quests into today's session (e.g. after clearing the daily raid).
 */
export async function addExtraQuestsToDailySession(count = 5, referenceDate = new Date()) {
  const session = await getDailySession(referenceDate);
  const problemsMap = await getProblems();
  const allProblems = Object.values(problemsMap);
  const existingSet = new Set(session.sessionSlugs);

  const nextDue = allProblems
    .filter(p => isDue(p.nextReviewDate, referenceDate) && !existingSet.has(p.slug) && !isReviewedToday(p, referenceDate))
    .sort((a, b) => new Date(a.nextReviewDate).getTime() - new Date(b.nextReviewDate).getTime())
    .slice(0, count);

  if (nextDue.length > 0) {
    const newSlugs = [...session.sessionSlugs, ...nextDue.map(p => p.slug)];
    const storedSession = await getFromStorage(STORAGE_KEYS.DAILY_SESSION);
    if (storedSession) {
      storedSession.slugs = newSlugs;
      await setToStorage(STORAGE_KEYS.DAILY_SESSION, storedSession);
      notifyBackgroundUpdate();
    }
  }

  return getDailySession(referenceDate);
}

/**
 * Get problems currently due for review today.
 * When applyLimit is true (default), returns the active, uncompleted quests from today's locked Daily Session (capped at maxDailyReviews).
 * When applyLimit is false, returns all problems due in the entire database (used for backlog dispersion and full counts).
 */
export async function getDueProblems(referenceDate = new Date(), applyLimit = true) {
  if (applyLimit) {
    const session = await getDailySession(referenceDate);
    return session.activeProblems;
  }

  const problemsList = await getAllProblemsList();
  return problemsList
    .filter(p => isDue(p.nextReviewDate, referenceDate))
    .sort((a, b) => new Date(a.nextReviewDate).getTime() - new Date(b.nextReviewDate).getTime());
}

/**
 * Returns total count of all problems currently due/overdue (unfiltered by daily quota)
 */
export async function getTotalDueCount(referenceDate = new Date()) {
  const problemsList = await getAllProblemsList();
  return problemsList.filter(p => isDue(p.nextReviewDate, referenceDate) && !isReviewedToday(p, referenceDate)).length;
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

  // If quota was updated, update current session quota
  if (newSettings && newSettings.maxDailyReviews !== undefined && newSettings.maxDailyReviews !== current.maxDailyReviews) {
    const session = await getFromStorage(STORAGE_KEYS.DAILY_SESSION);
    if (session) {
      session.quota = newSettings.maxDailyReviews;
      await setToStorage(STORAGE_KEYS.DAILY_SESSION, session);
    }
  }

  notifyBackgroundUpdate();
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

  // Determine if this solve is an SRS revision vs a new problem solve
  const isRevision = Boolean(
    problem && (
      (Array.isArray(problem.reviews) && problem.reviews.length > 0) ||
      (Array.isArray(problem.pastSolveDates) && problem.pastSolveDates.length > 0) ||
      (problem.repetitions !== undefined && problem.repetitions > 0)
    )
  );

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
    notes: notes || '',
    isRevision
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

  // Record into global review history for streak computation and heatmap
  const history = await getReviewHistory();
  history.push({
    slug: cleanSlug,
    title: problem.title || cleanSlug,
    frontendId: problem.frontendId || '?',
    difficulty: problem.difficulty || 'Medium',
    date: baseDate.toISOString(),
    rating,
    ratingLabel: ratingLabels[rating] || 'Good',
    isRevision
  });
  await setToStorage(STORAGE_KEYS.REVIEWS, history);

  return { problem, reviewEntry, srsUpdate };
}

/**
 * Generates an interactive GitHub-styled heatmap dataset.
 * The intensity level (0-4) is computed strictly from REVISION questions.
 * Each day item includes the full list of problems solved with [REVISION] vs [NEW] status.
 */
export async function getHeatmapData(weeksCount = 16, referenceDate = new Date()) {
  const ref = startOfDay(referenceDate);
  const oneDayMs = 24 * 60 * 60 * 1000;

  const history = await getReviewHistory();

  // Lookup map of reviews by local date string YYYY-MM-DD
  const reviewsByDate = new Map();
  const firstSeenBySlug = new Map();

  // Sort history chronologically to determine new vs revision for any legacy records
  const sortedHistory = [...history].sort((a, b) => new Date(a.date || a.timestamp).getTime() - new Date(b.date || b.timestamp).getTime());

  for (const item of sortedHistory) {
    const slug = (item.slug || '').toLowerCase();
    const itemDate = new Date(item.date || item.timestamp);
    const dStr = `${itemDate.getFullYear()}-${String(itemDate.getMonth() + 1).padStart(2, '0')}-${String(itemDate.getDate()).padStart(2, '0')}`;

    let isRev = item.isRevision;
    if (isRev === undefined) {
      if (!firstSeenBySlug.has(slug)) {
        firstSeenBySlug.set(slug, dStr);
        isRev = false;
      } else {
        isRev = true;
      }
    } else {
      if (!firstSeenBySlug.has(slug)) {
        firstSeenBySlug.set(slug, dStr);
      }
    }

    if (!reviewsByDate.has(dStr)) {
      reviewsByDate.set(dStr, []);
    }

    reviewsByDate.get(dStr).push({
      slug,
      title: item.title || slug,
      frontendId: item.frontendId || '?',
      difficulty: item.difficulty || 'Medium',
      rating: item.rating,
      ratingLabel: item.ratingLabel || (item.rating === 1 ? 'Again' : item.rating === 2 ? 'Hard' : item.rating === 3 ? 'Good' : 'Easy'),
      isRevision: Boolean(isRev)
    });
  }

  // Calculate calendar grid (Sunday to Saturday)
  const currentDayOfWeek = ref.getDay(); // 0 = Sun, 6 = Sat
  const daysUntilSat = 6 - currentDayOfWeek;
  const endOfWeek = new Date(ref.getTime() + daysUntilSat * oneDayMs);
  const totalDays = weeksCount * 7;
  const startDay = new Date(endOfWeek.getTime() - (totalDays - 1) * oneDayMs);

  const weeks = [];
  let currentWeek = [];
  let totalRevisions = 0;
  let totalNew = 0;

  for (let i = 0; i < totalDays; i++) {
    const dayDate = new Date(startDay.getTime() + i * oneDayMs);
    const dStr = `${dayDate.getFullYear()}-${String(dayDate.getMonth() + 1).padStart(2, '0')}-${String(dayDate.getDate()).padStart(2, '0')}`;
    const dayProblems = reviewsByDate.get(dStr) || [];

    const revCount = dayProblems.filter(p => p.isRevision).length;
    const newCount = dayProblems.filter(p => !p.isRevision).length;

    totalRevisions += revCount;
    totalNew += newCount;

    // Intensity level (0 to 4) is computed SOLELY from revision questions!
    let level = 0;
    if (revCount >= 8) level = 4;
    else if (revCount >= 5) level = 3;
    else if (revCount >= 3) level = 2;
    else if (revCount >= 1) level = 1;

    const dayObj = {
      date: dStr,
      dateFormatted: dayDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }),
      dayOfWeek: dayDate.getDay(),
      isToday: dStr === `${ref.getFullYear()}-${String(ref.getMonth() + 1).padStart(2, '0')}-${String(ref.getDate()).padStart(2, '0')}`,
      isFuture: dayDate.getTime() > ref.getTime(),
      level,
      revisionCount: revCount,
      newCount: newCount,
      totalCount: dayProblems.length,
      problems: dayProblems
    };

    currentWeek.push(dayObj);

    if (currentWeek.length === 7) {
      weeks.push(currentWeek);
      currentWeek = [];
    }
  }

  return {
    weeks,
    totalRevisions,
    totalNew,
    totalSolves: totalRevisions + totalNew,
    weeksCount
  };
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
  await setToStorage(STORAGE_KEYS.DAILY_SESSION, null);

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
    await setToStorage(STORAGE_KEYS.DAILY_SESSION, null);

    return { syncedCount: updatedList.length, problems: updatedList };
  }
}

/**
 * Get aggregated dashboard statistics
 */
export async function getStats(referenceDate = new Date()) {
  const problems = await getAllProblemsList();
  const reviews = await getReviewHistory();
  const session = await getDailySession(referenceDate);
  const dueProblems = session.activeProblems;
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
    sessionTotal: session.sessionSlugs.length,
    sessionCompleted: session.completedProblems.length,
    isRestDay: Boolean(session.isRestDay),
    restStatus: session.restStatus || (await getRestDayStatus(referenceDate)),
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
  const dailySession = await getFromStorage(STORAGE_KEYS.DAILY_SESSION);
  const notepad = await getNotepad();

  return JSON.stringify({
    version: '1.0.0',
    exportedAt: new Date().toISOString(),
    problems,
    settings,
    reviews,
    dailySession,
    notepad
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
    if (data.dailySession) {
      await setToStorage(STORAGE_KEYS.DAILY_SESSION, data.dailySession);
    } else {
      await setToStorage(STORAGE_KEYS.DAILY_SESSION, null);
    }
    if (data.notepad && typeof data.notepad === 'object') {
      await setToStorage(STORAGE_KEYS.NOTEPAD, data.notepad);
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
  await setToStorage(STORAGE_KEYS.DAILY_SESSION, null);
  await setToStorage(STORAGE_KEYS.NOTEPAD, { content: '', updatedAt: null });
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
  await setToStorage(STORAGE_KEYS.DAILY_SESSION, null);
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

