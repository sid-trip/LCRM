# Contributing Guide

Welcome! Here is how you can set up the project locally for development.

## Requirements
- Node.js
- npm

## Local Setup Instructions

1. Clone the repository:
   ```bash
   git clone <repository-url>
   cd leetrepeat-spaced-repetition
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Build the extension:
   ```bash
   npm run build
   ```

   You can also watch for file changes during development:
   ```bash
   npm run watch
   ```

4. Run tests:
   ```bash
   npm test
   ```

## Loading in Chrome
1. Open Google Chrome and navigate to `chrome://extensions/`.
2. Enable "Developer mode" in the top right corner.
3. Click "Load unpacked" and select the `dist/` directory from this project.
4. When editing files, run `npm run build` and click the refresh icon on the extension card in your browser to see the changes.
