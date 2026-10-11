(() => {
  // src/core/dateUtils.js
  function startOfDay(date = /* @__PURE__ */ new Date()) {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    return d;
  }
  function isDue(dueDate, referenceDate = /* @__PURE__ */ new Date()) {
    if (!dueDate) return false;
    const target = startOfDay(new Date(dueDate));
    const ref = startOfDay(referenceDate);
    return target.getTime() <= ref.getTime();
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
    theme: "dark",
    targetDailyReviews: 5
  };

  // src/core/storage.js
  var STORAGE_KEYS = {
    PROBLEMS: "leetrepeat_problems",
    SETTINGS: "leetrepeat_settings",
    REVIEWS: "leetrepeat_reviews_history"
  };
  var memoryStore = {
    [STORAGE_KEYS.PROBLEMS]: {},
    [STORAGE_KEYS.SETTINGS]: { ...DEFAULT_SETTINGS },
    [STORAGE_KEYS.REVIEWS]: []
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
  async function getProblems() {
    const data = await getFromStorage(STORAGE_KEYS.PROBLEMS);
    return data || {};
  }
  async function getAllProblemsList() {
    const problemsMap = await getProblems();
    return Object.values(problemsMap);
  }
  async function getDueProblems(referenceDate = /* @__PURE__ */ new Date(), applyLimit = true) {
    const problemsList = await getAllProblemsList();
    const settings = await getSettings();
    const maxDaily = settings?.maxDailyReviews !== void 0 ? settings.maxDailyReviews : 10;
    const dueList = problemsList.filter((p) => isDue(p.nextReviewDate, referenceDate)).sort((a, b) => new Date(a.nextReviewDate).getTime() - new Date(b.nextReviewDate).getTime());
    if (applyLimit && maxDaily > 0 && dueList.length > maxDaily) {
      return dueList.slice(0, maxDaily);
    }
    return dueList;
  }
  async function getSettings() {
    const settings = await getFromStorage(STORAGE_KEYS.SETTINGS);
    return { ...DEFAULT_SETTINGS, ...settings || {} };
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
