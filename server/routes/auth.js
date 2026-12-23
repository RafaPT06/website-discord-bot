const crypto = require('crypto');
const express = require('express');
const { formatDiscordUser, getCurrentDiscordUser } = require('../services/discordProfile');
const {
  setOAuthState,
  readOAuthState,
  clearOAuthState,
  setSession,
  readSession,
  clearSession,
} = require('../authSession');

const router = express.Router();
const DISCORD_API = 'https://discord.com/api/v10';
const DISCORD_AUTHORIZE_URL = 'https://discord.com/oauth2/authorize';

function requiredEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}.`);
  return value;
}

function getBaseUrl(req) {
  return `${req.protocol}://${req.get('host')}`;
}

function getRedirectUri(req) {
  return process.env.DISCORD_REDIRECT_URI || `${getBaseUrl(req)}/auth/discord/callback`;
}

function redirectWithError(res, message) {
  const encoded = encodeURIComponent(message || 'Discord login failed.');
  return res.redirect(`/?auth=error&message=${encoded}`);
}

router.get('/discord', (req, res) => {
  try {
    const clientId = requiredEnv('DISCORD_CLIENT_ID');
    const redirectUri = getRedirectUri(req);
    const state = crypto.randomBytes(24).toString('hex');

    setOAuthState(res, state);

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'identify guilds',
      state,
      prompt: 'consent',
    });

    return res.redirect(`${DISCORD_AUTHORIZE_URL}?${params.toString()}`);
  } catch (err) {
    return redirectWithError(res, 'Discord login is unavailable. Try again.');
  }
});

router.get('/discord/callback', async (req, res) => {
  try {
    const { code, state, error } = req.query;
    const savedState = readOAuthState(req);
    clearOAuthState(res);
    if (error) return redirectWithError(res, 'Discord login was canceled or refused.');
    if (typeof code !== 'string' || !code || code.length > 2048 || typeof state !== 'string' || !state || state.length > 128) {
      return redirectWithError(res, 'Missing or invalid OAuth code or state.');
    }

    if (!savedState?.state || savedState.state !== state) {
      return redirectWithError(res, 'Invalid OAuth state. Try logging in again.');
    }

    const clientId = requiredEnv('DISCORD_CLIENT_ID');
    const clientSecret = requiredEnv('DISCORD_CLIENT_SECRET');
    const redirectUri = getRedirectUri(req);

    const tokenResponse = await fetch(`${DISCORD_API}/oauth2/token`, {
      method: 'POST',
      signal: AbortSignal.timeout(10000),
      redirect: 'error',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: 'authorization_code',
        code: String(code),
        redirect_uri: redirectUri,
      }),
    });

    const tokenData = await tokenResponse.json().catch(() => null);
    if (!tokenResponse.ok || typeof tokenData?.access_token !== 'string' || !tokenData.access_token) {
      return redirectWithError(res, 'Could not exchange Discord code. Try logging in again.');
    }
    const lifetime = tokenData.expires_in == null ? null : Number(tokenData.expires_in);
    if (lifetime !== null && (!Number.isFinite(lifetime) || lifetime <= 0)) {
      return redirectWithError(res, 'Invalid Discord token expiry. Try logging in again.');
    }

    const userResponse = await fetch(`${DISCORD_API}/users/@me`, {
      signal: AbortSignal.timeout(10000),
      redirect: 'error',
      headers: { authorization: `Bearer ${tokenData.access_token}` },
    });

    const userData = await userResponse.json().catch(() => null);
    if (!userResponse.ok || !userData?.id) {
      return redirectWithError(res, 'Could not fetch Discord user.');
    }

    setSession(res, {
      user: formatDiscordUser(userData),
      accessToken: tokenData.access_token,
      tokenType: tokenData.token_type || 'Bearer',
      expiresAt: lifetime === null ? null : Date.now() + lifetime * 1000,
    });
    return res.redirect('/dashboard?auth=success');
  } catch (err) {
    return redirectWithError(res, 'Discord login is unavailable. Try again.');
  }
});

router.get('/logout', (req, res) => {
  clearSession(res);
  return res.redirect('/?logout=success');
});

router.get('/me', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const session = readSession(req);
  if (!session?.user) return res.json({ authenticated: false, user: null });
  return res.json({ authenticated: true, user: await getCurrentDiscordUser(session) });
});

module.exports = { router };
