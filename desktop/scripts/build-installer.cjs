const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const desktopRoot = path.resolve(__dirname, '..');
const tempRoot = path.join(desktopRoot, 'temp');
const localAppData = path.join(tempRoot, 'local-appdata');
const builderCache = path.join(tempRoot, 'electron-builder-cache');
const electronBuilderCli = path.join(desktopRoot, 'node_modules', 'electron-builder', 'cli.js');

fs.mkdirSync(tempRoot, { recursive: true });
fs.mkdirSync(localAppData, { recursive: true });
fs.mkdirSync(builderCache, { recursive: true });

const result = spawnSync(process.execPath, [electronBuilderCli, '--win', 'nsis', '--x64'], {
  cwd: desktopRoot,
  stdio: 'inherit',
  env: {
    ...process.env,
    TEMP: tempRoot,
    TMP: tempRoot,
    LOCALAPPDATA: localAppData,
    ELECTRON_BUILDER_CACHE: builderCache,
  },
});

if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
