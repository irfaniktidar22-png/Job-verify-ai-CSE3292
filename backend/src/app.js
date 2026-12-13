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

function createApp() {
  const app = express();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: false,
    })
  );
  app.use(cors());
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));

  if (env.nodeEnv !== 'test') {
    app.use(morgan('dev'));
  }

  // Static serving for uploaded documents & demo test kit files
  fs.mkdirSync(env.uploadDir, { recursive: true });
  app.use('/uploads', express.static(env.uploadDir));

  const samplesDir = path.resolve(__dirname, '../../samples');
  if (fs.existsSync(samplesDir)) {
    app.use('/samples', express.static(samplesDir));
  }

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'Job Verify AI API',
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
