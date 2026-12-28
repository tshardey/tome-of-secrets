/** What IndexedDB itself holds for a key (undefined when nothing), not what the app has in memory. */
const inDatabase = (page, key) => page.evaluate((name) => new Promise((resolve, reject) => {
    const request = indexedDB.open('tomeOfSecrets', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
        const db = request.result;
        const get = db.transaction('state').objectStore('state').get(name);
        get.onsuccess = () => { db.close(); resolve(get.result); };
        get.onerror = () => { db.close(); reject(get.error); };
    };
}), key);

module.exports = { inDatabase };
