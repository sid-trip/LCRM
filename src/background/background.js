/**
 * LeetRecall Background Service Worker (Manifest V3)
 * Manages periodic alarms, badges, and daily review notifications.
 */

import { getDueProblems, getSettings } from '../core/storage.js';

const ALARM_NAME = 'leetrepeat-daily-check';
const NOTIFICATION_ID = 'leetrepeat-daily-reminder';

chrome.runtime.onInstalled.addListener(async () => {
  console.log('[LeetRecall] Extension installed.');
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
  if (message.action === 'UPDATE_BADGE') {
    updateExtensionBadge().then(() => sendResponse({ success: true }));
    return true;
  }
});

export async function updateExtensionBadge() {
  try {
    const dueProblems = await getDueProblems();
    const count = dueProblems.length;

    if (count > 0) {
      chrome.action.setBadgeText({ text: String(count) });
      chrome.action.setBadgeBackgroundColor({ color: '#ff5555' }); // Pixel red
    } else {
      chrome.action.setBadgeText({ text: '' });
    }
  } catch (err) {
    console.error('[LeetRecall] Badge error:', err);
  }
}

async function checkAndSendDailyNotification() {
  try {
    const settings = await getSettings();
    if (!settings.dailyReminderEnabled) return;

    const dueProblems = await getDueProblems();
    if (dueProblems.length === 0) return;

    const todayStr = new Date().toISOString().slice(0, 10);
    const lastNotified = await new Promise(resolve => {
      chrome.storage.local.get(['leetrepeat_last_notified_date'], res => {
        resolve(res['leetrepeat_last_notified_date']);
      });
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

    chrome.storage.local.set({ leetrepeat_last_notified_date: todayStr });
  } catch (err) {
    console.error('[LeetRecall] Notification error:', err);
  }
}

chrome.notifications.onClicked.addListener((notificationId) => {
  if (notificationId === NOTIFICATION_ID) {
    chrome.tabs.create({ url: 'https://leetcode.com/problemset/' });
  }
});
