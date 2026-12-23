const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function sameOrigin(req, value, isReferer = false) {
  if (typeof value !== 'string' || !value || value === 'null') return false;
  try {
    const url = new URL(value);
    const host = String(req.get('host') || '').toLowerCase();
    if (!host || url.host.toLowerCase() !== host || url.username || url.password || !['http:', 'https:'].includes(url.protocol)) return false;
    if (!isReferer && (url.pathname !== '/' || url.search || url.hash)) return false;
    // Railway terminates TLS before Express. Require HTTPS on HTTPS deployments
    // without enabling global trust-proxy behavior for unrelated middleware.
    const configured = process.env.DISCORD_REDIRECT_URI;
    if (configured) {
      const canonical = new URL(configured);
      if (canonical.host.toLowerCase() === host) return url.origin === canonical.origin;
    }
    const secure = process.env.NODE_ENV === 'production' || req.secure || req.get('x-forwarded-proto') === 'https';
    return secure ? url.protocol === 'https:' : true;
  } catch {
    return false;
  }
}

function protectBrowserRequests(req, res, next) {
  const path = (req.path || '').toLowerCase();
  if (path.startsWith('/api/') || path.startsWith('/auth/')) {
    res.set('Cache-Control', 'no-store');
    res.set('X-Content-Type-Options', 'nosniff');
  }
  const logout = path === '/auth/logout' || path === '/auth/logout/';
  if (!logout && SAFE_METHODS.has(req.method)) return next();
  if (!path.startsWith('/api/') && !path.startsWith('/auth/')) return next();
  // Existing machine-to-machine account manager requests do not authenticate
  // with dashboard cookies; preserve their separate bearer/reporting protocol.
  if (path === '/api/account-manager' || path.startsWith('/api/account-manager/')) return next();

  const site = req.get('sec-fetch-site');
  const origin = req.get('origin');
  const referer = req.get('referer');
  const hasSession = Boolean(req.get('cookie'));
  const deny = () => res.status(403).json({ ok: false, error: 'Request must originate from the Meowz website.' });
  if (site && site !== 'same-origin' && !(logout && site === 'none')) return deny();
  if (origin && !sameOrigin(req, origin)) return deny();
  if (!origin && referer && !sameOrigin(req, referer, true)) return deny();
  // Missing browser origin signals must not permit cookie-authenticated writes.
  // Non-browser unauthenticated/bearer clients still reach their route auth.
  if (!site && !origin && !referer && hasSession && !logout) return deny();
  return next();
}

function apiErrorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  const path = (req.path || '').toLowerCase();
  if (!path.startsWith('/api/') && !path.startsWith('/auth/')) return next(err);
  const parserStatus = err?.type === 'entity.too.large' ? 413 : err?.type === 'entity.parse.failed' ? 400 : 500;
  const message = parserStatus === 413 ? 'Request body is too large.' : parserStatus === 400 ? 'Invalid JSON request body.' : 'Request could not be completed.';
  return res.status(parserStatus).json({ ok: false, error: message });
}

module.exports = { protectBrowserRequests, apiErrorHandler };
