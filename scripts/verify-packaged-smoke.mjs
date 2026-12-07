import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {_electron} from '@playwright/test';

const argIndex = process.argv.indexOf('--exe');
const exePath = path.resolve(argIndex >= 0 && process.argv[argIndex + 1] ? process.argv[argIndex + 1] : 'dist/electron/win-unpacked/AVHub.exe');
assert.ok(fs.existsSync(exePath), `Packaged executable not found: ${exePath}`);

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'avhub-packaged-smoke-'));
const dataDir = path.join(tempRoot, 'data');
const scraperDir = path.join(tempRoot, 'scraper');
fs.mkdirSync(dataDir, {recursive: true});
fs.mkdirSync(scraperDir, {recursive: true});

let app;
try {
 app = await _electron.launch({
  executablePath: exePath,
  env: {...process.env, AVHUB_DATA_DIR: dataDir, CINEMA_SCRAPER_HOME: scraperDir},
 });
 const page = await app.firstWindow();
 await page.waitForLoadState('domcontentloaded');
 const snapshot = await page.evaluate(() => window.cinemaScraper.command({op: 'snapshot'}));
 assert.ok(snapshot && typeof snapshot === 'object' && snapshot.preferences, 'Packaged scraper engine failed to initialize');
 console.log(JSON.stringify({packagedSmoke: 'passed', exe: path.basename(exePath), providers: snapshot.providers?.length ?? 0}));
} finally {
 if (app) await app.close().catch(() => {});
 fs.rmSync(tempRoot, {recursive: true, force: true});
}
