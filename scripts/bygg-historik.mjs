// Bygger varje gammal version (de som har en "sha" i versions.json) till
// dist/historik/vN/ så att de går att spela från historiksidan.
import { execSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();
const versions = JSON.parse(readFileSync('public/historik/versions.json', 'utf8'));
const run = (cmd, cwd) => execSync(cmd, { cwd, stdio: 'inherit' });

for (const v of versions) {
  if (!v.sha) continue;
  const dir = resolve(root, `.historik-bygge/v${v.version}`);
  rmSync(dir, { recursive: true, force: true });
  run(`git worktree add --detach "${dir}" ${v.sha}`, root);
  run('npm ci --no-audit --no-fund', dir);
  run(`npx vite build --base ./ --outDir "${resolve(root, `dist/historik/v${v.version}`)}" --emptyOutDir`, dir);
  run(`git worktree remove --force "${dir}"`, root);
}
