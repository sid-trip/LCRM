/**
 * LeetRecall Content Script - Pixel Art Edition
 * Intercepts LeetCode solved events and displays retro 8-bit Quest Cleared modal
 */

import { fetchProblemDetails, parseSlugFromUrl, extractProblemFromDOM, fetchProblemSubmissionHistory, fetchCurrentUserInfo } from '../core/leetcode.js';
import { getProblem, logReview, getSettings, saveSettings } from '../core/storage.js';
import { getSchedulePreview, RECALL_RATINGS } from '../core/srs.js';
import { isDue, formatRelative, formatDate } from '../core/dateUtils.js';

let lastProcessedSubmissionTime = 0;
let currentModalOverlay = null;
let currentWidgetPopover = null;

// Safe DOM append helper that never crashes even if body is not yet ready
function appendToPage(el) {
  const target = document.body || document.documentElement;
  if (target) {
    target.appendChild(el);
  } else {
    window.addEventListener('DOMContentLoaded', () => {
      const lateTarget = document.body || document.documentElement;
      if (lateTarget) lateTarget.appendChild(el);
    }, { once: true });
  }
}

// 1. Inject the network interceptor script into page DOM
function injectNetworkInterceptor() {
  try {
    const target = document.head || document.documentElement || document.body;
    if (!target) return;
    const script = document.createElement('script');
    script.src = chrome.runtime.getURL('injected/interceptor.js');
    script.onload = () => script.remove();
    target.appendChild(script);
  } catch (err) {
    // Interceptor is already natively loaded via manifest MAIN world
  }
}

// 2. Listen for messages from injected interceptor
window.addEventListener('message', (event) => {
  if (event.source !== window || !event.data || event.data.type !== 'LEETREPEAT_SUBMISSION_ACCEPTED') {
    return;
  }
  handleAcceptedSubmission(event.data.payload);
});

document.addEventListener('leetrepeat:accepted', (event) => {
  if (event.detail) {
    handleAcceptedSubmission(event.detail);
  }
});

// 3. Fallback: MutationObserver for DOM changes indicating "Accepted"
function setupDOMObserver() {
  let debounceTimeout = null;

  const observer = new MutationObserver((mutations) => {
    const slug = parseSlugFromUrl(window.location.pathname);
    if (!slug) return;

    for (const mutation of mutations) {
      if (mutation.type === 'childList' && mutation.addedNodes.length) {
        for (const node of mutation.addedNodes) {
          if (node.nodeType === Node.ELEMENT_NODE) {
            const el = /** @type {HTMLElement} */ (node);
            const text = el.textContent || '';
            if (text.includes('Accepted') && (
              el.matches('[data-e2e-locator="submission-result"]') ||
              el.querySelector('[data-e2e-locator="submission-result"]') ||
              el.className.includes('green') ||
              el.className.includes('success')
            )) {
              if (debounceTimeout) clearTimeout(debounceTimeout);
              debounceTimeout = setTimeout(() => {
                handleAcceptedSubmission({ slug });
              }, 600);
              return;
            }
          }
        }
      }
    }
  });

  observer.observe(document.body, { childList: true, subtree: true });
}

// 4. Handle accepted submission event
async function handleAcceptedSubmission(submissionDetails) {
  const now = Date.now();
  if (now - lastProcessedSubmissionTime < 8000) {
    return;
  }
  lastProcessedSubmissionTime = now;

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
    problemMeta = extractProblemFromDOM() || { slug, title: slug, difficulty: 'Medium' };
  }

  // 1. Fetch historical solve dates for this problem
  let pastSolves = [];
  try {
    pastSolves = await fetchProblemSubmissionHistory(slug);
  } catch {
    // Ignore if unauthenticated
  }
  const pastDates = pastSolves.map(s => s.date);

  // 2. Auto-detect username if signed in
  try {
    const userInfo = await fetchCurrentUserInfo();
    if (userInfo?.username && !settings.leetcodeUsername) {
      await saveSettings({ leetcodeUsername: userInfo.username });
    }
  } catch {
    // Ignore
  }

  const existingRecord = await getProblem(slug);

  // 3. If autoScheduleDefault is enabled (default), save automatically without asking
  if (settings.autoScheduleDefault !== false) {
    const defaultRating = settings.defaultRecallRating || RECALL_RATINGS.GOOD;
    const ratingLabels = { 1: 'AGAIN', 2: 'HARD', 3: 'GOOD', 4: 'EASY' };
    const label = ratingLabels[defaultRating] || 'GOOD';

    try {
      const { srsUpdate } = await logReview({
        slug: problemMeta.slug,
        rating: defaultRating,
        submissionMeta: submissionDetails,
        problemDetails: problemMeta,
        pastSolveDates: pastDates
      });

      updateFloatingWidget();

      const solveCountStr = pastDates.length > 1 ? ` (${pastDates.length}X SOLVED)` : '';
      showPixelToastWithAction(
        `★ #${problemMeta.frontendId} AUTO-LOGGED [${label}]${solveCountStr} • NEXT: ${srsUpdate.interval}d ★`,
        'EDIT',
        () => {
          showCelebratoryModal(problemMeta, existingRecord, submissionDetails, settings, pastDates);
        }
      );
    } catch (err) {
      console.error('[LeetRecall] Auto-save review failed:', err);
    }
    return;
  }

  // Otherwise, if autoScheduleDefault is turned OFF in settings, show interactive prompt
  showCelebratoryModal(problemMeta, existingRecord, submissionDetails, settings, pastDates);
}

