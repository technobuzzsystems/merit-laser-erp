const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

const root = path.resolve(__dirname, '../..');
const demoEnvPath = path.join(root, '.env.demo');
const PROJECT_DB_NAME = 'merit_laser_erp';
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
const BLOCKED_MARKERS = ['hindustan', 'hindustanlaser', 'laser_erp_demo'];

let loaded = false;

function containsBlockedMarker(value) {
  const text = String(value || '').toLowerCase();
  return BLOCKED_MARKERS.some((marker) => text.includes(marker));
}

function assertProjectIsolation() {
  const dbName = String(process.env.DB_NAME || '').trim();
  const dbHost = String(process.env.DB_HOST || '').trim().toLowerCase();
  const storageProvider = String(process.env.STORAGE_PROVIDER || '').trim().toLowerCase();

  if (dbName !== PROJECT_DB_NAME) {
    throw new Error(
      `Refusing to start: Merit Laser ERP requires DB_NAME=${PROJECT_DB_NAME} (got "${dbName}").`
    );
  }

  if (!LOCAL_HOSTS.has(dbHost)) {
    throw new Error(
      `Refusing to start: Merit Laser database host must be local (got "${dbHost}").`
    );
  }

  if (storageProvider !== 'local') {
    throw new Error(
      'Refusing to start: Merit Laser ERP requires STORAGE_PROVIDER=local for local development.'
    );
  }

  const watched = [
    ['APP_URL', process.env.APP_URL],
    ['CORS_ORIGINS', process.env.CORS_ORIGINS],
    ['SMTP_USER', process.env.SMTP_USER],
    ['SMTP_FROM', process.env.SMTP_FROM],
    ['S3_BUCKET_NAME', process.env.S3_BUCKET_NAME],
    ['DB_NAME', process.env.DB_NAME],
  ];

  for (const [name, value] of watched) {
    if (containsBlockedMarker(value)) {
      throw new Error(`Refusing to start: ${name} still points at the demo or company environment.`);
    }
  }
}

function loadDemoEnv() {
  if (loaded) return;
  loaded = true;

  if (!fs.existsSync(demoEnvPath)) {
    const demoExamplePath = path.join(root, '.env.demo.example');
    if (fs.existsSync(demoExamplePath)) {
      let exampleContent = fs.readFileSync(demoExamplePath, 'utf8');
      exampleContent = exampleContent
        .replace('DB_PASS=', 'DB_PASS=1234')
        .replace('JWT_SECRET=', 'JWT_SECRET=merit_laser_erp_jwt_key_2026')
        .replace('REFRESH_SECRET=', 'REFRESH_SECRET=merit_laser_erp_refresh_jwt_key_2026');
      fs.writeFileSync(demoEnvPath, exampleContent, 'utf8');
      console.log('Auto-created missing .env.demo from .env.demo.example with local defaults.');
    } else {
      throw new Error(
        'Missing .env.demo. Copy .env.demo.example to .env.demo. This project does not read .env.'
      );
    }
  }

  dotenv.config({ path: demoEnvPath, override: true });
  assertProjectIsolation();
}

loadDemoEnv();

module.exports = {
  DEMO_DB_NAME: PROJECT_DB_NAME,
  PROJECT_DB_NAME,
  loadDemoEnv,
};
