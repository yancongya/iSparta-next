/**
 * 从 Git 历史自动生成落地页 /dev/ 所需的真实开发统计数据。
 * 输出：landing/dev/stats.json
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const OUT_FILE = path.join(ROOT, 'landing', 'dev', 'stats.json');

function git(cmd) {
  try {
    return execSync(`git ${cmd}`, {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim();
  } catch {
    return '';
  }
}

function main() {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

  const commits = Number(git('rev-list --count HEAD')) || 0;
  const tagsRaw = git('tag --sort=-creatordate');
  const tags = tagsRaw ? tagsRaw.split(/\r?\n/).filter(Boolean) : [];
  const releases = tags.length;
  const latestTag = tags[0] || `v${pkg.version}`;

  const featRaw = git('log --oneline --grep="^feat"');
  const featCount = featRaw ? featRaw.split(/\r?\n/).filter(Boolean).length : 0;

  const fixRaw = git('log --oneline --grep="^fix"');
  const fixCount = fixRaw ? fixRaw.split(/\r?\n/).filter(Boolean).length : 0;

  let firstCommitDate = '';
  try {
    const ghCreated = execSync('gh api repos/yancongya/iSparta-next --jq .created_at', {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim();
    if (ghCreated) firstCommitDate = ghCreated.slice(0, 10);
  } catch {
    // 离线或无 gh CLI 时使用已知 fork/创建日期兜底
  }
  if (!firstCommitDate) {
    firstCommitDate = '2026-09-10';
  }
  const lastCommitDate = git('log -n 1 --format="%cs"') || '';

  const stats = {
    version: pkg.version,
    latestTag,
    commits,
    releases,
    featCount,
    fixCount,
    firstCommitDate,
    lastCommitDate,
    generatedAt: new Date().toISOString()
  };

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(stats, null, 2) + '\n', 'utf8');
  console.log(`[dev-stats] updated ${path.relative(ROOT, OUT_FILE)} (${commits} commits, ${releases} releases, ${featCount} feat, ${fixCount} fix)`);
}

main();
