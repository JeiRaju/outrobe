/** Talks to the local server (server.py). Nothing here reaches the internet directly. */

/** Fetches a path, and throws an error with `status` when the server refuses. */
export async function api(path, options = {}) {
  // The header proves the request comes from this page: other websites can't add it.
  const response = await fetch(path, { ...options, headers: { "X-Outrobe": "1" } });
  if (response.ok) return response;
  throw Object.assign(new Error(`${path} answered ${response.status}`), { status: response.status });
}

export const getJson = async (path) => (await api(path)).json();