// 5. Render Pixel Art Quest Cleared Modal
async function showCelebratoryModal(problemMeta, existingRecord, submissionDetails, settings, pastDates = []) {
  if (currentModalOverlay) {
    currentModalOverlay.remove();
    currentModalOverlay = null;
  }

  const previews = getSchedulePreview(existingRecord || {}, settings);
  let selectedRating = settings.defaultRecallRating || RECALL_RATINGS.GOOD;
  let autoSaveSeconds = 15;
  let autoSaveInterval = null;

  const overlay = document.createElement('div');
  overlay.id = 'leetrepeat-modal-overlay';

  const diff = problemMeta.difficulty || 'Medium';
  const diffClass = diff.toLowerCase();
  const monsterTier = diff === 'Easy' ? 'SLIME' : diff === 'Hard' ? 'DRAGON' : 'GOBLIN';
  const runtimeText = submissionDetails?.runtime ? `TIME: ${submissionDetails.runtime}` : '';
  const memoryText = submissionDetails?.memory ? `MEM: ${submissionDetails.memory}` : '';
  const statsLine = [runtimeText, memoryText].filter(Boolean).join(' • ');

  const historyDatesStr = (pastDates && pastDates.length)
    ? `SOLVED ${pastDates.length}X: ${pastDates.slice(-3).map(d => formatDate(d)).join(', ')}`
    : '';

  overlay.innerHTML = `
    <div class="leetrepeat-modal">
      <div class="leetrepeat-modal-header">
        <div class="leetrepeat-modal-title">
          <span>👾</span>
          <span>★ QUEST CLEARED! ★</span>
        </div>
        <button class="leetrepeat-modal-close" id="lr-close-btn">[X]</button>
      </div>

      <div class="leetrepeat-modal-body">
        <div class="leetrepeat-problem-info">
          <div class="leetrepeat-problem-name">
            <span>${problemMeta.frontendId !== '?' ? `#${problemMeta.frontendId} ` : ''}${escapeHtml(problemMeta.title)}</span>
            <span class="diff-badge ${diffClass}">[${monsterTier}]</span>
          </div>
          ${statsLine ? `<div class="leetrepeat-stats-row">${escapeHtml(statsLine)}</div>` : ''}
          ${historyDatesStr ? `<div class="leetrepeat-stats-row" style="color:#f1fa8c;">📅 ${escapeHtml(historyDatesStr)}</div>` : ''}
        </div>

        <div>
          <div class="leetrepeat-section-label">SELECT RECALL DIFFICULTY:</div>
          <div class="leetrepeat-ratings-grid">
            <button class="lr-rating-btn rating-1 ${selectedRating === 1 ? 'active' : ''}" data-rating="1">
              <span>💀 AGAIN</span>
              <span class="rating-interval">${previews[1]?.label || '1d'}</span>
            </button>
            <button class="lr-rating-btn rating-2 ${selectedRating === 2 ? 'active' : ''}" data-rating="2">
              <span>⚔️ HARD</span>
              <span class="rating-interval">${previews[2]?.label || '2d'}</span>
            </button>
            <button class="lr-rating-btn rating-3 ${selectedRating === 3 ? 'active' : ''}" data-rating="3">
              <span>🛡️ GOOD</span>
              <span class="rating-interval">${previews[3]?.label || '4d'}</span>
            </button>
            <button class="lr-rating-btn rating-4 ${selectedRating === 4 ? 'active' : ''}" data-rating="4">
              <span>⭐ EASY</span>
              <span class="rating-interval">${previews[4]?.label || '8d'}</span>
            </button>
          </div>
        </div>

        <div>
          <div class="leetrepeat-section-label">QUEST MEMO / PATTERNS:</div>
          <textarea class="leetrepeat-notes-input" id="lr-notes-input" placeholder="> Record edge cases or algorithm insights...">${existingRecord?.notes ? escapeHtml(existingRecord.notes) : ''}</textarea>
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

  const closeBtn = overlay.querySelector('#lr-close-btn');
  const dismissBtn = overlay.querySelector('#lr-dismiss-btn');
  const saveBtn = overlay.querySelector('#lr-save-btn');
  const notesInput = /** @type {HTMLTextAreaElement} */ (overlay.querySelector('#lr-notes-input'));
  const timerText = overlay.querySelector('#lr-timer-text');
  const progressFill = /** @type {HTMLElement} */ (overlay.querySelector('#lr-progress-fill'));
  const ratingButtons = overlay.querySelectorAll('.lr-rating-btn');

  function pauseAutoSave() {
    if (autoSaveInterval) {
      clearInterval(autoSaveInterval);
      autoSaveInterval = null;
      const ind = overlay.querySelector('#lr-autosave-ind');
      if (ind) ind.innerHTML = '<span style="color:#8b82a8">PAUSED</span>';
    }
  }

  notesInput.addEventListener('focus', pauseAutoSave);
  notesInput.addEventListener('input', pauseAutoSave);

  ratingButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      pauseAutoSave();
      ratingButtons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      selectedRating = parseInt(btn.getAttribute('data-rating') || '3', 10);
    });
  });

  async function performSave() {
    pauseAutoSave();
    const notes = notesInput ? notesInput.value.trim() : '';

    try {
      await logReview({
        slug: problemMeta.slug,
        rating: selectedRating,
        notes,
        submissionMeta: submissionDetails,
        problemDetails: problemMeta
      });

      showPixelToast(`★ #${problemMeta.frontendId} ENROLLED IN SRS! ★`);
      updateFloatingWidget();
    } catch (err) {
      console.error('[LeetRecall] Save failed:', err);
    }

    if (overlay.parentNode) overlay.remove();
    currentModalOverlay = null;
  }

  saveBtn.addEventListener('click', performSave);
  closeBtn.addEventListener('click', () => {
    pauseAutoSave();
    overlay.remove();
    currentModalOverlay = null;
  });
  dismissBtn.addEventListener('click', () => {
    pauseAutoSave();
    overlay.remove();
    currentModalOverlay = null;
  });

  autoSaveInterval = setInterval(() => {
    autoSaveSeconds--;
    if (timerText) timerText.textContent = `${autoSaveSeconds}s`;
    if (progressFill) progressFill.style.width = `${(autoSaveSeconds / 15) * 100}%`;

    if (autoSaveSeconds <= 0) {
      performSave();
    }
  }, 1000);
}

