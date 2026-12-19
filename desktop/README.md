# Watch & Learn English — PC and Mac app

A small window (Electron) around https://watch-learn-english.web.app/app. No keys, no passwords, no accounts in here.

- `npm run win`: builds `out/watch-learn-english-setup.exe` (on Windows).
- The `Mac app` workflow builds `watch-learn-english.dmg` on a GitHub Mac. Start it by hand.
- Older computers: `older-pc.json` (Windows 7, 8, 8.1 and 32-bit, Electron 22) and `older-mac.json` (macOS 10.13 to 12, Electron 26). These engines get no more security fixes: use them only where the normal files cannot run. `npm run win:older` and the same `Mac app` workflow build them.
- On a PC, the uninstaller opens the app with `--uninstall`: exit code 0 only after a parent's code (`build/installer.nsh`).
- Test build, never to be published: `npx electron-builder --win -c.nsis.perMachine=false -c.extraMetadata.wleUrl="http://localhost:5180/app?emulators" -c.extraMetadata.wleTest.port=9444`.
