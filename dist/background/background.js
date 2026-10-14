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
  async function getDueProblems(referenceDate = /* @__PURE__ */ new Date(), applyLimit = true) {
    if (applyLimit) {
      const session = await getDailySession(referenceDate);
      return session.activeProblems;
    }
    const problemsList = await getAllProblemsList();
    return problemsList.filter((p) => isDue(p.nextReviewDate, referenceDate)).sort((a, b) => new Date(a.nextReviewDate).getTime() - new Date(b.nextReviewDate).getTime());
  }
  async function getSettings() {
    const settings = await getFromStorage(STORAGE_KEYS.SETTINGS);
    return { ...DEFAULT_SETTINGS, ...settings || {} };
  }
  async function getReviewHistory() {
    const history = await getFromStorage(STORAGE_KEYS.REVIEWS);
    return Array.isArray(history) ? history : [];
  }

  // src/background/background.js
  var ALARM_NAME = "leetrepeat-daily-check";
  var NOTIFICATION_ID = "leetrepeat-daily-reminder";
  if (typeof chrome !== "undefined" && chrome.runtime?.onInstalled) {
    chrome.runtime.onInstalled.addListener(async () => {
      console.log("[LeetRecall] Extension installed/updated.");
      setupAlarms();
      await updateExtensionBadge();
    });
  }
  if (typeof chrome !== "undefined" && chrome.runtime?.onStartup) {
    chrome.runtime.onStartup.addListener(async () => {
      setupAlarms();
      await updateExtensionBadge();
    });
  }
  function setupAlarms() {
    if (typeof chrome !== "undefined" && chrome.alarms?.get && chrome.alarms?.create) {
      try {
        chrome.alarms.get(ALARM_NAME, (alarm) => {
          if (!alarm) {
            chrome.alarms.create(ALARM_NAME, {
              periodInMinutes: 60
            });
          }
        });
      } catch (err) {
        console.warn("[LeetRecall] Failed to register alarm:", err);
      }
    }
  }
  if (typeof chrome !== "undefined" && chrome.alarms?.onAlarm) {
    chrome.alarms.onAlarm.addListener(async (alarm) => {
      if (alarm && alarm.name === ALARM_NAME) {
        await updateExtensionBadge();
        await checkAndSendDailyNotification();
      }
    });
  }
  if (typeof chrome !== "undefined" && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (message && message.action === "UPDATE_BADGE") {
        updateExtensionBadge().then(() => sendResponse({ success: true }));
        return true;
      }
    });
  }
  async function updateExtensionBadge() {
    try {
      if (typeof chrome === "undefined" || !chrome.action?.setBadgeText) return;
      const dueProblems = await getDueProblems();
      const count = dueProblems ? dueProblems.length : 0;
      if (count > 0) {
        chrome.action.setBadgeText({ text: String(count) });
        if (chrome.action.setBadgeBackgroundColor) {
          chrome.action.setBadgeBackgroundColor({ color: "#ff5555" });
        }
      } else {
        chrome.action.setBadgeText({ text: "" });
      }
    } catch (err) {
      console.error("[LeetRecall] Badge error:", err);
    }
  }
  async function checkAndSendDailyNotification() {
    try {
      if (typeof chrome === "undefined" || !chrome.notifications?.create) return;
      const settings = await getSettings();
      if (!settings.dailyReminderEnabled) return;
      const dueProblems = await getDueProblems();
      if (!dueProblems || dueProblems.length === 0) return;
      const todayStr = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
      const lastNotified = await new Promise((resolve) => {
        if (chrome.storage?.local?.get) {
          chrome.storage.local.get(["leetrepeat_last_notified_date"], (res) => {
            resolve(res ? res["leetrepeat_last_notified_date"] : null);
          });
        } else {
          resolve(null);
        }
      });
      if (lastNotified === todayStr) {
        return;
      }
      const problemWord = dueProblems.length === 1 ? "quest" : "quests";
      chrome.notifications.create(NOTIFICATION_ID, {
        type: "basic",
        iconUrl: "icons/icon128.png",
        title: "LeetRecall: Practice Quests Due!",
        message: `You have ${dueProblems.length} LeetCode ${problemWord} ready for spaced repetition review today. Click extension to view!`,
        priority: 2
      });
      if (chrome.storage?.local?.set) {
        chrome.storage.local.set({ leetrepeat_last_notified_date: todayStr });
      }
    } catch (err) {
      console.error("[LeetRecall] Notification error:", err);
    }
  }
  if (typeof chrome !== "undefined" && chrome.notifications?.onClicked) {
    try {
      chrome.notifications.onClicked.addListener((notificationId) => {
        if (notificationId === NOTIFICATION_ID && chrome.tabs?.create) {
          chrome.tabs.create({ url: "https://leetcode.com/problemset/" });
        }
      });
    } catch (err) {
      console.warn("[LeetRecall] Notifications listener could not be registered:", err);
    }
  }
})();
