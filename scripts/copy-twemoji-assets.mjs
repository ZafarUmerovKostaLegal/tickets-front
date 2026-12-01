import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dest = path.join(root, 'public', 'twemoji');
const svgDest = path.join(dest, 'svg');
const marker = path.join(svgDest, '1f525.svg');
const SVG_PACKAGE = '@twemoji/svg@15.0.0';

if (fs.existsSync(marker)) {
    console.log('[twemoji] assets already present at public/twemoji');
    process.exit(0);
}

const packageAssets = path.join(root, 'node_modules', 'twemoji', 'assets');
if (fs.existsSync(path.join(packageAssets, 'svg', '1f525.svg'))) {
    fs.cpSync(packageAssets, dest, { recursive: true });
    console.log('[twemoji] copied from node_modules/twemoji');
    process.exit(0);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'twemoji-'));
try {
    const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const tarball = execFileSync(npm, ['pack', SVG_PACKAGE, '--silent', '--pack-destination', tmp], {
        cwd: tmp,
        encoding: 'utf8',
        shell: process.platform === 'win32',
    }).trim().split(/\r?\n/).pop();
    execFileSync('tar', ['-xzf', tarball], { cwd: tmp });
    const unpacked = path.join(tmp, 'package');
    fs.mkdirSync(svgDest, { recursive: true });
    let copied = 0;
    for (const name of fs.readdirSync(unpacked)) {
        if (!name.endsWith('.svg'))
            continue;
        fs.copyFileSync(path.join(unpacked, name), path.join(svgDest, name));
        copied += 1;
    }
    console.log(`[twemoji] downloaded ${SVG_PACKAGE}: ${copied} svg files`);
}
catch (error) {
    console.error(`[twemoji] could not fetch ${SVG_PACKAGE}; emoji images will be absent`, error instanceof Error ? error.message : error);
}
finally {
    fs.rmSync(tmp, { recursive: true, force: true });
}

if (!fs.existsSync(marker) && process.env.TWEMOJI_REQUIRED === '1') {
    console.error('[twemoji] assets are required for this build');
    process.exit(1);
}
