/**
 * LeetRecall Content Script - Pixel Art Edition
 * Intercepts LeetCode solved events and displays retro 8-bit Quest Cleared modal
 */

import { fetchProblemDetails, parseSlugFromUrl, extractProblemFromDOM, fetchProblemSubmissionHistory, fetchCurrentUserInfo } from '../core/leetcode.js';
import { getProblem, logReview, getSettings, saveSettings, recordSubmissionOnly, getNotepad, saveNotepad, getNotepadButtonPos, saveNotepadButtonPos, updateProblemNotes } from '../core/storage.js';
import { getSchedulePreview, RECALL_RATINGS } from '../core/srs.js';
import { isDue, formatRelative, formatDate, isReviewedToday } from '../core/dateUtils.js';
import { getRandomEasterEgg, matchEasterEggByText, createKonamiTracker, ANIME_EASTER_EGGS } from '../core/easterEggs.js';
import { executeScreenAttack, applyNotepadTheme, triggerRandomVisualEasterEgg, SCREEN_ATTACKS, NOTEPAD_THEMES } from '../core/animeFx.js';

let lastProcessedSubmissionTime = 0;
let lastProcessedSubmissionId = null;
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

// 2. Listen for messages from injected interceptor (Strict single source of truth)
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

// 3. Handle verified accepted submission event
async function handleAcceptedSubmission(submissionDetails) {
  const now = Date.now();
  const subId = submissionDetails?.submissionId;

  // Deduplicate by submission ID and timestamp cooldown
  if (subId && subId === lastProcessedSubmissionId) {
    return;
  }
  if (now - lastProcessedSubmissionTime < 5000) {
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

  // 3. Deduplicate multiple submissions on the same day:
  // Only mark the first successful submission per day per problem.
  // If resubmitted on the same day, do NOT recount days or advance schedule.
  if (existingRecord && isReviewedToday(existingRecord)) {
    if (submissionDetails) {
      try {
        await recordSubmissionOnly(slug, submissionDetails);
      } catch {
        // Ignore
      }
    }

    updateFloatingWidget();

    const nextStr = existingRecord.nextReviewDate
      ? formatRelative(existingRecord.nextReviewDate).toUpperCase()
      : `${existingRecord.interval || 1}D`;

    const titlePrefix = (problemMeta.frontendId && problemMeta.frontendId !== '?')
      ? `#${problemMeta.frontendId} `
      : '';

    showPixelToast(
      `★ ${titlePrefix}ALREADY RECORDED TODAY! • NEXT: ${nextStr} ★`
    );
    return;
  }

  // 4. If autoScheduleDefault is enabled (default), save automatically without asking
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

      // 40% chance of an intensive anime attack zapping across the code to celebrate!
      if (Math.random() < 0.40) {
        setTimeout(() => {
          executeScreenAttack();
        }, 1200);
      }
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

      if (Math.random() < 0.40) {
        setTimeout(() => {
          executeScreenAttack();
        }, 600);
      }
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

// 9. Secret Anime Easter Egg Display System
let currentAnimeEgg = null;
let lastEggTriggerTime = 0;

function showAnimeEasterEgg(egg) {
  if (!egg) return;
  const now = Date.now();
  if (now - lastEggTriggerTime < 3500) return;
  lastEggTriggerTime = now;

  if (currentAnimeEgg) {
    currentAnimeEgg.remove();
    currentAnimeEgg = null;
  }

  const eggEl = document.createElement('div');
  eggEl.id = 'leetrepeat-anime-egg';
  eggEl.className = 'leetrepeat-anime-egg';
  eggEl.innerHTML = `
    <div class="lr-egg-header">
      <span class="lr-egg-badge" style="color:${egg.themeColor || '#ff79c6'};border-color:${egg.themeColor || '#ff79c6'};">
        ★ [${escapeHtml(egg.anime.toUpperCase())}] ★
      </span>
      <button class="lr-egg-close" id="lr-egg-close-btn">[X]</button>
    </div>
    <div class="lr-egg-content">
      <span class="lr-egg-icon">${egg.icon || '👾'}</span>
      <span class="lr-egg-quote">${escapeHtml(egg.quote)}</span>
    </div>
  `;

  appendToPage(eggEl);
  currentAnimeEgg = eggEl;

  eggEl.querySelector('#lr-egg-close-btn')?.addEventListener('click', () => {
    eggEl.remove();
    currentAnimeEgg = null;
  });

  setTimeout(() => {
    if (eggEl.parentElement) {
      eggEl.style.opacity = '0';
      eggEl.style.transform = 'translate(-50%, -15px)';
      setTimeout(() => eggEl.remove(), 300);
    }
  }, 7500);
}

// 10. Draggable Retro Notepad Button & Modal Interface
let currentNotepadModal = null;
let activeNotepadTab = 'global';
let notepadSaveTimeout = null;

async function initDraggableNotepadButton() {
  let button = document.getElementById('leetrepeat-notepad-button');
  if (!button) {
    button = document.createElement('div');
    button.id = 'leetrepeat-notepad-button';
    button.title = 'Drag to reposition • Click to open 8-Bit Notepad';
    button.innerHTML = `
      <span class="widget-icon">📝</span>
      <span>NOTEPAD</span>
    `;
    appendToPage(button);
  }

  // Restore saved position if present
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
        button.style.right = 'auto';
        button.style.bottom = 'auto';
      }
    }
  } catch (err) {
    // Ignore in case of storage glitch
  }

  // Setup dragging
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

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  }

  function onMouseMove(e) {
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;

    if (!hasMoved && (Math.abs(dx) > 3 || Math.abs(dy) > 3)) {
      hasMoved = true;
      isDragging = true;
      button.classList.add('is-dragging');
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
      button.style.right = 'auto';
      button.style.bottom = 'auto';
    }
  }

  async function onMouseUp(e) {
    document.removeEventListener('mousemove', onMouseMove);
    document.removeEventListener('mouseup', onMouseUp);

    if (isDragging) {
      button.classList.remove('is-dragging');
      try {
        await saveNotepadButtonPos({
          left: button.style.left,
          top: button.style.top
        });
      } catch {
        // Ignore
      }
      setTimeout(() => {
        isDragging = false;
        hasMoved = false;
      }, 50);
    } else if (!hasMoved) {
      toggleNotepadModal();
    }
  }

  button.addEventListener('mousedown', onMouseDown);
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
      // Ignore
    }
  }

  const notepadData = await getNotepad();
  const globalContent = notepadData?.content || '';
  const problemContent = problem?.notes || '';

  const modal = document.createElement('div');
  modal.id = 'leetrepeat-notepad-modal';

  modal.innerHTML = `
    <div class="lr-notepad-header" id="lr-notepad-drag-handle">
      <div class="lr-notepad-title-group">
        <span style="font-size:13px;">📝</span>
        <span class="lr-notepad-title">8-BIT NOTEPAD</span>
        <span class="lr-notepad-status" id="lr-notepad-status">SAVED 💾</span>
      </div>
      <div class="lr-notepad-header-actions">
        <button class="lr-notepad-icon-btn lr-notepad-close-btn" id="lr-notepad-close" title="Close Notepad">[X]</button>
      </div>
    </div>

    <div class="lr-notepad-tabs">
      <button class="lr-notepad-tab-btn ${activeNotepadTab === 'global' ? 'active' : ''}" data-tab="global">
        🌐 ALL THINGS
      </button>
      ${slug ? `
        <button class="lr-notepad-tab-btn ${activeNotepadTab === 'problem' ? 'active' : ''}" data-tab="problem">
          👾 THIS QUEST ${problem?.frontendId && problem.frontendId !== '?' ? `(#${problem.frontendId})` : ''}
        </button>
      ` : ''}
    </div>

    <div class="lr-notepad-body">
      <textarea
        id="lr-notepad-input"
        class="lr-notepad-textarea"
        placeholder="> Write notes, algorithms, edge cases, formulas, or anything you need..."
        spellcheck="false"
      >${activeNotepadTab === 'global' ? escapeHtml(globalContent) : escapeHtml(problemContent)}</textarea>
    </div>

    <div class="lr-notepad-footer">
      <span class="lr-notepad-counts" id="lr-notepad-counts">LINES: 1 • CHARS: 0</span>
      <div class="lr-notepad-footer-actions">
        <button class="lr-btn lr-btn-secondary" id="lr-notepad-copy-btn" style="padding:4px 8px;font-size:7px;">COPY</button>
        <button class="lr-btn lr-btn-secondary" id="lr-notepad-clear-btn" style="padding:4px 8px;font-size:7px;color:#ff5555;">CLEAR</button>
      </div>
    </div>
  `;

  appendToPage(modal);
  currentNotepadModal = modal;

  const textarea = modal.querySelector('#lr-notepad-input');
  const statusBadge = modal.querySelector('#lr-notepad-status');
  const countsSpan = modal.querySelector('#lr-notepad-counts');
  const closeBtn = modal.querySelector('#lr-notepad-close');
  const copyBtn = modal.querySelector('#lr-notepad-copy-btn');
  const clearBtn = modal.querySelector('#lr-notepad-clear-btn');
  const dragHandle = modal.querySelector('#lr-notepad-drag-handle');
  const tabButtons = modal.querySelectorAll('.lr-notepad-tab-btn');

  function updateCounts() {
    const val = textarea.value;
    const lines = val ? val.split('\n').length : 1;
    const chars = val.length;
    countsSpan.textContent = `LINES: ${lines} • CHARS: ${chars}`;
  }
  updateCounts();
  textarea.focus();

  setupModalDrag(modal, dragHandle);

  let typingKeystrokes = 0;
  textarea.addEventListener('input', () => {
    updateCounts();
    statusBadge.textContent = 'SAVING...';
    statusBadge.classList.add('saving');

    // Spontaneous keystroke surprise roll
    typingKeystrokes++;
    if (typingKeystrokes % 75 === 0 && Math.random() < 0.35) {
      triggerRandomVisualEasterEgg(modal);
    }

    // Specific keyword graphic attacks / takeovers
    const lower = textarea.value.toLowerCase();
    if (lower.includes('bankai')) {
      applyNotepadTheme(modal, 'theme-ichigo-bankai');
    } else if (lower.includes('kamehameha')) {
      executeScreenAttack('kamehameha');
    } else if (lower.includes('chidori')) {
      executeScreenAttack('chidori');
    } else if (lower.includes('dimension slash') || lower.includes('yami')) {
      executeScreenAttack('dimension-slash');
    } else if (lower.includes('za warudo') || lower.includes('toki wo tomare')) {
      executeScreenAttack('za-warudo');
    } else if (lower.includes('megiddo')) {
      executeScreenAttack('megiddo');
    } else if (lower.includes('super saiyan')) {
      applyNotepadTheme(modal, 'theme-super-saiyan');
    } else if (lower.includes('kurama') || lower.includes('nine tails')) {
      applyNotepadTheme(modal, 'theme-nine-tails');
    } else if (lower.includes('slime') || lower.includes('rimuru')) {
      applyNotepadTheme(modal, 'theme-rimuru-slime');
    } else if (lower.includes('wicked phase') || lower.includes('iruma')) {
      applyNotepadTheme(modal, 'theme-iruma-wicked');
    } else if (lower.includes('stone cannon') || lower.includes('rudeus')) {
      executeScreenAttack('mushoku-stone-cannon');
    }

    if (notepadSaveTimeout) clearTimeout(notepadSaveTimeout);
    notepadSaveTimeout = setTimeout(async () => {
      const text = textarea.value;
      if (activeNotepadTab === 'global') {
        await saveNotepad({ content: text });
      } else if (slug) {
        await updateProblemNotes(slug, text);
      }
      statusBadge.textContent = 'SAVED 💾';
      statusBadge.classList.remove('saving');
    }, 300);
  });

  tabButtons.forEach(btn => {
    btn.addEventListener('click', async () => {
      const targetTab = btn.getAttribute('data-tab');
      if (targetTab === activeNotepadTab) return;

      const currentText = textarea.value;
      if (activeNotepadTab === 'global') {
        await saveNotepad({ content: currentText });
      } else if (slug) {
        await updateProblemNotes(slug, currentText);
      }

      activeNotepadTab = targetTab;
      tabButtons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      if (activeNotepadTab === 'global') {
        const freshNotepad = await getNotepad();
        textarea.value = freshNotepad?.content || '';
      } else if (slug) {
        const freshProblem = await getProblem(slug);
        textarea.value = freshProblem?.notes || '';
      }
      updateCounts();
      textarea.focus();
    });
  });

  copyBtn.addEventListener('click', async () => {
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

  clearBtn.addEventListener('click', async () => {
    if (window.confirm('Clear all notes in this tab?')) {
      textarea.value = '';
      updateCounts();
      if (activeNotepadTab === 'global') {
        await saveNotepad({ content: '' });
      } else if (slug) {
        await updateProblemNotes(slug, '');
      }
      statusBadge.textContent = 'SAVED 💾';
      statusBadge.classList.remove('saving');
    }
  });

  closeBtn.addEventListener('click', () => {
    modal.remove();
    currentNotepadModal = null;
  });

  function onKeyDown(e) {
    if (e.key === 'Escape') {
      if (currentNotepadModal) {
        currentNotepadModal.remove();
        currentNotepadModal = null;
        document.removeEventListener('keydown', onKeyDown);
      }
    }
  }
  document.addEventListener('keydown', onKeyDown);
}

function setupModalDrag(modal, handle) {
  let isDragging = false;
  let startX = 0;
  let startY = 0;
  let shiftX = 0;
  let shiftY = 0;

  handle.addEventListener('mousedown', (e) => {
    if (e.target.closest('button')) return;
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
      modal.style.right = 'auto';
    }

    function onMouseUp() {
      isDragging = false;
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    }

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  });
}

