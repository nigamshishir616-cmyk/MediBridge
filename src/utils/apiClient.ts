export async function postJson<T>(
  url: string,
  body: unknown,
  timeoutMs = 60000
): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('The scan timed out. Please try again with a clearer, smaller photo.');
    }
    throw new Error('Unable to reach the scanning server. Check your connection and try again.');
  } finally {
    window.clearTimeout(timer);
  }

  const rawText = await response.text();
  if (!rawText.trim()) {
    throw new Error(
      `The scanning server returned an empty response (HTTP ${response.status}). Please retry in a moment.`
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const looksLikeHtml = /^\s*</.test(rawText);
    if (looksLikeHtml) {
      throw new Error(
        `The scanning API returned HTML instead of JSON (HTTP ${response.status}). Make sure the backend server is running.`
      );
    }
    throw new Error(
      `Could not read the server response (HTTP ${response.status}). Please try again.`
    );
  }

  if (!response.ok) {
    const msg =
      parsed &&
      typeof parsed === 'object' &&
      'error' in parsed &&
      typeof (parsed as { error?: unknown }).error === 'string'
        ? (parsed as { error: string }).error
        : `Request failed (HTTP ${response.status}).`;
    throw new Error(msg);
  }

  return parsed as T;
}
