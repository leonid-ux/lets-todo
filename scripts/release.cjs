const { spawnSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const { version } = require('../package.json');

const historyFiles = ['CHANGELOG.ru.md', 'CHANGELOG.eng.md'];
for (const name of historyFiles) {
  const historyPath = path.join(__dirname, '..', name);
  if (!fs.readFileSync(historyPath, 'utf8').split(/\r?\n/).some(line => line === `## ${version}`)) {
    console.error(`Добавьте описание версии ${version} в ${name} перед сборкой.`);
    process.exit(1);
  }
}

const repository = process.env.UPDATE_REPOSITORY;
if (!/^[^/\s]+\/[^/\s]+$/.test(repository || '')) {
  console.error('Нужна переменная UPDATE_REPOSITORY в формате владелец/репозиторий.');
  process.exit(1);
}

const cli = path.join(__dirname, '..', 'node_modules', 'electron-builder', 'out', 'cli', 'cli.js');
const result = spawnSync(process.execPath, [cli, '--win', 'nsis', '--publish', 'never', '--config', 'electron-builder.config.cjs'], {
  stdio: 'inherit',
  env: process.env,
});
if (result.error) throw result.error;
if (result.status === 0) {
  for (const name of historyFiles) {
    fs.copyFileSync(path.join(__dirname, '..', name), path.join(__dirname, '..', 'build', version, name));
  }
}
process.exit(result.status ?? 1);
