const express = require('express');
const path = require('path');
const { version: packageVersion } = require('../package.json');
const { router: publicApiRouter } = require('./routes/publicApi');
const { router: dashboardPreviewRouter } = require('./routes/dashboardPreview');
const { router: dashboardReliabilityRouter } = require('./routes/dashboardReliability');
const { router: dashboardRolesRouter } = require('./routes/dashboardRoles');
const { router: dashboardStarboardRouter } = require('./routes/dashboardStarboard');
const { router: avatarTrackerRouter } = require('./routes/dashboardAvatarTracker');
const { router: dashboardBackupsRouter } = require('./routes/dashboardBackups');
const { router: dashboardServerLayoutRouter } = require('./routes/dashboardServerLayout');
const { router: dashboardMusicVoiceRouter } = require('./routes/dashboardMusicVoice');
const { router: dashboardSpotifyRouter } = require('./routes/dashboardSpotify');
const { router: ownerAdminRouter } = require('./routes/ownerAdmin');
const { router: authRouter } = require('./routes/auth');
const { router: discordBackgroundRouter } = require('./routes/discordBackground');
const { router: puzzleToolsRouter } = require('./routes/puzzleTools');
const { router: ownerPuzzleLibraryRouter } = require('./routes/ownerPuzzleLibrary');
const { router: accountManagerRouter } = require('./routes/accountManager');
const { notFoundHandler } = require('./middleware/notFound');
const { protectBrowserRequests, apiErrorHandler } = require('./middleware/requestProtection');
const { upgradeLegacySession } = require('./authSession');
const { createStaticTextDelivery } = require('./middleware/staticTextDelivery');

const SITE_VERSION = String(
  process.env.RAILWAY_GIT_COMMIT_SHA
  || process.env.RAILWAY_DEPLOYMENT_ID
  || process.env.SOURCE_VERSION
  || process.env.GIT_COMMIT
  || `package-${packageVersion}`
).trim();

function createApp() {
  const app = express();
  const publicPath = path.join(__dirname, '..', 'public');

  app.disable('x-powered-by');
  app.use(protectBrowserRequests);
  app.use(upgradeLegacySession);
  app.use('/api/private-tools', express.json({ limit: '10mb' }));
  app.use(ownerPuzzleLibraryRouter);
  app.use(puzzleToolsRouter);
  app.use(accountManagerRouter);
  app.use(express.json());

  app.get('/api/site-version', (req, res) => {
    res.set({
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      Pragma: 'no-cache',
      Expires: '0',
      'Surrogate-Control': 'no-store',
    });
    res.json({ ok: true, version: SITE_VERSION });
  });

  app.get('/', (req, res) => res.sendFile(path.join(publicPath, 'index.html')));
  app.get('/dashboard', (req, res) => res.sendFile(path.join(publicPath, 'dashboard.html')));
  app.get('/demo', (req, res) => res.sendFile(path.join(publicPath, 'demo.html')));
  app.get('/demo/dashboard', (req, res) => res.sendFile(path.join(publicPath, 'demo.html')));
  app.get('/demo/settings', (req, res) => res.sendFile(path.join(publicPath, 'demo.html')));
  app.get('/demo/server/:guildId', (req, res) => res.sendFile(path.join(publicPath, 'demo.html')));
  app.get('/demo/server/:guildId/:section', (req, res) => res.sendFile(path.join(publicPath, 'demo.html')));
  app.get('/dashboard/avatar-tracker/:guildId', (req, res) => {
    const guildId = req.params.guildId;
    return res.redirect(/^\d{15,25}$/.test(guildId) ? '/dashboard/server/' + guildId + '#avatar-tracker' : '/dashboard');
  });
  app.get('/dashboard/settings', (req, res) => res.sendFile(path.join(publicPath, 'dashboard.html')));
  app.get('/dashboard/server/:guildId', (req, res) => res.sendFile(path.join(publicPath, 'dashboard.html')));
  app.get('/dashboard/server/:guildId/:section', (req, res) => res.sendFile(path.join(publicPath, 'dashboard.html')));
  app.get('/docs', (req, res) => res.sendFile(path.join(publicPath, 'docs.html')));
  app.get('/documentation', (req, res) => res.redirect('/docs'));
  app.get('/commands', (req, res) => res.redirect('/docs'));
  app.get('/changelog', (req, res) => res.sendFile(path.join(publicPath, 'changelog.html')));

  app.use(discordBackgroundRouter);
  app.use(createStaticTextDelivery(publicPath));
  app.use(express.static(publicPath));

  app.use(dashboardPreviewRouter);
  app.use('/api', ownerAdminRouter);
  app.use('/api', dashboardReliabilityRouter);
  app.use('/api', dashboardRolesRouter);
  app.use('/api', dashboardStarboardRouter);
  app.use('/api', avatarTrackerRouter);
  app.use('/api', dashboardBackupsRouter);
  app.use('/api', dashboardServerLayoutRouter);
  app.use('/api', dashboardMusicVoiceRouter);
  app.use('/api', dashboardSpotifyRouter);
  app.use('/api', publicApiRouter);
  app.use('/auth', authRouter);

  app.get('*', notFoundHandler(publicPath));
  app.use(apiErrorHandler);

  return app;
}

module.exports = { createApp };
