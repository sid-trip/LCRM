# Agent Onboarding & Architecture Guide: LeetRecall

Welcome, Agent. This document contains everything you need to know about **LeetRecall**, its architectural blueprints, user preferences, hard constraints, file map, and development protocols.

---

## 1. Project Mission & Core Philosophy

**LeetRecall** is an 8-bit retro pixel-art styled Chrome extension (Manifest V3) that adds an intelligent **Spaced Repetition System (SRS)** directly to LeetCode.

### The Problem It Solves
Most programmers solve a LeetCode problem once and forget the algorithmic pattern within 2 weeks. LeetRecall automatically captures genuinely accepted submissions and schedules review quests at scientifically spaced intervals (1 day, 4 days, 10 days, 25 days...) using SuperMemo-2 (SM-2) or Leitner box algorithms.

### Fundamental Philosophy
- **Zero External Dashboards**: Everything happens inside the Chrome popup and on-page LeetCode overlay.
- **Pure Local Privacy**: All SRS schedules, review logs, and notes are stored locally in `chrome.storage.local`.
- **Delightful 8-Bit Retro Gaming Theme**: Turns repetitive algorithmic grind into an 8-bit RPG quest line.

---

## 2. Non-Negotiable User Preferences & Constraints

These are absolute rules derived directly from user feedback. **Never violate these rules:**

### Rule 1: NO EXTERNAL DASHBOARDS (EVER)
> *"PLEASE I DONT WANT ANOTHER DASHBOARD TO VIEW EVERYTHING!!! i just need a pop up right where i click the extension."*

