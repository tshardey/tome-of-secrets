import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const ROOT = path.join(__dirname, '../..');
const DECOR_CONFIG = 'assets/js/config/decorConfig.js'; // the script imports it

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
        fs.mkdirSync(path.dirname(path.join(copy, DECOR_CONFIG)), { recursive: true });
        fs.copyFileSync(path.join(ROOT, DECOR_CONFIG), path.join(copy, DECOR_CONFIG));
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
