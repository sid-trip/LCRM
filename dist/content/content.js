(() => {
  // src/core/leetcode.js
  var LEETCODE_GRAPHQL_ENDPOINT = "https://leetcode.com/graphql/";
  var QUESTION_DETAIL_QUERY = `
query getQuestionDetail($titleSlug: String!) {
  question(titleSlug: $titleSlug) {
    questionId
    questionFrontendId
    title
    titleSlug
    difficulty
    topicTags {
      name
      slug
    }
  }
}
`;
  function parseSlugFromUrl(input) {
    if (!input) return "";
    const trimmed = input.trim();
    const match = trimmed.match(/problems\/([a-zA-Z0-9-]+)/);
    if (match && match[1]) {
      return match[1].toLowerCase();
    }
    return trimmed.replace(/^https?:\/\/[^/]+\//, "").replace(/^\/?problems\/?/, "").replace(/\/.*$/, "").toLowerCase();
  }
  async function fetchProblemDetails(slug) {
    const cleanSlug = parseSlugFromUrl(slug);
    if (!cleanSlug) {
      throw new Error("Invalid problem slug");
    }
    try {
      const response = await fetch(LEETCODE_GRAPHQL_ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json"
        },
        body: JSON.stringify({
          query: QUESTION_DETAIL_QUERY,
          variables: { titleSlug: cleanSlug }
        })
      });
      if (!response.ok) {
        throw new Error(`GraphQL request failed with HTTP ${response.status}`);
      }
      const json = await response.json();
      const q = json?.data?.question;
      if (!q || !q.title) {
        throw new Error(`Problem not found for slug: ${cleanSlug}`);
      }
      return {
        slug: q.titleSlug,
        frontendId: q.questionFrontendId || q.questionId,
        title: q.title,
        difficulty: q.difficulty || "Medium",
        topicTags: Array.isArray(q.topicTags) ? q.topicTags.map((t) => t.name) : [],
        url: `https://leetcode.com/problems/${q.titleSlug}/`
      };
    } catch (error) {
      console.warn(`[LeetRecall] Failed to fetch GraphQL details for "${cleanSlug}":`, error);
      const fallbackTitle = cleanSlug.split("-").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
      return {
        slug: cleanSlug,
        frontendId: "?",
        title: fallbackTitle,
        difficulty: "Medium",
        topicTags: [],
        url: `https://leetcode.com/problems/${cleanSlug}/`
      };
    }
  }
  function extractProblemFromDOM() {
    const pathSlug = parseSlugFromUrl(window.location.pathname);
    if (!pathSlug) return null;
    let title = "";
    let frontendId = "";
    let difficulty = "Medium";
    const titleEl = document.querySelector('div[class*="text-title-large"], [data-cy="question-title"], a[href*="/problems/"] span');
    if (titleEl && titleEl.textContent) {
      const text = titleEl.textContent.trim();
      const numMatch = text.match(/^(\d+)\.\s*(.+)$/);
      if (numMatch) {
        frontendId = numMatch[1];
        title = numMatch[2];
      } else {
        title = text;
      }
    }
    if (!title) {
      const docTitle = document.title || "";
      const docMatch = docTitle.match(/^([^-|]+)/);
      if (docMatch) {
        title = docMatch[1].trim();
      }
    }
    const diffEl = document.querySelector('[class*="text-difficulty-"], [class*="text-olive"], [class*="text-yellow"], [class*="text-pink"], [class*="text-green-s"], [class*="text-brand-orange"]');
    if (diffEl && diffEl.textContent) {
      const diffText = diffEl.textContent.trim().toLowerCase();
      if (diffText.includes("easy")) difficulty = "Easy";
      else if (diffText.includes("hard")) difficulty = "Hard";
      else if (diffText.includes("med")) difficulty = "Medium";
    }
    return {
      slug: pathSlug,
      frontendId: frontendId || "?",
      title: title || pathSlug.replace(/-/g, " "),
      difficulty,
      topicTags: [],
      url: `https://leetcode.com/problems/${pathSlug}/`
    };
  }
  async function fetchProblemSubmissionHistory(slug) {
    const cleanSlug = parseSlugFromUrl(slug);
    if (!cleanSlug) return [];
    const query = `
    query submissionList($offset: Int!, $limit: Int!, $questionSlug: String!) {
      submissionList(offset: $offset, limit: $limit, questionSlug: $questionSlug) {
        submissions {
          id
          statusDisplay
          lang
          runtime
          timestamp
          url
          memory
        }
      }
    }
  `;
    try {
      const response = await fetch(LEETCODE_GRAPHQL_ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json"
        },
        credentials: "include",
        body: JSON.stringify({
          query,
          variables: { questionSlug: cleanSlug, offset: 0, limit: 30 }
        })
      });
      if (!response.ok) return [];
      const json = await response.json();
      const subs = json?.data?.submissionList?.submissions;
      if (!Array.isArray(subs)) return [];
      return subs.filter((s) => s && s.statusDisplay === "Accepted").map((s) => {
        const ts = parseInt(s.timestamp, 10);
        return {
          id: s.id,
          timestamp: ts,
          date: !isNaN(ts) ? new Date(ts * 1e3).toISOString() : (/* @__PURE__ */ new Date()).toISOString(),
          runtime: s.runtime || "",
          memory: s.memory || "",
          lang: s.lang || ""
        };
      }).sort((a, b) => a.timestamp - b.timestamp);
    } catch (err) {
      console.warn("[LeetRecall] Could not fetch problem submission history:", err);
      return [];
    }
  }
  async function fetchCurrentUserInfo() {
    const query = `
    query globalData {
      userStatus {
        isSignedIn
        username
        userSlug
      }
    }
  `;
    try {
      const response = await fetch(LEETCODE_GRAPHQL_ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json"
        },
        credentials: "include",
        body: JSON.stringify({ query })
      });
      if (!response.ok) return null;
      const json = await response.json();
      const status = json?.data?.userStatus;
      if (status && status.isSignedIn && status.username) {
        return {
          username: status.username,
          userSlug: status.userSlug
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  // src/core/dateUtils.js
  function startOfDay(date = /* @__PURE__ */ new Date()) {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    return d;
  }
  function isSameDay(date1, date2 = /* @__PURE__ */ new Date()) {
    if (!date1 || !date2) return false;
    const d1 = startOfDay(new Date(date1));
    const d2 = startOfDay(new Date(date2));
    return d1.getTime() === d2.getTime();
  }
  function isReviewedToday(problem, referenceDate = /* @__PURE__ */ new Date()) {
    if (!problem) return false;
    if (problem.lastReviewedDate && isSameDay(problem.lastReviewedDate, referenceDate)) {
      return true;
    }
    if (Array.isArray(problem.reviews) && problem.reviews.some((r) => isSameDay(r.date, referenceDate))) {
      return true;
    }
    return false;
  }
  function isDue(dueDate, referenceDate = /* @__PURE__ */ new Date()) {
    if (!dueDate) return false;
    const target = startOfDay(new Date(dueDate));
    const ref = startOfDay(referenceDate);
    return target.getTime() <= ref.getTime();
  }
  function formatRelative(dueDate, referenceDate = /* @__PURE__ */ new Date()) {
    if (!dueDate) return "No schedule";
    const target = startOfDay(new Date(dueDate)).getTime();
    const ref = startOfDay(referenceDate).getTime();
    const oneDayMs = 24 * 60 * 60 * 1e3;
    const diffDays = Math.round((target - ref) / oneDayMs);
    if (diffDays < -1) return `${Math.abs(diffDays)} days overdue`;
    if (diffDays === -1) return "Yesterday (Overdue)";
    if (diffDays === 0) return "Due today";
    if (diffDays === 1) return "Tomorrow";
    if (diffDays < 7) return `In ${diffDays} days`;
    if (diffDays < 30) {
      const weeks = Math.round(diffDays / 7);
      return `In ${weeks} week${weeks > 1 ? "s" : ""}`;
    }
    const months = Math.round(diffDays / 30);
    return `In ${months} month${months > 1 ? "s" : ""}`;
  }
  function formatDate(dateString) {
    if (!dateString) return "";
    const d = new Date(dateString);
    return d.toLocaleDateString(void 0, {
      month: "short",
      day: "numeric",
      year: "numeric"
    });
  }

  // src/core/srs.js
  var RECALL_RATINGS = {
    AGAIN: 1,
    // Complete blackout, needed solution
    HARD: 2,
    // Recalled with significant struggle or hints
    GOOD: 3,
    // Standard recall with reasonable effort
    EASY: 4
    // Immediate, effortless optimal solution
  };
  var DEFAULT_LEITNER_STAGES = [1, 3, 7, 14, 30, 60];
  var DEFAULT_SETTINGS = {
    algorithm: "sm2",
    // 'sm2' | 'leitner'
    leitnerStages: DEFAULT_LEITNER_STAGES,
    dailyReminderEnabled: true,
    dailyReminderHour: 9,
    // 9:00 AM
    autoPromptOnSolve: true,
    autoScheduleDefault: true,
    // Automatically mark as default difficulty without prompting
    defaultRecallRating: RECALL_RATINGS.GOOD,
    // Default recall difficulty (3 = Good)
    leetcodeUsername: "",
    maxDailyReviews: 10,
    // Max number of due reviews presented per day to avoid backlog shock
    dynamicRestDaysEnabled: true,
    // Earn dynamic rest days based on consistency
    restDayThresholdCount: 20,
    // Solved at least 20 quests in 3-day window (out of 30)
    restDayWindowDays: 3,
    // 3-day evaluation window
    theme: "dark",
    targetDailyReviews: 5
  };
  function calculateNextReview(currentRecord = {}, rating = RECALL_RATINGS.GOOD, settings = DEFAULT_SETTINGS, baseDate = /* @__PURE__ */ new Date()) {
    const algorithm = settings && settings.algorithm || "sm2";
    if (algorithm === "leitner") {
      return calculateLeitnerReview(currentRecord, rating, settings, baseDate);
    }
    return calculateSM2Review(currentRecord, rating, settings, baseDate);
  }
  function calculateSM2Review(currentRecord = {}, rating = RECALL_RATINGS.GOOD, settings = DEFAULT_SETTINGS, baseDate = /* @__PURE__ */ new Date()) {
    let repetitions = currentRecord.repetitions || 0;
    let easeFactor = currentRecord.easeFactor || 2.5;
    let interval = currentRecord.interval || 0;
    const sm2Grade = rating === 1 ? 2 : rating === 2 ? 3 : rating === 3 ? 4 : 5;
    if (rating === RECALL_RATINGS.AGAIN) {
      repetitions = 0;
      interval = 1;
      easeFactor = Math.max(1.3, easeFactor - 0.2);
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
      easeFactor = Math.min(3.5, easeFactor + 0.15);
    }
    easeFactor = Math.round(easeFactor * 100) / 100;
    let status = "learning";
    if (repetitions >= 5 && interval >= 30) {
      status = "mastered";
    } else if (repetitions > 0) {
      status = "review";
    }
    const nextDate = new Date(baseDate);
    nextDate.setDate(nextDate.getDate() + interval);
    return {
      algorithm: "sm2",
      repetitions,
      easeFactor,
      interval,
      stage: repetitions,
      lastReviewedDate: baseDate.toISOString(),
      nextReviewDate: nextDate.toISOString(),
      status
    };
  }
  function calculateLeitnerReview(currentRecord = {}, rating = RECALL_RATINGS.GOOD, settings = DEFAULT_SETTINGS, baseDate = /* @__PURE__ */ new Date()) {
    const stages = settings && settings.leitnerStages && settings.leitnerStages.length ? settings.leitnerStages : DEFAULT_LEITNER_STAGES;
    let stage = currentRecord.stage !== void 0 ? currentRecord.stage : -1;
    let repetitions = currentRecord.repetitions || 0;
    if (rating === RECALL_RATINGS.AGAIN) {
      stage = 0;
      repetitions = 0;
    } else if (rating === RECALL_RATINGS.HARD) {
      stage = Math.max(0, stage === -1 ? 0 : stage);
      repetitions += 1;
    } else if (rating === RECALL_RATINGS.GOOD) {
      stage = Math.min(stages.length - 1, stage === -1 ? 0 : stage + 1);
      repetitions += 1;
    } else if (rating === RECALL_RATINGS.EASY) {
      stage = Math.min(stages.length - 1, stage === -1 ? 1 : stage + 2);
      repetitions += 1;
    }
    const interval = stages[stage];
    const nextDate = new Date(baseDate);
    nextDate.setDate(nextDate.getDate() + interval);
    const status = stage >= stages.length - 1 ? "mastered" : stage > 0 ? "review" : "learning";
    return {
      algorithm: "leitner",
      repetitions,
      easeFactor: currentRecord.easeFactor || 2.5,
      interval,
      stage,
      lastReviewedDate: baseDate.toISOString(),
      nextReviewDate: nextDate.toISOString(),
      status
    };
  }
  function getSchedulePreview(currentRecord = {}, settings = DEFAULT_SETTINGS, baseDate = /* @__PURE__ */ new Date()) {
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
  function formatIntervalDays(days) {
    if (days <= 0) return "<1d";
    if (days === 1) return "1d";
    if (days < 30) return `${days}d`;
    const months = Math.round(days / 30 * 10) / 10;
    return `${months}mo`;
  }

  // src/core/storage.js
  var STORAGE_KEYS = {
    PROBLEMS: "leetrepeat_problems",
    SETTINGS: "leetrepeat_settings",
    REVIEWS: "leetrepeat_reviews_history",
    DAILY_SESSION: "leetrepeat_daily_session"
  };
  var memoryStore = {
    [STORAGE_KEYS.PROBLEMS]: {},
    [STORAGE_KEYS.SETTINGS]: { ...DEFAULT_SETTINGS },
    [STORAGE_KEYS.REVIEWS]: [],
    [STORAGE_KEYS.DAILY_SESSION]: null
  };
  function isChromeStorageAvailable() {
    return typeof chrome !== "undefined" && chrome.storage && chrome.storage.local;
  }
  async function getFromStorage(key) {
    if (isChromeStorageAvailable()) {
      return new Promise((resolve) => {
        chrome.storage.local.get([key], (result) => {
          resolve(result[key]);
        });
      });
    }
    return memoryStore[key];
  }
  async function setToStorage(key, value) {
    if (isChromeStorageAvailable()) {
      return new Promise((resolve) => {
        chrome.storage.local.set({ [key]: value }, () => {
          resolve();
        });
      });
    }
    memoryStore[key] = value;
  }
  async function getProblems() {
    const data = await getFromStorage(STORAGE_KEYS.PROBLEMS);
    return data || {};
  }
  async function getProblem(slug) {
    if (!slug) return null;
    const problems = await getProblems();
    return problems[slug.toLowerCase()] || null;
  }
  async function saveProblem(problem) {
    if (!problem || !problem.slug) {
      throw new Error("Problem must have a valid slug");
    }
    const slug = problem.slug.toLowerCase();
    const problems = await getProblems();
    const existing = problems[slug] || {};
    const updated = {
      ...existing,
      ...problem,
      slug,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    problems[slug] = updated;
    await setToStorage(STORAGE_KEYS.PROBLEMS, problems);
    notifyBackgroundUpdate();
    return updated;
  }
  async function getSettings() {
    const settings = await getFromStorage(STORAGE_KEYS.SETTINGS);
    return { ...DEFAULT_SETTINGS, ...settings || {} };
  }
  async function saveSettings(newSettings) {
    const current = await getSettings();
    const updated = { ...current, ...newSettings };
    await setToStorage(STORAGE_KEYS.SETTINGS, updated);
    if (newSettings && newSettings.maxDailyReviews !== void 0 && newSettings.maxDailyReviews !== current.maxDailyReviews) {
      const session = await getFromStorage(STORAGE_KEYS.DAILY_SESSION);
      if (session) {
        session.quota = newSettings.maxDailyReviews;
        await setToStorage(STORAGE_KEYS.DAILY_SESSION, session);
      }
    }
    notifyBackgroundUpdate();
    return updated;
  }
  async function getReviewHistory() {
    const history = await getFromStorage(STORAGE_KEYS.REVIEWS);
    return Array.isArray(history) ? history : [];
  }
  async function recordSubmissionOnly(slug, submissionMeta, baseDate = /* @__PURE__ */ new Date()) {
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
  async function logReview({
    slug,
    rating = RECALL_RATINGS.GOOD,
    notes = "",
    submissionMeta = null,
    problemDetails = null,
    pastSolveDates = null,
    baseDate = /* @__PURE__ */ new Date(),
    preventDuplicateDailyReview = false
  }) {
    if (!slug) throw new Error("Cannot log review without problem slug");
    const cleanSlug = slug.toLowerCase();
    const settings = await getSettings();
    let problem = await getProblem(cleanSlug);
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
    if (!problem) {
      problem = {
        slug: cleanSlug,
        frontendId: problemDetails?.frontendId || "?",
        title: problemDetails?.title || cleanSlug.replace(/-/g, " "),
        difficulty: problemDetails?.difficulty || "Medium",
        topicTags: problemDetails?.topicTags || [],
        url: problemDetails?.url || `https://leetcode.com/problems/${cleanSlug}/`,
        notes: "",
        patterns: [],
        submissions: [],
        reviews: [],
        createdAt: baseDate.toISOString()
      };
    } else if (problemDetails) {
      if (problemDetails.title) problem.title = problemDetails.title;
      if (problemDetails.difficulty) problem.difficulty = problemDetails.difficulty;
      if (problemDetails.frontendId) problem.frontendId = problemDetails.frontendId;
      if (problemDetails.topicTags && problemDetails.topicTags.length) problem.topicTags = problemDetails.topicTags;
    }
    const isRevision = Boolean(
      problem && (Array.isArray(problem.reviews) && problem.reviews.length > 0 || Array.isArray(problem.pastSolveDates) && problem.pastSolveDates.length > 0 || problem.repetitions !== void 0 && problem.repetitions > 0)
    );
    const srsUpdate = calculateNextReview(problem, rating, settings, baseDate);
    const ratingLabels = { 1: "Again", 2: "Hard", 3: "Good", 4: "Easy" };
    const reviewEntry = {
      id: `rev_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
      date: baseDate.toISOString(),
      rating,
      ratingLabel: ratingLabels[rating] || "Good",
      interval: srsUpdate.interval,
      easeFactor: srsUpdate.easeFactor,
      notes: notes || "",
      isRevision
    };
    if (!Array.isArray(problem.reviews)) problem.reviews = [];
    problem.reviews.push(reviewEntry);
    if (notes) {
      problem.notes = notes;
    }
    if (pastSolveDates && Array.isArray(pastSolveDates)) {
      const combined = Array.from(/* @__PURE__ */ new Set([...problem.pastSolveDates || [], ...pastSolveDates, baseDate.toISOString()]));
      problem.pastSolveDates = combined;
    } else {
      const combined = Array.from(/* @__PURE__ */ new Set([...problem.pastSolveDates || [], baseDate.toISOString()]));
      problem.pastSolveDates = combined;
    }
    if (submissionMeta) {
      if (!Array.isArray(problem.submissions)) problem.submissions = [];
      problem.submissions.push({
        date: baseDate.toISOString(),
        ...submissionMeta
      });
    }
    Object.assign(problem, srsUpdate);
    await saveProblem(problem);
    const history = await getReviewHistory();
    history.push({
      slug: cleanSlug,
      title: problem.title || cleanSlug,
      frontendId: problem.frontendId || "?",
      difficulty: problem.difficulty || "Medium",
      date: baseDate.toISOString(),
      rating,
      ratingLabel: ratingLabels[rating] || "Good",
      isRevision
    });
    await setToStorage(STORAGE_KEYS.REVIEWS, history);
    return { problem, reviewEntry, srsUpdate };
  }
  function notifyBackgroundUpdate() {
    if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.sendMessage) {
      try {
        chrome.runtime.sendMessage({ action: "UPDATE_BADGE" }, () => {
          if (chrome.runtime.lastError) {
          }
        });
      } catch {
      }
    }
  }

  // src/content/content.js
  var lastProcessedSubmissionTime = 0;
  var lastProcessedSubmissionId = null;
  var currentModalOverlay = null;
  var currentWidgetPopover = null;
  function appendToPage(el) {
    const target = document.body || document.documentElement;
    if (target) {
      target.appendChild(el);
    } else {
      window.addEventListener("DOMContentLoaded", () => {
        const lateTarget = document.body || document.documentElement;
        if (lateTarget) lateTarget.appendChild(el);
      }, { once: true });
    }
  }
  function injectNetworkInterceptor() {
    try {
      const target = document.head || document.documentElement || document.body;
      if (!target) return;
      const script = document.createElement("script");
      script.src = chrome.runtime.getURL("injected/interceptor.js");
      script.onload = () => script.remove();
      target.appendChild(script);
    } catch (err) {
    }
  }
  window.addEventListener("message", (event) => {
    if (event.source !== window || !event.data || event.data.type !== "LEETREPEAT_SUBMISSION_ACCEPTED") {
      return;
    }
    handleAcceptedSubmission(event.data.payload);
  });
  document.addEventListener("leetrepeat:accepted", (event) => {
    if (event.detail) {
      handleAcceptedSubmission(event.detail);
    }
  });
  async function handleAcceptedSubmission(submissionDetails) {
    const now = Date.now();
    const subId = submissionDetails?.submissionId;
    if (subId && subId === lastProcessedSubmissionId) {
      return;
    }
    if (now - lastProcessedSubmissionTime < 5e3) {
      return;
    }
    lastProcessedSubmissionTime = now;
    if (subId) lastProcessedSubmissionId = subId;
    const slug = submissionDetails.slug || parseSlugFromUrl(window.location.pathname);
    if (!slug) return;
    const settings = await getSettings();
    if (settings.autoPromptOnSolve === false) {
      return;
    }
    let problemMeta;
    try {
      problemMeta = await fetchProblemDetails(slug);
    } catch {
      problemMeta = extractProblemFromDOM() || { slug, title: slug, difficulty: "Medium" };
    }
    let pastSolves = [];
    try {
      pastSolves = await fetchProblemSubmissionHistory(slug);
    } catch {
    }
    const pastDates = pastSolves.map((s) => s.date);
    try {
      const userInfo = await fetchCurrentUserInfo();
      if (userInfo?.username && !settings.leetcodeUsername) {
        await saveSettings({ leetcodeUsername: userInfo.username });
      }
    } catch {
    }
    const existingRecord = await getProblem(slug);
    if (existingRecord && isReviewedToday(existingRecord)) {
      if (submissionDetails) {
        try {
          await recordSubmissionOnly(slug, submissionDetails);
        } catch {
        }
      }
      updateFloatingWidget();
      const nextStr = existingRecord.nextReviewDate ? formatRelative(existingRecord.nextReviewDate).toUpperCase() : `${existingRecord.interval || 1}D`;
      const titlePrefix = problemMeta.frontendId && problemMeta.frontendId !== "?" ? `#${problemMeta.frontendId} ` : "";
      showPixelToast(
        `\u2605 ${titlePrefix}ALREADY RECORDED TODAY! \u2022 NEXT: ${nextStr} \u2605`
      );
      return;
    }
    if (settings.autoScheduleDefault !== false) {
      const defaultRating = settings.defaultRecallRating || RECALL_RATINGS.GOOD;
      const ratingLabels = { 1: "AGAIN", 2: "HARD", 3: "GOOD", 4: "EASY" };
      const label = ratingLabels[defaultRating] || "GOOD";
      try {
        const { srsUpdate } = await logReview({
          slug: problemMeta.slug,
          rating: defaultRating,
          submissionMeta: submissionDetails,
          problemDetails: problemMeta,
          pastSolveDates: pastDates
        });
        updateFloatingWidget();
        const solveCountStr = pastDates.length > 1 ? ` (${pastDates.length}X SOLVED)` : "";
        showPixelToastWithAction(
          `\u2605 #${problemMeta.frontendId} AUTO-LOGGED [${label}]${solveCountStr} \u2022 NEXT: ${srsUpdate.interval}d \u2605`,
          "EDIT",
          () => {
            showCelebratoryModal(problemMeta, existingRecord, submissionDetails, settings, pastDates);
          }
        );
      } catch (err) {
        console.error("[LeetRecall] Auto-save review failed:", err);
      }
      return;
    }
    showCelebratoryModal(problemMeta, existingRecord, submissionDetails, settings, pastDates);
  }
  async function showCelebratoryModal(problemMeta, existingRecord, submissionDetails, settings, pastDates = []) {
    if (currentModalOverlay) {
      currentModalOverlay.remove();
      currentModalOverlay = null;
    }
    const previews = getSchedulePreview(existingRecord || {}, settings);
    let selectedRating = settings.defaultRecallRating || RECALL_RATINGS.GOOD;
    let autoSaveSeconds = 15;
    let autoSaveInterval = null;
    const overlay = document.createElement("div");
    overlay.id = "leetrepeat-modal-overlay";
    const diff = problemMeta.difficulty || "Medium";
    const diffClass = diff.toLowerCase();
    const monsterTier = diff === "Easy" ? "SLIME" : diff === "Hard" ? "DRAGON" : "GOBLIN";
    const runtimeText = submissionDetails?.runtime ? `TIME: ${submissionDetails.runtime}` : "";
    const memoryText = submissionDetails?.memory ? `MEM: ${submissionDetails.memory}` : "";
    const statsLine = [runtimeText, memoryText].filter(Boolean).join(" \u2022 ");
    const historyDatesStr = pastDates && pastDates.length ? `SOLVED ${pastDates.length}X: ${pastDates.slice(-3).map((d) => formatDate(d)).join(", ")}` : "";
    overlay.innerHTML = `
    <div class="leetrepeat-modal">
      <div class="leetrepeat-modal-header">
        <div class="leetrepeat-modal-title">
          <span>\u{1F47E}</span>
          <span>\u2605 QUEST CLEARED! \u2605</span>
        </div>
        <button class="leetrepeat-modal-close" id="lr-close-btn">[X]</button>
      </div>

      <div class="leetrepeat-modal-body">
        <div class="leetrepeat-problem-info">
          <div class="leetrepeat-problem-name">
            <span>${problemMeta.frontendId !== "?" ? `#${problemMeta.frontendId} ` : ""}${escapeHtml(problemMeta.title)}</span>
            <span class="diff-badge ${diffClass}">[${monsterTier}]</span>
          </div>
          ${statsLine ? `<div class="leetrepeat-stats-row">${escapeHtml(statsLine)}</div>` : ""}
          ${historyDatesStr ? `<div class="leetrepeat-stats-row" style="color:#f1fa8c;">\u{1F4C5} ${escapeHtml(historyDatesStr)}</div>` : ""}
        </div>

        <div>
          <div class="leetrepeat-section-label">SELECT RECALL DIFFICULTY:</div>
          <div class="leetrepeat-ratings-grid">
            <button class="lr-rating-btn rating-1 ${selectedRating === 1 ? "active" : ""}" data-rating="1">
              <span>\u{1F480} AGAIN</span>
              <span class="rating-interval">${previews[1]?.label || "1d"}</span>
            </button>
            <button class="lr-rating-btn rating-2 ${selectedRating === 2 ? "active" : ""}" data-rating="2">
              <span>\u2694\uFE0F HARD</span>
              <span class="rating-interval">${previews[2]?.label || "2d"}</span>
            </button>
            <button class="lr-rating-btn rating-3 ${selectedRating === 3 ? "active" : ""}" data-rating="3">
              <span>\u{1F6E1}\uFE0F GOOD</span>
              <span class="rating-interval">${previews[3]?.label || "4d"}</span>
            </button>
            <button class="lr-rating-btn rating-4 ${selectedRating === 4 ? "active" : ""}" data-rating="4">
              <span>\u2B50 EASY</span>
              <span class="rating-interval">${previews[4]?.label || "8d"}</span>
            </button>
          </div>
        </div>

        <div>
          <div class="leetrepeat-section-label">QUEST MEMO / PATTERNS:</div>
          <textarea class="leetrepeat-notes-input" id="lr-notes-input" placeholder="> Record edge cases or algorithm insights...">${existingRecord?.notes ? escapeHtml(existingRecord.notes) : ""}</textarea>
        </div>
      </div>

      <div class="leetrepeat-modal-footer">
        <div class="leetrepeat-autosave-indicator" id="lr-autosave-ind">
          <span>AUTO-LOG: <b id="lr-timer-text">${autoSaveSeconds}s</b></span>
          <div class="lr-progress-bar-container">
            <div class="lr-progress-bar-fill" id="lr-progress-fill"></div>
          </div>
        </div>

        <div style="display:flex;gap:6px;">
          <button class="lr-btn lr-btn-secondary" id="lr-dismiss-btn">SKIP</button>
          <button class="lr-btn lr-btn-primary" id="lr-save-btn">ENROLL</button>
        </div>
      </div>
    </div>
  `;
    appendToPage(overlay);
    currentModalOverlay = overlay;
    const closeBtn = overlay.querySelector("#lr-close-btn");
    const dismissBtn = overlay.querySelector("#lr-dismiss-btn");
    const saveBtn = overlay.querySelector("#lr-save-btn");
    const notesInput = (
      /** @type {HTMLTextAreaElement} */
      overlay.querySelector("#lr-notes-input")
    );
    const timerText = overlay.querySelector("#lr-timer-text");
    const progressFill = (
      /** @type {HTMLElement} */
      overlay.querySelector("#lr-progress-fill")
    );
    const ratingButtons = overlay.querySelectorAll(".lr-rating-btn");
    function pauseAutoSave() {
      if (autoSaveInterval) {
        clearInterval(autoSaveInterval);
        autoSaveInterval = null;
        const ind = overlay.querySelector("#lr-autosave-ind");
        if (ind) ind.innerHTML = '<span style="color:#8b82a8">PAUSED</span>';
      }
    }
    notesInput.addEventListener("focus", pauseAutoSave);
    notesInput.addEventListener("input", pauseAutoSave);
    ratingButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        pauseAutoSave();
        ratingButtons.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        selectedRating = parseInt(btn.getAttribute("data-rating") || "3", 10);
      });
    });
    async function performSave() {
      pauseAutoSave();
      const notes = notesInput ? notesInput.value.trim() : "";
      try {
        await logReview({
          slug: problemMeta.slug,
          rating: selectedRating,
          notes,
          submissionMeta: submissionDetails,
          problemDetails: problemMeta
        });
        showPixelToast(`\u2605 #${problemMeta.frontendId} ENROLLED IN SRS! \u2605`);
        updateFloatingWidget();
      } catch (err) {
        console.error("[LeetRecall] Save failed:", err);
      }
      if (overlay.parentNode) overlay.remove();
      currentModalOverlay = null;
    }
    saveBtn.addEventListener("click", performSave);
    closeBtn.addEventListener("click", () => {
      pauseAutoSave();
      overlay.remove();
      currentModalOverlay = null;
    });
    dismissBtn.addEventListener("click", () => {
      pauseAutoSave();
      overlay.remove();
      currentModalOverlay = null;
    });
    autoSaveInterval = setInterval(() => {
      autoSaveSeconds--;
      if (timerText) timerText.textContent = `${autoSaveSeconds}s`;
      if (progressFill) progressFill.style.width = `${autoSaveSeconds / 15 * 100}%`;
      if (autoSaveSeconds <= 0) {
        performSave();
      }
    }, 1e3);
  }
  async function initFloatingWidget() {
    const slug = parseSlugFromUrl(window.location.pathname);
    if (!slug) return;
    let widget = document.getElementById("leetrepeat-floating-widget");
    if (!widget) {
      widget = document.createElement("div");
      widget.id = "leetrepeat-floating-widget";
      appendToPage(widget);
    }
    await updateFloatingWidget();
    widget.onclick = async (e) => {
      e.stopPropagation();
      toggleWidgetPopover();
    };
  }
  async function updateFloatingWidget() {
    const widget = document.getElementById("leetrepeat-floating-widget");
    if (!widget) return;
    const slug = parseSlugFromUrl(window.location.pathname);
    if (!slug) {
      widget.style.display = "none";
      return;
    }
    widget.style.display = "flex";
    const record = await getProblem(slug);
    if (!record || !record.nextReviewDate) {
      widget.className = "";
      widget.innerHTML = `
      <span class="widget-icon">\u{1F47E}</span>
      <span>RECALL</span>
      <span class="widget-badge">+TRACK</span>
    `;
      return;
    }
    const isProblemDue = isDue(record.nextReviewDate);
    const relativeStr = formatRelative(record.nextReviewDate);
    if (isProblemDue) {
      widget.className = "due-today";
      widget.innerHTML = `
      <span class="widget-icon">\u2694\uFE0F</span>
      <span>DUE TODAY</span>
      <span class="widget-badge">RAID</span>
    `;
    } else {
      widget.className = "";
      widget.innerHTML = `
      <span class="widget-icon">\u23F1\uFE0F</span>
      <span>${relativeStr.toUpperCase()}</span>
      <span class="widget-badge">#${record.repetitions || 0}</span>
    `;
    }
  }
  async function toggleWidgetPopover() {
    if (currentWidgetPopover) {
      currentWidgetPopover.remove();
      currentWidgetPopover = null;
      return;
    }
    const slug = parseSlugFromUrl(window.location.pathname);
    if (!slug) return;
    let problemMeta;
    try {
      problemMeta = await fetchProblemDetails(slug);
    } catch {
      problemMeta = extractProblemFromDOM() || { slug, title: slug };
    }
    const record = await getProblem(slug);
    const settings = await getSettings();
    const previews = getSchedulePreview(record || {}, settings);
    const popover = document.createElement("div");
    popover.id = "leetrepeat-widget-popover";
    const isProblemDue = record && isDue(record.nextReviewDate);
    const statusBadge = record ? isProblemDue ? '<span class="diff-badge hard">DUE TODAY</span>' : `<span class="diff-badge easy">${formatRelative(record.nextReviewDate).toUpperCase()}</span>` : '<span class="diff-badge medium">NOT ENROLLED</span>';
    popover.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
      <b style="font-family:'Press Start 2P',monospace;font-size:9px;color:#fff;">#${problemMeta.frontendId || ""} ${escapeHtml(problemMeta.title)}</b>
      ${statusBadge}
    </div>

    ${record ? `
      <div style="font-size:13px;color:#8be9fd;margin-bottom:10px;background:#1f1b2e;padding:6px 8px;border:1px solid #473e63;">
        <div>INTERVAL: <b>${record.interval || 0}d</b> \u2022 STAGE: <b>#${record.repetitions || 0}</b></div>
        ${record.pastSolveDates && record.pastSolveDates.length ? `<div style="margin-top:4px;color:#f1fa8c;font-size:12px;">\u{1F4C5} SOLVED: <b>${record.pastSolveDates.length}X</b> (${record.pastSolveDates.slice(-2).map((d) => formatDate(d)).join(", ")})</div>` : ""}
        ${record.notes ? `<div style="margin-top:4px;color:#e0dcf0;">&gt; "${escapeHtml(record.notes)}"</div>` : ""}
      </div>
    ` : ""}

    <div style="font-family:'Press Start 2P',monospace;font-size:7px;color:#bd93f9;margin-bottom:6px;">
      LOG PRACTICE RAID:
    </div>

    <div class="leetrepeat-ratings-grid" style="margin-bottom:10px;">
      <button class="lr-rating-btn rating-1" data-rating="1">
        <span>\u{1F480} AGAIN</span>
        <span class="rating-interval">${previews[1]?.label || "1d"}</span>
      </button>
      <button class="lr-rating-btn rating-2" data-rating="2">
        <span>\u2694\uFE0F HARD</span>
        <span class="rating-interval">${previews[2]?.label || "2d"}</span>
      </button>
      <button class="lr-rating-btn rating-3" data-rating="3">
        <span>\u{1F6E1}\uFE0F GOOD</span>
        <span class="rating-interval">${previews[3]?.label || "4d"}</span>
      </button>
      <button class="lr-rating-btn rating-4" data-rating="4">
        <span>\u2B50 EASY</span>
        <span class="rating-interval">${previews[4]?.label || "8d"}</span>
      </button>
    </div>

    <div style="display:flex;justify-content:flex-end;">
      <button class="lr-btn lr-btn-secondary" id="lr-popover-close">CLOSE</button>
    </div>
  `;
    appendToPage(popover);
    currentWidgetPopover = popover;
    popover.querySelectorAll(".lr-rating-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const rating = parseInt(btn.getAttribute("data-rating") || "3", 10);
        await logReview({
          slug,
          rating,
          problemDetails: problemMeta
        });
        showPixelToast("\u2605 RAID COMPLETED! \u2605");
        updateFloatingWidget();
        popover.remove();
        currentWidgetPopover = null;
      });
    });
    popover.querySelector("#lr-popover-close")?.addEventListener("click", () => {
      popover.remove();
      currentWidgetPopover = null;
    });
    document.addEventListener("click", function closeOut(e) {
      if (!popover.contains(
        /** @type {Node} */
        e.target
      ) && e.target !== document.getElementById("leetrepeat-floating-widget")) {
        popover.remove();
        currentWidgetPopover = null;
        document.removeEventListener("click", closeOut);
      }
    });
  }
  function showPixelToast(message) {
    const toast = document.createElement("div");
    toast.className = "leetrepeat-toast";
    toast.textContent = message;
    appendToPage(toast);
    setTimeout(() => {
      toast.style.opacity = "0";
      setTimeout(() => toast.remove(), 200);
    }, 3e3);
  }
  function showPixelToastWithAction(message, actionLabel, onAction) {
    const toast = document.createElement("div");
    toast.className = "leetrepeat-toast";
    toast.style.display = "flex";
    toast.style.alignItems = "center";
    toast.style.gap = "12px";
    const textSpan = document.createElement("span");
    textSpan.textContent = message;
    toast.appendChild(textSpan);
    if (actionLabel && onAction) {
      const actionBtn = document.createElement("button");
      actionBtn.className = "lr-btn lr-btn-secondary";
      actionBtn.style.padding = "4px 8px";
      actionBtn.style.fontSize = "8px";
      actionBtn.style.color = "#50fa7b";
      actionBtn.style.borderColor = "#50fa7b";
      actionBtn.textContent = actionLabel;
      actionBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        toast.remove();
        onAction();
      });
      toast.appendChild(actionBtn);
    }
    appendToPage(toast);
    setTimeout(() => {
      if (toast.parentElement) {
        toast.style.opacity = "0";
        setTimeout(() => toast.remove(), 250);
      }
    }, 5e3);
  }
  function escapeHtml(str) {
    if (!str) return "";
    return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  injectNetworkInterceptor();
  setTimeout(initFloatingWidget, 1500);
  window.addEventListener("popstate", () => {
    setTimeout(updateFloatingWidget, 1e3);
  });
})();
