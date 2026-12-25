const SESSION_KEY = 'krikbuzz_session';

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

export function getSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveSession(session) {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    /* storage unavailable: the user just has to log in again next visit */
  }
}

export function clearSession() {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}

async function request(path, { method = 'GET', body } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const session = getSession();
  if (session && session.token) headers.Authorization = 'Bearer ' + session.token;

  let response;
  try {
    response = await fetch('/api' + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('Network problem. Check your connection and try again.', 0);
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    /* response had no JSON body */
  }

  if (!response.ok) {
    if (response.status === 401 && session) {
      // The saved login is no longer valid: sign the user out.
      clearSession();
      window.dispatchEvent(new Event('krikbuzz:logout'));
    }
    throw new ApiError((data && data.error) || 'Request failed (' + response.status + ')', response.status);
  }
  return data;
}

const m = (id) => '/matches/' + encodeURIComponent(id);

export const api = {
  signup: (body) => request('/auth/signup', { method: 'POST', body }),
  login: (body) => request('/auth/login', { method: 'POST', body }),
  matches: () => request('/matches'),
  scoreboard: (id) => request(m(id) + '/scoreboard'),
  balls: (id, since) => request(m(id) + '/balls?since=' + since),
  leaderboard: (id) => request(m(id) + '/leaderboard'),
  chatHistory: (id) => request(m(id) + '/chat'),
  postChat: (id, text) => request(m(id) + '/chat', { method: 'POST', body: { text } }),
  predict: (id, body) => request(m(id) + '/predictions', { method: 'POST', body }),
  myPredictions: (id) => request(m(id) + '/predictions/me'),
  ask: (id, question) => request(m(id) + '/ask', { method: 'POST', body: { question } }),
};
