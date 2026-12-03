const fs = require('node:fs');
const path = require('node:path');

const clientBuild = path.resolve(__dirname, '..', '..', 'client', 'dist');
const desktopWeb = path.resolve(__dirname, '..', 'web');
const desktopRoot = path.resolve(__dirname, '..');
const monitoringUi = path.resolve(desktopRoot, 'monitoring-ui');

if (!fs.existsSync(path.join(clientBuild, 'index.html'))) {
  throw new Error(`Client build is missing at ${clientBuild}. Build the CRM web client first.`);
}
if (path.dirname(desktopWeb) !== desktopRoot || path.basename(desktopWeb) !== 'web') {
  throw new Error(`Refusing to replace unexpected desktop bundle path: ${desktopWeb}`);
}

fs.rmSync(desktopWeb, { recursive: true, force: true });
fs.cpSync(clientBuild, desktopWeb, { recursive: true });
fs.cpSync(monitoringUi, path.join(desktopWeb, 'desktop-monitoring'), { recursive: true });
console.log(`Bundled CRM web client from ${clientBuild}`);