- **NEVER** create separate web pages, external dashboards, full-tab dashboard pages (`chrome.tabs.create`), or external web apps.
- **ALL** stats, quest logs, calendar forecasts, settings, and review queues MUST live entirely inside the extension popup ([`src/popup/popup.html`](file:///home/sky/Documents/CODE/Leetcode%20practice%20reminder/src/popup/popup.html)) and the problem page floating widget.

### Rule 2: Strict 8-Bit Pixel Art Aesthetic
- **Fonts**:
  - Headers, badges, titles, buttons: `'Press Start 2P', monospace` (9–10px)
  - Card bodies, statistics, lists, quest logs: `'VT323', monospace` (17–18px)
- **Palette (Dracula / Cyberpunk 8-Bit)**:
  - Backgrounds: `#0f0c1b`, `#1a162b`, `#282a36`
  - High-contrast text: `#ffffff`, `#e0dcf0`
  - Accent / HP / Status: `#50fa7b` (Success/Good), `#8be9fd` (Cyan/Stats), `#ff79c6` (Pink/Streak), `#f1fa8c` (Yellow/Warning), `#ff5555` (Red/Due/Danger), `#bd93f9` (Purple/Mastered)
- **Monster Tiers**:
  - Easy problems: `[SLIME]` 🟢
  - Medium problems: `[GOBLIN]` 🟡
  - Hard problems: `[DRAGON]` 🔴

### Rule 3: Text Legibility Is Sacred
- **Scanlines**: Do **NOT** enable horizontal CRT scanlines that cross over text. Heavy scanlines made text unreadable in small extension windows.
- Always preserve `-webkit-font-smoothing: antialiased` and generous line-heights. Text in the popup and toasts must be crisp and easily readable.

### Rule 4: Only First Successful Solve Per Day Advances SRS
> *"if i keep submitting on the same day, it shouldnt be like recounting the days until the next submission. It should only mark my first successful submission per day per problem. If i resubmit an already submitted problem, it should just state something like this problem was already recorded today."*

- If a problem is solved for the first time today, it advances the SRS interval and logs the review.
- If the user resubmits the same problem later that same day (optimizing runtime, trying another language, retesting):
  - Do **NOT** recount days or recalculate `nextReviewDate`, `interval`, or `repetitions`.
  - Save performance stats (runtime/memory) via `recordSubmissionOnly`.
  - Display the retro pixel toast: `★ #[id] ALREADY RECORDED TODAY! • NEXT: [nextDate] ★`.
  - Do **NOT** prompt the user with enrollment modals.

### Rule 5: Zero False-Solve Tolerance (Strict Submission Filtering)
> *"HUGE BUGG!!! it records even if the submission wasnt a successful one!! big HUGE red flag!!! do not allow this."*

- **BANNED**: Never use loose DOM MutationObservers scanning for `"Accepted"` or `"green"` classes. LeetCode DOM contains "Accepted" in acceptance rates, past submission lists, and "Run Code" console output.
- **REQUIRED**: In [`src/injected/interceptor.js`](file:///home/sky/Documents/CODE/Leetcode%20practice%20reminder/src/injected/interceptor.js), a solve event is ONLY triggered when:
  1. An explicit `POST /problems/{slug}/submit/` was initiated in the current session and registered in `pendingSubmissions`.
  2. The polling check `GET /submissions/detail/{id}/check/` returns `state === 'SUCCESS'`.
  3. The judge verdict strictly satisfies: `status_code === 10` AND `status_msg.toLowerCase() === 'accepted'`.
- All failed verdicts are strictly rejected:
  - `11` → Wrong Answer (WA)
  - `12` → Memory Limit Exceeded (MLE)
  - `13` → Output Limit Exceeded (OLE)
  - `14` → Time Limit Exceeded (TLE)
  - `15` → Runtime Error (RE)
  - `16` / `20` → Compile Error (CE)
- "Run Code" (`interpret_solution`) testcase runs and browsing past submissions (`submissionDetails` GraphQL) MUST NEVER trigger an accepted solve.

### Rule 6: Daily Quota, Daily Session Lock & Rollover Smoothing
- The daily workload is strictly capped at `maxDailyReviews` (default 10).
- **Fixed Daily Session (`getDailySession`)**:
  - Unsolved problems from yesterday's session roll over as top priority into today's session.
  - Remaining available slots (`maxDailyReviews - rolloverCount`) are filled with newer due problems.
  - The total daily workload is **strictly capped at 10**; it is NEVER `(yesterday unsolved) + 10`.
  - Once locked for the day, solving a problem counts down (10 → 9 → ... → 0). No replacement questions sneak in from the backlog on the same day.
  - When all 10 are solved, the daily raid is completed.
  - Badges, desktop notifications, and HUD strictly reflect this daily session count.
  - When account sync runs or a user returns after a break, `disperseBacklog` staggers overdue problems evenly across upcoming days to prevent backlog shock.

---

## 3. Architecture & Codebase Map

```
├── build.js                        # esbuild bundler script (builds src -> dist)
├── package.json                    # Scripts and dependencies (esbuild)
├── dist/                           # Compiled, unpacked Chrome extension (load this in browser)
├── src/
│   ├── manifest.json               # Manifest V3 specification
│   ├── background/
│   │   └── background.js           # Service worker: alarms, badge count, desktop notifications
│   ├── injected/
│   │   └── interceptor.js          # Injected into page MAIN world to hook fetch/XHR
│   ├── content/
│   │   ├── content.js              # Injected into ISOLATED world: floating widget, modal, toasts
│   │   └── content.css             # Retro pixel-art styling for on-page elements
│   ├── popup/
│   │   ├── popup.html              # The all-in-one pixel UI (Quest Log, Raid list, Settings)
│   │   ├── popup.css               # 8-bit theme styles, CRT bezel, scanline-free typography
│   │   └── popup.js                # Popup logic: tabs, quick review, 1-click sync, export/import
│   ├── core/
│   │   ├── srs.js                  # SM-2 & Leitner scheduling algorithms
│   │   ├── dateUtils.js            # Calendar math, date bucketing, streak calculation
│   │   ├── leetcode.js             # 1-Click authenticated session API & GraphQL scrapers
│   │   ├── animeFx.js              # Intensive anime visual attacks & notepad theme takeover FX
│   │   ├── easterEggs.js           # Retro anime easter egg library & Konami tracker
│   │   └── storage.js              # chrome.storage.local wrapper with memory fallback & notepad store
│   └── icons/                      # 16, 32, 48, 128px pixel icons
└── tests/
    ├── dateUtils.test.js           # Unit tests for date utilities and same-day checks
    ├── srs.test.js                 # Unit tests for SM-2 and Leitner algorithms
    ├── storage.test.js             # Unit tests for storage CRUD, review logging, deduplication
    ├── notepad-and-easter-eggs.test.js # Unit tests for draggable notepad & anime easter eggs
    ├── submission-filter.test.js   # Integration tests for interceptor verdict filtering
    ├── session-sync.test.js        # Tests for 1-click account session sync & backlog dispersion
    └── verification.test.js        # Manifest V3 validation & syntax verification
```

---

## 4. Detailed File Guide

### [`src/manifest.json`](file:///home/sky/Documents/CODE/Leetcode%20practice%20reminder/src/manifest.json)
- **Manifest Version**: 3
- **Permissions**: `storage`, `alarms`, `notifications`, `tabs`, `cookies`, `unlimitedStorage`
- **Host Permissions**: `*://leetcode.com/*`, `*://*.leetcode.com/*`
- **Two-Tier Content Scripts**:
  1. `injected/interceptor.js`: Loaded in **`world: "MAIN"`** at `run_at: "document_start"` so it hooks `window.fetch` and `XMLHttpRequest` before any LeetCode script runs.
  2. `content/content.js`: Loaded in **`world: "ISOLATED"`** at `run_at: "document_idle"` to safely manipulate the DOM without prototype pollution.

### [`src/injected/interceptor.js`](file:///home/sky/Documents/CODE/Leetcode%20practice%20reminder/src/injected/interceptor.js)
- Runs inside the webpage's JavaScript execution context.
- Hooks `window.fetch` and `XMLHttpRequest.prototype.open`/`send`.
- Maintains an in-memory `pendingSubmissions` map (`submissionId -> { slug, timestamp }`).
- Matches only `POST /problems/{slug}/submit/` (or GraphQL `submitCode`).
- Intercepts `GET /submissions/detail/{id}/check/`.
- Verifies `state === 'SUCCESS'` and `status_code === 10` and `status_msg === 'Accepted'`.
- Communicates to the content script via `window.postMessage({ type: 'LEETREPEAT_SUBMISSION_ACCEPTED', payload }, '*')`.

### [`src/content/content.js`](file:///home/sky/Documents/CODE/Leetcode%20practice%20reminder/src/content/content.js)
- Listens for `LEETREPEAT_SUBMISSION_ACCEPTED`.
- Deduplicates using `lastProcessedSubmissionId` and `lastProcessedSubmissionTime`.
- Checks `isReviewedToday(existingRecord)`:
  - If already reviewed today, calls `recordSubmissionOnly` and shows toast without advancing SRS.
  - If first solve today, advances SRS (auto-log or celebratory modal).
- Injects and manages the floating pixel badge (`#leetrepeat-floating-widget`).
- Renders the Quest Cleared celebratory modal (`#leetrepeat-modal-overlay`).

### [`src/popup/popup.html`](file:///home/sky/Documents/CODE/Leetcode%20practice%20reminder/src/popup/popup.html) & [`src/popup/popup.js`](file:///home/sky/Documents/CODE/Leetcode%20practice%20reminder/src/popup/popup.js)
- The entire user dashboard in a compact, high-density 400x560px popup.
- **Tabs**:
  1. `RAIDS` (Due Today): Quick-practice list, direct LeetCode links, 1-click rating buttons (Again, Hard, Good, Easy).
  2. `QUEST LOG`: Searchable table of all tracked problems with status, interval, and repetitions.
  3. `FORECAST`: 7-day upcoming review load projection.
  4. `SETTINGS`: Algorithm toggle (SM-2 / Leitner), daily review quota (`maxDailyReviews`), default rating, reminders, backup export/import, and 1-Click Authenticated Session Sync.

### [`src/background/background.js`](file:///home/sky/Documents/CODE/Leetcode%20practice%20reminder/src/background/background.js)
- Background service worker.
- Sets hourly alarms to check due reviews.
- Dynamically updates the extension badge counter (red pill with due count).
- Triggers browser desktop notifications for daily practice reminders.

### [`src/core/srs.js`](file:///home/sky/Documents/CODE/Leetcode%20practice%20reminder/src/core/srs.js)
- Pure algorithmic logic.
- **SM-2 Algorithm**: Calculates `interval`, `repetitions`, `easeFactor` (clamped >= 1.3), `nextReviewDate`.
- **Leitner Algorithm**: Advances or resets stage boxes (`[1, 3, 7, 14, 30, 60]` days).
- `getSchedulePreview`: Computes preview intervals for the 4 ratings (Again, Hard, Good, Easy) for UI buttons.

### [`src/core/dateUtils.js`](file:///home/sky/Documents/CODE/Leetcode%20practice%20reminder/src/core/dateUtils.js)
- `startOfDay(date)`: Normalizes date to midnight in local time.
- `isDue(dueDate, refDate)`: Checks if date is today or earlier.
- `isOverdue(dueDate, refDate)`: Checks if date was before today.
- `isSameDay(date1, date2)`: Checks if two timestamps fall on the same calendar day.
- `isReviewedToday(problemRecord, refDate)`: Checks `lastReviewedDate` and `reviews` array to verify same-day review status.
- `calculateStreak(reviews, refDate)`: Calculates consecutive active days.

### [`src/core/storage.js`](file:///home/sky/Documents/CODE/Leetcode%20practice%20reminder/src/core/storage.js)
- Abstraction layer over `chrome.storage.local`.
- Automatically falls back to in-memory store in Node test environments.
- `logReview`: Updates problem SRS state, adds review log, saves to storage. Supports `preventDuplicateDailyReview`.
- `recordSubmissionOnly`: Saves submission metadata without advancing SRS schedule.
- `disperseBacklog`: Staggers excess overdue problems into future days based on daily quota.
- `syncAuthenticatedAccount`: Pulls all 300+ problems from session cookies.

### [`src/core/leetcode.js`](file:///home/sky/Documents/CODE/Leetcode%20practice%20reminder/src/core/leetcode.js)
- `fetchAllSolvedProblemsFromSession`: Calls `https://leetcode.com/api/problems/all/` with `credentials: 'include'` to retrieve all solved problems for the active login session.
- `fetchProblemSubmissionHistory`: Pulls past submission timestamps for a problem.
- `fetchCurrentUserInfo`: Scrapes username from session.

---

## 5. Development & Testing Commands

### Build Extension
```bash
npm run build
# Or: node build.js
```
This cleans and bundles `./src` into `./dist` using `esbuild`. Files in `./dist` are formatted as IIFE for Chrome Manifest V3 compatibility.

### Run All Unit & Verification Tests
```bash
npm test
# Or: node --test tests/*.test.js
```
All 44 automated test suites must pass before committing any changes.

### Loading in Chrome
1. Open Google Chrome and navigate to `chrome://extensions/`.
2. Enable **Developer mode** (toggle in top right).
3. Click **Load unpacked** and select the `/dist` directory.
4. When editing files: run `npm run build`, then click the **Refresh (⟳)** icon on the extension card in `chrome://extensions/`.

---

## 6. Common Pitfalls & Agent Traps to Avoid

1. **Top-Level `export` in Extension Scripts**:
   - `background.js`, `popup.js`, and `content.js` cannot contain top-level ES module exports in their bundled form (`dist/`), because Chrome MV3 content scripts and service workers do not support ES exports unless configured as modules.
   - Always let `build.js` bundle them into `format: 'iife'`.
2. **Timezone Pitfall with `startOfDay`**:
   - Always construct test dates using local dates (e.g., `new Date(2026, 9, 11, 12, 0, 0)`) rather than raw UTC strings, because `startOfDay` uses the local system timezone (`setHours(0,0,0,0)`).
3. **Never Re-Introduce DOM MutationObservers for Submissions**:
   - Do not attempt to detect accepted submissions via DOM text or classes. Network interception via `interceptor.js` is the sole source of truth.
4. **Never Create Standalone Web Dashboards**:
   - The user has explicitly rejected any external dashboard. Keep all UI inside the popup and floating overlay.
