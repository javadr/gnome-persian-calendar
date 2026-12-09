// Usage: node scripts/bump.mjs <x.y.z> [--keep-build]
// Sets "version-name" (human version, semver) in every metadata.json and increments the integer "version" (build number that GNOME requires) in each.
import fs from 'node:fs';

const [name, flag] = process.argv.slice(2);
if (!/^\d+\.\d+\.\d+$/.test(name ?? '')) { console.error('usage: node scripts/bump.mjs x.y.z [--keep-build]'); process.exit(1); }
for (const dir of fs.readdirSync('extension')) {
  const p = `extension/${dir}/jalali-panel@javadr.github.io/metadata.json`;
  if (!fs.existsSync(p)) continue;
  const meta = JSON.parse(fs.readFileSync(p, 'utf8'));
  if (flag !== '--keep-build') meta.version += 1;
  meta['version-name'] = name;
  fs.writeFileSync(p, JSON.stringify(meta, null, 2) + '\n');
  console.log(`${dir}: ${meta['version-name']} (build ${meta.version})`);
}