// 11. Ambient Random Anime Easter Eggs & Konami Code Listener
function initAmbientEasterEggs() {
  const konamiHandler = createKonamiTracker(() => {
    executeScreenAttack();
  });
  window.addEventListener('keydown', (e) => {
    konamiHandler(e.key);
  });

  function scheduleNextAmbientEgg() {
    // Spontaneous random delay between 75s and 210s (1m15s - 3m30s)
    const delay = Math.floor(75000 + Math.random() * 135000);
    setTimeout(() => {
      // 70% chance to execute a spontaneous intensive visual easter egg (attack or theme takeover)
      if (Math.random() < 0.70) {
        triggerRandomVisualEasterEgg(currentNotepadModal);
      }
      scheduleNextAmbientEgg();
    }, delay);
  }
  scheduleNextAmbientEgg();

  // Spontaneous 20% surprise chance on page load after 15s
  setTimeout(() => {
    if (Math.random() < 0.20) {
      triggerRandomVisualEasterEgg(currentNotepadModal);
    }
  }, 15000);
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
setTimeout(initFloatingWidget, 1500);
setTimeout(initDraggableNotepadButton, 1200);
setTimeout(initAmbientEasterEggs, 2000);

window.addEventListener('popstate', () => {
  setTimeout(updateFloatingWidget, 1000);
});