// 6. Floating Pixel Widget on Problem Pages
async function initFloatingWidget() {
  const slug = parseSlugFromUrl(window.location.pathname);
  if (!slug) return;

  let widget = document.getElementById('leetrepeat-floating-widget');
  if (!widget) {
    widget = document.createElement('div');
    widget.id = 'leetrepeat-floating-widget';
    appendToPage(widget);
  }

  await updateFloatingWidget();

  widget.onclick = async (e) => {
    e.stopPropagation();
    toggleWidgetPopover();
  };
}

async function updateFloatingWidget() {
  const widget = document.getElementById('leetrepeat-floating-widget');
  if (!widget) return;

  const slug = parseSlugFromUrl(window.location.pathname);
  if (!slug) {
    widget.style.display = 'none';
    return;
  }
  widget.style.display = 'flex';

  const record = await getProblem(slug);
  if (!record || !record.nextReviewDate) {
    widget.className = '';
    widget.innerHTML = `
      <span class="widget-icon">👾</span>
      <span>RECALL</span>
      <span class="widget-badge">+TRACK</span>
    `;
    return;
  }

  const isProblemDue = isDue(record.nextReviewDate);
  const relativeStr = formatRelative(record.nextReviewDate);

  if (isProblemDue) {
    widget.className = 'due-today';
    widget.innerHTML = `
      <span class="widget-icon">⚔️</span>
      <span>DUE TODAY</span>
      <span class="widget-badge">RAID</span>
    `;
  } else {
    widget.className = '';
    widget.innerHTML = `
      <span class="widget-icon">⏱️</span>
      <span>${relativeStr.toUpperCase()}</span>
      <span class="widget-badge">#${record.repetitions || 0}</span>
    `;
  }
}

