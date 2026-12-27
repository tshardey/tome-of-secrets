/**
 * The image uploader (scripts/upload-images-to-supabase.mjs): what it sends with and without
 * CACHE_CONTROL and OBJECT_PREFIX. The script itself is run against a server on this machine;
 * nothing here reaches Supabase or uses a real key.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { buildObjectPath, buildUploadHeaders } from '../scripts/uploadRequest.js';

const SCRIPT = path.join(__dirname, '../scripts/upload-images-to-supabase.mjs');

const TODAYS_HEADERS = {
    authorization: 'Bearer test-key',
    apikey: 'test-key',
    'content-type': 'image/webp',
    'x-upsert': 'true'
};

describe('buildObjectPath', () => {
    test.each([undefined, '', '  ', '/', '//'])('prefix %p leaves the path as it is', (prefix) => {
        expect(buildObjectPath('rewards/cat.png', prefix)).toBe('rewards/cat.png');
    });

    test.each(['heart/v1', '/heart/v1/', 'heart/v1/', ' heart/v1 '])('prefix %p goes in front', (prefix) => {
        expect(buildObjectPath('dark-floor.webp', prefix)).toBe('heart/v1/dark-floor.webp');
    });
});

describe('buildUploadHeaders', () => {
    const request = { key: 'test-key', contentType: 'image/webp' };

    test.each([undefined, '', '  '])('cache control %p sends the same headers as before', (cacheControl) => {
        expect(buildUploadHeaders({ ...request, cacheControl })).toEqual(TODAYS_HEADERS);
    });

    test('cache control is added when set', () => {
        expect(buildUploadHeaders({ ...request, cacheControl: 'max-age=31536000' }))
            .toEqual({ ...TODAYS_HEADERS, 'cache-control': 'max-age=31536000' });
    });
});

describe('the script', () => {
    let dir;
    let server;
    let requests;

    beforeEach(async () => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tos-upload-'));
        fs.mkdirSync(path.join(dir, 'sub'));
        fs.writeFileSync(path.join(dir, 'dark floor.webp'), 'floor');
        fs.writeFileSync(path.join(dir, 'sub', 'cat.webp'), 'cat');
        fs.writeFileSync(path.join(dir, '.DS_Store'), 'junk');

        requests = [];
        server = http.createServer((req, res) => {
            const chunks = [];
            req.on('data', (chunk) => chunks.push(chunk));
            req.on('end', () => {
                requests.push({ method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(chunks).toString() });
                res.setHeader('content-type', 'application/json');
                res.end(JSON.stringify([{ id: 'tome-of-secrets-images' }]));
            });
        });
        await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    });

    afterEach(async () => {
        await new Promise((resolve) => server.close(resolve));
        fs.rmSync(dir, { recursive: true, force: true });
    });

    /** Only these settings reach the script, so a key in the real environment never does. */
    async function run(settings = {}) {
        const child = spawn(process.execPath, [SCRIPT], {
            env: {
                PATH: process.env.PATH,
                SUPABASE_URL: `http://127.0.0.1:${server.address().port}`,
                SUPABASE_SERVICE_ROLE_KEY: 'test-key',
                LOCAL_IMAGES_DIR: dir,
                ...settings
            }
        });
        let output = '';
        child.stdout.on('data', (chunk) => { output += chunk; });
        child.stderr.on('data', (chunk) => { output += chunk; });
        const code = await new Promise((resolve) => child.on('close', resolve));
        expect({ code, output }).toEqual({ code: 0, output: expect.any(String) });
        return output;
    }

    const uploads = () => requests.filter(({ method }) => method === 'PUT').sort((a, b) => a.url.localeCompare(b.url));

    test('without the options it uploads as before', async () => {
        await run();
        expect(uploads().map(({ url, body }) => [url, body])).toEqual([
            ['/storage/v1/object/tome-of-secrets-images/dark%20floor.webp', 'floor'],
            ['/storage/v1/object/tome-of-secrets-images/sub/cat.webp', 'cat']
        ]);
        for (const { headers } of uploads()) {
            expect(headers).toMatchObject(TODAYS_HEADERS);
            // fetch() adds no cache-control of its own.
            expect(headers).not.toHaveProperty('cache-control');
        }
    });

    test('with the options every upload has the prefix and the cache time', async () => {
        await run({ OBJECT_PREFIX: '/heart/v1/', CACHE_CONTROL: 'max-age=31536000' });
        expect(uploads().map(({ url }) => url)).toEqual([
            '/storage/v1/object/tome-of-secrets-images/heart/v1/dark%20floor.webp',
            '/storage/v1/object/tome-of-secrets-images/heart/v1/sub/cat.webp'
        ]);
        uploads().forEach(({ headers }) => expect(headers['cache-control']).toBe('max-age=31536000'));
    });

    test('a dry run prints both options and every path, and uploads nothing', async () => {
        const output = await run({ OBJECT_PREFIX: 'heart/v1', CACHE_CONTROL: 'max-age=31536000', DRY_RUN: '1' });
        expect(output).toContain('Object prefix: heart/v1');
        expect(output).toContain('Cache-Control: max-age=31536000');
        const listed = output.split('\n').filter((line) => line.startsWith('[dry-run]'));
        expect(listed.map((line) => line.match(/tome-of-secrets-images\/(\S+)/)[1]).sort())
            .toEqual(['heart/v1/dark%20floor.webp', 'heart/v1/sub/cat.webp']);
        expect(uploads()).toEqual([]);
    });
});
