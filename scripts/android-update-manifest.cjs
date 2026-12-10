const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { version } = require('../package.json');
const repository = process.env.UPDATE_REPOSITORY || 'Leonid-ux/lets-todo';
assert.match(repository, /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/);
const output = path.join(__dirname, '..', 'build', version);
const metadata = JSON.parse(fs.readFileSync(path.join(__dirname, '../android/app/build/outputs/apk/release/output-metadata.json'), 'utf8'));
const artifact = metadata.elements[0];
assert.equal(artifact.versionName, version);
const apkName = `Lets-Todo-${version}-android.apk`;
const apk = fs.readFileSync(path.join(output, apkName));
const sha256 = crypto.createHash('sha256').update(apk).digest('hex');
const manifest = { schemaVersion: 1, applicationId: metadata.applicationId, version, versionCode: artifact.versionCode,
  minSdk: metadata.minSdkVersionForDexing, url: `https://github.com/${repository}/releases/download/v${version}/${apkName}`,
  size: apk.length, sha256, releaseNotes: fs.readFileSync(path.join(__dirname, '../RELEASE_NOTES.md'), 'utf8').trim() };
fs.writeFileSync(path.join(output, 'android-update.json'), JSON.stringify(manifest, null, 2) + '\n');
fs.writeFileSync(path.join(output, apkName + '.sha256'), `${sha256}  ${apkName}\n`);
console.log(`Created Android update manifest: ${version} (${artifact.versionCode})`);