// 7. Popover for Floating Widget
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

  const popover = document.createElement('div');
  popover.id = 'leetrepeat-widget-popover';

  const isProblemDue = record && isDue(record.nextReviewDate);
  const statusBadge = record
    ? (isProblemDue ? '<span class="diff-badge hard">DUE TODAY</span>' : `<span class="diff-badge easy">${formatRelative(record.nextReviewDate).toUpperCase()}</span>`)
    : '<span class="diff-badge medium">NOT ENROLLED</span>';

  popover.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
      <b style="font-family:'Press Start 2P',monospace;font-size:9px;color:#fff;">#${problemMeta.frontendId || ''} ${escapeHtml(problemMeta.title)}</b>
      ${statusBadge}
    </div>

    ${record ? `
      <div style="font-size:13px;color:#8be9fd;margin-bottom:10px;background:#1f1b2e;padding:6px 8px;border:1px solid #473e63;">
        <div>INTERVAL: <b>${record.interval || 0}d</b> • STAGE: <b>#${record.repetitions || 0}</b></div>
        ${record.pastSolveDates && record.pastSolveDates.length ? `<div style="margin-top:4px;color:#f1fa8c;font-size:12px;">📅 SOLVED: <b>${record.pastSolveDates.length}X</b> (${record.pastSolveDates.slice(-2).map(d => formatDate(d)).join(', ')})</div>` : ''}
        ${record.notes ? `<div style="margin-top:4px;color:#e0dcf0;">&gt; "${escapeHtml(record.notes)}"</div>` : ''}
      </div>
    ` : ''}

    <div style="font-family:'Press Start 2P',monospace;font-size:7px;color:#bd93f9;margin-bottom:6px;">
      LOG PRACTICE RAID:
    </div>

    <div class="leetrepeat-ratings-grid" style="margin-bottom:10px;">
      <button class="lr-rating-btn rating-1" data-rating="1">
        <span>💀 AGAIN</span>
        <span class="rating-interval">${previews[1]?.label || '1d'}</span>
      </button>
      <button class="lr-rating-btn rating-2" data-rating="2">
        <span>⚔️ HARD</span>
        <span class="rating-interval">${previews[2]?.label || '2d'}</span>
      </button>
      <button class="lr-rating-btn rating-3" data-rating="3">
        <span>🛡️ GOOD</span>
        <span class="rating-interval">${previews[3]?.label || '4d'}</span>
      </button>
      <button class="lr-rating-btn rating-4" data-rating="4">
        <span>⭐ EASY</span>
        <span class="rating-interval">${previews[4]?.label || '8d'}</span>
      </button>
    </div>

    <div style="display:flex;justify-content:flex-end;">
      <button class="lr-btn lr-btn-secondary" id="lr-popover-close">CLOSE</button>
    </div>
  `;

  appendToPage(popover);
  currentWidgetPopover = popover;

  popover.querySelectorAll('.lr-rating-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const rating = parseInt(btn.getAttribute('data-rating') || '3', 10);
      await logReview({
        slug,
        rating,
        problemDetails: problemMeta
      });
      showPixelToast('★ RAID COMPLETED! ★');
      updateFloatingWidget();
      popover.remove();
      currentWidgetPopover = null;
    });
  });

  popover.querySelector('#lr-popover-close')?.addEventListener('click', () => {
    popover.remove();
    currentWidgetPopover = null;
  });

  document.addEventListener('click', function closeOut(e) {
    if (!popover.contains(/** @type {Node} */ (e.target)) && e.target !== document.getElementById('leetrepeat-floating-widget')) {
      popover.remove();
      currentWidgetPopover = null;
      document.removeEventListener('click', closeOut);
    }
  });
}

// 8. Helper Toasts
function showPixelToast(message) {
  const toast = document.createElement('div');
  toast.className = 'leetrepeat-toast';
  toast.textContent = message;
  appendToPage(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    setTimeout(() => toast.remove(), 200);
  }, 3000);
}

function showPixelToastWithAction(message, actionLabel, onAction) {
  const toast = document.createElement('div');
  toast.className = 'leetrepeat-toast';
  toast.style.display = 'flex';
  toast.style.alignItems = 'center';
  toast.style.gap = '12px';

  const textSpan = document.createElement('span');
  textSpan.textContent = message;
  toast.appendChild(textSpan);

  if (actionLabel && onAction) {
    const actionBtn = document.createElement('button');
    actionBtn.className = 'lr-btn lr-btn-secondary';
    actionBtn.style.padding = '4px 8px';
    actionBtn.style.fontSize = '8px';
    actionBtn.style.color = '#50fa7b';
    actionBtn.style.borderColor = '#50fa7b';
    actionBtn.textContent = actionLabel;
    actionBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toast.remove();
      onAction();
    });
    toast.appendChild(actionBtn);
  }

  appendToPage(toast);
  setTimeout(() => {
    if (toast.parentElement) {
      toast.style.opacity = '0';
      setTimeout(() => toast.remove(), 250);
    }
  }, 5000);
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

injectNetworkInterceptor();
setupDOMObserver();
setTimeout(initFloatingWidget, 1500);

window.addEventListener('popstate', () => {
  setTimeout(updateFloatingWidget, 1000);
});
