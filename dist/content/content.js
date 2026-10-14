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
    DAILY_SESSION: "leetrepeat_daily_session",
    NOTEPAD: "leetrepeat_notepad"
  };
  var memoryStore = {
    [STORAGE_KEYS.PROBLEMS]: {},
    [STORAGE_KEYS.SETTINGS]: { ...DEFAULT_SETTINGS },
    [STORAGE_KEYS.REVIEWS]: [],
    [STORAGE_KEYS.DAILY_SESSION]: null,
    [STORAGE_KEYS.NOTEPAD]: { content: "", updatedAt: null }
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
  async function getNotepad() {
    const data = await getFromStorage(STORAGE_KEYS.NOTEPAD);
    if (!data || typeof data !== "object") {
      return { content: "", updatedAt: null };
    }
    return {
      content: typeof data.content === "string" ? data.content : "",
      updatedAt: data.updatedAt || null,
      buttonPos: data.buttonPos || null,
      windowPos: data.windowPos || null
    };
  }
  async function saveNotepad(notepadData) {
    const current = await getNotepad();
    const updated = {
      ...current,
      ...typeof notepadData === "string" ? { content: notepadData } : notepadData,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    await setToStorage(STORAGE_KEYS.NOTEPAD, updated);
    return updated;
  }
  async function getNotepadButtonPos() {
    const notepad = await getNotepad();
    return notepad.buttonPos || null;
  }
  async function saveNotepadButtonPos(pos) {
    const notepad = await getNotepad();
    return saveNotepad({ ...notepad, buttonPos: pos });
  }
  async function updateProblemNotes(slug, notes) {
    if (!slug) return null;
    const problem = await getProblem(slug);
    if (!problem) {
      return saveProblem({ slug, notes });
    }
    return saveProblem({ ...problem, notes });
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

  // src/core/easterEggs.js
  var KONAMI_CODE = [
    "ArrowUp",
    "ArrowUp",
    "ArrowDown",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "ArrowLeft",
    "ArrowRight",
    "b",
    "a"
  ];
  function createKonamiTracker(onSuccess) {
    let currentIndex = 0;
    return function handleKey(key) {
      const expected = KONAMI_CODE[currentIndex];
      if (key.toLowerCase() === expected.toLowerCase()) {
        currentIndex++;
        if (currentIndex === KONAMI_CODE.length) {
          currentIndex = 0;
          if (typeof onSuccess === "function") onSuccess();
          return true;
        }
      } else {
        if (key.toLowerCase() === KONAMI_CODE[0].toLowerCase()) {
          currentIndex = 1;
        } else {
          currentIndex = 0;
        }
      }
      return false;
    };
  }

  // src/core/animeFx.js
  var SCREEN_ATTACKS = [
    // Dragon Ball Z
    {
      id: "kamehameha",
      name: "Kamehameha",
      anime: "Dragon Ball Z",
      badgeColor: "#8be9fd",
      duration: 3200,
      render(container) {
        container.className = "lr-fx-container lr-fx-kamehameha";
        container.innerHTML = `
        <div class="lr-screen-flash blue-flash"></div>
        <div class="lr-charge-orb">
          <div class="lr-charge-ring ring-1"></div>
          <div class="lr-charge-ring ring-2"></div>
          <div class="lr-charge-core"></div>
        </div>
        <div class="lr-energy-beam">
          <div class="lr-beam-core"></div>
          <div class="lr-beam-plasma"></div>
          <div class="lr-beam-sparks"></div>
        </div>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">\u2605 KAMEHAMEHA! \u2605</span>
          <span class="lr-attack-sub">DRAGON BALL Z \u2022 100x KAIOKEN</span>
        </div>
      `;
      }
    },
    {
      id: "spirit-bomb",
      name: "Spirit Bomb",
      anime: "Dragon Ball Z",
      badgeColor: "#50fa7b",
      duration: 3500,
      render(container) {
        container.className = "lr-fx-container lr-fx-spirit-bomb";
        container.innerHTML = `
        <div class="lr-spirit-sphere">
          <div class="lr-spirit-glow"></div>
          <div class="lr-spirit-particles"></div>
        </div>
        <div class="lr-attack-banner bottom-banner">
          <span class="lr-attack-title">\u2605 SUPER SPIRIT BOMB! \u2605</span>
          <span class="lr-attack-sub">DRAGON BALL Z \u2022 CPU ENERGY LENT</span>
        </div>
      `;
      }
    },
    // Naruto
    {
      id: "chidori",
      name: "Chidori (1000 Birds)",
      anime: "Naruto",
      badgeColor: "#8be9fd",
      duration: 3e3,
      render(container) {
        container.className = "lr-fx-container lr-fx-chidori";
        container.innerHTML = `
        <div class="lr-screen-flash lightning-flash"></div>
        <svg class="lr-lightning-svg" viewBox="0 0 1000 600" preserveAspectRatio="none">
          <path class="lightning-bolt bolt-1" d="M0,300 L250,220 L220,330 L500,180 L480,290 L750,150 L720,270 L1000,240" />
          <path class="lightning-bolt bolt-2" d="M0,280 L200,380 L350,260 L450,420 L650,230 L800,390 L1000,310" />
          <path class="lightning-bolt bolt-3" d="M150,0 L280,240 L400,210 L520,380 L700,320 L850,500 L950,450" />
          <path class="lightning-bolt bolt-4" d="M850,0 L700,200 L760,280 L550,390 L400,340 L250,550 L100,500" />
        </svg>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">\u26A1 CHIDORI (ONE THOUSAND BIRDS) \u26A1</span>
          <span class="lr-attack-sub">NARUTO \u2022 LIGHTNING BLADE</span>
        </div>
      `;
      }
    },
    {
      id: "rasengan",
      name: "Rasengan",
      anime: "Naruto",
      badgeColor: "#8be9fd",
      duration: 3e3,
      render(container) {
        container.className = "lr-fx-container lr-fx-rasengan";
        container.innerHTML = `
        <div class="lr-rasengan-orb">
          <div class="lr-rasengan-vortex vortex-1"></div>
          <div class="lr-rasengan-vortex vortex-2"></div>
          <div class="lr-rasengan-core"></div>
        </div>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">\u{1F300} RASENGAN! \u{1F300}</span>
          <span class="lr-attack-sub">NARUTO \u2022 SPIRALING CHAKRA SPHERE</span>
        </div>
      `;
      }
    },
    // Black Clover
    {
      id: "dimension-slash",
      name: "Dark Magic: Dimension Slash",
      anime: "Black Clover",
      badgeColor: "#ff79c6",
      duration: 3200,
      render(container) {
        container.className = "lr-fx-container lr-fx-dimension-slash";
        container.innerHTML = `
        <div class="lr-screen-flash dark-flash"></div>
        <div class="lr-slash-cut">
          <div class="lr-slash-line"></div>
          <div class="lr-slash-dark-energy"></div>
        </div>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">\u2694\uFE0F DARK CLOAKED DIMENSION SLASH \u2694\uFE0F</span>
          <span class="lr-attack-sub">BLACK CLOVER \u2022 CAPTAIN YAMI SUKEHIRO</span>
        </div>
      `;
      }
    },
    {
      id: "anti-magic-blade",
      name: "Demon-Slayer Black Slash",
      anime: "Black Clover",
      badgeColor: "#ff5555",
      duration: 3e3,
      render(container) {
        container.className = "lr-fx-container lr-fx-anti-magic";
        container.innerHTML = `
        <div class="lr-black-slash-arc"></div>
        <div class="lr-black-bull-insignia">\u2663</div>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">\u2605 BLACK ASTA: NEVER GIVING UP! \u2605</span>
          <span class="lr-attack-sub">BLACK CLOVER \u2022 5-LEAF GRIMOIRE</span>
        </div>
      `;
      }
    },
    // Bleach
    {
      id: "getsuga-tensho",
      name: "Getsuga Tensho",
      anime: "Bleach",
      badgeColor: "#ff5555",
      duration: 3200,
      render(container) {
        container.className = "lr-fx-container lr-fx-getsuga";
        container.innerHTML = `
        <div class="lr-screen-flash crimson-flash"></div>
        <div class="lr-getsuga-crescent">
          <div class="lr-getsuga-blade"></div>
          <div class="lr-getsuga-aura"></div>
        </div>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">\u{1F5E1}\uFE0F BANKAI: KUROI GETSUGA TENSHO! \u{1F5E1}\uFE0F</span>
          <span class="lr-attack-sub">BLEACH \u2022 TENSA ZANGETSU</span>
        </div>
      `;
      }
    },
    // Tensura (Slime)
    {
      id: "megiddo",
      name: "Megiddo (God's Wrath)",
      anime: "Tensura",
      badgeColor: "#f1fa8c",
      duration: 3600,
      render(container) {
        container.className = "lr-fx-container lr-fx-megiddo";
        let lasers = "";
        for (let i = 0; i < 18; i++) {
          const left = Math.floor(Math.random() * 95) + 2;
          const delay = (Math.random() * 1.5).toFixed(2);
          lasers += `<div class="lr-megiddo-laser" style="left:${left}%; animation-delay:${delay}s;"></div>`;
        }
        container.innerHTML = `
        <div class="lr-screen-flash holy-flash"></div>
        <div class="lr-megiddo-sky">${lasers}</div>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">\u{1F4A7} MEGIDDO: GOD'S WRATH \u{1F4A7}</span>
          <span class="lr-attack-sub">TENSURA \u2022 DEMON LORD RIMURU TEMPEST</span>
        </div>
      `;
      }
    },
    {
      id: "hellflare",
      name: "Hellflare Explosion",
      anime: "Tensura",
      badgeColor: "#ff5555",
      duration: 3200,
      render(container) {
        container.className = "lr-fx-container lr-fx-hellflare";
        container.innerHTML = `
        <div class="lr-hellflare-dome">
          <div class="lr-hellflare-fire"></div>
          <div class="lr-hellflare-core"></div>
        </div>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">\u{1F525} HELLFLARE (OGRE FLAME) \u{1F525}</span>
          <span class="lr-attack-sub">TENSURA \u2022 COMMANDER BENIMARU</span>
        </div>
      `;
      }
    },
    // Mushoku Tensei
    {
      id: "mushoku-stone-cannon",
      name: "Chantless Magic: Stone Cannon",
      anime: "Mushoku Tensei",
      badgeColor: "#8be9fd",
      duration: 3200,
      render(container) {
        container.className = "lr-fx-container lr-fx-mushoku-magic";
        container.innerHTML = `
        <div class="lr-magic-circle-wrapper">
          <div class="lr-magic-circle-outer"></div>
          <div class="lr-magic-circle-runes">\u2726 \u2727 \u2742 \u273A \u06DE \u2726 \u2727 \u2742</div>
          <div class="lr-magic-circle-inner"></div>
        </div>
        <div class="lr-stone-cannon-projectile">
          <div class="lr-sonic-ring ring-a"></div>
          <div class="lr-sonic-ring ring-b"></div>
          <div class="lr-stone-bullet"></div>
        </div>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">\u{1FA84} CHANTLESS MAGIC: STONE CANNON \u{1FA84}</span>
          <span class="lr-attack-sub">MUSHOKU TENSEI \u2022 RUDEUS GREYRAT</span>
        </div>
      `;
      }
    },
    // Iruma Demon School
    {
      id: "iruma-demon-arrow",
      name: "Babyls Wicked Phase: Demon Bow",
      anime: "Mairimashita! Iruma-kun",
      badgeColor: "#bd93f9",
      duration: 3200,
      render(container) {
        container.className = "lr-fx-container lr-fx-iruma-bow";
        container.innerHTML = `
        <div class="lr-demon-wings-overlay"></div>
        <div class="lr-demon-arrow-path">
          <div class="lr-demon-arrow-head"></div>
          <div class="lr-demon-fire-trail"></div>
        </div>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">\u{1F608} WICKED PHASE: DEMON ARROW \u{1F608}</span>
          <span class="lr-attack-sub">IRUMA-KUN \u2022 ROYAL ONE SUCCESSION</span>
        </div>
      `;
      }
    },
    // JoJo's Bizarre Adventure
    {
      id: "za-warudo",
      name: "Za Warudo (Time Stop)",
      anime: "JoJo's Bizarre Adventure",
      badgeColor: "#f1fa8c",
      duration: 3500,
      render(container) {
        container.className = "lr-fx-container lr-fx-za-warudo";
        let kanji = "";
        for (let i = 0; i < 14; i++) {
          const left = Math.floor(Math.random() * 90) + 5;
          const delay = (Math.random() * 1.2).toFixed(2);
          kanji += `<span class="lr-jojo-kanji" style="left:${left}%; animation-delay:${delay}s;">\u30B4</span>`;
        }
        container.innerHTML = `
        <div class="lr-time-inversion-wave"></div>
        <div class="lr-jojo-kanji-container">${kanji}</div>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">\u23F3 ZA WARUDO! TOKI WO TOMARE! \u23F3</span>
          <span class="lr-attack-sub">JOJO'S BIZARRE ADVENTURE \u2022 TIME STOP</span>
        </div>
      `;
      }
    },
    // Jujutsu Kaisen
    {
      id: "unlimited-void",
      name: "Domain Expansion: Unlimited Void",
      anime: "Jujutsu Kaisen",
      badgeColor: "#8be9fd",
      duration: 3600,
      render(container) {
        container.className = "lr-fx-container lr-fx-unlimited-void";
        container.innerHTML = `
        <div class="lr-cosmos-blackhole">
          <div class="lr-blackhole-core"></div>
          <div class="lr-blackhole-accretion"></div>
        </div>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">\u{1F91E} DOMAIN EXPANSION: UNLIMITED VOID \u{1F91E}</span>
          <span class="lr-attack-sub">JUJUTSU KAISEN \u2022 SATORU GOJO</span>
        </div>
      `;
      }
    },
    {
      id: "sukuna-cleave",
      name: "Malevolent Shrine: Dismantle",
      anime: "Jujutsu Kaisen",
      badgeColor: "#ff5555",
      duration: 3e3,
      render(container) {
        container.className = "lr-fx-container lr-fx-sukuna-cleave";
        container.innerHTML = `
        <div class="lr-screen-flash blood-flash"></div>
        <div class="lr-cleave-grid">
          <div class="lr-slash-line slash-h1"></div>
          <div class="lr-slash-line slash-h2"></div>
          <div class="lr-slash-line slash-v1"></div>
          <div class="lr-slash-line slash-d1"></div>
          <div class="lr-slash-line slash-d2"></div>
        </div>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">\u{1FA78} MALEVOLENT SHRINE: CLEAVE & DISMANTLE \u{1FA78}</span>
          <span class="lr-attack-sub">JUJUTSU KAISEN \u2022 RYOMEN SUKUNA</span>
        </div>
      `;
      }
    },
    // Solo Leveling
    {
      id: "solo-arise",
      name: "Shadow Extraction: ARISE",
      anime: "Solo Leveling",
      badgeColor: "#bd93f9",
      duration: 3500,
      render(container) {
        container.className = "lr-fx-container lr-fx-arise";
        container.innerHTML = `
        <div class="lr-shadow-mist-bottom"></div>
        <div class="lr-shadow-monarch-eyes">
          <span class="lr-eye eye-left"></span>
          <span class="lr-eye eye-right"></span>
        </div>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">\u{1F5E1}\uFE0F SHADOW EXTRACTION: "ARISE" \u{1F5E1}\uFE0F</span>
          <span class="lr-attack-sub">SOLO LEVELING \u2022 SUNG JIN-WOO</span>
        </div>
      `;
      }
    },
    // Attack on Titan
    {
      id: "titan-lightning",
      name: "Colossal Titan Strike",
      anime: "Attack on Titan",
      badgeColor: "#f1fa8c",
      duration: 3400,
      render(container) {
        container.className = "lr-fx-container lr-fx-titan";
        container.innerHTML = `
        <div class="lr-titan-lightning-bolt"></div>
        <div class="lr-titan-steam-clouds"></div>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">\u26A1 TITAN TRANSFORMATION LIGHTNING \u26A1</span>
          <span class="lr-attack-sub">ATTACK ON TITAN \u2022 TATAKAE!</span>
        </div>
      `;
      }
    },
    // Demon Slayer
    {
      id: "hinokami-kagura",
      name: "Hinokami Kagura",
      anime: "Demon Slayer",
      badgeColor: "#ff5555",
      duration: 3200,
      render(container) {
        container.className = "lr-fx-container lr-fx-hinokami";
        container.innerHTML = `
        <div class="lr-sun-flame-arc"></div>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">\u{1F525} HINOKAMI KAGURA: DANCE OF THE FIRE GOD \u{1F525}</span>
          <span class="lr-attack-sub">DEMON SLAYER \u2022 SUN BREATHING</span>
        </div>
      `;
      }
    },
    // One Piece
    {
      id: "gear-5",
      name: "Gear 5: Drums of Liberation",
      anime: "One Piece",
      badgeColor: "#ffffff",
      duration: 3200,
      render(container) {
        container.className = "lr-fx-container lr-fx-gear5";
        container.innerHTML = `
        <div class="lr-joyboy-clouds"></div>
        <div class="lr-cartoon-lightning-slam">\u26A1</div>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">\u{1F3F4}\u200D\u2620\uFE0F GEAR 5: DRUMS OF LIBERATION \u{1F3F4}\u200D\u2620\uFE0F</span>
          <span class="lr-attack-sub">ONE PIECE \u2022 WARRIOR OF LIBERATION</span>
        </div>
      `;
      }
    },
    // Cyberpunk: Edgerunners
    {
      id: "sandevistan",
      name: "Military Sandevistan",
      anime: "Cyberpunk: Edgerunners",
      badgeColor: "#50fa7b",
      duration: 3e3,
      render(container) {
        container.className = "lr-fx-container lr-fx-sandevistan";
        container.innerHTML = `
        <div class="lr-sandevistan-trails"></div>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">\u26A1 MILITARY SANDEVISTAN OVERDRIVE \u26A1</span>
          <span class="lr-attack-sub">CYBERPUNK EDGERUNNERS \u2022 DAVID MARTINEZ</span>
        </div>
      `;
      }
    }
  ];
  var NOTEPAD_THEMES = [
    {
      id: "theme-ichigo-bankai",
      name: "Ichigo Hollow / Bankai",
      anime: "Bleach",
      title: "\u2605 BANKAI: TENSA ZANGETSU \u2605",
      badge: "HOLLOW ICHIGO \u{1F5E1}\uFE0F",
      duration: 22e3
    },
    {
      id: "theme-super-saiyan",
      name: "Super Saiyan Awakening",
      anime: "Dragon Ball Z",
      title: "\u2605 SUPER SAIYAN OVERDRIVE \u2605",
      badge: "POWER LEVEL > 9000 \u{1F4A5}",
      duration: 22e3
    },
    {
      id: "theme-nine-tails",
      name: "Nine-Tails Kurama Chakra",
      anime: "Naruto",
      title: "\u2605 NINE-TAILS CHAKRA MODE \u2605",
      badge: "KURAMA JINCHURIKI \u{1F98A}",
      duration: 22e3
    },
    {
      id: "theme-black-asta",
      name: "Black Asta Anti-Magic",
      anime: "Black Clover",
      title: "\u2605 5-LEAF ANTI-MAGIC GRIMOIRE \u2605",
      badge: "BLACK BULL \u2663",
      duration: 22e3
    },
    {
      id: "theme-rimuru-slime",
      name: "Tempest Slime Matrix",
      anime: "Tensura",
      title: "\u2605 GREAT SAGE / RAPHAEL \u2605",
      badge: "RIMURU SLIME (\u30FB\u03C9\u30FB)",
      duration: 22e3
    },
    {
      id: "theme-iruma-wicked",
      name: "Babyls Wicked Phase",
      anime: "Mairimashita! Iruma-kun",
      title: "\u2605 BABYLS WICKED PHASE \u2605",
      badge: "ROYAL ONE \u{1F608}",
      duration: 22e3
    },
    {
      id: "theme-mushoku-magic",
      name: "Water Saint Magic",
      anime: "Mushoku Tensei",
      title: "\u2605 CHANTLESS MAGIC RUNES \u2605",
      badge: "WATER SAINT \u{1FA84}",
      duration: 22e3
    },
    {
      id: "theme-black-flash",
      name: "Cursed Energy: Black Flash",
      anime: "Jujutsu Kaisen",
      title: "\u2605 BLACK FLASH DISTORTION \u2605",
      badge: "SPARKS OF BLACK \u26A1",
      duration: 22e3
    },
    {
      id: "theme-jojo-stand",
      name: "Stand Aura Menacing",
      anime: "JoJo's Bizarre Adventure",
      title: "\u2605 STAND POWER AWAKENED \u2605",
      badge: "MENACING \u30B4\u30B4",
      duration: 22e3
    },
    {
      id: "theme-edgerunners-glitch",
      name: "Sandevistan Neural Glitch",
      anime: "Cyberpunk: Edgerunners",
      title: "\u2605 SANDEVISTAN NEURAL LINK \u2605",
      badge: "CYBERPSYCHOSIS 0% \u26A1",
      duration: 22e3
    }
  ];
  var activeTakeoverTimeout = null;
  var activeTakeoverTheme = null;
  function executeScreenAttack(attackId = null) {
    const attack = attackId ? SCREEN_ATTACKS.find((a) => a.id === attackId) || SCREEN_ATTACKS[0] : SCREEN_ATTACKS[Math.floor(Math.random() * SCREEN_ATTACKS.length)];
    if (!attack) return null;
    const existing = document.getElementById("lr-screen-attack-root");
    if (existing) existing.remove();
    const container = document.createElement("div");
    container.id = "lr-screen-attack-root";
    attack.render(container);
    const target = document.body || document.documentElement;
    if (target) {
      target.appendChild(container);
    }
    setTimeout(() => {
      if (container.parentElement) {
        container.style.opacity = "0";
        container.style.transition = "opacity 0.4s ease";
        setTimeout(() => container.remove(), 400);
      }
    }, attack.duration || 3200);
    return attack;
  }
  function applyNotepadTheme(modalElement, themeId = null, customDuration = null) {
    if (!modalElement) return null;
    const theme = themeId ? NOTEPAD_THEMES.find((t) => t.id === themeId) || NOTEPAD_THEMES[0] : NOTEPAD_THEMES[Math.floor(Math.random() * NOTEPAD_THEMES.length)];
    if (!theme) return null;
    for (const t of NOTEPAD_THEMES) {
      modalElement.classList.remove(t.id);
    }
    if (activeTakeoverTimeout) {
      clearTimeout(activeTakeoverTimeout);
      activeTakeoverTimeout = null;
    }
    modalElement.classList.add(theme.id);
    activeTakeoverTheme = theme;
    const titleEl = modalElement.querySelector(".lr-notepad-title");
    const originalTitle = titleEl ? titleEl.getAttribute("data-original-title") || titleEl.textContent : "8-BIT NOTEPAD";
    if (titleEl && !titleEl.getAttribute("data-original-title")) {
      titleEl.setAttribute("data-original-title", originalTitle);
    }
    if (titleEl) {
      titleEl.textContent = theme.title;
    }
    const statusBadge = modalElement.querySelector(".lr-notepad-status");
    const originalStatus = statusBadge ? statusBadge.textContent : "SAVED \u{1F4BE}";
    if (statusBadge) {
      statusBadge.textContent = theme.badge;
    }
    const duration = customDuration || theme.duration || 2e4;
    activeTakeoverTimeout = setTimeout(() => {
      modalElement.classList.remove(theme.id);
      activeTakeoverTheme = null;
      if (titleEl) {
        titleEl.textContent = originalTitle;
      }
      if (statusBadge) {
        statusBadge.textContent = originalStatus;
      }
    }, duration);
    return theme;
  }
  function triggerRandomVisualEasterEgg(modalElement = null) {
    if (modalElement && Math.random() < 0.5) {
      return applyNotepadTheme(modalElement);
    }
    return executeScreenAttack();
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
        if (Math.random() < 0.4) {
          setTimeout(() => {
            executeScreenAttack();
          }, 1200);
        }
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
        if (Math.random() < 0.4) {
          setTimeout(() => {
            executeScreenAttack();
          }, 600);
        }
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
  var currentNotepadModal = null;
  var activeNotepadTab = "global";
  var notepadSaveTimeout = null;
  async function initDraggableNotepadButton() {
    let button = document.getElementById("leetrepeat-notepad-button");
    if (!button) {
      button = document.createElement("div");
      button.id = "leetrepeat-notepad-button";
      button.title = "Drag to reposition \u2022 Click to open 8-Bit Notepad";
      button.innerHTML = `
      <span class="widget-icon">\u{1F4DD}</span>
      <span>NOTEPAD</span>
    `;
      appendToPage(button);
    }
    try {
      const savedPos = await getNotepadButtonPos();
      if (savedPos && savedPos.left && savedPos.top) {
        const leftNum = parseInt(savedPos.left, 10);
        const topNum = parseInt(savedPos.top, 10);
        if (!isNaN(leftNum) && !isNaN(topNum)) {
          const clampLeft = Math.max(8, Math.min(window.innerWidth - 130, leftNum));
          const clampTop = Math.max(8, Math.min(window.innerHeight - 50, topNum));
          button.style.left = `${clampLeft}px`;
          button.style.top = `${clampTop}px`;
          button.style.right = "auto";
          button.style.bottom = "auto";
        }
      }
    } catch (err) {
    }
    let isDragging = false;
    let hasMoved = false;
    let startX = 0;
    let startY = 0;
    let shiftX = 0;
    let shiftY = 0;
    function onMouseDown(e) {
      if (e.button !== 0) return;
      startX = e.clientX;
      startY = e.clientY;
      hasMoved = false;
      isDragging = false;
      const rect = button.getBoundingClientRect();
      shiftX = e.clientX - rect.left;
      shiftY = e.clientY - rect.top;
      document.addEventListener("mousemove", onMouseMove);
      document.addEventListener("mouseup", onMouseUp);
    }
    function onMouseMove(e) {
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!hasMoved && (Math.abs(dx) > 3 || Math.abs(dy) > 3)) {
        hasMoved = true;
        isDragging = true;
        button.classList.add("is-dragging");
      }
      if (isDragging) {
        e.preventDefault();
        let newLeft = e.clientX - shiftX;
        let newTop = e.clientY - shiftY;
        const maxLeft = Math.max(10, window.innerWidth - button.offsetWidth - 8);
        const maxTop = Math.max(10, window.innerHeight - button.offsetHeight - 8);
        newLeft = Math.max(8, Math.min(maxLeft, newLeft));
        newTop = Math.max(8, Math.min(maxTop, newTop));
        button.style.left = `${newLeft}px`;
        button.style.top = `${newTop}px`;
        button.style.right = "auto";
        button.style.bottom = "auto";
      }
    }
    async function onMouseUp(e) {
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", onMouseUp);
      if (isDragging) {
        button.classList.remove("is-dragging");
        try {
          await saveNotepadButtonPos({
            left: button.style.left,
            top: button.style.top
          });
        } catch {
        }
        setTimeout(() => {
          isDragging = false;
          hasMoved = false;
        }, 50);
      } else if (!hasMoved) {
        toggleNotepadModal();
      }
    }
    button.addEventListener("mousedown", onMouseDown);
  }
  async function toggleNotepadModal() {
    if (currentNotepadModal) {
      currentNotepadModal.remove();
      currentNotepadModal = null;
      return;
    }
    const slug = parseSlugFromUrl(window.location.pathname);
    let problem = null;
    if (slug) {
      try {
        problem = await getProblem(slug);
      } catch {
      }
    }
    const notepadData = await getNotepad();
    const globalContent = notepadData?.content || "";
    const problemContent = problem?.notes || "";
    const modal = document.createElement("div");
    modal.id = "leetrepeat-notepad-modal";
    modal.innerHTML = `
    <div class="lr-notepad-header" id="lr-notepad-drag-handle">
      <div class="lr-notepad-title-group">
        <span style="font-size:13px;">\u{1F4DD}</span>
        <span class="lr-notepad-title">8-BIT NOTEPAD</span>
        <span class="lr-notepad-status" id="lr-notepad-status">SAVED \u{1F4BE}</span>
      </div>
      <div class="lr-notepad-header-actions">
        <button class="lr-notepad-icon-btn lr-notepad-close-btn" id="lr-notepad-close" title="Close Notepad">[X]</button>
      </div>
    </div>

    <div class="lr-notepad-tabs">
      <button class="lr-notepad-tab-btn ${activeNotepadTab === "global" ? "active" : ""}" data-tab="global">
        \u{1F310} ALL THINGS
      </button>
      ${slug ? `
        <button class="lr-notepad-tab-btn ${activeNotepadTab === "problem" ? "active" : ""}" data-tab="problem">
          \u{1F47E} THIS QUEST ${problem?.frontendId && problem.frontendId !== "?" ? `(#${problem.frontendId})` : ""}
        </button>
      ` : ""}
    </div>

    <div class="lr-notepad-body">
      <textarea
        id="lr-notepad-input"
        class="lr-notepad-textarea"
        placeholder="> Write notes, algorithms, edge cases, formulas, or anything you need..."
        spellcheck="false"
      >${activeNotepadTab === "global" ? escapeHtml(globalContent) : escapeHtml(problemContent)}</textarea>
    </div>

    <div class="lr-notepad-footer">
      <span class="lr-notepad-counts" id="lr-notepad-counts">LINES: 1 \u2022 CHARS: 0</span>
      <div class="lr-notepad-footer-actions">
        <button class="lr-btn lr-btn-secondary" id="lr-notepad-copy-btn" style="padding:4px 8px;font-size:7px;">COPY</button>
        <button class="lr-btn lr-btn-secondary" id="lr-notepad-clear-btn" style="padding:4px 8px;font-size:7px;color:#ff5555;">CLEAR</button>
      </div>
    </div>
  `;
    appendToPage(modal);
    currentNotepadModal = modal;
    const textarea = modal.querySelector("#lr-notepad-input");
    const statusBadge = modal.querySelector("#lr-notepad-status");
    const countsSpan = modal.querySelector("#lr-notepad-counts");
    const closeBtn = modal.querySelector("#lr-notepad-close");
    const copyBtn = modal.querySelector("#lr-notepad-copy-btn");
    const clearBtn = modal.querySelector("#lr-notepad-clear-btn");
    const dragHandle = modal.querySelector("#lr-notepad-drag-handle");
    const tabButtons = modal.querySelectorAll(".lr-notepad-tab-btn");
    function updateCounts() {
      const val = textarea.value;
      const lines = val ? val.split("\n").length : 1;
      const chars = val.length;
      countsSpan.textContent = `LINES: ${lines} \u2022 CHARS: ${chars}`;
    }
    updateCounts();
    textarea.focus();
    setupModalDrag(modal, dragHandle);
    let typingKeystrokes = 0;
    textarea.addEventListener("input", () => {
      updateCounts();
      statusBadge.textContent = "SAVING...";
      statusBadge.classList.add("saving");
      typingKeystrokes++;
      if (typingKeystrokes % 75 === 0 && Math.random() < 0.35) {
        triggerRandomVisualEasterEgg(modal);
      }
      const lower = textarea.value.toLowerCase();
      if (lower.includes("bankai")) {
        applyNotepadTheme(modal, "theme-ichigo-bankai");
      } else if (lower.includes("kamehameha")) {
        executeScreenAttack("kamehameha");
      } else if (lower.includes("chidori")) {
        executeScreenAttack("chidori");
      } else if (lower.includes("dimension slash") || lower.includes("yami")) {
        executeScreenAttack("dimension-slash");
      } else if (lower.includes("za warudo") || lower.includes("toki wo tomare")) {
        executeScreenAttack("za-warudo");
      } else if (lower.includes("megiddo")) {
        executeScreenAttack("megiddo");
      } else if (lower.includes("super saiyan")) {
        applyNotepadTheme(modal, "theme-super-saiyan");
      } else if (lower.includes("kurama") || lower.includes("nine tails")) {
        applyNotepadTheme(modal, "theme-nine-tails");
      } else if (lower.includes("slime") || lower.includes("rimuru")) {
        applyNotepadTheme(modal, "theme-rimuru-slime");
      } else if (lower.includes("wicked phase") || lower.includes("iruma")) {
        applyNotepadTheme(modal, "theme-iruma-wicked");
      } else if (lower.includes("stone cannon") || lower.includes("rudeus")) {
        executeScreenAttack("mushoku-stone-cannon");
      }
      if (notepadSaveTimeout) clearTimeout(notepadSaveTimeout);
      notepadSaveTimeout = setTimeout(async () => {
        const text = textarea.value;
        if (activeNotepadTab === "global") {
          await saveNotepad({ content: text });
        } else if (slug) {
          await updateProblemNotes(slug, text);
        }
        statusBadge.textContent = "SAVED \u{1F4BE}";
        statusBadge.classList.remove("saving");
      }, 300);
    });
    tabButtons.forEach((btn) => {
      btn.addEventListener("click", async () => {
        const targetTab = btn.getAttribute("data-tab");
        if (targetTab === activeNotepadTab) return;
        const currentText = textarea.value;
        if (activeNotepadTab === "global") {
          await saveNotepad({ content: currentText });
        } else if (slug) {
          await updateProblemNotes(slug, currentText);
        }
        activeNotepadTab = targetTab;
        tabButtons.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        if (activeNotepadTab === "global") {
          const freshNotepad = await getNotepad();
          textarea.value = freshNotepad?.content || "";
        } else if (slug) {
          const freshProblem = await getProblem(slug);
          textarea.value = freshProblem?.notes || "";
        }
        updateCounts();
        textarea.focus();
      });
    });
    copyBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(textarea.value);
        copyBtn.textContent = "COPIED! \u{1F4CB}";
        setTimeout(() => {
          copyBtn.textContent = "COPY";
        }, 1500);
      } catch {
        textarea.select();
        document.execCommand("copy");
        copyBtn.textContent = "COPIED! \u{1F4CB}";
        setTimeout(() => {
          copyBtn.textContent = "COPY";
        }, 1500);
      }
    });
    clearBtn.addEventListener("click", async () => {
      if (window.confirm("Clear all notes in this tab?")) {
        textarea.value = "";
        updateCounts();
        if (activeNotepadTab === "global") {
          await saveNotepad({ content: "" });
        } else if (slug) {
          await updateProblemNotes(slug, "");
        }
        statusBadge.textContent = "SAVED \u{1F4BE}";
        statusBadge.classList.remove("saving");
      }
    });
    closeBtn.addEventListener("click", () => {
      modal.remove();
      currentNotepadModal = null;
    });
    function onKeyDown(e) {
      if (e.key === "Escape") {
        if (currentNotepadModal) {
          currentNotepadModal.remove();
          currentNotepadModal = null;
          document.removeEventListener("keydown", onKeyDown);
        }
      }
    }
    document.addEventListener("keydown", onKeyDown);
  }
  function setupModalDrag(modal, handle) {
    let isDragging = false;
    let startX = 0;
    let startY = 0;
    let shiftX = 0;
    let shiftY = 0;
    handle.addEventListener("mousedown", (e) => {
      if (e.target.closest("button")) return;
      isDragging = true;
      startX = e.clientX;
      startY = e.clientY;
      const rect = modal.getBoundingClientRect();
      shiftX = e.clientX - rect.left;
      shiftY = e.clientY - rect.top;
      function onMouseMove(ev) {
        if (!isDragging) return;
        let newLeft = ev.clientX - shiftX;
        let newTop = ev.clientY - shiftY;
        const maxLeft = window.innerWidth - modal.offsetWidth - 10;
        const maxTop = window.innerHeight - modal.offsetHeight - 10;
        newLeft = Math.max(10, Math.min(maxLeft, newLeft));
        newTop = Math.max(10, Math.min(maxTop, newTop));
        modal.style.left = `${newLeft}px`;
        modal.style.top = `${newTop}px`;
        modal.style.right = "auto";
      }
      function onMouseUp() {
        isDragging = false;
        document.removeEventListener("mousemove", onMouseMove);
        document.removeEventListener("mouseup", onMouseUp);
      }
      document.addEventListener("mousemove", onMouseMove);
      document.addEventListener("mouseup", onMouseUp);
    });
  }
  function initAmbientEasterEggs() {
    const konamiHandler = createKonamiTracker(() => {
      executeScreenAttack();
    });
    window.addEventListener("keydown", (e) => {
      konamiHandler(e.key);
    });
    function scheduleNextAmbientEgg() {
      const delay = Math.floor(75e3 + Math.random() * 135e3);
      setTimeout(() => {
        if (Math.random() < 0.7) {
          triggerRandomVisualEasterEgg(currentNotepadModal);
        }
        scheduleNextAmbientEgg();
      }, delay);
    }
    scheduleNextAmbientEgg();
    setTimeout(() => {
      if (Math.random() < 0.2) {
        triggerRandomVisualEasterEgg(currentNotepadModal);
      }
    }, 15e3);
  }
  function escapeHtml(str) {
    if (!str) return "";
    return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  injectNetworkInterceptor();
  setTimeout(initFloatingWidget, 1500);
  setTimeout(initDraggableNotepadButton, 1200);
  setTimeout(initAmbientEasterEggs, 2e3);
  window.addEventListener("popstate", () => {
    setTimeout(updateFloatingWidget, 1e3);
  });
})();
