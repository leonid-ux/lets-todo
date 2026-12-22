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

const os = require('node:os');
const root = path.join(__dirname, '..');
const cli = path.join(root, 'node_modules', 'electron-builder', 'out', 'cli', 'cli.js');
const output = path.join(root, 'build', version);
const tempRoot = fs.realpathSync(os.tmpdir());
const scratch = fs.mkdtempSync(path.join(tempRoot, 'lets-todo-win-'));
const installer = 'Lets-Todo-Setup-' + version + '.exe';
const names = [installer, installer + '.blockmap', 'latest.yml'];

try {
  const result = spawnSync(process.execPath, [cli, '--win', 'nsis', '--publish', 'never', '--config', 'electron-builder.config.cjs'], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, LETS_TODO_PACK_DIR: scratch },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error('Windows packaging failed: ' + (result.signal || result.status));
  }
  for (const name of names) {
    const file = fs.statSync(path.join(scratch, name));
    if (!file.isFile() || !file.size) throw new Error('Missing release file: ' + name);
  }
  fs.mkdirSync(output, { recursive: true });
  for (const name of names) fs.copyFileSync(path.join(scratch, name), path.join(output, name));
  console.log('Windows release files: ' + output);
} finally {
  if (path.dirname(scratch) === tempRoot && fs.realpathSync(scratch) === scratch) {
    fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
  }
}
