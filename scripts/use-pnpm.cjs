// Runs before install on every system, so it uses Node and no shell commands.
const fs = require('node:fs');
const path = require('node:path');

if (!(process.env.npm_config_user_agent || '').startsWith('pnpm/')) {
  console.error('This project uses pnpm. Run: npx pnpm@10 install');
  process.exit(1);
}
for (const file of ['package-lock.json', 'yarn.lock']) {
  fs.rmSync(path.join(__dirname, '..', file), { force: true });
}
