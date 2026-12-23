/** Ce que la page de l'appli peut demander à l'ordinateur (src/native/desktop.ts). */
const { contextBridge, ipcRenderer } = require('electron');

const call = (name) => (...args) => ipcRenderer.invoke(`wle:${name}`, ...args);
const version = process.argv.find((a) => a.startsWith('--wle-version='))?.slice('--wle-version='.length) ?? '0';

if (location.protocol !== 'file:') {
  contextBridge.exposeInMainWorld('wleDesktop', {
    platform: process.platform === 'darwin' ? 'mac' : 'windows',
    version,
    older: process.argv.includes('--wle-older'),
    signIn: call('signIn'),
    download: call('download'),
    captions: {
      onText: (listener) => {
        ipcRenderer.on('wle:captions', (_event, text) => listener(text));
      },
    },
    guard: {
      getState: call('guard:state'),
      arm: call('guard:arm'),
      turnOff: call('guard:off'),
      uninstall: call('guard:uninstall'),
      leave: call('guard:leave'),
    },
  });
}
