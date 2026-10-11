/**
 * LeetRecall - Pixel Art Arcade Popup Controller
 */

import {
  getDueProblems,
  getAllProblemsList,
  logReview,
  getSettings,
  saveSettings,
  getStats,
  exportData,
  importData,
  clearAllData,
  syncAuthenticatedAccount,
  syncUserHistory,
  redisperseExistingBacklog
} from '../core/storage.js';
import { fetchProblemDetails, parseSlugFromUrl, checkLeetCodeSession } from '../core/leetcode.js';
import { getSchedulePreview, RECALL_RATINGS } from '../core/srs.js';
import { formatRelative, formatDate, getDueCategory, getForecast } from '../core/dateUtils.js';

let currentSettings = null;
let allProblemsCache = [];
let currentFilter = 'all';
let currentSearch = '';

document.addEventListener('DOMContentLoaded', async () => {
  currentSettings = await getSettings();
  initPixelTabs();
  initNewQuestForm();
  initHistorySync();
  initArchiveControls();
  initConfigTab();
  await refreshHudAndViews();
});

// 1. Pixel Tabs Navigation
function initPixelTabs() {
  const tabs = document.querySelectorAll('.pixel-tab');
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.pixel-tab-panel').forEach(p => p.classList.remove('active'));

      tab.classList.add('active');
      const targetId = tab.getAttribute('data-tab');
      const targetPanel = document.getElementById(targetId);
      if (targetPanel) targetPanel.classList.add('active');

      if (targetId === 'tab-all') renderArchiveList();
      if (targetId === 'tab-stats') renderStatsView();
      if (targetId === 'tab-due') renderDueQuests();
    });
  });

  document.getElementById('btn-browse-all')?.addEventListener('click', () => {
    document.querySelector('.pixel-tab[data-tab="tab-all"]')?.click();
  });

  const handleDisperse = async () => {
    const max = currentSettings?.maxDailyReviews || 10;
    if (confirm(`⚡ Re-disperse overdue backlog evenly across upcoming days (${max} quests / day)?`)) {
      await redisperseExistingBacklog(max);
      alert(`★ BACKLOG DISPERSED! Quests spaced out into ${max} per day. ★`);
      await refreshHudAndViews();
    }
  };

  document.getElementById('btn-quick-disperse')?.addEventListener('click', handleDisperse);
  document.getElementById('cfg-btn-disperse')?.addEventListener('click', handleDisperse);
}

// 2. Refresh Arcade HUD and current view
async function refreshHudAndViews() {
  const stats = await getStats();
  const dueCountEl = document.getElementById('hud-due-count');
  const streakEl = document.getElementById('hud-streak');
  const tabPillEl = document.getElementById('tab-pill-count');
  const dueBadge = document.getElementById('hud-due-badge');

  if (dueCountEl) dueCountEl.textContent = stats.dueTodayCount;
  if (streakEl) streakEl.textContent = stats.streak;
  if (tabPillEl) tabPillEl.textContent = stats.dueTodayCount;

  if (dueBadge) {
    if (stats.dueTodayCount > 0) dueBadge.classList.add('has-due');
    else dueBadge.classList.remove('has-due');
  }

  // Quota and Backlog banner update
  const quotaHeader = document.getElementById('due-quota-header');
  const quotaText = document.getElementById('due-quota-text');
  const backlogBadge = document.getElementById('due-backlog-badge');
  const disperseRow = document.getElementById('due-disperse-row');

  const totalDue = stats.totalDueCount !== undefined ? stats.totalDueCount : stats.dueTodayCount;
  const backlogCount = Math.max(0, totalDue - stats.dueTodayCount);

  if (quotaHeader) {
    if (totalDue > 0) {
      quotaHeader.style.display = 'block';
      if (quotaText) quotaText.textContent = `⚔️ TODAY'S RAID: ${stats.dueTodayCount} QUESTS`;
      if (backlogBadge) {
        if (backlogCount > 0) {
          backlogBadge.style.display = 'inline-block';
          backlogBadge.textContent = `${backlogCount} QUEUED`;
        } else {
          backlogBadge.style.display = 'none';
        }
      }
      if (disperseRow) {
        disperseRow.style.display = backlogCount > 0 ? 'block' : 'none';
      }
    } else {
      quotaHeader.style.display = 'none';
    }
  }

  // Calculate daily EXP bar
  const targetDaily = currentSettings?.targetDailyReviews || 5;
  const completedToday = Math.max(0, (stats.totalReviews || 0) % targetDaily);
  const expPercent = Math.min(100, Math.round((completedToday / targetDaily) * 100));

  const expFill = document.getElementById('hud-exp-fill');
  const expRatio = document.getElementById('hud-exp-ratio');
  if (expFill) expFill.style.width = `${expPercent}%`;
  if (expRatio) expRatio.textContent = `${completedToday}/${targetDaily}`;

  await renderDueQuests();
}

