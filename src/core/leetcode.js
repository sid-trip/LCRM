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

/**
 * Checks if the browser has an active logged-in LeetCode session
 */
export async function checkLeetCodeSession() {
  if (typeof chrome !== 'undefined' && chrome.cookies) {
    try {
      const cookie = await new Promise(resolve => {
        chrome.cookies.get({ url: 'https://leetcode.com', name: 'LEETCODE_SESSION' }, resolve);
      });
      if (cookie && cookie.value) {
        const userInfo = await fetchCurrentUserInfo();
        return {
          loggedIn: true,
          username: userInfo?.username || 'LeetCode User'
        };
      }
    } catch {
      // Fall through to GraphQL check
    }
  }

  const userInfo = await fetchCurrentUserInfo();
  if (userInfo && userInfo.isSignedIn && userInfo.username) {
    return {
      loggedIn: true,
      username: userInfo.username
    };
  }

  return { loggedIn: false, username: null };
}

/**
 * GraphQL fallback for fetching solved questions with pagination
 */
async function fetchSolvedProblemsViaGraphQLFallback() {
  const query = `
    query problemsetQuestionList($limit: Int!, $skip: Int!, $filters: QuestionListFilterInput) {
      problemsetQuestionList: questionList(
        limit: $limit
        skip: $skip
        filters: $filters
      ) {
        total: totalNum
        questions: data {
          frontendQuestionId: questionFrontendId
          title
          titleSlug
          difficulty
          status
        }
      }
    }
  `;

  const allProblems = [];
  let skip = 0;
  const limit = 100;
  let hasMore = true;

  while (hasMore) {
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
          variables: {
            limit,
            skip,
            filters: { status: 'AC' }
          }
        })
      });

      if (!response.ok) break;
      const json = await response.json();
      const data = json?.data?.problemsetQuestionList;
      const questions = data?.questions || [];
      if (questions.length === 0) break;

      for (const q of questions) {
        if (q && q.titleSlug) {
          allProblems.push({
            slug: q.titleSlug,
            title: q.title || q.titleSlug,
            frontendId: String(q.frontendQuestionId || '?'),
            difficulty: q.difficulty || 'Medium',
            url: `https://leetcode.com/problems/${q.titleSlug}/`,
            totalAcs: 1
          });
        }
      }

      skip += limit;
      if (skip >= (data?.total || 0) || questions.length < limit) {
        hasMore = false;
      }
    } catch {
      break;
    }
  }

  return allProblems;
}

/**
 * Fetches ALL problems marked as "AC" (Accepted) for the currently logged-in LeetCode session.
 * Does not require guessing or inputting arbitrary usernames.
 */
export async function fetchAllSolvedProblemsFromSession() {
  const userInfo = await fetchCurrentUserInfo();

  try {
    const response = await fetch('https://leetcode.com/api/problems/all/', {
      method: 'GET',
      credentials: 'include',
      headers: {
        'Accept': 'application/json'
      }
    });

    if (response.ok) {
      const data = await response.json();
      const username = data?.user_name || userInfo?.username;

      if (username) {
        const statPairs = Array.isArray(data?.stat_status_pairs) ? data.stat_status_pairs : [];
        const solvedList = [];

        for (const item of statPairs) {
          if (item && item.status === 'ac' && item.stat) {
            const slug = item.stat.question__title_slug;
            if (!slug) continue;
            const level = item.difficulty?.level;
            const difficulty = level === 1 ? 'Easy' : level === 3 ? 'Hard' : 'Medium';
            solvedList.push({
              slug,
              title: item.stat.question__title || slug,
              frontendId: String(item.stat.frontend_question_id || item.stat.question_id || '?'),
              difficulty,
              url: `https://leetcode.com/problems/${slug}/`,
              totalAcs: item.stat.total_acs || 0
            });
          }
        }

        if (solvedList.length > 0 || (data.num_solved !== undefined && data.num_solved === 0)) {
          return {
            username,
            numSolved: data.num_solved !== undefined ? data.num_solved : solvedList.length,
            solvedProblems: solvedList
          };
        }
      }
    }
  } catch (err) {
    console.warn('[LeetRecall] api/problems/all/ failed, attempting GraphQL fallback:', err);
  }

  // GraphQL fallback
  if (userInfo && userInfo.isSignedIn && userInfo.username) {
    const solvedList = await fetchSolvedProblemsViaGraphQLFallback();
    return {
      username: userInfo.username,
      numSolved: solvedList.length,
      solvedProblems: solvedList
    };
  }

  throw new Error('Not logged into LeetCode. Please log into leetcode.com in your browser first!');
}

/**
 * Fetches authenticated user's submission history with pagination,
 * mapping problem slugs to an array of ISO timestamp strings.
 */
export async function fetchUserSubmissionHistory(maxPages = 15, pageSize = 50) {
  const query = `
    query submissionList($offset: Int!, $limit: Int!, $lastKey: String) {
      submissionList(offset: $offset, limit: $limit, lastKey: $lastKey) {
        lastKey
        hasNext
        submissions {
          id
          statusDisplay
          lang
          runtime
          timestamp
          url
          title
          titleSlug
        }
      }
    }
  `;

  const map = new Map();
  let offset = 0;
  let lastKey = null;

  for (let page = 0; page < maxPages; page++) {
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
          variables: { offset, limit: pageSize, lastKey }
        })
      });

      if (!response.ok) break;
      const json = await response.json();
      const listData = json?.data?.submissionList;
      if (!listData || !Array.isArray(listData.submissions) || listData.submissions.length === 0) {
        break;
      }

      for (const sub of listData.submissions) {
        if (!sub || (sub.statusDisplay !== 'Accepted' && sub.statusDisplay !== 'ac')) {
          continue;
        }

        let slug = sub.titleSlug;
        if (!slug && sub.url) {
          slug = parseSlugFromUrl(sub.url);
        }
        if (!slug) continue;
        slug = slug.toLowerCase();

        const ts = parseInt(sub.timestamp, 10);
        const iso = !isNaN(ts) ? new Date(ts * 1000).toISOString() : new Date().toISOString();

        if (!map.has(slug)) {
          map.set(slug, []);
        }
        map.get(slug).push(iso);
      }

      if (!listData.hasNext) break;
      lastKey = listData.lastKey || null;
      offset += pageSize;
    } catch {
      break;
    }
  }

  return map;
}
