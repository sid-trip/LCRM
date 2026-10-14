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
  redisperseExistingBacklog,
  addExtraQuestsToDailySession,
  getRestDayStatus,
  unlockRestDay,
  getHeatmapData,
  getNotepad,
  saveNotepad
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
  initPopupNotepad();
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
      if (targetId === 'tab-stats') {
        renderStatsView();
        renderHeatmapView();
      }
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

  document.getElementById('btn-pull-extra')?.addEventListener('click', async () => {
    await addExtraQuestsToDailySession(5);
    await refreshHudAndViews();
  });

  document.getElementById('btn-rest-unlock')?.addEventListener('click', async () => {
    await unlockRestDay();
    alert('★ REST DAY OVERRIDDEN! Today\'s practice quests are unlocked. ★');
    await refreshHudAndViews();
  });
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

  // Rest Day & Momentum Card Updates
  const restBox = document.getElementById('due-rest-box');
  const restDesc = document.getElementById('due-rest-desc');

  if (stats.isRestDay) {
    if (restBox) {
      restBox.style.display = 'block';
      if (restDesc) {
        restDesc.innerHTML = `You solved <b>${stats.restStatus?.solvedInWindow || 0} / ${stats.restStatus?.targetInWindow || 30} quests</b> in the past ${stats.restStatus?.windowDays || 3} days.<br>Your brain stats are resting. Streak is 100% protected!`;
      }
    }
  } else {
    if (restBox) restBox.style.display = 'none';
  }

  // Update 3-Day Momentum Card (Tab 4)
  const momentumText = document.getElementById('stats-momentum-text');
  const momentumPct = document.getElementById('stats-momentum-pct');
  const momentumBar = document.getElementById('stats-momentum-bar');
  const momentumBadge = document.getElementById('stats-momentum-badge');
  const momentumDesc = document.getElementById('stats-momentum-desc');

  if (stats.restStatus) {
    const rs = stats.restStatus;
    if (momentumText) momentumText.textContent = `SOLVED ${rs.solvedInWindow} / ${rs.targetInWindow} IN PAST ${rs.windowDays} DAYS`;
    if (momentumPct) momentumPct.textContent = `${rs.percentage}%`;
    if (momentumBar) momentumBar.style.width = `${Math.min(100, rs.percentage)}%`;
    if (momentumBadge) {
      if (stats.isRestDay) {
        momentumBadge.textContent = '[REST DAY]';
        momentumBadge.className = 'pixel-badge hard';
      } else if (rs.earnedRestDay) {
        momentumBadge.textContent = '[REST EARNED]';
        momentumBadge.className = 'pixel-badge easy';
      } else {
        momentumBadge.textContent = '[ACTIVE]';
        momentumBadge.className = 'pixel-badge medium';
      }
    }
    if (momentumDesc) {
      if (stats.isRestDay) {
        momentumDesc.textContent = '🛌 Rest Day active today! Relax or click "Practice Anyway" to unlock quests.';
      } else if (rs.earnedRestDay) {
        momentumDesc.textContent = '★ 20+ quests solved in 3 days! Rest day unlocked for today.';
      } else {
        const needed = Math.max(0, rs.threshold - rs.solvedInWindow);
        momentumDesc.textContent = `Solve ${needed} more quest${needed === 1 ? '' : 's'} in the 3-day window to earn a Rest Day!`;
      }
    }
  }

  // Quota and Backlog banner update
  const quotaHeader = document.getElementById('due-quota-header');
  const quotaText = document.getElementById('due-quota-text');
  const backlogBadge = document.getElementById('due-backlog-badge');
  const disperseRow = document.getElementById('due-disperse-row');

  const sessionTotal = stats.sessionTotal || stats.dueTodayCount;
  const sessionCompleted = stats.sessionCompleted || 0;
  const totalDue = stats.totalDueCount !== undefined ? stats.totalDueCount : stats.dueTodayCount;
  const backlogCount = Math.max(0, totalDue - stats.dueTodayCount);

  if (quotaHeader) {
    if (!stats.isRestDay && (sessionTotal > 0 || stats.dueTodayCount > 0)) {
      quotaHeader.style.display = 'block';
      if (quotaText) {
        quotaText.textContent = `⚔️ TODAY'S RAID: ${sessionCompleted}/${sessionTotal} CLEARED (${stats.dueTodayCount} LEFT)`;
      }
      if (backlogBadge) {
        if (backlogCount > 0) {
          backlogBadge.style.display = 'inline-block';
          backlogBadge.textContent = `${backlogCount} IN RESERVE`;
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

  await renderDueQuests(stats);
}

// 3. Render Due Quests (Tab 1)
async function renderDueQuests(stats = null) {
  const container = document.getElementById('due-quest-list');
  const emptyBox = document.getElementById('due-empty-box');
  const emptyDesc = document.getElementById('due-empty-desc');
  const pullExtraBtn = document.getElementById('btn-pull-extra');
  const restBox = document.getElementById('due-rest-box');
  if (!container || !emptyBox) return;

  const currentStats = stats || (await getStats());

  if (currentStats.isRestDay) {
    container.innerHTML = '';
    emptyBox.style.display = 'none';
    if (restBox) restBox.style.display = 'block';
    return;
  }

  const dueProblems = await getDueProblems();

  if (dueProblems.length === 0) {
    container.innerHTML = '';
    emptyBox.style.display = 'block';
    if (currentStats.sessionTotal > 0 && currentStats.sessionCompleted >= currentStats.sessionTotal) {
      if (emptyDesc) {
        emptyDesc.innerHTML = `★ RAID CLEARED! All ${currentStats.sessionTotal} quests completed today.<br>Your brain stats leveled up!`;
      }
    } else if (emptyDesc) {
      emptyDesc.innerHTML = `All daily LeetCode reviews completed.<br>Your brain stats leveled up!`;
    }
    if (pullExtraBtn) {
      pullExtraBtn.style.display = currentStats.totalDueCount > 0 ? 'block' : 'none';
    }
    return;
  }

  if (pullExtraBtn) pullExtraBtn.style.display = 'none';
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

  // Render the interactive Revision Heatmap
  await renderHeatmapView();
}

// 6b. Interactive Revision Activity Heatmap
async function renderHeatmapView() {
  const grid = document.getElementById('heatmap-grid');
  const totalBadge = document.getElementById('heatmap-total-badge');
  if (!grid) return;

  const heatmapData = await getHeatmapData(20);
  if (totalBadge) totalBadge.textContent = `${heatmapData.totalRevisions} REVISIONS`;

  grid.innerHTML = '';

  for (const week of heatmapData.weeks) {
    for (const day of week) {
      const cell = document.createElement('div');
      cell.className = `heatmap-cell lvl-${day.level} ${day.isToday ? 'today' : ''}`;
      cell.setAttribute('data-date', day.date);
      cell.title = `${day.dateFormatted}: ${day.revisionCount} revisions, ${day.newCount} new (${day.totalCount} total)`;

      cell.addEventListener('click', () => {
        grid.querySelectorAll('.heatmap-cell').forEach(c => c.classList.remove('selected'));
        cell.classList.add('selected');
        showHeatmapDayDetails(day);
      });

      grid.appendChild(cell);
    }
  }
}

function showHeatmapDayDetails(day) {
  const detailsBox = document.getElementById('heatmap-day-details');
  const titleEl = document.getElementById('details-day-title');
  const countEl = document.getElementById('details-day-count');
  const revCountEl = document.getElementById('details-rev-count');
  const newCountEl = document.getElementById('details-new-count');
  const listEl = document.getElementById('details-problems-list');
  if (!detailsBox || !titleEl || !listEl) return;

  detailsBox.style.display = 'block';
  titleEl.textContent = `📅 ${day.dateFormatted}${day.isToday ? ' (TODAY)' : ''}`;
  if (countEl) countEl.textContent = `${day.totalCount} SOLVED`;
  if (revCountEl) revCountEl.textContent = `🔄 ${day.revisionCount} REVISED`;
  if (newCountEl) newCountEl.textContent = `🆕 ${day.newCount} NEW`;

  listEl.innerHTML = '';
  if (!day.problems || day.problems.length === 0) {
    listEl.innerHTML = `<p class="pixel-sub-msg" style="margin: 6px 0; font-size: 11px;">💤 No quests solved on this day.</p>`;
    return;
  }

  for (const p of day.problems) {
    const row = document.createElement('div');
    row.className = 'heatmap-prob-row';
    const diff = p.difficulty || 'Medium';
    const diffClass = diff.toLowerCase();
    const isRev = p.isRevision;

    row.innerHTML = `
      <span class="px-tag ${isRev ? 'revision' : 'new'}">${isRev ? '🔄 REVISED' : '🆕 NEW'}</span>
      <a href="https://leetcode.com/problems/${p.slug}/" target="_blank" class="heatmap-prob-title" title="${escapeHtml(p.title)}">
        ${p.frontendId !== '?' ? '#' + p.frontendId + ' ' : ''}${escapeHtml(p.title)} ↗
      </a>
      <span class="pixel-badge ${diffClass}" style="font-size: 6px;">${diff.slice(0, 3).toUpperCase()}</span>
      <span style="font-size: 11px; color: #f1fa8c; font-family: 'VT323', monospace;">${escapeHtml(p.ratingLabel || 'Good')}</span>
    `;
    listEl.appendChild(row);
  }
}

// 7. Config (Settings) Tab (Tab 5)
function initConfigTab() {
  const algoSelect = /** @type {HTMLSelectElement} */ (document.getElementById('cfg-algorithm'));
  const stagesGroup = document.getElementById('cfg-leitner-group');
  const stagesInput = /** @type {HTMLInputElement} */ (document.getElementById('cfg-stages'));
  const autoScheduleCheck = /** @type {HTMLInputElement} */ (document.getElementById('cfg-auto-schedule'));
  const defaultRatingSelect = /** @type {HTMLSelectElement} */ (document.getElementById('cfg-default-rating'));
  const maxDailyInput = /** @type {HTMLInputElement} */ (document.getElementById('cfg-max-daily'));
  const dynamicRestCheck = /** @type {HTMLInputElement} */ (document.getElementById('cfg-dynamic-rest'));
  const restThresholdInput = /** @type {HTMLInputElement} */ (document.getElementById('cfg-rest-threshold'));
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
  if (dynamicRestCheck) dynamicRestCheck.checked = currentSettings?.dynamicRestDaysEnabled !== false;
  if (restThresholdInput) restThresholdInput.value = String(currentSettings?.restDayThresholdCount || 20);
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
      dynamicRestDaysEnabled: dynamicRestCheck ? dynamicRestCheck.checked : true,
      restDayThresholdCount: restThresholdInput ? parseInt(restThresholdInput.value || '20', 10) : 20,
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

function initPopupNotepad() {
  const btn = document.getElementById('hud-notepad-btn');
  const overlay = document.getElementById('popup-notepad-overlay');
  const closeBtn = document.getElementById('popup-notepad-close');
  const textarea = /** @type {HTMLTextAreaElement} */ (document.getElementById('popup-notepad-text'));
  const statusBadge = document.getElementById('popup-notepad-status');
  const countsSpan = document.getElementById('popup-notepad-counts');
  const copyBtn = document.getElementById('popup-notepad-copy');

  if (!btn || !overlay || !textarea) return;

  function updateCounts() {
    const val = textarea.value;
    const lines = val ? val.split('\n').length : 1;
    if (countsSpan) countsSpan.textContent = `LINES: ${lines} • CHARS: ${val.length}`;
  }

  btn.addEventListener('click', async () => {
    const data = await getNotepad();
    textarea.value = data?.content || '';
    updateCounts();
    overlay.style.display = 'flex';
    textarea.focus();
  });

  closeBtn?.addEventListener('click', () => {
    overlay.style.display = 'none';
  });

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) {
      overlay.style.display = 'none';
    }
  });

  let saveTimeout = null;
  textarea.addEventListener('input', () => {
    updateCounts();
    if (statusBadge) statusBadge.textContent = 'SAVING...';
    if (saveTimeout) clearTimeout(saveTimeout);
    saveTimeout = setTimeout(async () => {
      await saveNotepad({ content: textarea.value });
      if (statusBadge) statusBadge.textContent = 'SAVED 💾';
    }, 300);
  });

  copyBtn?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(textarea.value);
      copyBtn.textContent = 'COPIED! 📋';
      setTimeout(() => { copyBtn.textContent = 'COPY'; }, 1500);
    } catch {
      textarea.select();
      document.execCommand('copy');
      copyBtn.textContent = 'COPIED! 📋';
      setTimeout(() => { copyBtn.textContent = 'COPY'; }, 1500);
    }
  });
}
