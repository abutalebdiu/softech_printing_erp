import type { Voter } from './model';

/**
 * The encrypted copy of the list on this computer (FR-09-13, 09-14). The key comes from a passphrase that is never
 * written anywhere, so without the passphrase the stored bytes cannot be read, not even by the shop. Only the last
 * day, the number of rows and the time of loading are kept in the open, so an old list can be deleted without it.
 */
export const ITERATIONS = 600_000;
export const CHUNK = 1000;
const CHECK = 'voter-slip-vault-v1';

type Sealed = { iv: Uint8Array; data: ArrayBuffer };
export type VaultMeta = {
    version: 1; salt: Uint8Array; iterations: number; check: Sealed;
    expiresOn: string; rows: number; chunks: number; importedAt: string;
};

export type VaultFailure = 'wrongPassphrase' | 'damaged' | 'blocked' | 'notDeleted' | 'unsupported';

export class VaultError extends Error {
    readonly code: VaultFailure;

    constructor(code: VaultFailure) {
        super(code);
        this.code = code;
    }
}

/** Where the bytes live. The browser version is IndexedDB; tests use memory. */
export interface VaultStore {
    read(key: string): Promise<unknown>;
    /** Writes every entry or none of them. */
    write(entries: [string, unknown][]): Promise<void>;
    /** Removes the whole store and reports whether anything is left. */
    destroy(): Promise<void>;
    exists(): Promise<boolean>;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

async function deriveKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
    const material = await crypto.subtle.importKey('raw', encoder.encode(passphrase.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);

    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, material,
        { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function encrypt(key: CryptoKey, text: string, position: string): Promise<Sealed> {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(position) }, key, encoder.encode(text));

    return { iv, data };
}

async function decrypt(key: CryptoKey, sealed: Sealed, position: string): Promise<string> {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: sealed.iv as BufferSource, additionalData: encoder.encode(position) }, key, sealed.data);

    return decoder.decode(plain);
}

/** Encrypts the list and keeps it, replacing whatever list was there. Resolves once everything is written. */
export async function seal(store: VaultStore, voters: Voter[], passphrase: string, expiresOn: string, now: Date, iterations = ITERATIONS): Promise<VaultMeta> {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const key = await deriveKey(passphrase, salt, iterations);
    const chunks = Math.ceil(voters.length / CHUNK);
    const entries: [string, unknown][] = [];

    for (let index = 0; index < chunks; index++) {
        entries.push(['chunk-' + index, await encrypt(key, JSON.stringify(voters.slice(index * CHUNK, (index + 1) * CHUNK)), 'chunk-' + index)]);
    }
    const meta: VaultMeta = {
        version: 1, salt, iterations, check: await encrypt(key, CHECK, 'check'),
        expiresOn, rows: voters.length, chunks, importedAt: now.toISOString(),
    };
    await store.destroy();
    await store.write([['meta', meta], ...entries]);

    return meta;
}

export async function readMeta(store: VaultStore): Promise<VaultMeta | null> {
    if (!(await store.exists())) return null;
    const meta = (await store.read('meta')) as VaultMeta | undefined;

    return meta && meta.version === 1 ? meta : null;
}

/** Decrypts the list into memory. A wrong passphrase and a damaged store are told apart. */
export async function open(store: VaultStore, passphrase: string): Promise<Voter[]> {
    const meta = await readMeta(store);
    if (meta === null) throw new VaultError('damaged');

    const key = await deriveKey(passphrase, meta.salt, meta.iterations);
    try {
        if ((await decrypt(key, meta.check, 'check')) !== CHECK) throw new Error('check');
    } catch {
        throw new VaultError('wrongPassphrase');
    }

    const voters: Voter[] = [];
    try {
        for (let index = 0; index < meta.chunks; index++) {
            const sealed = (await store.read('chunk-' + index)) as Sealed | undefined;
            if (!sealed) throw new Error('missing');
            voters.push(...(JSON.parse(await decrypt(key, sealed, 'chunk-' + index)) as Voter[]));
        }
    } catch {
        throw new VaultError('damaged');
    }
    if (voters.length !== meta.rows) throw new VaultError('damaged');

    return voters;
}

/** Deletes the list and then checks that it is gone (FR-09-13). */
export async function destroy(store: VaultStore): Promise<void> {
    await store.destroy();
    if (await store.exists()) throw new VaultError('notDeleted');
}

export function isExpired(meta: VaultMeta, today: string): boolean {
    return today > meta.expiresOn;
}

/** A store that keeps entries in memory only, for tests. */
export function memoryStore(): VaultStore {
    let entries = new Map<string, unknown>();

    return {
        read: async (key) => entries.get(key),
        write: async (items) => {
            for (const [key, value] of items) entries.set(key, value);
        },
        destroy: async () => {
            entries = new Map();
        },
        exists: async () => entries.size > 0,
    };
}

/** The browser store: one IndexedDB database per shop, so two shops on one computer never share a list. */
export function browserStore(shopId: number): VaultStore {
    const name = 'voter-slips-shop-' + shopId;
    const table = 'vault';

    const connect = () => new Promise<IDBDatabase>((resolve, reject) => {
        if (typeof indexedDB === 'undefined') return reject(new VaultError('unsupported'));
        const request = indexedDB.open(name, 1);
        request.onupgradeneeded = () => request.result.createObjectStore(table);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(new VaultError('unsupported'));
        request.onblocked = () => reject(new VaultError('blocked'));
    });
    const finish = (transaction: IDBTransaction) => new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
    });

    return {
        async read(key) {
            const db = await connect();
            try {
                return await new Promise((resolve, reject) => {
                    const request = db.transaction(table, 'readonly').objectStore(table).get(key);
                    request.onsuccess = () => resolve(request.result);
                    request.onerror = () => reject(request.error);
                });
            } finally {
                db.close();
            }
        },
        async write(items) {
            const db = await connect();
            try {
                const transaction = db.transaction(table, 'readwrite');
                const done = finish(transaction);
                for (const [key, value] of items) transaction.objectStore(table).put(value, key);
                await done;
            } finally {
                db.close();
            }
        },
        destroy: () => new Promise<void>((resolve, reject) => {
            if (typeof indexedDB === 'undefined') return resolve();
            const request = indexedDB.deleteDatabase(name);
            request.onsuccess = () => resolve();
            request.onerror = () => reject(new VaultError('notDeleted'));
            request.onblocked = () => reject(new VaultError('blocked'));
        }),
        async exists() {
            if (typeof indexedDB === 'undefined') return false;
            const known = typeof indexedDB.databases === 'function' ? await indexedDB.databases() : null;
            if (known !== null) return known.some((database) => database.name === name);

            return new Promise<boolean>((resolve) => {
                let created = false;
                const request = indexedDB.open(name);
                request.onupgradeneeded = () => {
                    created = true;
                };
                request.onsuccess = () => {
                    request.result.close();
                    if (created) indexedDB.deleteDatabase(name);
                    resolve(!created);
                };
                request.onerror = () => resolve(false);
            });
        },
    };
}
