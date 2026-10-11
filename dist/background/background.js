(() => {
  // src/core/srs.js
  var DEFAULT_LEITNER_STAGES = [1, 3, 7, 14, 30, 60];
  var DEFAULT_SETTINGS = {
    algorithm: "sm2",
    // 'sm2' | 'leitner'
    leitnerStages: DEFAULT_LEITNER_STAGES,
    dailyReminderEnabled: true,
    dailyReminderHour: 9,
    // 9:00 AM
    autoPromptOnSolve: true,
    theme: "dark",
    targetDailyReviews: 5
  };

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
  async function getDueProblems(referenceDate = /* @__PURE__ */ new Date()) {
    const problemsList = await getAllProblemsList();
    return problemsList.filter((p) => isDue(p.nextReviewDate, referenceDate)).sort((a, b) => new Date(a.nextReviewDate).getTime() - new Date(b.nextReviewDate).getTime());
  }
  async function getSettings() {
    const settings = await getFromStorage(STORAGE_KEYS.SETTINGS);
    return { ...DEFAULT_SETTINGS, ...settings || {} };
  }

  // src/background/background.js
  var ALARM_NAME = "leetrepeat-daily-check";
  var NOTIFICATION_ID = "leetrepeat-daily-reminder";
  chrome.runtime.onInstalled.addListener(async () => {
    console.log("[LeetRecall] Extension installed.");
    setupAlarms();
    await updateExtensionBadge();
  });
  chrome.runtime.onStartup.addListener(async () => {
    setupAlarms();
    await updateExtensionBadge();
  });
  function setupAlarms() {
    chrome.alarms.get(ALARM_NAME, (alarm) => {
      if (!alarm) {
        chrome.alarms.create(ALARM_NAME, {
          periodInMinutes: 60
        });
      }
    });
  }
  chrome.alarms.onAlarm.addListener(async (alarm) => {
    if (alarm.name === ALARM_NAME) {
      await updateExtensionBadge();
      await checkAndSendDailyNotification();
    }
  });
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === "UPDATE_BADGE") {
      updateExtensionBadge().then(() => sendResponse({ success: true }));
      return true;
    }
  });
  async function updateExtensionBadge() {
    try {
      const dueProblems = await getDueProblems();
      const count = dueProblems.length;
      if (count > 0) {
        chrome.action.setBadgeText({ text: String(count) });
        chrome.action.setBadgeBackgroundColor({ color: "#ff5555" });
      } else {
        chrome.action.setBadgeText({ text: "" });
      }
    } catch (err) {
      console.error("[LeetRecall] Badge error:", err);
    }
  }
  async function checkAndSendDailyNotification() {
    try {
      const settings = await getSettings();
      if (!settings.dailyReminderEnabled) return;
      const dueProblems = await getDueProblems();
      if (dueProblems.length === 0) return;
      const todayStr = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
      const lastNotified = await new Promise((resolve) => {
        chrome.storage.local.get(["leetrepeat_last_notified_date"], (res) => {
          resolve(res["leetrepeat_last_notified_date"]);
        });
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
      chrome.storage.local.set({ leetrepeat_last_notified_date: todayStr });
    } catch (err) {
      console.error("[LeetRecall] Notification error:", err);
    }
  }
  chrome.notifications.onClicked.addListener((notificationId) => {
    if (notificationId === NOTIFICATION_ID) {
      chrome.tabs.create({ url: "https://leetcode.com/problemset/" });
    }
  });
})();
