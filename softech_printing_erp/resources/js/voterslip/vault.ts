/**
 * M09: the backup file. It is locked in the browser with a passphrase that is never sent or written anywhere, so
 * without the passphrase the file cannot be read. The file is a marker, the salt, the start value, the number of key
 * rounds and then the data, encrypted with AES-GCM.
 */
export const ITERATIONS = 600_000;
/** A file asking for more rounds than this is not one made here, and would only freeze the browser. */
const MOST_ITERATIONS = 2_000_000;

const encoder = new TextEncoder();
const MARKER = encoder.encode('softech-voter-backup-1\n');
const SALT = 16;
const IV = 12;
const HEADER = MARKER.length + SALT + IV + 4;

export type BackupFailure = 'notBackup' | 'wrongPassphrase';

export class BackupError extends Error {
    readonly code: BackupFailure;

    constructor(code: BackupFailure) {
        super(code);
        this.code = code;
    }
}

async function deriveKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
    const material = await crypto.subtle.importKey('raw', encoder.encode(passphrase.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);

    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, material,
        { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** Locks a text into the bytes of a backup file. */
export async function lockBackup(text: string, passphrase: string, iterations = ITERATIONS): Promise<Uint8Array> {
    const header = new Uint8Array(HEADER);
    header.set(MARKER);
    const salt = crypto.getRandomValues(header.subarray(MARKER.length, MARKER.length + SALT));
    const iv = crypto.getRandomValues(header.subarray(MARKER.length + SALT, MARKER.length + SALT + IV));
    new DataView(header.buffer).setUint32(HEADER - 4, iterations);
    const key = await deriveKey(passphrase, salt, iterations);
    // The header is checked together with the data, so changing any byte of the file is noticed.
    const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource, additionalData: header as BufferSource }, key, encoder.encode(text));
    const file = new Uint8Array(HEADER + data.byteLength);
    file.set(header);
    file.set(new Uint8Array(data), HEADER);

    return file;
}

/** Opens a backup file. A file that is something else and a wrong passphrase (or a damaged file) are told apart. */
export async function unlockBackup(file: Uint8Array, passphrase: string): Promise<string> {
    if (file.length <= HEADER || MARKER.some((byte, at) => file[at] !== byte)) throw new BackupError('notBackup');
    const header = file.slice(0, HEADER);
    const iterations = new DataView(header.buffer).getUint32(HEADER - 4);
    if (iterations < 1 || iterations > MOST_ITERATIONS) throw new BackupError('notBackup');
    const key = await deriveKey(passphrase, header.subarray(MARKER.length, MARKER.length + SALT), iterations);
    try {
        const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: header.subarray(MARKER.length + SALT, MARKER.length + SALT + IV) as BufferSource, additionalData: header as BufferSource },
            key, file.subarray(HEADER) as BufferSource);

        return new TextDecoder().decode(plain);
    } catch {
        throw new BackupError('wrongPassphrase');
    }
}

/**
 * Until lists were saved on the server, each shop's list was kept in this browser. Whatever is left of that is
 * removed. A browser that cannot list its databases keeps it; it is still locked with the shop's passphrase.
 */
export async function forgetBrowserLists(): Promise<void> {
    if (typeof indexedDB === 'undefined' || typeof indexedDB.databases !== 'function') return;
    for (const database of await indexedDB.databases()) {
        if (database.name?.startsWith('voter-slips-shop-')) indexedDB.deleteDatabase(database.name);
    }
}
