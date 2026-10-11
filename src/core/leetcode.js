/**
 * LeetCode API and DOM parsing utilities
 */

const LEETCODE_GRAPHQL_ENDPOINT = 'https://leetcode.com/graphql/';

const QUESTION_DETAIL_QUERY = `
query getQuestionDetail($titleSlug: String!) {
  question(titleSlug: $titleSlug) {
    questionId
    questionFrontendId
    title
    titleSlug
    difficulty
    topicTags {
      name
      slug
    }
  }
}
`;

/**
 * Extracts the problem slug from a LeetCode URL or string input
 * Examples:
 *  - "https://leetcode.com/problems/two-sum/" -> "two-sum"
 *  - "https://leetcode.com/problems/two-sum/description/" -> "two-sum"
 *  - "two-sum" -> "two-sum"
 */
export function parseSlugFromUrl(input) {
  if (!input) return '';
  const trimmed = input.trim();
  const match = trimmed.match(/problems\/([a-zA-Z0-9-]+)/);
  if (match && match[1]) {
    return match[1].toLowerCase();
  }
  // If it's already a clean slug or words
  return trimmed
    .replace(/^https?:\/\/[^/]+\//, '')
    .replace(/^\/?problems\/?/, '')
    .replace(/\/.*$/, '')
    .toLowerCase();
}

/**
 * Fetches problem metadata directly from LeetCode GraphQL API
 * @param {string} slug - Problem title slug
 * @returns {Promise<Object>} Formatted problem metadata
 */
export async function fetchProblemDetails(slug) {
  const cleanSlug = parseSlugFromUrl(slug);
  if (!cleanSlug) {
    throw new Error('Invalid problem slug');
  }

  try {
    const response = await fetch(LEETCODE_GRAPHQL_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify({
        query: QUESTION_DETAIL_QUERY,
        variables: { titleSlug: cleanSlug }
      })
    });

    if (!response.ok) {
      throw new Error(`GraphQL request failed with HTTP ${response.status}`);
    }

    const json = await response.json();
    const q = json?.data?.question;
    if (!q || !q.title) {
      throw new Error(`Problem not found for slug: ${cleanSlug}`);
    }

    return {
      slug: q.titleSlug,
      frontendId: q.questionFrontendId || q.questionId,
      title: q.title,
      difficulty: q.difficulty || 'Medium',
      topicTags: Array.isArray(q.topicTags) ? q.topicTags.map(t => t.name) : [],
      url: `https://leetcode.com/problems/${q.titleSlug}/`
    };
  } catch (error) {
    console.warn(`[LeetRecall] Failed to fetch GraphQL details for "${cleanSlug}":`, error);
    // Return graceful fallback from slug
    const fallbackTitle = cleanSlug
      .split('-')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');

    return {
      slug: cleanSlug,
      frontendId: '?',
      title: fallbackTitle,
      difficulty: 'Medium',
      topicTags: [],
      url: `https://leetcode.com/problems/${cleanSlug}/`
    };
  }
}

/**
 * Fallback to extract current problem metadata from the document DOM
 */
export function extractProblemFromDOM() {
  const pathSlug = parseSlugFromUrl(window.location.pathname);
  if (!pathSlug) return null;

  let title = '';
  let frontendId = '';
  let difficulty = 'Medium';

  // 1. Try finding modern LeetCode title header
  // Often: <div class="text-title-large ...">1. Two Sum</div>
  const titleEl = document.querySelector('div[class*="text-title-large"], [data-cy="question-title"], a[href*="/problems/"] span');
  if (titleEl && titleEl.textContent) {
    const text = titleEl.textContent.trim();
    const numMatch = text.match(/^(\d+)\.\s*(.+)$/);
    if (numMatch) {
      frontendId = numMatch[1];
      title = numMatch[2];
    } else {
      title = text;
    }
  }

  // 2. Try document.title (e.g. "Two Sum - LeetCode")
  if (!title) {
    const docTitle = document.title || '';
    const docMatch = docTitle.match(/^([^-|]+)/);
    if (docMatch) {
      title = docMatch[1].trim();
    }
  }

  // 3. Difficulty element
  const diffEl = document.querySelector('[class*="text-difficulty-"], [class*="text-olive"], [class*="text-yellow"], [class*="text-pink"], [class*="text-green-s"], [class*="text-brand-orange"]');
  if (diffEl && diffEl.textContent) {
    const diffText = diffEl.textContent.trim().toLowerCase();
    if (diffText.includes('easy')) difficulty = 'Easy';
    else if (diffText.includes('hard')) difficulty = 'Hard';
    else if (diffText.includes('med')) difficulty = 'Medium';
  }

  return {
    slug: pathSlug,
    frontendId: frontendId || '?',
    title: title || pathSlug.replace(/-/g, ' '),
    difficulty,
    topicTags: [],
    url: `https://leetcode.com/problems/${pathSlug}/`
  };
}

