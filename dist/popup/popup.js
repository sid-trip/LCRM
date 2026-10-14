(() => {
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
  function isOverdue(dueDate, referenceDate = /* @__PURE__ */ new Date()) {
    if (!dueDate) return false;
    const target = startOfDay(new Date(dueDate));
    const ref = startOfDay(referenceDate);
    return target.getTime() < ref.getTime();
  }
  function getDueCategory(dueDate, referenceDate = /* @__PURE__ */ new Date()) {
    if (!dueDate) return "upcoming";
    const target = startOfDay(new Date(dueDate)).getTime();
    const ref = startOfDay(referenceDate).getTime();
    const oneDayMs = 24 * 60 * 60 * 1e3;
    const diffDays = Math.round((target - ref) / oneDayMs);
    if (diffDays < 0) return "overdue";
    if (diffDays === 0) return "today";
    if (diffDays === 1) return "tomorrow";
    return "upcoming";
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
  function getForecast(problems = [], daysCount = 7, referenceDate = /* @__PURE__ */ new Date()) {
    const forecast = [];
    const ref = startOfDay(referenceDate);
    const oneDayMs = 24 * 60 * 60 * 1e3;
    for (let i = 0; i < daysCount; i++) {
      const dayDate = new Date(ref.getTime() + i * oneDayMs);
      const dayLabel = i === 0 ? "Today" : i === 1 ? "Tomorrow" : dayDate.toLocaleDateString(void 0, { weekday: "short", month: "short", day: "numeric" });
      forecast.push({
        dayIndex: i,
        date: dayDate.toISOString(),
        label: dayLabel,
        count: 0,
        problems: []
      });
    }
    for (const p of problems) {
      if (!p.nextReviewDate) continue;
      const target = startOfDay(new Date(p.nextReviewDate)).getTime();
      const diffDays = Math.round((target - ref.getTime()) / oneDayMs);
      if (diffDays <= 0) {
        forecast[0].count++;
        forecast[0].problems.push(p);
      } else if (diffDays < daysCount) {
        forecast[diffDays].count++;
        forecast[diffDays].problems.push(p);
      }
    }
    return forecast;
  }
  function calculateStreak(reviews = [], referenceDate = /* @__PURE__ */ new Date()) {
    if (!reviews || !reviews.length) return 0;
    const activeDays = new Set(
      reviews.map((r) => {
        const d = new Date(r.date || r.timestamp);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      })
    );
    const ref = startOfDay(referenceDate);
    const oneDayMs = 24 * 60 * 60 * 1e3;
    const todayStr = `${ref.getFullYear()}-${String(ref.getMonth() + 1).padStart(2, "0")}-${String(ref.getDate()).padStart(2, "0")}`;
    const yesterdayDate = new Date(ref.getTime() - oneDayMs);
    const yesterdayStr = `${yesterdayDate.getFullYear()}-${String(yesterdayDate.getMonth() + 1).padStart(2, "0")}-${String(yesterdayDate.getDate()).padStart(2, "0")}`;
    let currentCheck = activeDays.has(todayStr) ? ref : activeDays.has(yesterdayStr) ? yesterdayDate : null;
    if (!currentCheck) return 0;
    let streak = 0;
    while (true) {
      const checkStr = `${currentCheck.getFullYear()}-${String(currentCheck.getMonth() + 1).padStart(2, "0")}-${String(currentCheck.getDate()).padStart(2, "0")}`;
      if (activeDays.has(checkStr)) {
        streak++;
        currentCheck = new Date(currentCheck.getTime() - oneDayMs);
      } else {
        break;
      }
    }
    return streak;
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
  function reconstructScheduleFromHistory(pastDates = [], settings = DEFAULT_SETTINGS, defaultRating = RECALL_RATINGS.GOOD) {
    if (!pastDates || pastDates.length === 0) {
      return calculateNextReview({}, defaultRating, settings);
    }
    const sortedDates = pastDates.map((d) => new Date(d)).filter((d) => !isNaN(d.getTime())).sort((a, b) => a.getTime() - b.getTime());
    if (sortedDates.length === 0) {
      return calculateNextReview({}, defaultRating, settings);
    }
    let currentState = {};
    for (const date of sortedDates) {
      currentState = calculateNextReview(currentState, defaultRating, settings, date);
    }
    return currentState;
  }
  function disperseBacklog(problems = [], maxPerDay = 10, startDate = /* @__PURE__ */ new Date()) {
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
  async function checkLeetCodeSession() {
    if (typeof chrome !== "undefined" && chrome.cookies) {
      try {
        const cookie = await new Promise((resolve) => {
          chrome.cookies.get({ url: "https://leetcode.com", name: "LEETCODE_SESSION" }, resolve);
        });
        if (cookie && cookie.value) {
          const userInfo2 = await fetchCurrentUserInfo();
          return {
            loggedIn: true,
            username: userInfo2?.username || "LeetCode User"
          };
        }
      } catch {
      }
    }
    const userInfo = await fetchCurrentUserInfo();
    if (userInfo && userInfo.isSignedIn && userInfo.username) {
      return {
        loggedIn: true,
        username: userInfo.username
      };
    }
    return { loggedIn: false, username: null };
  }
  async function fetchSolvedProblemsViaGraphQLFallback() {
    const query = `
    query problemsetQuestionList($limit: Int!, $skip: Int!, $filters: QuestionListFilterInput) {
      problemsetQuestionList: questionList(
        limit: $limit
        skip: $skip
        filters: $filters
      ) {
        total: totalNum
        questions: data {
          frontendQuestionId: questionFrontendId
          title
          titleSlug
          difficulty
          status
        }
      }
    }
  `;
    const allProblems = [];
    let skip = 0;
    const limit = 100;
    let hasMore = true;
    while (hasMore) {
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
            variables: {
              limit,
              skip,
              filters: { status: "AC" }
            }
          })
        });
        if (!response.ok) break;
        const json = await response.json();
        const data = json?.data?.problemsetQuestionList;
        const questions = data?.questions || [];
        if (questions.length === 0) break;
        for (const q of questions) {
          if (q && q.titleSlug) {
            allProblems.push({
              slug: q.titleSlug,
              title: q.title || q.titleSlug,
              frontendId: String(q.frontendQuestionId || "?"),
              difficulty: q.difficulty || "Medium",
              url: `https://leetcode.com/problems/${q.titleSlug}/`,
              totalAcs: 1
            });
          }
        }
        skip += limit;
        if (skip >= (data?.total || 0) || questions.length < limit) {
          hasMore = false;
        }
      } catch {
        break;
      }
    }
    return allProblems;
  }
  async function fetchAllSolvedProblemsFromSession() {
    const userInfo = await fetchCurrentUserInfo();
    try {
      const response = await fetch("https://leetcode.com/api/problems/all/", {
        method: "GET",
        credentials: "include",
        headers: {
          "Accept": "application/json"
        }
      });
      if (response.ok) {
        const data = await response.json();
        const username = data?.user_name || userInfo?.username;
        if (username) {
          const statPairs = Array.isArray(data?.stat_status_pairs) ? data.stat_status_pairs : [];
          const solvedList = [];
          for (const item of statPairs) {
            if (item && item.status === "ac" && item.stat) {
              const slug = item.stat.question__title_slug;
              if (!slug) continue;
              const level = item.difficulty?.level;
              const difficulty = level === 1 ? "Easy" : level === 3 ? "Hard" : "Medium";
              solvedList.push({
                slug,
                title: item.stat.question__title || slug,
                frontendId: String(item.stat.frontend_question_id || item.stat.question_id || "?"),
                difficulty,
                url: `https://leetcode.com/problems/${slug}/`,
                totalAcs: item.stat.total_acs || 0
              });
            }
          }
          if (solvedList.length > 0 || data.num_solved !== void 0 && data.num_solved === 0) {
            return {
              username,
              numSolved: data.num_solved !== void 0 ? data.num_solved : solvedList.length,
              solvedProblems: solvedList
            };
          }
        }
      }
    } catch (err) {
      console.warn("[LeetRecall] api/problems/all/ failed, attempting GraphQL fallback:", err);
    }
    if (userInfo && userInfo.isSignedIn && userInfo.username) {
      const solvedList = await fetchSolvedProblemsViaGraphQLFallback();
      return {
        username: userInfo.username,
        numSolved: solvedList.length,
        solvedProblems: solvedList
      };
    }
    throw new Error("Not logged into LeetCode. Please log into leetcode.com in your browser first!");
  }
  async function fetchUserSubmissionHistory(maxPages = 15, pageSize = 50) {
    const query = `
    query submissionList($offset: Int!, $limit: Int!, $lastKey: String) {
      submissionList(offset: $offset, limit: $limit, lastKey: $lastKey) {
        lastKey
        hasNext
        submissions {
          id
          statusDisplay
          lang
          runtime
          timestamp
          url
          title
          titleSlug
        }
      }
    }
  `;
    const map = /* @__PURE__ */ new Map();
    let offset = 0;
    let lastKey = null;
    for (let page = 0; page < maxPages; page++) {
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
            variables: { offset, limit: pageSize, lastKey }
          })
        });
        if (!response.ok) break;
        const json = await response.json();
        const listData = json?.data?.submissionList;
        if (!listData || !Array.isArray(listData.submissions) || listData.submissions.length === 0) {
          break;
        }
        for (const sub of listData.submissions) {
          if (!sub || sub.statusDisplay !== "Accepted" && sub.statusDisplay !== "ac") {
            continue;
          }
          let slug = sub.titleSlug;
          if (!slug && sub.url) {
            slug = parseSlugFromUrl(sub.url);
          }
          if (!slug) continue;
          slug = slug.toLowerCase();
          const ts = parseInt(sub.timestamp, 10);
          const iso = !isNaN(ts) ? new Date(ts * 1e3).toISOString() : (/* @__PURE__ */ new Date()).toISOString();
          if (!map.has(slug)) {
            map.set(slug, []);
          }
          map.get(slug).push(iso);
        }
        if (!listData.hasNext) break;
        lastKey = listData.lastKey || null;
        offset += pageSize;
      } catch {
        break;
      }
    }
    return map;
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
  async function getAllProblemsList() {
    const problemsMap = await getProblems();
    return Object.values(problemsMap);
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
  async function getRestDayStatus(referenceDate = /* @__PURE__ */ new Date()) {
    const settings = await getSettings();
    const enabled = settings.dynamicRestDaysEnabled !== false;
    const quota = settings.maxDailyReviews !== void 0 ? settings.maxDailyReviews : 10;
    const windowDays = settings.restDayWindowDays || 3;
    const target3Day = quota * windowDays;
    const threshold = settings.restDayThresholdCount !== void 0 ? settings.restDayThresholdCount : Math.round(target3Day * 0.67);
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
    const oneDayMs = 24 * 60 * 60 * 1e3;
    const windowStart = ref.getTime() - windowDays * oneDayMs;
    const windowEnd = ref.getTime();
    const history = await getReviewHistory();
    let solvedInWindow = 0;
    for (const r of history) {
      const t = new Date(r.date || r.timestamp).getTime();
      if (t >= windowStart && t < windowEnd) {
        solvedInWindow++;
      }
    }
    const earnedRestDay = solvedInWindow >= threshold;
    const percentage = target3Day > 0 ? Math.round(solvedInWindow / target3Day * 100) : 0;
    const session = await getFromStorage(STORAGE_KEYS.DAILY_SESSION);
    const todayStr = `${ref.getFullYear()}-${String(ref.getMonth() + 1).padStart(2, "0")}-${String(ref.getDate()).padStart(2, "0")}`;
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
  async function unlockRestDay(referenceDate = /* @__PURE__ */ new Date()) {
    const ref = startOfDay(referenceDate);
    const todayStr = `${ref.getFullYear()}-${String(ref.getMonth() + 1).padStart(2, "0")}-${String(ref.getDate()).padStart(2, "0")}`;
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
  async function getDailySession(referenceDate = /* @__PURE__ */ new Date(), forceUnlock = false) {
    const ref = startOfDay(referenceDate);
    const todayStr = `${ref.getFullYear()}-${String(ref.getMonth() + 1).padStart(2, "0")}-${String(ref.getDate()).padStart(2, "0")}`;
    const settings = await getSettings();
    const quota = settings?.maxDailyReviews !== void 0 ? settings.maxDailyReviews : 10;
    const problemsMap = await getProblems();
    const allProblems = Object.values(problemsMap);
    let session = await getFromStorage(STORAGE_KEYS.DAILY_SESSION);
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
    if (session && session.date === todayStr && Array.isArray(session.slugs) && !session.isRestDay && (session.isGenerated || session.slugs.length > 0)) {
      const validSlugs = session.slugs.filter((slug) => Boolean(problemsMap[slug]));
      const activeProblems2 = [];
      const completedProblems2 = [];
      for (const slug of validSlugs) {
        const prob = problemsMap[slug];
        if (isReviewedToday(prob, referenceDate)) {
          completedProblems2.push(prob);
        } else {
          activeProblems2.push(prob);
        }
      }
      return {
        date: todayStr,
        quota,
        sessionSlugs: validSlugs,
        activeProblems: activeProblems2,
        completedProblems: completedProblems2,
        isRestDay: false,
        restStatus
      };
    }
    const rolloverSlugs = [];
    const candidateRolloverSet = /* @__PURE__ */ new Set();
    const prevDate = session && session.date && session.date !== todayStr ? /* @__PURE__ */ new Date(session.date + "T12:00:00Z") : null;
    if (session && session.date !== todayStr && Array.isArray(session.slugs)) {
      for (const slug of session.slugs) {
        const prob = problemsMap[slug];
        if (!prob) continue;
        const wasReviewedInPrev = prevDate ? isReviewedToday(prob, prevDate) : false;
        const isReviewedNow = isReviewedToday(prob, referenceDate);
        if (!wasReviewedInPrev && !isReviewedNow && isDue(prob.nextReviewDate, referenceDate)) {
          if (!candidateRolloverSet.has(slug)) {
            candidateRolloverSet.add(slug);
            rolloverSlugs.push(slug);
          }
        }
      }
    }
    const allOverdue = allProblems.filter((p) => isOverdue(p.nextReviewDate, referenceDate) && !isReviewedToday(p, referenceDate) && !candidateRolloverSet.has(p.slug)).sort((a, b) => {
      const timeDiff = new Date(a.nextReviewDate).getTime() - new Date(b.nextReviewDate).getTime();
      if (timeDiff !== 0) return timeDiff;
      return (a.repetitions || 0) - (b.repetitions || 0);
    });
    for (const p of allOverdue) {
      if (rolloverSlugs.length >= quota) break;
      candidateRolloverSet.add(p.slug);
      rolloverSlugs.push(p.slug);
    }
    const cappedRolloverSlugs = rolloverSlugs.slice(0, quota);
    const slotsLeft = Math.max(0, quota - cappedRolloverSlugs.length);
    const newerSlugs = [];
    if (slotsLeft > 0) {
      const dueTodayCandidates = allProblems.filter((p) => isDue(p.nextReviewDate, referenceDate) && !candidateRolloverSet.has(p.slug) && !isReviewedToday(p, referenceDate)).sort((a, b) => {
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
    const newSessionData = {
      date: todayStr,
      quota,
      slugs: finalSessionSlugs,
      rolloverSlugs: cappedRolloverSlugs,
      isRestDay: false,
      isGenerated: true,
      manuallyUnlocked: Boolean(forceUnlock || session && session.manuallyUnlocked)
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
  async function addExtraQuestsToDailySession(count = 5, referenceDate = /* @__PURE__ */ new Date()) {
    const session = await getDailySession(referenceDate);
    const problemsMap = await getProblems();
    const allProblems = Object.values(problemsMap);
    const existingSet = new Set(session.sessionSlugs);
    const nextDue = allProblems.filter((p) => isDue(p.nextReviewDate, referenceDate) && !existingSet.has(p.slug) && !isReviewedToday(p, referenceDate)).sort((a, b) => new Date(a.nextReviewDate).getTime() - new Date(b.nextReviewDate).getTime()).slice(0, count);
    if (nextDue.length > 0) {
      const newSlugs = [...session.sessionSlugs, ...nextDue.map((p) => p.slug)];
      const storedSession = await getFromStorage(STORAGE_KEYS.DAILY_SESSION);
      if (storedSession) {
        storedSession.slugs = newSlugs;
        await setToStorage(STORAGE_KEYS.DAILY_SESSION, storedSession);
        notifyBackgroundUpdate();
      }
    }
    return getDailySession(referenceDate);
  }
  async function getDueProblems(referenceDate = /* @__PURE__ */ new Date(), applyLimit = true) {
    if (applyLimit) {
      const session = await getDailySession(referenceDate);
      return session.activeProblems;
    }
    const problemsList = await getAllProblemsList();
    return problemsList.filter((p) => isDue(p.nextReviewDate, referenceDate)).sort((a, b) => new Date(a.nextReviewDate).getTime() - new Date(b.nextReviewDate).getTime());
  }
  async function getTotalDueCount(referenceDate = /* @__PURE__ */ new Date()) {
    const problemsList = await getAllProblemsList();
    return problemsList.filter((p) => isDue(p.nextReviewDate, referenceDate) && !isReviewedToday(p, referenceDate)).length;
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
  async function getHeatmapData(weeksCount = 16, referenceDate = /* @__PURE__ */ new Date()) {
    const ref = startOfDay(referenceDate);
    const oneDayMs = 24 * 60 * 60 * 1e3;
    const history = await getReviewHistory();
    const reviewsByDate = /* @__PURE__ */ new Map();
    const firstSeenBySlug = /* @__PURE__ */ new Map();
    const sortedHistory = [...history].sort((a, b) => new Date(a.date || a.timestamp).getTime() - new Date(b.date || b.timestamp).getTime());
    for (const item of sortedHistory) {
      const slug = (item.slug || "").toLowerCase();
      const itemDate = new Date(item.date || item.timestamp);
      const dStr = `${itemDate.getFullYear()}-${String(itemDate.getMonth() + 1).padStart(2, "0")}-${String(itemDate.getDate()).padStart(2, "0")}`;
      let isRev = item.isRevision;
      if (isRev === void 0) {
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
        frontendId: item.frontendId || "?",
        difficulty: item.difficulty || "Medium",
        rating: item.rating,
        ratingLabel: item.ratingLabel || (item.rating === 1 ? "Again" : item.rating === 2 ? "Hard" : item.rating === 3 ? "Good" : "Easy"),
        isRevision: Boolean(isRev)
      });
    }
    const currentDayOfWeek = ref.getDay();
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
      const dStr = `${dayDate.getFullYear()}-${String(dayDate.getMonth() + 1).padStart(2, "0")}-${String(dayDate.getDate()).padStart(2, "0")}`;
      const dayProblems = reviewsByDate.get(dStr) || [];
      const revCount = dayProblems.filter((p) => p.isRevision).length;
      const newCount = dayProblems.filter((p) => !p.isRevision).length;
      totalRevisions += revCount;
      totalNew += newCount;
      let level = 0;
      if (revCount >= 8) level = 4;
      else if (revCount >= 5) level = 3;
      else if (revCount >= 3) level = 2;
      else if (revCount >= 1) level = 1;
      const dayObj = {
        date: dStr,
        dateFormatted: dayDate.toLocaleDateString(void 0, { month: "short", day: "numeric", year: "numeric" }),
        dayOfWeek: dayDate.getDay(),
        isToday: dStr === `${ref.getFullYear()}-${String(ref.getMonth() + 1).padStart(2, "0")}-${String(ref.getDate()).padStart(2, "0")}`,
        isFuture: dayDate.getTime() > ref.getTime(),
        level,
        revisionCount: revCount,
        newCount,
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
  async function syncAuthenticatedAccount(onProgress = null) {
    if (onProgress) {
      onProgress({ stage: "CONNECTING", message: "Detecting logged-in LeetCode session..." });
    }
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
        stage: "FETCHING_DATES",
        total: solvedProblems.length,
        username,
        message: `Found ${solvedProblems.length} solved problems for [${username}]. Syncing timestamps...`
      });
    }
    let submissionsBySlug = /* @__PURE__ */ new Map();
    try {
      submissionsBySlug = await fetchUserSubmissionHistory(15, 50);
    } catch (err) {
      console.warn("[LeetRecall] Could not fetch detailed submission timestamps:", err);
    }
    const settings = await getSettings();
    const defaultRating = settings.defaultRecallRating || RECALL_RATINGS.GOOD;
    const updatedList = [];
    const existingMap = await getProblems();
    let count = 0;
    for (const prob of solvedProblems) {
      count++;
      const slug = prob.slug.toLowerCase();
      const existing = existingMap[slug];
      const fetchedDates = submissionsBySlug.get(slug) || [];
      const allDates = Array.from(/* @__PURE__ */ new Set([
        ...existing?.pastSolveDates || [],
        ...fetchedDates
      ]));
      const srsState = reconstructScheduleFromHistory(allDates, settings, defaultRating);
      const problemToSave = {
        ...existing || {},
        slug,
        title: prob.title,
        frontendId: prob.frontendId,
        difficulty: prob.difficulty,
        topicTags: existing?.topicTags || [],
        url: prob.url,
        pastSolveDates: allDates.length > 0 ? allDates : [(/* @__PURE__ */ new Date()).toISOString()],
        ...srsState
      };
      existingMap[slug] = problemToSave;
      updatedList.push(problemToSave);
      if (onProgress && (count % 25 === 0 || count === solvedProblems.length)) {
        onProgress({
          stage: "SAVING",
          current: count,
          total: solvedProblems.length,
          username,
          message: `Importing ${count} / ${solvedProblems.length} quests...`
        });
      }
    }
    const maxDaily = settings.maxDailyReviews || 10;
    disperseBacklog(updatedList, maxDaily);
    for (const p of updatedList) {
      existingMap[p.slug] = p;
    }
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
  async function getStats(referenceDate = /* @__PURE__ */ new Date()) {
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
      if (p.difficulty && difficultyCounts[p.difficulty] !== void 0) {
        difficultyCounts[p.difficulty]++;
      }
      const status = p.status || "learning";
      if (statusCounts[status] !== void 0) {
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
      restStatus: session.restStatus || await getRestDayStatus(referenceDate),
      totalDueCount,
      streak,
      totalReviews: reviews.length,
      difficultyCounts,
      statusCounts
    };
  }
  async function exportData() {
    const problems = await getProblems();
    const settings = await getSettings();
    const reviews = await getReviewHistory();
    const dailySession = await getFromStorage(STORAGE_KEYS.DAILY_SESSION);
    const notepad = await getNotepad();
    return JSON.stringify({
      version: "1.0.0",
      exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
      problems,
      settings,
      reviews,
      dailySession,
      notepad
    }, null, 2);
  }
  async function importData(jsonString) {
    try {
      const data = typeof jsonString === "string" ? JSON.parse(jsonString) : jsonString;
      if (!data || typeof data !== "object") {
        throw new Error("Invalid JSON format");
      }
      if (data.problems && typeof data.problems === "object") {
        await setToStorage(STORAGE_KEYS.PROBLEMS, data.problems);
      }
      if (data.settings && typeof data.settings === "object") {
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
      if (data.notepad && typeof data.notepad === "object") {
        await setToStorage(STORAGE_KEYS.NOTEPAD, data.notepad);
      }
      notifyBackgroundUpdate();
      return true;
    } catch (error) {
      console.error("[LeetRecall] Failed to import data:", error);
      throw error;
    }
  }
  async function clearAllData() {
    await setToStorage(STORAGE_KEYS.PROBLEMS, {});
    await setToStorage(STORAGE_KEYS.REVIEWS, []);
    await setToStorage(STORAGE_KEYS.SETTINGS, { ...DEFAULT_SETTINGS });
    await setToStorage(STORAGE_KEYS.DAILY_SESSION, null);
    await setToStorage(STORAGE_KEYS.NOTEPAD, { content: "", updatedAt: null });
    notifyBackgroundUpdate();
  }
  async function redisperseExistingBacklog(maxDaily = 10) {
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

  // src/popup/popup.js
  var currentSettings = null;
  var allProblemsCache = [];
  var currentFilter = "all";
  var currentSearch = "";
  document.addEventListener("DOMContentLoaded", async () => {
    currentSettings = await getSettings();
    initPixelTabs();
    initNewQuestForm();
    initHistorySync();
    initArchiveControls();
    initConfigTab();
    initPopupNotepad();
    await refreshHudAndViews();
  });
  function initPixelTabs() {
    const tabs = document.querySelectorAll(".pixel-tab");
    tabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        tabs.forEach((t) => t.classList.remove("active"));
        document.querySelectorAll(".pixel-tab-panel").forEach((p) => p.classList.remove("active"));
        tab.classList.add("active");
        const targetId = tab.getAttribute("data-tab");
        const targetPanel = document.getElementById(targetId);
        if (targetPanel) targetPanel.classList.add("active");
        if (targetId === "tab-all") renderArchiveList();
        if (targetId === "tab-stats") {
          renderStatsView();
          renderHeatmapView();
        }
        if (targetId === "tab-due") renderDueQuests();
      });
    });
    document.getElementById("btn-browse-all")?.addEventListener("click", () => {
      document.querySelector('.pixel-tab[data-tab="tab-all"]')?.click();
    });
    const handleDisperse = async () => {
      const max = currentSettings?.maxDailyReviews || 10;
      if (confirm(`\u26A1 Re-disperse overdue backlog evenly across upcoming days (${max} quests / day)?`)) {
        await redisperseExistingBacklog(max);
        alert(`\u2605 BACKLOG DISPERSED! Quests spaced out into ${max} per day. \u2605`);
        await refreshHudAndViews();
      }
    };
    document.getElementById("btn-quick-disperse")?.addEventListener("click", handleDisperse);
    document.getElementById("cfg-btn-disperse")?.addEventListener("click", handleDisperse);
    document.getElementById("btn-pull-extra")?.addEventListener("click", async () => {
      await addExtraQuestsToDailySession(5);
      await refreshHudAndViews();
    });
    document.getElementById("btn-rest-unlock")?.addEventListener("click", async () => {
      await unlockRestDay();
      alert("\u2605 REST DAY OVERRIDDEN! Today's practice quests are unlocked. \u2605");
      await refreshHudAndViews();
    });
  }
  async function refreshHudAndViews() {
    const stats = await getStats();
    const dueCountEl = document.getElementById("hud-due-count");
    const streakEl = document.getElementById("hud-streak");
    const tabPillEl = document.getElementById("tab-pill-count");
    const dueBadge = document.getElementById("hud-due-badge");
    if (dueCountEl) dueCountEl.textContent = stats.dueTodayCount;
    if (streakEl) streakEl.textContent = stats.streak;
    if (tabPillEl) tabPillEl.textContent = stats.dueTodayCount;
    if (dueBadge) {
      if (stats.dueTodayCount > 0) dueBadge.classList.add("has-due");
      else dueBadge.classList.remove("has-due");
    }
    const restBox = document.getElementById("due-rest-box");
    const restDesc = document.getElementById("due-rest-desc");
    if (stats.isRestDay) {
      if (restBox) {
        restBox.style.display = "block";
        if (restDesc) {
          restDesc.innerHTML = `You solved <b>${stats.restStatus?.solvedInWindow || 0} / ${stats.restStatus?.targetInWindow || 30} quests</b> in the past ${stats.restStatus?.windowDays || 3} days.<br>Your brain stats are resting. Streak is 100% protected!`;
        }
      }
    } else {
      if (restBox) restBox.style.display = "none";
    }
    const momentumText = document.getElementById("stats-momentum-text");
    const momentumPct = document.getElementById("stats-momentum-pct");
    const momentumBar = document.getElementById("stats-momentum-bar");
    const momentumBadge = document.getElementById("stats-momentum-badge");
    const momentumDesc = document.getElementById("stats-momentum-desc");
    if (stats.restStatus) {
      const rs = stats.restStatus;
      if (momentumText) momentumText.textContent = `SOLVED ${rs.solvedInWindow} / ${rs.targetInWindow} IN PAST ${rs.windowDays} DAYS`;
      if (momentumPct) momentumPct.textContent = `${rs.percentage}%`;
      if (momentumBar) momentumBar.style.width = `${Math.min(100, rs.percentage)}%`;
      if (momentumBadge) {
        if (stats.isRestDay) {
          momentumBadge.textContent = "[REST DAY]";
          momentumBadge.className = "pixel-badge hard";
        } else if (rs.earnedRestDay) {
          momentumBadge.textContent = "[REST EARNED]";
          momentumBadge.className = "pixel-badge easy";
        } else {
          momentumBadge.textContent = "[ACTIVE]";
          momentumBadge.className = "pixel-badge medium";
        }
      }
      if (momentumDesc) {
        if (stats.isRestDay) {
          momentumDesc.textContent = '\u{1F6CC} Rest Day active today! Relax or click "Practice Anyway" to unlock quests.';
        } else if (rs.earnedRestDay) {
          momentumDesc.textContent = "\u2605 20+ quests solved in 3 days! Rest day unlocked for today.";
        } else {
          const needed = Math.max(0, rs.threshold - rs.solvedInWindow);
          momentumDesc.textContent = `Solve ${needed} more quest${needed === 1 ? "" : "s"} in the 3-day window to earn a Rest Day!`;
        }
      }
    }
    const quotaHeader = document.getElementById("due-quota-header");
    const quotaText = document.getElementById("due-quota-text");
    const backlogBadge = document.getElementById("due-backlog-badge");
    const disperseRow = document.getElementById("due-disperse-row");
    const sessionTotal = stats.sessionTotal || stats.dueTodayCount;
    const sessionCompleted = stats.sessionCompleted || 0;
    const totalDue = stats.totalDueCount !== void 0 ? stats.totalDueCount : stats.dueTodayCount;
    const backlogCount = Math.max(0, totalDue - stats.dueTodayCount);
    if (quotaHeader) {
      if (!stats.isRestDay && (sessionTotal > 0 || stats.dueTodayCount > 0)) {
        quotaHeader.style.display = "block";
        if (quotaText) {
          quotaText.textContent = `\u2694\uFE0F TODAY'S RAID: ${sessionCompleted}/${sessionTotal} CLEARED (${stats.dueTodayCount} LEFT)`;
        }
        if (backlogBadge) {
          if (backlogCount > 0) {
            backlogBadge.style.display = "inline-block";
            backlogBadge.textContent = `${backlogCount} IN RESERVE`;
          } else {
            backlogBadge.style.display = "none";
          }
        }
        if (disperseRow) {
          disperseRow.style.display = backlogCount > 0 ? "block" : "none";
        }
      } else {
        quotaHeader.style.display = "none";
      }
    }
    const targetDaily = currentSettings?.targetDailyReviews || 5;
    const completedToday = Math.max(0, (stats.totalReviews || 0) % targetDaily);
    const expPercent = Math.min(100, Math.round(completedToday / targetDaily * 100));
    const expFill = document.getElementById("hud-exp-fill");
    const expRatio = document.getElementById("hud-exp-ratio");
    if (expFill) expFill.style.width = `${expPercent}%`;
    if (expRatio) expRatio.textContent = `${completedToday}/${targetDaily}`;
    await renderDueQuests(stats);
  }
  async function renderDueQuests(stats = null) {
    const container = document.getElementById("due-quest-list");
    const emptyBox = document.getElementById("due-empty-box");
    const emptyDesc = document.getElementById("due-empty-desc");
    const pullExtraBtn = document.getElementById("btn-pull-extra");
    const restBox = document.getElementById("due-rest-box");
    if (!container || !emptyBox) return;
    const currentStats = stats || await getStats();
    if (currentStats.isRestDay) {
      container.innerHTML = "";
      emptyBox.style.display = "none";
      if (restBox) restBox.style.display = "block";
      return;
    }
    const dueProblems = await getDueProblems();
    if (dueProblems.length === 0) {
      container.innerHTML = "";
      emptyBox.style.display = "block";
      if (currentStats.sessionTotal > 0 && currentStats.sessionCompleted >= currentStats.sessionTotal) {
        if (emptyDesc) {
          emptyDesc.innerHTML = `\u2605 RAID CLEARED! All ${currentStats.sessionTotal} quests completed today.<br>Your brain stats leveled up!`;
        }
      } else if (emptyDesc) {
        emptyDesc.innerHTML = `All daily LeetCode reviews completed.<br>Your brain stats leveled up!`;
      }
      if (pullExtraBtn) {
        pullExtraBtn.style.display = currentStats.totalDueCount > 0 ? "block" : "none";
      }
      return;
    }
    if (pullExtraBtn) pullExtraBtn.style.display = "none";
    emptyBox.style.display = "none";
    container.innerHTML = "";
    for (const p of dueProblems) {
      const card = document.createElement("div");
      card.className = "quest-card";
      card.id = `quest-${p.slug}`;
      const diff = p.difficulty || "Medium";
      const diffClass = diff.toLowerCase();
      const monsterName = diff === "Easy" ? "SLIME" : diff === "Hard" ? "DRAGON" : "GOBLIN";
      const dueCategory = getDueCategory(p.nextReviewDate);
      const dueText = formatRelative(p.nextReviewDate);
      const previews = getSchedulePreview(p, currentSettings);
      card.innerHTML = `
      <div class="quest-card-top">
        <a class="quest-title-link" href="${p.url || `https://leetcode.com/problems/${p.slug}/`}" target="_blank">
          ${p.frontendId !== "?" ? `#${p.frontendId} ` : ""}${escapeHtml(p.title)} \u2197
        </a>
        <span class="pixel-badge ${diffClass}">[${monsterName}]</span>
      </div>

      <div class="quest-meta-line">
        <span class="quest-due-tag ${dueCategory}">\u2605 ${escapeHtml(dueText).toUpperCase()}</span>
        <span>STAGE #${(p.repetitions || 0) + 1} \u2022 LAST: ${p.interval || 0}d</span>
      </div>

      ${p.pastSolveDates && p.pastSolveDates.length ? `
        <div style="font-size:11px;color:#f1fa8c;margin-bottom:6px;font-family:'VT323',monospace;letter-spacing:1px;">
          \u{1F4C5} SOLVED ${p.pastSolveDates.length}X (${p.pastSolveDates.slice(-3).map((d) => formatDate(d)).join(", ")})
        </div>
      ` : ""}

      ${p.notes ? `<div style="font-size:12px;color:#a9b1d6;font-style:italic;">&gt; ${escapeHtml(p.notes)}</div>` : ""}

      <div class="quest-actions-grid">
        <button class="px-rate-btn btn-again" data-slug="${p.slug}" data-rating="1">
          <span>\u{1F480} AGAIN</span>
          <small>${previews[1]?.label || "1d"}</small>
        </button>
        <button class="px-rate-btn btn-hard" data-slug="${p.slug}" data-rating="2">
          <span>\u2694\uFE0F HARD</span>
          <small>${previews[2]?.label || "2d"}</small>
        </button>
        <button class="px-rate-btn btn-good" data-slug="${p.slug}" data-rating="3">
          <span>\u{1F6E1}\uFE0F GOOD</span>
          <small>${previews[3]?.label || "4d"}</small>
        </button>
        <button class="px-rate-btn btn-easy" data-slug="${p.slug}" data-rating="4">
          <span>\u2B50 EASY</span>
          <small>${previews[4]?.label || "8d"}</small>
        </button>
      </div>
    `;
      card.querySelectorAll(".px-rate-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const rating = parseInt(btn.getAttribute("data-rating") || "3", 10);
          card.classList.add("solved-anim");
          await logReview({ slug: p.slug, rating });
          setTimeout(async () => {
            await refreshHudAndViews();
          }, 180);
        });
      });
      container.appendChild(card);
    }
  }
  async function renderArchiveList() {
    const container = document.getElementById("all-quest-list");
    const emptyBox = document.getElementById("all-empty-box");
    if (!container || !emptyBox) return;
    allProblemsCache = await getAllProblemsList();
    const filtered = allProblemsCache.filter((p) => {
      if (currentSearch) {
        const q = currentSearch.toLowerCase();
        const matchTitle = (p.title || "").toLowerCase().includes(q);
        const matchId = String(p.frontendId || "").includes(q);
        const matchTags = (p.topicTags || []).some((t) => t.toLowerCase().includes(q));
        if (!matchTitle && !matchId && !matchTags) return false;
      }
      if (currentFilter === "all") return true;
      if (currentFilter === "due") return getDueCategory(p.nextReviewDate) === "today" || getDueCategory(p.nextReviewDate) === "overdue";
      if (currentFilter === "mastered") return p.status === "mastered";
      if (currentFilter === "Easy" || currentFilter === "Medium" || currentFilter === "Hard") {
        return p.difficulty === currentFilter;
      }
      return true;
    });
    if (filtered.length === 0) {
      container.innerHTML = "";
      emptyBox.style.display = "block";
      return;
    }
    emptyBox.style.display = "none";
    container.innerHTML = "";
    for (const p of filtered) {
      const row = document.createElement("div");
      row.className = "archive-row";
      const diff = p.difficulty || "Medium";
      const diffClass = diff.toLowerCase();
      const dueCategory = getDueCategory(p.nextReviewDate);
      const dueText = formatRelative(p.nextReviewDate);
      row.innerHTML = `
      <div class="archive-row-top">
        <a class="quest-title-link" href="${p.url || `https://leetcode.com/problems/${p.slug}/`}" target="_blank">
          ${p.frontendId !== "?" ? `#${p.frontendId} ` : ""}${escapeHtml(p.title)} \u2197
        </a>
        <span class="pixel-badge ${diffClass}">${diff.toUpperCase()}</span>
      </div>
      <div class="archive-row-stats">
        <span class="quest-due-tag ${dueCategory}">NEXT: ${escapeHtml(dueText).toUpperCase()}</span>
        <span>INTERVAL: ${p.interval || 0}d \u2022 REPS: ${p.repetitions || 0}</span>
      </div>
      ${p.pastSolveDates && p.pastSolveDates.length ? `
        <div style="font-size:11px;color:#f1fa8c;margin-top:2px;font-family:'VT323',monospace;letter-spacing:1px;">
          \u{1F4C5} SOLVED: ${p.pastSolveDates.length}X (${p.pastSolveDates.slice(-2).map((d) => formatDate(d)).join(", ")})
        </div>
      ` : ""}
      ${p.notes ? `<div style="font-size:12px;color:#a9b1d6;font-style:italic;">&gt; ${escapeHtml(p.notes)}</div>` : ""}
    `;
      container.appendChild(row);
    }
  }
  function initArchiveControls() {
    const searchInput = document.getElementById("all-search-input");
    searchInput?.addEventListener("input", (e) => {
      currentSearch = /** @type {HTMLInputElement} */
      e.target.value.trim();
      renderArchiveList();
    });
    const filterBtns = document.querySelectorAll(".pixel-filter-btn");
    filterBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        filterBtns.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        currentFilter = btn.getAttribute("data-filter") || "all";
        renderArchiveList();
      });
    });
  }
  function initNewQuestForm() {
    const form = document.getElementById("new-quest-form");
    const slugInput = (
      /** @type {HTMLInputElement} */
      document.getElementById("add-slug-input")
    );
    const scanBtn = document.getElementById("btn-fetch-meta");
    const previewBox = document.getElementById("preview-box");
    const prevTitle = document.getElementById("prev-title");
    const prevDiff = document.getElementById("prev-diff");
    const prevTags = document.getElementById("prev-tags");
    let fetchedMeta = null;
    async function handleScan() {
      const val = slugInput?.value.trim();
      if (!val) return;
      const cleanSlug = parseSlugFromUrl(val);
      scanBtn.textContent = "...";
      try {
        fetchedMeta = await fetchProblemDetails(cleanSlug);
        if (previewBox && prevTitle && prevDiff && prevTags) {
          previewBox.style.display = "block";
          prevTitle.textContent = `${fetchedMeta.frontendId !== "?" ? `#${fetchedMeta.frontendId} ` : ""}${fetchedMeta.title}`;
          prevDiff.textContent = fetchedMeta.difficulty.toUpperCase();
          prevDiff.className = `pixel-badge ${fetchedMeta.difficulty.toLowerCase()}`;
          prevTags.innerHTML = (fetchedMeta.topicTags || []).map((t) => `<span class="pixel-tag-pill">${escapeHtml(t)}</span>`).join("");
        }
      } catch {
        alert(`Could not scan LeetCode details for "${cleanSlug}". You can still enroll it.`);
      } finally {
        scanBtn.textContent = "SCAN";
      }
    }
    scanBtn?.addEventListener("click", handleScan);
    slugInput?.addEventListener("blur", () => {
      if (!fetchedMeta && slugInput.value.trim()) handleScan();
    });
    form?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const val = slugInput?.value.trim();
      if (!val) return;
      const cleanSlug = parseSlugFromUrl(val);
      const radio = (
        /** @type {HTMLInputElement} */
        form.querySelector('input[name="initial-rating"]:checked')
      );
      const rating = radio ? parseInt(radio.value, 10) : RECALL_RATINGS.GOOD;
      const notes = (
        /** @type {HTMLTextAreaElement} */
        document.getElementById("add-notes-input")?.value.trim() || ""
      );
      if (!fetchedMeta) {
        try {
          fetchedMeta = await fetchProblemDetails(cleanSlug);
        } catch {
          fetchedMeta = { slug: cleanSlug, title: cleanSlug, difficulty: "Medium" };
        }
      }
      await logReview({
        slug: cleanSlug,
        rating,
        notes,
        problemDetails: fetchedMeta
      });
      form.reset();
      fetchedMeta = null;
      if (previewBox) previewBox.style.display = "none";
      document.querySelector('.pixel-tab[data-tab="tab-due"]')?.click();
      await refreshHudAndViews();
    });
  }
  async function initHistorySync() {
    const sessionUserEl = document.getElementById("auth-session-user");
    const syncBtn = document.getElementById("btn-sync-authenticated");
    const statusEl = document.getElementById("sync-status-msg");
    try {
      const session = await checkLeetCodeSession();
      if (sessionUserEl) {
        if (session.loggedIn && session.username) {
          sessionUserEl.textContent = session.username;
          sessionUserEl.style.color = "#50fa7b";
        } else {
          sessionUserEl.textContent = "NOT LOGGED IN";
          sessionUserEl.style.color = "#ff5555";
        }
      }
    } catch {
      if (sessionUserEl) {
        sessionUserEl.textContent = "NOT LOGGED IN";
        sessionUserEl.style.color = "#ff5555";
      }
    }
    syncBtn?.addEventListener("click", async () => {
      syncBtn.setAttribute("disabled", "true");
      syncBtn.textContent = "\u26A1 SYNCING... \u26A1";
      if (statusEl) {
        statusEl.style.display = "block";
        statusEl.style.color = "#8be9fd";
        statusEl.textContent = "Connecting to LeetCode session...";
      }
      try {
        const result = await syncAuthenticatedAccount((progress) => {
          if (statusEl) {
            statusEl.textContent = progress.message || `Processing... (${progress.current || 0}/${progress.total || 0})`;
          }
        });
        if (sessionUserEl && result.username) {
          sessionUserEl.textContent = result.username;
          sessionUserEl.style.color = "#50fa7b";
        }
        if (statusEl) {
          statusEl.style.color = "#50fa7b";
          statusEl.textContent = `\u2605 SUCCESS: ${result.syncedCount} PROBLEMS SYNCED FOR [${result.username}]! \u2605`;
        }
        await refreshHudAndViews();
      } catch (err) {
        if (statusEl) {
          statusEl.style.color = "#ff5555";
          statusEl.textContent = `\u26A0\uFE0F SYNC FAILED: ${err.message || "Please log in to leetcode.com in your browser."}`;
        }
      } finally {
        syncBtn.removeAttribute("disabled");
        syncBtn.textContent = "\u26A1 SYNC ALL SOLVED PROBLEMS \u26A1";
      }
    });
  }
  async function renderStatsView() {
    const problems = await getAllProblemsList();
    const stats = await getStats();
    const forecast = getForecast(problems, 7);
    const container = document.getElementById("stats-forecast-bars");
    if (container) {
      container.innerHTML = "";
      const maxCount = Math.max(1, ...forecast.map((f) => f.count));
      for (const f of forecast) {
        const col = document.createElement("div");
        col.className = `forecast-day-col ${f.dayIndex === 0 ? "today" : ""}`;
        const fillPct = Math.round(f.count / maxCount * 100);
        col.innerHTML = `
        <span class="forecast-val">${f.count}</span>
        <div class="forecast-track">
          <div class="forecast-bar" style="height: ${fillPct}%;"></div>
        </div>
        <span class="forecast-lbl">${f.dayIndex === 0 ? "TODAY" : f.label.slice(0, 3).toUpperCase()}</span>
      `;
        container.appendChild(col);
      }
    }
    const total = stats.totalProblems || 1;
    const easyPct = Math.round((stats.difficultyCounts.Easy || 0) / total * 100);
    const medPct = Math.round((stats.difficultyCounts.Medium || 0) / total * 100);
    const hardPct = Math.round((stats.difficultyCounts.Hard || 0) / total * 100);
    document.getElementById("stat-bar-easy").style.width = `${easyPct}%`;
    document.getElementById("stat-count-easy").textContent = stats.difficultyCounts.Easy || 0;
    document.getElementById("stat-bar-medium").style.width = `${medPct}%`;
    document.getElementById("stat-count-medium").textContent = stats.difficultyCounts.Medium || 0;
    document.getElementById("stat-bar-hard").style.width = `${hardPct}%`;
    document.getElementById("stat-count-hard").textContent = stats.difficultyCounts.Hard || 0;
    document.getElementById("stat-total-solved").textContent = stats.totalProblems;
    document.getElementById("stat-total-reviews").textContent = stats.totalReviews;
    document.getElementById("stat-mastered").textContent = stats.statusCounts.mastered || 0;
    document.getElementById("stat-streak-box").textContent = `${stats.streak} DAYS`;
    await renderHeatmapView();
  }
  async function renderHeatmapView() {
    const grid = document.getElementById("heatmap-grid");
    const totalBadge = document.getElementById("heatmap-total-badge");
    if (!grid) return;
    const heatmapData = await getHeatmapData(20);
    if (totalBadge) totalBadge.textContent = `${heatmapData.totalRevisions} REVISIONS`;
    grid.innerHTML = "";
    for (const week of heatmapData.weeks) {
      for (const day of week) {
        const cell = document.createElement("div");
        cell.className = `heatmap-cell lvl-${day.level} ${day.isToday ? "today" : ""}`;
        cell.setAttribute("data-date", day.date);
        cell.title = `${day.dateFormatted}: ${day.revisionCount} revisions, ${day.newCount} new (${day.totalCount} total)`;
        cell.addEventListener("click", () => {
          grid.querySelectorAll(".heatmap-cell").forEach((c) => c.classList.remove("selected"));
          cell.classList.add("selected");
          showHeatmapDayDetails(day);
        });
        grid.appendChild(cell);
      }
    }
  }
  function showHeatmapDayDetails(day) {
    const detailsBox = document.getElementById("heatmap-day-details");
    const titleEl = document.getElementById("details-day-title");
    const countEl = document.getElementById("details-day-count");
    const revCountEl = document.getElementById("details-rev-count");
    const newCountEl = document.getElementById("details-new-count");
    const listEl = document.getElementById("details-problems-list");
    if (!detailsBox || !titleEl || !listEl) return;
    detailsBox.style.display = "block";
    titleEl.textContent = `\u{1F4C5} ${day.dateFormatted}${day.isToday ? " (TODAY)" : ""}`;
    if (countEl) countEl.textContent = `${day.totalCount} SOLVED`;
    if (revCountEl) revCountEl.textContent = `\u{1F504} ${day.revisionCount} REVISED`;
    if (newCountEl) newCountEl.textContent = `\u{1F195} ${day.newCount} NEW`;
    listEl.innerHTML = "";
    if (!day.problems || day.problems.length === 0) {
      listEl.innerHTML = `<p class="pixel-sub-msg" style="margin: 6px 0; font-size: 11px;">\u{1F4A4} No quests solved on this day.</p>`;
      return;
    }
    for (const p of day.problems) {
      const row = document.createElement("div");
      row.className = "heatmap-prob-row";
      const diff = p.difficulty || "Medium";
      const diffClass = diff.toLowerCase();
      const isRev = p.isRevision;
      row.innerHTML = `
      <span class="px-tag ${isRev ? "revision" : "new"}">${isRev ? "\u{1F504} REVISED" : "\u{1F195} NEW"}</span>
      <a href="https://leetcode.com/problems/${p.slug}/" target="_blank" class="heatmap-prob-title" title="${escapeHtml(p.title)}">
        ${p.frontendId !== "?" ? "#" + p.frontendId + " " : ""}${escapeHtml(p.title)} \u2197
      </a>
      <span class="pixel-badge ${diffClass}" style="font-size: 6px;">${diff.slice(0, 3).toUpperCase()}</span>
      <span style="font-size: 11px; color: #f1fa8c; font-family: 'VT323', monospace;">${escapeHtml(p.ratingLabel || "Good")}</span>
    `;
      listEl.appendChild(row);
    }
  }
  function initConfigTab() {
    const algoSelect = (
      /** @type {HTMLSelectElement} */
      document.getElementById("cfg-algorithm")
    );
    const stagesGroup = document.getElementById("cfg-leitner-group");
    const stagesInput = (
      /** @type {HTMLInputElement} */
      document.getElementById("cfg-stages")
    );
    const autoScheduleCheck = (
      /** @type {HTMLInputElement} */
      document.getElementById("cfg-auto-schedule")
    );
    const defaultRatingSelect = (
      /** @type {HTMLSelectElement} */
      document.getElementById("cfg-default-rating")
    );
    const maxDailyInput = (
      /** @type {HTMLInputElement} */
      document.getElementById("cfg-max-daily")
    );
    const dynamicRestCheck = (
      /** @type {HTMLInputElement} */
      document.getElementById("cfg-dynamic-rest")
    );
    const restThresholdInput = (
      /** @type {HTMLInputElement} */
      document.getElementById("cfg-rest-threshold")
    );
    const autoPromptCheck = (
      /** @type {HTMLInputElement} */
      document.getElementById("cfg-autoprompt")
    );
    const reminderCheck = (
      /** @type {HTMLInputElement} */
      document.getElementById("cfg-reminders")
    );
    const saveBtn = document.getElementById("cfg-btn-save");
    function updateStagesVisibility() {
      if (stagesGroup) {
        stagesGroup.style.display = algoSelect.value === "leitner" ? "block" : "none";
      }
    }
    algoSelect?.addEventListener("change", updateStagesVisibility);
    algoSelect.value = currentSettings?.algorithm || "sm2";
    stagesInput.value = (currentSettings?.leitnerStages || [1, 3, 7, 14, 30, 60]).join(", ");
    if (autoScheduleCheck) autoScheduleCheck.checked = currentSettings?.autoScheduleDefault !== false;
    if (defaultRatingSelect) defaultRatingSelect.value = String(currentSettings?.defaultRecallRating || 3);
    if (maxDailyInput) maxDailyInput.value = String(currentSettings?.maxDailyReviews !== void 0 ? currentSettings.maxDailyReviews : 10);
    if (dynamicRestCheck) dynamicRestCheck.checked = currentSettings?.dynamicRestDaysEnabled !== false;
    if (restThresholdInput) restThresholdInput.value = String(currentSettings?.restDayThresholdCount || 20);
    autoPromptCheck.checked = currentSettings?.autoPromptOnSolve !== false;
    reminderCheck.checked = currentSettings?.dailyReminderEnabled !== false;
    updateStagesVisibility();
    saveBtn?.addEventListener("click", async () => {
      const rawStages = stagesInput.value.split(",").map((s) => parseInt(s.trim(), 10)).filter((n) => !isNaN(n) && n > 0);
      const newSettings = {
        algorithm: algoSelect.value,
        leitnerStages: rawStages.length ? rawStages : [1, 3, 7, 14, 30, 60],
        autoScheduleDefault: autoScheduleCheck ? autoScheduleCheck.checked : true,
        defaultRecallRating: defaultRatingSelect ? parseInt(defaultRatingSelect.value, 10) : 3,
        maxDailyReviews: maxDailyInput ? parseInt(maxDailyInput.value || "10", 10) : 10,
        dynamicRestDaysEnabled: dynamicRestCheck ? dynamicRestCheck.checked : true,
        restDayThresholdCount: restThresholdInput ? parseInt(restThresholdInput.value || "20", 10) : 20,
        autoPromptOnSolve: autoPromptCheck.checked,
        dailyReminderEnabled: reminderCheck.checked
      };
      currentSettings = await saveSettings(newSettings);
      alert("\u2605 CONFIGURATION SAVED \u2605");
      await refreshHudAndViews();
    });
    document.getElementById("cfg-btn-export")?.addEventListener("click", async () => {
      const dataStr = await exportData();
      const blob = new Blob([dataStr], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `leetrecall-savefile-${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });
    const importFile = (
      /** @type {HTMLInputElement} */
      document.getElementById("cfg-import-file")
    );
    importFile?.addEventListener("change", async () => {
      const file = importFile.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async (ev) => {
        try {
          const text = ev.target?.result;
          await importData(String(text));
          alert("\u2605 MEMORY RESTORED! \u2605");
          currentSettings = await getSettings();
          await refreshHudAndViews();
        } catch {
          alert("Error parsing save file.");
        }
      };
      reader.readAsText(file);
    });
    document.getElementById("cfg-btn-wipe")?.addEventListener("click", async () => {
      if (confirm("\u26A0\uFE0F FORMAT MEMORY: Are you sure you want to delete all tracked problems?")) {
        await clearAllData();
        alert("Memory wiped.");
        currentSettings = await getSettings();
        await refreshHudAndViews();
      }
    });
  }
  function escapeHtml(str) {
    if (!str) return "";
    return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function initPopupNotepad() {
    const btn = document.getElementById("hud-notepad-btn");
    const overlay = document.getElementById("popup-notepad-overlay");
    const closeBtn = document.getElementById("popup-notepad-close");
    const textarea = (
      /** @type {HTMLTextAreaElement} */
      document.getElementById("popup-notepad-text")
    );
    const statusBadge = document.getElementById("popup-notepad-status");
    const countsSpan = document.getElementById("popup-notepad-counts");
    const copyBtn = document.getElementById("popup-notepad-copy");
    if (!btn || !overlay || !textarea) return;
    function updateCounts() {
      const val = textarea.value;
      const lines = val ? val.split("\n").length : 1;
      if (countsSpan) countsSpan.textContent = `LINES: ${lines} \u2022 CHARS: ${val.length}`;
    }
    btn.addEventListener("click", async () => {
      const data = await getNotepad();
      textarea.value = data?.content || "";
      updateCounts();
      overlay.style.display = "flex";
      textarea.focus();
    });
    closeBtn?.addEventListener("click", () => {
      overlay.style.display = "none";
    });
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) {
        overlay.style.display = "none";
      }
    });
    let saveTimeout = null;
    textarea.addEventListener("input", () => {
      updateCounts();
      if (statusBadge) statusBadge.textContent = "SAVING...";
      if (saveTimeout) clearTimeout(saveTimeout);
      saveTimeout = setTimeout(async () => {
        await saveNotepad({ content: textarea.value });
        if (statusBadge) statusBadge.textContent = "SAVED \u{1F4BE}";
      }, 300);
    });
    copyBtn?.addEventListener("click", async () => {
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
  }
})();
