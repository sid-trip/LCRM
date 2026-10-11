/**
 * Date and schedule calculation utilities for LeetRecall
 */

/**
 * Strips time component to compare calendar dates in local time
 */
export function startOfDay(date = new Date()) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

/**
 * Returns true if two dates fall on the same calendar day
 */
export function isSameDay(date1, date2 = new Date()) {
  if (!date1 || !date2) return false;
  const d1 = startOfDay(new Date(date1));
  const d2 = startOfDay(new Date(date2));
  return d1.getTime() === d2.getTime();
}

/**
 * Checks if a problem has already been reviewed/recorded on a given calendar day
 */
export function isReviewedToday(problem, referenceDate = new Date()) {
  if (!problem) return false;
  if (problem.lastReviewedDate && isSameDay(problem.lastReviewedDate, referenceDate)) {
    return true;
  }
  if (Array.isArray(problem.reviews) && problem.reviews.some(r => isSameDay(r.date, referenceDate))) {
    return true;
  }
  return false;
}

/**
 * Returns true if the item is due on or before today
 */
export function isDue(dueDate, referenceDate = new Date()) {
  if (!dueDate) return false;
  const target = startOfDay(new Date(dueDate));
  const ref = startOfDay(referenceDate);
  return target.getTime() <= ref.getTime();
}

/**
 * Returns true if the item was due before today (overdue)
 */
export function isOverdue(dueDate, referenceDate = new Date()) {
  if (!dueDate) return false;
  const target = startOfDay(new Date(dueDate));
  const ref = startOfDay(referenceDate);
  return target.getTime() < ref.getTime();
}

/**
 * Categorizes due status: 'overdue' | 'today' | 'tomorrow' | 'upcoming'
 */
export function getDueCategory(dueDate, referenceDate = new Date()) {
  if (!dueDate) return 'upcoming';
  const target = startOfDay(new Date(dueDate)).getTime();
  const ref = startOfDay(referenceDate).getTime();
  const oneDayMs = 24 * 60 * 60 * 1000;
  const diffDays = Math.round((target - ref) / oneDayMs);

  if (diffDays < 0) return 'overdue';
  if (diffDays === 0) return 'today';
  if (diffDays === 1) return 'tomorrow';
  return 'upcoming';
}

/**
 * Formats a relative human-readable string for the due date
 */
export function formatRelative(dueDate, referenceDate = new Date()) {
  if (!dueDate) return 'No schedule';
  const target = startOfDay(new Date(dueDate)).getTime();
  const ref = startOfDay(referenceDate).getTime();
  const oneDayMs = 24 * 60 * 60 * 1000;
  const diffDays = Math.round((target - ref) / oneDayMs);

  if (diffDays < -1) return `${Math.abs(diffDays)} days overdue`;
  if (diffDays === -1) return 'Yesterday (Overdue)';
  if (diffDays === 0) return 'Due today';
  if (diffDays === 1) return 'Tomorrow';
  if (diffDays < 7) return `In ${diffDays} days`;
  if (diffDays < 30) {
    const weeks = Math.round(diffDays / 7);
    return `In ${weeks} week${weeks > 1 ? 's' : ''}`;
  }
  const months = Math.round(diffDays / 30);
  return `In ${months} month${months > 1 ? 's' : ''}`;
}

/**
 * Formats date into e.g. "Oct 15, 2026"
 */
export function formatDate(dateString) {
  if (!dateString) return '';
  const d = new Date(dateString);
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
}

/**
 * Generates an N-day upcoming review forecast from problems list
 */
export function getForecast(problems = [], daysCount = 7, referenceDate = new Date()) {
  const forecast = [];
  const ref = startOfDay(referenceDate);
  const oneDayMs = 24 * 60 * 60 * 1000;

  for (let i = 0; i < daysCount; i++) {
    const dayDate = new Date(ref.getTime() + i * oneDayMs);
    const dayLabel = i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : dayDate.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    forecast.push({
      dayIndex: i,
      date: dayDate.toISOString(),
      label: dayLabel,
      count: 0,
      problems: []
    });
  }

  // Count problems
  for (const p of problems) {
    if (!p.nextReviewDate) continue;
    const target = startOfDay(new Date(p.nextReviewDate)).getTime();
    const diffDays = Math.round((target - ref.getTime()) / oneDayMs);

    if (diffDays <= 0) {
      // Due today or overdue -> group into day 0
      forecast[0].count++;
      forecast[0].problems.push(p);
    } else if (diffDays < daysCount) {
      forecast[diffDays].count++;
      forecast[diffDays].problems.push(p);
    }
  }

  return forecast;
}

/**
 * Calculates current streak in consecutive days from review history
 */
export function calculateStreak(reviews = [], referenceDate = new Date()) {
  if (!reviews || !reviews.length) return 0;

  // Extract unique active calendar days (YYYY-MM-DD)
  const activeDays = new Set(
    reviews.map(r => {
      const d = new Date(r.date || r.timestamp);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    })
  );

  const ref = startOfDay(referenceDate);
  const oneDayMs = 24 * 60 * 60 * 1000;

  const todayStr = `${ref.getFullYear()}-${String(ref.getMonth() + 1).padStart(2, '0')}-${String(ref.getDate()).padStart(2, '0')}`;
  const yesterdayDate = new Date(ref.getTime() - oneDayMs);
  const yesterdayStr = `${yesterdayDate.getFullYear()}-${String(yesterdayDate.getMonth() + 1).padStart(2, '0')}-${String(yesterdayDate.getDate()).padStart(2, '0')}`;

  // If user reviewed today, streak starts from today. If reviewed yesterday, streak is maintained.
  let currentCheck = activeDays.has(todayStr) ? ref : activeDays.has(yesterdayStr) ? yesterdayDate : null;

  if (!currentCheck) return 0;

  let streak = 0;
  while (true) {
    const checkStr = `${currentCheck.getFullYear()}-${String(currentCheck.getMonth() + 1).padStart(2, '0')}-${String(currentCheck.getDate()).padStart(2, '0')}`;
    if (activeDays.has(checkStr)) {
      streak++;
      currentCheck = new Date(currentCheck.getTime() - oneDayMs);
    } else {
      break;
    }
  }

  return streak;
}