// 3. Render Due Quests (Tab 1)
async function renderDueQuests() {
  const container = document.getElementById('due-quest-list');
  const emptyBox = document.getElementById('due-empty-box');
  if (!container || !emptyBox) return;

  const dueProblems = await getDueProblems();

  if (dueProblems.length === 0) {
    container.innerHTML = '';
    emptyBox.style.display = 'block';
    return;
  }

  emptyBox.style.display = 'none';
  container.innerHTML = '';

  for (const p of dueProblems) {
    const card = document.createElement('div');
    card.className = 'quest-card';
    card.id = `quest-${p.slug}`;

    const diff = p.difficulty || 'Medium';
    const diffClass = diff.toLowerCase();
    const monsterName = diff === 'Easy' ? 'SLIME' : diff === 'Hard' ? 'DRAGON' : 'GOBLIN';
    const dueCategory = getDueCategory(p.nextReviewDate);
    const dueText = formatRelative(p.nextReviewDate);
    const previews = getSchedulePreview(p, currentSettings);

    card.innerHTML = `
      <div class="quest-card-top">
        <a class="quest-title-link" href="${p.url || `https://leetcode.com/problems/${p.slug}/`}" target="_blank">
          ${p.frontendId !== '?' ? `#${p.frontendId} ` : ''}${escapeHtml(p.title)} ↗
        </a>
        <span class="pixel-badge ${diffClass}">[${monsterName}]</span>
      </div>

      <div class="quest-meta-line">
        <span class="quest-due-tag ${dueCategory}">★ ${escapeHtml(dueText).toUpperCase()}</span>
        <span>STAGE #${(p.repetitions || 0) + 1} • LAST: ${p.interval || 0}d</span>
      </div>

      ${p.pastSolveDates && p.pastSolveDates.length ? `
        <div style="font-size:11px;color:#f1fa8c;margin-bottom:6px;font-family:'VT323',monospace;letter-spacing:1px;">
          📅 SOLVED ${p.pastSolveDates.length}X (${p.pastSolveDates.slice(-3).map(d => formatDate(d)).join(', ')})
        </div>
      ` : ''}

      ${p.notes ? `<div style="font-size:12px;color:#a9b1d6;font-style:italic;">&gt; ${escapeHtml(p.notes)}</div>` : ''}

      <div class="quest-actions-grid">
        <button class="px-rate-btn btn-again" data-slug="${p.slug}" data-rating="1">
          <span>💀 AGAIN</span>
          <small>${previews[1]?.label || '1d'}</small>
        </button>
        <button class="px-rate-btn btn-hard" data-slug="${p.slug}" data-rating="2">
          <span>⚔️ HARD</span>
          <small>${previews[2]?.label || '2d'}</small>
        </button>
        <button class="px-rate-btn btn-good" data-slug="${p.slug}" data-rating="3">
          <span>🛡️ GOOD</span>
          <small>${previews[3]?.label || '4d'}</small>
        </button>
        <button class="px-rate-btn btn-easy" data-slug="${p.slug}" data-rating="4">
          <span>⭐ EASY</span>
          <small>${previews[4]?.label || '8d'}</small>
        </button>
      </div>
    `;

    // 1-Click Recall Rating Handler
    card.querySelectorAll('.px-rate-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const rating = parseInt(btn.getAttribute('data-rating') || '3', 10);
        card.classList.add('solved-anim');
        await logReview({ slug: p.slug, rating });
        setTimeout(async () => {
          await refreshHudAndViews();
        }, 180);
      });
    });

    container.appendChild(card);
  }
}

// 4. Render All Problems Archive (Tab 2)
async function renderArchiveList() {
  const container = document.getElementById('all-quest-list');
  const emptyBox = document.getElementById('all-empty-box');
  if (!container || !emptyBox) return;

  allProblemsCache = await getAllProblemsList();

  const filtered = allProblemsCache.filter(p => {
    if (currentSearch) {
      const q = currentSearch.toLowerCase();
      const matchTitle = (p.title || '').toLowerCase().includes(q);
      const matchId = String(p.frontendId || '').includes(q);
      const matchTags = (p.topicTags || []).some(t => t.toLowerCase().includes(q));
      if (!matchTitle && !matchId && !matchTags) return false;
    }

    if (currentFilter === 'all') return true;
    if (currentFilter === 'due') return getDueCategory(p.nextReviewDate) === 'today' || getDueCategory(p.nextReviewDate) === 'overdue';
    if (currentFilter === 'mastered') return p.status === 'mastered';
    if (currentFilter === 'Easy' || currentFilter === 'Medium' || currentFilter === 'Hard') {
      return p.difficulty === currentFilter;
    }
    return true;
  });

  if (filtered.length === 0) {
    container.innerHTML = '';
    emptyBox.style.display = 'block';
    return;
  }

  emptyBox.style.display = 'none';
  container.innerHTML = '';

  for (const p of filtered) {
    const row = document.createElement('div');
    row.className = 'archive-row';
    const diff = p.difficulty || 'Medium';
    const diffClass = diff.toLowerCase();
    const dueCategory = getDueCategory(p.nextReviewDate);
    const dueText = formatRelative(p.nextReviewDate);

    row.innerHTML = `
      <div class="archive-row-top">
        <a class="quest-title-link" href="${p.url || `https://leetcode.com/problems/${p.slug}/`}" target="_blank">
          ${p.frontendId !== '?' ? `#${p.frontendId} ` : ''}${escapeHtml(p.title)} ↗
        </a>
        <span class="pixel-badge ${diffClass}">${diff.toUpperCase()}</span>
      </div>
      <div class="archive-row-stats">
        <span class="quest-due-tag ${dueCategory}">NEXT: ${escapeHtml(dueText).toUpperCase()}</span>
        <span>INTERVAL: ${p.interval || 0}d • REPS: ${p.repetitions || 0}</span>
      </div>
      ${p.pastSolveDates && p.pastSolveDates.length ? `
        <div style="font-size:11px;color:#f1fa8c;margin-top:2px;font-family:'VT323',monospace;letter-spacing:1px;">
          📅 SOLVED: ${p.pastSolveDates.length}X (${p.pastSolveDates.slice(-2).map(d => formatDate(d)).join(', ')})
        </div>
      ` : ''}
      ${p.notes ? `<div style="font-size:12px;color:#a9b1d6;font-style:italic;">&gt; ${escapeHtml(p.notes)}</div>` : ''}
    `;
    container.appendChild(row);
  }
}

function initArchiveControls() {
  const searchInput = document.getElementById('all-search-input');
  searchInput?.addEventListener('input', (e) => {
    currentSearch = /** @type {HTMLInputElement} */ (e.target).value.trim();
    renderArchiveList();
  });

  const filterBtns = document.querySelectorAll('.pixel-filter-btn');
  filterBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      filterBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentFilter = btn.getAttribute('data-filter') || 'all';
      renderArchiveList();
    });
  });
}

// 5. New Quest Form (Tab 3)
function initNewQuestForm() {
  const form = document.getElementById('new-quest-form');
  const slugInput = /** @type {HTMLInputElement} */ (document.getElementById('add-slug-input'));
  const scanBtn = document.getElementById('btn-fetch-meta');
  const previewBox = document.getElementById('preview-box');
  const prevTitle = document.getElementById('prev-title');
  const prevDiff = document.getElementById('prev-diff');
  const prevTags = document.getElementById('prev-tags');

  let fetchedMeta = null;

  async function handleScan() {
    const val = slugInput?.value.trim();
    if (!val) return;
    const cleanSlug = parseSlugFromUrl(val);

    scanBtn.textContent = '...';
    try {
      fetchedMeta = await fetchProblemDetails(cleanSlug);
      if (previewBox && prevTitle && prevDiff && prevTags) {
        previewBox.style.display = 'block';
        prevTitle.textContent = `${fetchedMeta.frontendId !== '?' ? `#${fetchedMeta.frontendId} ` : ''}${fetchedMeta.title}`;
        prevDiff.textContent = fetchedMeta.difficulty.toUpperCase();
        prevDiff.className = `pixel-badge ${fetchedMeta.difficulty.toLowerCase()}`;
        prevTags.innerHTML = (fetchedMeta.topicTags || [])
          .map(t => `<span class="pixel-tag-pill">${escapeHtml(t)}</span>`)
          .join('');
      }
    } catch {
      alert(`Could not scan LeetCode details for "${cleanSlug}". You can still enroll it.`);
    } finally {
      scanBtn.textContent = 'SCAN';
    }
  }

  scanBtn?.addEventListener('click', handleScan);
  slugInput?.addEventListener('blur', () => {
    if (!fetchedMeta && slugInput.value.trim()) handleScan();
  });

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const val = slugInput?.value.trim();
    if (!val) return;

    const cleanSlug = parseSlugFromUrl(val);
    const radio = /** @type {HTMLInputElement} */ (form.querySelector('input[name="initial-rating"]:checked'));
    const rating = radio ? parseInt(radio.value, 10) : RECALL_RATINGS.GOOD;
    const notes = /** @type {HTMLTextAreaElement} */ (document.getElementById('add-notes-input'))?.value.trim() || '';

    if (!fetchedMeta) {
      try {
        fetchedMeta = await fetchProblemDetails(cleanSlug);
      } catch {
        fetchedMeta = { slug: cleanSlug, title: cleanSlug, difficulty: 'Medium' };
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
    if (previewBox) previewBox.style.display = 'none';

    // Switch back to Due Quests tab
    document.querySelector('.pixel-tab[data-tab="tab-due"]')?.click();
    await refreshHudAndViews();
  });
}

// 5b. Authenticated Session Sync (Tab 3)
async function initHistorySync() {
  const sessionUserEl = document.getElementById('auth-session-user');
  const syncBtn = document.getElementById('btn-sync-authenticated');
  const statusEl = document.getElementById('sync-status-msg');

  // Check login state on open
  try {
    const session = await checkLeetCodeSession();
    if (sessionUserEl) {
      if (session.loggedIn && session.username) {
        sessionUserEl.textContent = session.username;
        sessionUserEl.style.color = '#50fa7b';
      } else {
        sessionUserEl.textContent = 'NOT LOGGED IN';
        sessionUserEl.style.color = '#ff5555';
      }
    }
  } catch {
    if (sessionUserEl) {
      sessionUserEl.textContent = 'NOT LOGGED IN';
      sessionUserEl.style.color = '#ff5555';
    }
  }

  syncBtn?.addEventListener('click', async () => {
    syncBtn.setAttribute('disabled', 'true');
    syncBtn.textContent = '⚡ SYNCING... ⚡';
    if (statusEl) {
      statusEl.style.display = 'block';
      statusEl.style.color = '#8be9fd';
      statusEl.textContent = 'Connecting to LeetCode session...';
    }

    try {
      const result = await syncAuthenticatedAccount((progress) => {
        if (statusEl) {
          statusEl.textContent = progress.message || `Processing... (${progress.current || 0}/${progress.total || 0})`;
        }
      });

      if (sessionUserEl && result.username) {
        sessionUserEl.textContent = result.username;
        sessionUserEl.style.color = '#50fa7b';
      }

      if (statusEl) {
        statusEl.style.color = '#50fa7b';
        statusEl.textContent = `★ SUCCESS: ${result.syncedCount} PROBLEMS SYNCED FOR [${result.username}]! ★`;
      }

      await refreshHudAndViews();
    } catch (err) {
      if (statusEl) {
        statusEl.style.color = '#ff5555';
        statusEl.textContent = `⚠️ SYNC FAILED: ${err.message || 'Please log in to leetcode.com in your browser.'}`;
      }
    } finally {
      syncBtn.removeAttribute('disabled');
      syncBtn.textContent = '⚡ SYNC ALL SOLVED PROBLEMS ⚡';
    }
  });
}

// 6. Stats & Arcade Counter (Tab 4)
async function renderStatsView() {
  const problems = await getAllProblemsList();
  const stats = await getStats();

  // 7-day forecast bars
  const forecast = getForecast(problems, 7);
  const container = document.getElementById('stats-forecast-bars');
  if (container) {
    container.innerHTML = '';
    const maxCount = Math.max(1, ...forecast.map(f => f.count));

    for (const f of forecast) {
      const col = document.createElement('div');
      col.className = `forecast-day-col ${f.dayIndex === 0 ? 'today' : ''}`;
      const fillPct = Math.round((f.count / maxCount) * 100);

      col.innerHTML = `
        <span class="forecast-val">${f.count}</span>
        <div class="forecast-track">
          <div class="forecast-bar" style="height: ${fillPct}%;"></div>
        </div>
        <span class="forecast-lbl">${f.dayIndex === 0 ? 'TODAY' : f.label.slice(0, 3).toUpperCase()}</span>
      `;
      container.appendChild(col);
    }
  }

  // Difficulty breakdown
  const total = stats.totalProblems || 1;
  const easyPct = Math.round(((stats.difficultyCounts.Easy || 0) / total) * 100);
  const medPct = Math.round(((stats.difficultyCounts.Medium || 0) / total) * 100);
  const hardPct = Math.round(((stats.difficultyCounts.Hard || 0) / total) * 100);

  document.getElementById('stat-bar-easy').style.width = `${easyPct}%`;
  document.getElementById('stat-count-easy').textContent = stats.difficultyCounts.Easy || 0;

  document.getElementById('stat-bar-medium').style.width = `${medPct}%`;
  document.getElementById('stat-count-medium').textContent = stats.difficultyCounts.Medium || 0;

  document.getElementById('stat-bar-hard').style.width = `${hardPct}%`;
  document.getElementById('stat-count-hard').textContent = stats.difficultyCounts.Hard || 0;

  // Counters
  document.getElementById('stat-total-solved').textContent = stats.totalProblems;
  document.getElementById('stat-total-reviews').textContent = stats.totalReviews;
  document.getElementById('stat-mastered').textContent = stats.statusCounts.mastered || 0;
  document.getElementById('stat-streak-box').textContent = `${stats.streak} DAYS`;
}

// 7. Config (Settings) Tab (Tab 5)
function initConfigTab() {
  const algoSelect = /** @type {HTMLSelectElement} */ (document.getElementById('cfg-algorithm'));
  const stagesGroup = document.getElementById('cfg-leitner-group');
  const stagesInput = /** @type {HTMLInputElement} */ (document.getElementById('cfg-stages'));
  const autoScheduleCheck = /** @type {HTMLInputElement} */ (document.getElementById('cfg-auto-schedule'));
  const defaultRatingSelect = /** @type {HTMLSelectElement} */ (document.getElementById('cfg-default-rating'));
  const maxDailyInput = /** @type {HTMLInputElement} */ (document.getElementById('cfg-max-daily'));
  const autoPromptCheck = /** @type {HTMLInputElement} */ (document.getElementById('cfg-autoprompt'));
  const reminderCheck = /** @type {HTMLInputElement} */ (document.getElementById('cfg-reminders'));
  const saveBtn = document.getElementById('cfg-btn-save');

  function updateStagesVisibility() {
    if (stagesGroup) {
      stagesGroup.style.display = algoSelect.value === 'leitner' ? 'block' : 'none';
    }
  }

  algoSelect?.addEventListener('change', updateStagesVisibility);

  // Load existing settings into fields
  algoSelect.value = currentSettings?.algorithm || 'sm2';
  stagesInput.value = (currentSettings?.leitnerStages || [1, 3, 7, 14, 30, 60]).join(', ');
  if (autoScheduleCheck) autoScheduleCheck.checked = currentSettings?.autoScheduleDefault !== false;
  if (defaultRatingSelect) defaultRatingSelect.value = String(currentSettings?.defaultRecallRating || 3);
  if (maxDailyInput) maxDailyInput.value = String(currentSettings?.maxDailyReviews !== undefined ? currentSettings.maxDailyReviews : 10);
  autoPromptCheck.checked = currentSettings?.autoPromptOnSolve !== false;
  reminderCheck.checked = currentSettings?.dailyReminderEnabled !== false;
  updateStagesVisibility();

  saveBtn?.addEventListener('click', async () => {
    const rawStages = stagesInput.value.split(',').map(s => parseInt(s.trim(), 10)).filter(n => !isNaN(n) && n > 0);
    const newSettings = {
      algorithm: algoSelect.value,
      leitnerStages: rawStages.length ? rawStages : [1, 3, 7, 14, 30, 60],
      autoScheduleDefault: autoScheduleCheck ? autoScheduleCheck.checked : true,
      defaultRecallRating: defaultRatingSelect ? parseInt(defaultRatingSelect.value, 10) : 3,
      maxDailyReviews: maxDailyInput ? parseInt(maxDailyInput.value || '10', 10) : 10,
      autoPromptOnSolve: autoPromptCheck.checked,
      dailyReminderEnabled: reminderCheck.checked
    };

    currentSettings = await saveSettings(newSettings);
    alert('★ CONFIGURATION SAVED ★');
    await refreshHudAndViews();
  });

  // Export Data JSON
  document.getElementById('cfg-btn-export')?.addEventListener('click', async () => {
    const dataStr = await exportData();
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `leetrecall-savefile-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  // Import Data JSON
  const importFile = /** @type {HTMLInputElement} */ (document.getElementById('cfg-import-file'));
  importFile?.addEventListener('change', async () => {
    const file = importFile.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const text = ev.target?.result;
        await importData(String(text));
        alert('★ MEMORY RESTORED! ★');
        currentSettings = await getSettings();
        await refreshHudAndViews();
      } catch {
        alert('Error parsing save file.');
      }
    };
    reader.readAsText(file);
  });

  // Wipe / Format Data
  document.getElementById('cfg-btn-wipe')?.addEventListener('click', async () => {
    if (confirm('⚠️ FORMAT MEMORY: Are you sure you want to delete all tracked problems?')) {
      await clearAllData();
      alert('Memory wiped.');
      currentSettings = await getSettings();
      await refreshHudAndViews();
    }
  });
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