/**
 * Fetches submission history for a specific problem (when session cookie is present)
 * @param {string} slug - Problem title slug
 * @returns {Promise<Array<Object>>} List of accepted submissions with timestamps and dates
 */
export async function fetchProblemSubmissionHistory(slug) {
  const cleanSlug = parseSlugFromUrl(slug);
  if (!cleanSlug) return [];

  const query = `
    query submissionList($offset: Int!, $limit: Int!, $questionSlug: String!) {
      submissionList(offset: $offset, limit: $limit, questionSlug: $questionSlug) {
        submissions {
          id
          statusDisplay
          lang
          runtime
          timestamp
          url
          memory
        }
      }
    }
  `;

  try {
    const response = await fetch(LEETCODE_GRAPHQL_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      credentials: 'include',
      body: JSON.stringify({
        query,
        variables: { questionSlug: cleanSlug, offset: 0, limit: 30 }
      })
    });

    if (!response.ok) return [];
    const json = await response.json();
    const subs = json?.data?.submissionList?.submissions;
    if (!Array.isArray(subs)) return [];

    return subs
      .filter(s => s && s.statusDisplay === 'Accepted')
      .map(s => {
        const ts = parseInt(s.timestamp, 10);
        return {
          id: s.id,
          timestamp: ts,
          date: !isNaN(ts) ? new Date(ts * 1000).toISOString() : new Date().toISOString(),
          runtime: s.runtime || '',
          memory: s.memory || '',
          lang: s.lang || ''
        };
      })
      .sort((a, b) => a.timestamp - b.timestamp);
  } catch (err) {
    console.warn('[LeetRecall] Could not fetch problem submission history:', err);
    return [];
  }
}

/**
 * Fetches recent accepted submissions for a public LeetCode user profile
 * @param {string} username - LeetCode username
 * @param {number} limit - Number of submissions to fetch (default 30)
 * @returns {Promise<Array<Object>>}
 */
export async function fetchUserRecentSubmissions(username, limit = 30) {
  if (!username) return [];

  const query = `
    query recentAcSubmissions($username: String!, $limit: Int!) {
      recentAcSubmissionList(username: $username, limit: $limit) {
        id
        title
        titleSlug
        timestamp
      }
    }
  `;

  try {
    const response = await fetch(LEETCODE_GRAPHQL_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify({
        query,
        variables: { username: username.trim(), limit }
      })
    });

    if (!response.ok) return [];
    const json = await response.json();
    const list = json?.data?.recentAcSubmissionList;
    if (!Array.isArray(list)) return [];

    return list.map(item => {
      const ts = parseInt(item.timestamp, 10);
      return {
        id: item.id,
        title: item.title,
        slug: item.titleSlug,
        timestamp: ts,
        date: !isNaN(ts) ? new Date(ts * 1000).toISOString() : new Date().toISOString()
      };
    });
  } catch (err) {
    console.warn('[LeetRecall] Could not fetch user recent submissions:', err);
    return [];
  }
}

/**
 * Detects current logged-in user on LeetCode
 */
export async function fetchCurrentUserInfo() {
  const query = `
    query globalData {
      userStatus {
        isSignedIn
        username
        userSlug
      }
    }
  `;

  try {
    const response = await fetch(LEETCODE_GRAPHQL_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      credentials: 'include',
      body: JSON.stringify({ query })
    });

    if (!response.ok) return null;
    const json = await response.json();
    const status = json?.data?.userStatus;
    if (status && status.isSignedIn && status.username) {
      return {
        username: status.username,
        userSlug: status.userSlug
      };
    }
    return null;
  } catch {
    return null;
  }
}
