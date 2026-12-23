function serviceError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

function botApiConfig(pathname, options) {
  const token = process.env.BOT_API_TOKEN;
  let base;
  try {
    base = new URL(process.env.BOT_API_URL);
    if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password || base.search || base.hash || !token?.trim()) throw new Error();
  } catch {
    throw serviceError(503, 'Bot service is unavailable.');
  }
  if (typeof pathname !== 'string' || !pathname.startsWith('/api/')) throw serviceError(502, 'Invalid bot service request.');
  const headers = new Headers(options.headers || {});
  headers.set('authorization', `Bearer ${token}`);
  if (options.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
  const requestedTimeout = Number(options.timeoutMs || process.env.BOT_API_TIMEOUT_MS || 8000);
  const timeoutMs = Number.isFinite(requestedTimeout) && requestedTimeout > 0 ? Math.min(requestedTimeout, 120000) : 8000;
  return { url: base.href.replace(/\/$/, '') + pathname, headers, timeoutMs };
}

async function withBotResponse(pathname, options, consume) {
  const { url, headers, timeoutMs } = botApiConfig(pathname, options);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const { timeoutMs: _ignored, ...fetchOptions } = options;
    const response = await fetch(url, { ...fetchOptions, headers, signal: controller.signal, redirect: 'error' });
    const data = await consume(response);
    if (controller.signal.aborted) throw serviceError(504, 'Bot service request timed out. Try again.');
    return data;
  } catch (err) {
    if (controller.signal.aborted) throw serviceError(504, 'Bot service request timed out. Try again.');
    if (err?.statusCode) throw err;
    throw serviceError(502, 'Could not reach the bot service. Try again.');
  } finally {
    clearTimeout(timer);
  }
}

async function rejectUnsuccessful(response) {
  if (response.ok) return;
  const data = await response.json().catch(() => null);
  const status = response.status;
  const messages = {
    400: 'Invalid bot service request.', 403: 'Bot service denied this request.',
    404: 'Requested resource was not found.', 405: 'This action is not supported.',
    409: 'The resource changed. Refresh and try again.', 413: 'Request is too large.',
    422: 'Invalid bot service request.', 429: 'Too many requests. Try again shortly.',
    501: 'This action is not available.', 503: 'Bot service is unavailable.', 504: 'Bot service timed out.',
  };
  if (status === 401) throw serviceError(502, 'Bot service authentication failed.');
  if (status >= 500) throw serviceError([501, 503, 504].includes(status) ? status : 502, messages[status] || 'Bot service could not complete the request.');
  // Preserve concise domain-validation messages, not upstream URLs or stacks.
  const reason = data?.error;
  const safeReason = [400, 403, 404, 409, 422].includes(status) && typeof reason === 'string'
    && reason.length <= 240 && !/[\r\n]/.test(reason) && !/https?:|bearer |token=|password=|railway\.internal/i.test(reason);
  throw serviceError(status, safeReason ? reason : messages[status] || 'Bot service rejected the request.');
}

async function requestBotApi(pathname, options = {}) {
  return withBotResponse(pathname, options, async response => {
    await rejectUnsuccessful(response);
    if (response.status === 204) return null;
    try {
      return await response.json();
    } catch {
      throw serviceError(502, 'Bot service returned an invalid response.');
    }
  });
}

async function requestBotApiBuffer(pathname, options = {}) {
  return withBotResponse(pathname, options, async response => {
    await rejectUnsuccessful(response);
    return { buffer: Buffer.from(await response.arrayBuffer()), contentType: response.headers.get('content-type') || 'application/octet-stream' };
  });
}

function getBotApiDiagnostics() { return { service: 'bot' }; }

module.exports = { requestBotApi, requestBotApiBuffer, getBotApiDiagnostics };
