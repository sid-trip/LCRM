/**
 * Spaced Repetition Scheduling Engine (SRS)
 * Supports:
 *  1. SuperMemo-2 (SM-2) Algorithm with 4 recall grades (Again, Hard, Good, Easy)
 *  2. Leitner Box / Fixed Stage Intervals Algorithm
 */

import { startOfDay, isDue } from './dateUtils.js';

export const RECALL_RATINGS = {
  AGAIN: 1, // Complete blackout, needed solution
  HARD: 2,  // Recalled with significant struggle or hints
  GOOD: 3,  // Standard recall with reasonable effort
  EASY: 4   // Immediate, effortless optimal solution
};

export const DEFAULT_LEITNER_STAGES = [1, 3, 7, 14, 30, 60];

export const DEFAULT_SETTINGS = {
  algorithm: 'sm2', // 'sm2' | 'leitner'
  leitnerStages: DEFAULT_LEITNER_STAGES,
  dailyReminderEnabled: true,
  dailyReminderHour: 9, // 9:00 AM
  autoPromptOnSolve: true,
  autoScheduleDefault: true, // Automatically mark as default difficulty without prompting
  defaultRecallRating: RECALL_RATINGS.GOOD, // Default recall difficulty (3 = Good)
  leetcodeUsername: '',
  maxDailyReviews: 10, // Max number of due reviews presented per day to avoid backlog shock
  dynamicRestDaysEnabled: true, // Earn dynamic rest days based on consistency
  restDayThresholdCount: 20, // Solved at least 20 quests in 3-day window (out of 30)
  restDayWindowDays: 3, // 3-day evaluation window
  theme: 'dark',
  targetDailyReviews: 5
};

/**
 * Calculates next review date and updated spaced repetition state
 * @param {Object} currentRecord - The problem record (or empty object if first solve)
 * @param {number} rating - Recall rating (1: Again, 2: Hard, 3: Good, 4: Easy)
 * @param {Object} settings - User settings
 * @param {Date} [baseDate] - Reference date (defaults to now)
 * @returns {Object} Updated SRS state { repetitions, easeFactor, interval, stage, nextReviewDate, lastReviewedDate, status }
 */
export function calculateNextReview(currentRecord = {}, rating = RECALL_RATINGS.GOOD, settings = DEFAULT_SETTINGS, baseDate = new Date()) {
  const algorithm = (settings && settings.algorithm) || 'sm2';
  
  if (algorithm === 'leitner') {
    return calculateLeitnerReview(currentRecord, rating, settings, baseDate);
  }
  return calculateSM2Review(currentRecord, rating, settings, baseDate);
}

/**
 * SM-2 Algorithm Implementation
 */
export function calculateSM2Review(currentRecord = {}, rating = RECALL_RATINGS.GOOD, settings = DEFAULT_SETTINGS, baseDate = new Date()) {
  let repetitions = currentRecord.repetitions || 0;
  let easeFactor = currentRecord.easeFactor || 2.5;
  let interval = currentRecord.interval || 0;

  // Grade mapping for SM-2 formula:
  // Rating 1 (Again) -> 2 (Fail)
  // Rating 2 (Hard)  -> 3 (Pass with difficulty)
  // Rating 3 (Good)  -> 4 (Pass with hesitation)
  // Rating 4 (Easy)  -> 5 (Perfect pass)
  const sm2Grade = rating === 1 ? 2 : rating === 2 ? 3 : rating === 3 ? 4 : 5;

  if (rating === RECALL_RATINGS.AGAIN) {
    // Failure / Again: reset repetitions, review tomorrow
    repetitions = 0;
    interval = 1;
    easeFactor = Math.max(1.3, easeFactor - 0.20);
  } else if (rating === RECALL_RATINGS.HARD) {
    repetitions += 1;
    if (repetitions === 1) {
      interval = 1;
    } else if (repetitions === 2) {
      interval = 2;
    } else {
      interval = Math.max(interval + 1, Math.round(interval * 1.2));
    }
    easeFactor = Math.max(1.3, easeFactor - 0.15);
  } else if (rating === RECALL_RATINGS.GOOD) {
    repetitions += 1;
    if (repetitions === 1) {
      interval = 1;
    } else if (repetitions === 2) {
      interval = 4;
    } else {
      interval = Math.max(interval + 1, Math.round(interval * easeFactor));
    }
    // SM-2 formula for ease factor
    // EF' = EF + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))
    const qDiff = 5 - sm2Grade;
    easeFactor = Math.max(1.3, easeFactor + (0.1 - qDiff * (0.08 + qDiff * 0.02)));
  } else if (rating === RECALL_RATINGS.EASY) {
    repetitions += 1;
    if (repetitions === 1) {
      interval = 4;
    } else if (repetitions === 2) {
      interval = 9;
    } else {
      interval = Math.max(interval + 2, Math.round(interval * easeFactor * 1.3));
    }
    // Ease factor bonus
    easeFactor = Math.min(3.5, easeFactor + 0.15);
  }

  // Round ease factor to 2 decimal places
  easeFactor = Math.round(easeFactor * 100) / 100;

  // Determine status
  let status = 'learning';
  if (repetitions >= 5 && interval >= 30) {
    status = 'mastered';
  } else if (repetitions > 0) {
    status = 'review';
  }

  const nextDate = new Date(baseDate);
  nextDate.setDate(nextDate.getDate() + interval);

  return {
    algorithm: 'sm2',
    repetitions,
    easeFactor,
    interval,
    stage: repetitions,
    lastReviewedDate: baseDate.toISOString(),
    nextReviewDate: nextDate.toISOString(),
    status
  };
}

