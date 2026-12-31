import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const ROOT = path.join(__dirname, '../..');
/** What the script imports of the page's own code. */
const PAGE_FILES = ['assets/js/config/decorConfig.js', 'assets/js/restoration/roomShape.js'];

/** @param {string} copy - The folder the script's copy runs in */
export function copyPageFiles(copy) {
    for (const file of PAGE_FILES) {
        fs.mkdirSync(path.dirname(path.join(copy, file)), { recursive: true });
        fs.copyFileSync(path.join(ROOT, file), path.join(copy, file));
    }
}

/**
 * Run the real scripts/validate-data.js on a copy of the data.
 * @param {string} [file] - The data file to change
 * @param {(data: Object) => void} [change] - Changes its parsed content
 * @returns {{ status: number, stdout: string }}
 */
export function validateDataWith(file, change) {
    const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'validate-data-'));
    try {
        fs.writeFileSync(path.join(copy, 'package.json'), '{ "type": "module" }');
        fs.mkdirSync(path.join(copy, 'scripts'));
        fs.readdirSync(path.join(ROOT, 'scripts')).filter((name) => name.endsWith('.js'))
            .forEach((name) => fs.copyFileSync(path.join(ROOT, 'scripts', name), path.join(copy, 'scripts', name)));
        copyPageFiles(copy);
        fs.cpSync(path.join(ROOT, 'assets/data'), path.join(copy, 'assets/data'), { recursive: true });
        if (file) {
            const target = path.join(copy, 'assets/data', file);
            const data = JSON.parse(fs.readFileSync(target, 'utf8'));
            change(data);
            fs.writeFileSync(target, JSON.stringify(data));
        }
        const { status, stdout } = spawnSync(process.execPath, [path.join(copy, 'scripts/validate-data.js')], { encoding: 'utf8' });
        return { status, stdout };
    } finally {
        fs.rmSync(copy, { recursive: true, force: true });
    }
}
