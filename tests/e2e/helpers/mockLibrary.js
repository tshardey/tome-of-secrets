/**
 * A signed-in household library for e2e, with no Supabase project behind it: placeholder config in the
 * page's meta tags, and a fake supabase-js module in place of the CDN one.
 *
 * Library reads wait until the test answers them: `answer(page, 'ready')` or `answer(page, 'fail')`.
 * Call `mockLibrary` before `page.goto`.
 */
const FAKE_SUPABASE_JS = `
const refused = { data: null, error: { code: 'MOCK', message: 'mocked' } };

function libraryQuery(table) {
    let from = 0;
    const run = async () => {
        const lib = window.__mockLibrary;
        if (table === 'household_members') {
            if (await lib.nextAnswer() === 'fail') return refused;
            return { data: [{ household_id: 'household' }], error: null };
        }
        return { data: table === 'books' && from === 0 ? lib.books : [], error: null };
    };
    const query = new Proxy({}, {
        get: (_target, name) => {
            if (name === 'then') return (resolve, reject) => run().then(resolve, reject);
            return (...args) => { if (name === 'range') from = args[0]; return query; };
        }
    });
    return query;
}

export function createClient() {
    const session = { user: { id: 'mock-user', email: 'reader@example.com' } };
    const refusing = new Proxy({}, {
        get: (_target, name) => (name === 'then' ? (resolve) => resolve(refused) : () => refusing)
    });
    return {
        auth: {
            getSession: async () => ({ data: { session }, error: null }),
            onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
            signOut: async () => ({ error: null })
        },
        schema: () => ({ from: libraryQuery, rpc: async () => refused }),
        from: () => refusing,
        rpc: async () => refused
    };
}
`;

async function mockLibrary(page, books) {
    await page.addInitScript((rows) => {
        const waiting = [];
        window.__mockLibrary = {
            books: rows,
            nextAnswer: () => new Promise((resolve) => waiting.push(resolve)),
            answer: (how) => { waiting.splice(0).forEach((resolve) => resolve(how)); },
            isWaiting: () => waiting.length > 0
        };
        // The test decides when a load ends, so the catalogue's 4-second limit must not.
        const realSetTimeout = window.setTimeout;
        window.setTimeout = (fn, ms, ...args) => (ms === 4000 ? 0 : realSetTimeout(fn, ms, ...args));
    }, books);
    await page.route('**/character-sheet.html*', async (route) => {
        const response = await route.fetch();
        const setMeta = (html, name, value) =>
            html.replace(new RegExp(`(<meta name="${name}" content=")[^"]*`), `$1${value}`);
        let body = await response.text();
        body = setMeta(body, 'supabase-url', 'https://placeholder.invalid');
        body = setMeta(body, 'supabase-publishable-key', 'placeholder');
        body = setMeta(body, 'supabase-anon-key', '');
        await route.fulfill({ response, body });
    });
    await page.route('https://cdn.jsdelivr.net/npm/@supabase/**', (route) => route.fulfill({
        contentType: 'text/javascript',
        headers: { 'access-control-allow-origin': '*' },
        body: FAKE_SUPABASE_JS
    }));
}

/** Let the library load that is waiting finish ('ready') or fail ('fail'). */
async function answer(page, how) {
    await page.waitForFunction(() => window.__mockLibrary.isWaiting());
    await page.evaluate((h) => window.__mockLibrary.answer(h), how);
}

/** A row of the library's books table. */
function libraryRow(id, title) {
    return {
        id, title, authors: ['A. Writer'], cover_url: null, page_count: 320,
        series_name: null, series_volume: null, on_shelf: true, copies: []
    };
}

module.exports = { mockLibrary, answer, libraryRow };