/**
 * Leitner Box Algorithm Implementation
 */
export function calculateLeitnerReview(currentRecord = {}, rating = RECALL_RATINGS.GOOD, settings = DEFAULT_SETTINGS, baseDate = new Date()) {
  const stages = (settings && settings.leitnerStages && settings.leitnerStages.length) 
    ? settings.leitnerStages 
    : DEFAULT_LEITNER_STAGES;
  
  let stage = currentRecord.stage !== undefined ? currentRecord.stage : -1;
  let repetitions = currentRecord.repetitions || 0;

  if (rating === RECALL_RATINGS.AGAIN) {
    // Reset to Box 0 (first interval)
    stage = 0;
    repetitions = 0;
  } else if (rating === RECALL_RATINGS.HARD) {
    // Retain current stage, do not advance
    stage = Math.max(0, stage === -1 ? 0 : stage);
    repetitions += 1;
  } else if (rating === RECALL_RATINGS.GOOD) {
    // Advance 1 stage
    stage = Math.min(stages.length - 1, (stage === -1 ? 0 : stage + 1));
    repetitions += 1;
  } else if (rating === RECALL_RATINGS.EASY) {
    // Advance 2 stages (bonus jump)
    stage = Math.min(stages.length - 1, (stage === -1 ? 1 : stage + 2));
    repetitions += 1;
  }

  const interval = stages[stage];
  const nextDate = new Date(baseDate);
  nextDate.setDate(nextDate.getDate() + interval);

  const status = stage >= stages.length - 1 ? 'mastered' : stage > 0 ? 'review' : 'learning';

  return {
    algorithm: 'leitner',
    repetitions,
    easeFactor: currentRecord.easeFactor || 2.5,
    interval,
    stage,
    lastReviewedDate: baseDate.toISOString(),
    nextReviewDate: nextDate.toISOString(),
    status
  };
}

/**
 * Returns a preview of intervals and next dates for all 4 ratings (for UI buttons)
 */
export function getSchedulePreview(currentRecord = {}, settings = DEFAULT_SETTINGS, baseDate = new Date()) {
  const previews = {};
  for (const rating of [RECALL_RATINGS.AGAIN, RECALL_RATINGS.HARD, RECALL_RATINGS.GOOD, RECALL_RATINGS.EASY]) {
    const result = calculateNextReview(currentRecord, rating, settings, baseDate);
    previews[rating] = {
      days: result.interval,
      date: result.nextReviewDate,
      label: formatIntervalDays(result.interval)
    };
  }
  return previews;
}

/**
 * Helper to format interval in days into human-friendly string (e.g., "1d", "4d", "1.5mo")
 */
export function formatIntervalDays(days) {
  if (days <= 0) return '<1d';
  if (days === 1) return '1d';
  if (days < 30) return `${days}d`;
  const months = Math.round((days / 30) * 10) / 10;
  return `${months}mo`;
}

/**
 * Reconstructs spaced repetition schedule from historical solve timestamps
 * @param {Array<string|number|Date>} pastDates - Array of historical solve dates
 * @param {Object} settings - User settings
 * @param {number} defaultRating - Default recall rating (defaults to GOOD)
 * @returns {Object} Final SRS state
 */
export function reconstructScheduleFromHistory(pastDates = [], settings = DEFAULT_SETTINGS, defaultRating = RECALL_RATINGS.GOOD) {
  if (!pastDates || pastDates.length === 0) {
    return calculateNextReview({}, defaultRating, settings);
  }

  const sortedDates = pastDates
    .map(d => new Date(d))
    .filter(d => !isNaN(d.getTime()))
    .sort((a, b) => a.getTime() - b.getTime());

  if (sortedDates.length === 0) {
    return calculateNextReview({}, defaultRating, settings);
  }

  let currentState = {};
  for (const date of sortedDates) {
    currentState = calculateNextReview(currentState, defaultRating, settings, date);
  }

  return currentState;
}

/**
 * Staggers a backlog of overdue/imported problems smoothly across upcoming days
 * so the user is never flooded with 100+ questions on a single day.
 * Ensures at most maxPerDay problems are assigned to any upcoming day.
 */
export function disperseBacklog(problems = [], maxPerDay = 10, startDate = new Date()) {
  if (!problems || problems.length === 0) return problems;

  const start = startOfDay(startDate);
  const overdue = [];
  const future = [];

  for (const p of problems) {
    if (isDue(p.nextReviewDate, start)) {
      overdue.push(p);
    } else {
      future.push(p);
    }
  }

  // Prioritize problems with fewer repetitions first, then frontend ID
  overdue.sort((a, b) => {
    const diff = (a.repetitions || 0) - (b.repetitions || 0);
    if (diff !== 0) return diff;
    const idA = parseInt(a.frontendId, 10) || 0;
    const idB = parseInt(b.frontendId, 10) || 0;
    return idA - idB;
  });

  let dayOffset = 0;
  let countForDay = 0;

  for (const p of overdue) {
    if (countForDay >= maxPerDay) {
      dayOffset++;
      countForDay = 0;
    }

    const scheduledDate = new Date(start);
    scheduledDate.setDate(scheduledDate.getDate() + dayOffset);
    scheduledDate.setHours(9, 0, 0, 0);

    p.nextReviewDate = scheduledDate.toISOString();
    countForDay++;
  }

  return [...overdue, ...future];
}

