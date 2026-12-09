const base = require('./electron-builder.config.cjs');
const { version } = require('./package.json');

module.exports = {
  ...base,
  appId: 'com.letstodo.app.linuxpreview',
  productName: 'Lets Todo Linux Preview',
  extraMetadata: { name: 'lets-todo-linux-preview', version: `${version}-linux.1` },
  directories: { output: 'build/linux-preview' },
  linux: {
    target: [{ target: 'AppImage', arch: ['x64'] }],
    executableName: 'lets-todo-linux-preview',
    icon: 'assets/app-icon.png',
    category: 'Office',
    artifactName: 'Lets-Todo-${version}-${arch}.${ext}',
  },
  publish: null,
};
