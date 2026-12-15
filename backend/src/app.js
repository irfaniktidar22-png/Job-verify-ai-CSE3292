const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const env = require('./config/env');

const authRoutes = require('./routes/auth');
const districtsRoutes = require('./routes/districts');
const candidateRoutes = require('./routes/candidate');
const recruiterRoutes = require('./routes/recruiter');
const verificationsRoutes = require('./routes/verifications');
const publicVerifyRoutes = require('./routes/publicVerify');

const MIME_BY_EXT = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
};

function createFileMiddleware(baseDir) {
  const resolvedBase = path.resolve(baseDir);

  return (req, res) => {
    const cleanRelPath = decodeURIComponent(req.path || '').replace(/^\/+/, '');
    const targetPath = path.resolve(resolvedBase, cleanRelPath);

    // Block directory traversal outside baseDir
    if (targetPath !== resolvedBase && !targetPath.startsWith(`${resolvedBase}${path.sep}`)) {
      return res.status(403).type('text/plain').send('Access denied.');
    }

    if (!fs.existsSync(targetPath) || !fs.statSync(targetPath).isFile()) {
      return res
        .status(404)
        .type('text/html')
        .send(
          '<!doctype html><html><body style="font-family:sans-serif;padding:32px;"><h2>Document Not Found</h2><p>This uploaded document could not be found on the server.</p></body></html>'
        );
    }

    const ext = path.extname(targetPath).toLowerCase();
    const contentType = MIME_BY_EXT[ext] || 'application/octet-stream';
    const filename = path.basename(targetPath).replace(/"/g, '');
    const disposition = req.query.download === '1' ? 'attachment' : 'inline';

    // Remove restrictive headers that can block inline PDF/image viewing in browsers or iframes
    res.removeHeader('X-Download-Options');
    res.removeHeader('X-Frame-Options');
    res.removeHeader('Cross-Origin-Opener-Policy');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `${disposition}; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-cache');

    return res.sendFile(targetPath);
  };
}

function createApp() {
  const app = express();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: false,
      xDownloadOptions: false,
      xFrameOptions: false,
      crossOriginOpenerPolicy: false,
    })
  );
  app.use(cors());
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));

  if (env.nodeEnv !== 'test') {
    app.use(morgan('dev'));
  }

  // Serve uploaded documents and sample test files with proper inline Content-Type headers
  fs.mkdirSync(env.uploadDir, { recursive: true });
  app.use('/uploads', createFileMiddleware(env.uploadDir));

  const samplesDir = path.resolve(__dirname, '../../samples');
  if (fs.existsSync(samplesDir)) {
    app.use('/samples', createFileMiddleware(samplesDir));
  }

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'Job Verify AI',
      coverage: '64 Districts of Bangladesh',
      ocrProvider: env.ocrProvider,
      storageDriver: env.storageDriver,
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/districts', districtsRoutes);
  app.use('/api/candidate', candidateRoutes);
  app.use('/api/recruiter', recruiterRoutes);
  app.use('/api/verifications', verificationsRoutes);
  app.use('/api/public', publicVerifyRoutes);

  // Serve built frontend in production when frontend/dist exists
  const frontendDist = path.resolve(__dirname, '../../frontend/dist');
  if (fs.existsSync(frontendDist)) {
    app.use(express.static(frontendDist));
    app.get(/^(?!\/api|\/uploads|\/samples).*/, (_req, res) => {
      res.sendFile(path.join(frontendDist, 'index.html'));
    });
  }

  // Central error handler
  app.use((err, _req, res, _next) => {
    const status = err.statusCode || (err.name === 'MulterError' ? 400 : 500);
    if (status >= 500 && env.nodeEnv !== 'test') {
      console.error(err);
    }
    res.status(status).json({
      error: err.message || 'Internal Server Error',
    });
  });

  return app;
}

module.exports = { createApp };
