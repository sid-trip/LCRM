/**
 * LeetRecall Background Service Worker (Manifest V3)
 * Manages periodic alarms, badges, and daily review notifications with complete defensive guards.
 */

import { getDueProblems, getSettings } from '../core/storage.js';

const ALARM_NAME = 'leetrepeat-daily-check';
const NOTIFICATION_ID = 'leetrepeat-daily-reminder';

// 1. Setup on installation / startup
if (typeof chrome !== 'undefined' && chrome.runtime?.onInstalled) {
  chrome.runtime.onInstalled.addListener(async () => {
    console.log('[LeetRecall] Extension installed/updated.');
    setupAlarms();
    await updateExtensionBadge();
  });
}

if (typeof chrome !== 'undefined' && chrome.runtime?.onStartup) {
  chrome.runtime.onStartup.addListener(async () => {
    setupAlarms();
    await updateExtensionBadge();
  });
}

// 2. Setup periodic alarm
function setupAlarms() {
  if (typeof chrome !== 'undefined' && chrome.alarms?.get && chrome.alarms?.create) {
    try {
      chrome.alarms.get(ALARM_NAME, (alarm) => {
        if (!alarm) {
          chrome.alarms.create(ALARM_NAME, {
            periodInMinutes: 60
          });
        }
      });
    } catch (err) {
      console.warn('[LeetRecall] Failed to register alarm:', err);
    }
  }
}

// 3. Listen for alarm triggers
if (typeof chrome !== 'undefined' && chrome.alarms?.onAlarm) {
  chrome.alarms.onAlarm.addListener(async (alarm) => {
    if (alarm && alarm.name === ALARM_NAME) {
      await updateExtensionBadge();
      await checkAndSendDailyNotification();
    }
  });
}

// 4. Listen for runtime messages (e.g. from popup or content script)
if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message && message.action === 'UPDATE_BADGE') {
      updateExtensionBadge().then(() => sendResponse({ success: true }));
      return true;
    }
  });
}

// 5. Update extension icon badge safely
async function updateExtensionBadge() {
  try {
    if (typeof chrome === 'undefined' || !chrome.action?.setBadgeText) return;

    const dueProblems = await getDueProblems();
    const count = dueProblems ? dueProblems.length : 0;

    if (count > 0) {
      chrome.action.setBadgeText({ text: String(count) });
      if (chrome.action.setBadgeBackgroundColor) {
        chrome.action.setBadgeBackgroundColor({ color: '#ff5555' });
      }
    } else {
      chrome.action.setBadgeText({ text: '' });
    }
  } catch (err) {
    console.error('[LeetRecall] Badge error:', err);
  }
}

// 6. Check and dispatch daily notification if due problems exist safely
async function checkAndSendDailyNotification() {
  try {
    if (typeof chrome === 'undefined' || !chrome.notifications?.create) return;

    const settings = await getSettings();
    if (!settings.dailyReminderEnabled) return;

    const dueProblems = await getDueProblems();
    if (!dueProblems || dueProblems.length === 0) return;

    const todayStr = new Date().toISOString().slice(0, 10);
    const lastNotified = await new Promise(resolve => {
      if (chrome.storage?.local?.get) {
        chrome.storage.local.get(['leetrepeat_last_notified_date'], res => {
          resolve(res ? res['leetrepeat_last_notified_date'] : null);
        });
      } else {
        resolve(null);
      }
    });

    if (lastNotified === todayStr) {
      return;
    }

    const problemWord = dueProblems.length === 1 ? 'quest' : 'quests';
    chrome.notifications.create(NOTIFICATION_ID, {
      type: 'basic',
      iconUrl: 'icons/icon128.png',
      title: 'LeetRecall: Practice Quests Due!',
      message: `You have ${dueProblems.length} LeetCode ${problemWord} ready for spaced repetition review today. Click extension to view!`,
      priority: 2
    });

    if (chrome.storage?.local?.set) {
      chrome.storage.local.set({ leetrepeat_last_notified_date: todayStr });
    }
  } catch (err) {
    console.error('[LeetRecall] Notification error:', err);
  }
}

// 7. Notification clicked handler safely
if (typeof chrome !== 'undefined' && chrome.notifications?.onClicked) {
  try {
    chrome.notifications.onClicked.addListener((notificationId) => {
      if (notificationId === NOTIFICATION_ID && chrome.tabs?.create) {
        chrome.tabs.create({ url: 'https://leetcode.com/problemset/' });
      }
    });
  } catch (err) {
    console.warn('[LeetRecall] Notifications listener could not be registered:', err);
  }
}
