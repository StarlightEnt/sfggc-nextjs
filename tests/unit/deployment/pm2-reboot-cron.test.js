const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const deployApp = path.join(__dirname, '../../../deploy_scripts/lib/deploy-app.sh');

const writeExecutable = (file, body) => fs.writeFileSync(file, body, { mode: 0o755 });

test('Given node is installed outside the system PATH, when the deploy adds the reboot job, then the job can run pm2 with an empty environment', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pm2-cron-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const bin = path.join(root, 'bin');
  const crontabFile = path.join(root, 'crontab');
  const marker = path.join(root, 'resurrected');
  fs.mkdirSync(bin);

  // Like nvm: node and pm2 live together, and pm2 finds node through its shebang.
  writeExecutable(path.join(bin, 'node'), `#!/bin/sh\necho "$2" > "${marker}"\n`);
  writeExecutable(path.join(bin, 'pm2'), '#!/usr/bin/env node\n');
  writeExecutable(
    path.join(bin, 'crontab'),
    `#!/bin/sh\nif [ "$1" = "-l" ]; then cat "${crontabFile}" 2>/dev/null; else cat > "${crontabFile}"; fi\n`
  );

  const harness = `
    log_step() { :; }; log_info() { :; }; log_success() { :; }
    ssh_command() { bash -c "$1"; }
    source "${deployApp}"
    DEPLOY_APP_PATH="${root}" DEPLOY_PM2_APP_NAME=test-app manage_pm2
  `;
  execFileSync('bash', ['-c', harness], {
    env: { PATH: `${bin}:/usr/bin:/bin`, HOME: root },
  });

  const line = fs.readFileSync(crontabFile, 'utf8').trim();
  assert.match(line, /^@reboot /);

  fs.rmSync(marker, { force: true });
  execFileSync('/bin/sh', ['-c', line.replace(/^@reboot /, '')], { env: {} });

  assert.equal(fs.readFileSync(marker, 'utf8').trim(), 'resurrect');
});
