# 👾 LeetRecall - 8-Bit LeetCode Practice Reminder

A **pixel-art, retro-arcade browser extension** for spaced repetition on LeetCode.

**LeetRecall** automatically detects when you solve a problem on LeetCode, saves it into your local browser database, and uses proven spaced repetition algorithms (**SuperMemo-2** and **Leitner Boxes**) to schedule your practice reviews right inside the extension popup.

No external web app, no secondary dashboard tab, and no cloud accounts required. **Everything is right inside the pixel-art popup when you click the extension icon.**

---

## 🎮 Features

* **👾 100% Contained in the Extension Popup**: Click the extension icon to view your daily raid queue, problem log, stats, and settings without opening external pages.
* **🎯 Automatic Submission Interception**: Accurately intercepts LeetCode submissions by pairing `POST /problems/{slug}/submit/` with the polling judge endpoint `GET /submissions/detail/{id}/check/` (`status_code === 10`). Includes a DOM `MutationObserver` fallback.
* **⚔️ "★ QUEST CLEARED! ★" In-Page Dialog**: An 8-bit celebratory prompt appears right on LeetCode when your submission is Accepted, allowing you to rate your recall (`💀 Again`, `⚔️ Hard`, `🛡️ Good`, `⭐ Easy`) with live schedule preview days.
* **🧠 Spaced Repetition Algorithms**:
  * **SuperMemo-2 (SM-2)**: Adaptive difficulty and interval multiplier based on cognitive recall.
  * **Leitner Box System**: Predictable stage progression (e.g., 1d → 3d → 7d → 14d → 30d → 60d).
* **💾 Local Storage DB**: Backed by `chrome.storage.local`. 100% private to your browser. Includes 1-click JSON backup export and restore.
* **🔥 Gamified Retro HUD**:
  * **Combo Streak**: Consecutive active practice days.
  * **EXP Bar**: Daily reviews progress bar.
  * **Monster Tiers**: Problems categorized by difficulty (`[SLIME : EASY]`, `[GOBLIN : MED]`, `[DRAGON : HARD]`).
  * **7-Day Raid Forecast**: Visual pixel bar chart showing upcoming reviews.

---

## 🕹️ Quick Installation (Load Unpacked)

### Google Chrome / Brave / Microsoft Edge / Chromium:

1. Open your browser and navigate to:
   ```
   chrome://extensions/
   ```
2. In the top-right corner, toggle **Developer mode** to **ON**.
3. Click the **Load unpacked** button.
4. Select the `dist/` directory inside this repository:
   ```
   /home/sky/Documents/CODE/Leetcode practice reminder/dist
   ```
5. Pin **LeetRecall** (👾) to your browser toolbar.

---

## 🚀 How to Use

1. **Solve Any Problem on LeetCode**:
   - Go to any problem on [leetcode.com](https://leetcode.com).
   - Write your code and click **Submit**.
   - As soon as your solution is **Accepted**, an 8-bit **★ QUEST CLEARED! ★** modal appears.
   - Choose your recall rating (`💀 AGAIN`, `⚔️ HARD`, `🛡️ GOOD`, or `⭐ EASY`). You can also add key algorithmic pattern notes (e.g., *"two pointers, edge case n=0"*).
   - If you don't click anything, it auto-enrolls with `GOOD` after 15 seconds.

2. **Open the Pixel Popup (Click 👾)**:
   - **`[ ⚔️ DUE ]`**: Today's review queue. Click any of the 4 recall buttons directly on the card to review it and schedule the next interval!
   - **`[ 📜 ALL ]`**: Search and filter all your tracked problems.
   - **`[ ➕ NEW ]`**: Manually scan and add any problem by LeetCode URL or slug.
   - **`[ 📊 STATS ]`**: View 7-day review forecast and difficulty breakdown.
   - **`[ ⚙️ CFG ]`**: Change spaced repetition algorithm, customize intervals, or download a `.json` backup file.

---

## 🛠️ Development & Building

The extension source code is modular ES6 in `src/` and builds to `dist/` using `esbuild`.

```bash
# Install dependencies
npm install

# Run unit tests (SM-2, Leitner, and Date utilities)
npm test

# Build the extension into dist/
npm run build
```

---

## 📁 Project Architecture

```
.
├── src/
│   ├── manifest.json          # Chrome Manifest V3 configuration
│   ├── background/
│   │   └── background.js      # Alarms, daily reminders & badge updates
│   ├── content/
│   │   ├── content.js         # In-page LeetCode detector & quest cleared modal
│   │   └── content.css        # Pixel-art styles for in-page overlays
│   ├── injected/
│   │   └── interceptor.js     # Page-world fetch/XHR network listener
│   ├── popup/
│   │   ├── popup.html         # Retro arcade popup interface
│   │   ├── popup.css          # Pixel art styles & CRT scanlines
│   │   └── popup.js           # Popup controller & state management
│   ├── core/
│   │   ├── srs.js             # SM-2 & Leitner spaced repetition engine
│   │   ├── storage.js         # Local database layer abstraction
│   │   ├── dateUtils.js       # Calendar due math, forecast, & streaks
│   │   └── leetcode.js        # LeetCode GraphQL & DOM problem scraper
│   └── icons/
│       ├── icon.svg           # Master 8-bit vector icon
│       ├── icon16.png
│       ├── icon32.png
│       ├── icon48.png
│       └── icon128.png
├── tests/
│   ├── srs.test.js            # Automated unit tests for algorithms
│   ├── dateUtils.test.js      # Unit tests for date logic & forecasting
│   └── storage.test.js        # Unit tests for local DB operations
├── build.js                   # Packaging script (esbuild)
├── dist/                      # Packaged extension ready to load unpacked
└── package.json
```

---

## 📜 License

MIT License.
