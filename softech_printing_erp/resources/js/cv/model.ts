/**
 * The document model of the CV builder (M07). Everything here is plain data and pure functions, so it can be
 * tested without a browser. A document is never sent to the server.
 */
export const KINDS = ['cv', 'ats', 'biodata', 'marriage', 'cover', 'application'] as const;
export type Kind = (typeof KINDS)[number];
export type DocLang = 'bn' | 'en';
export const LAYOUTS = ['classic', 'modern', 'compact'] as const;
export type Layout = (typeof LAYOUTS)[number];

export type Entry = { title: string; place: string; from: string; to: string; details: string };
export type Extra = { label: string; value: string };
export type Doc = {
    kind: Kind; lang: DocLang; layout: Layout;
    person: { name: string; headline: string; phone: string; email: string; address: string; photo: string | null };
    summary: string; experience: Entry[]; education: Entry[]; skills: string; languages: string; extras: Extra[];
    letter: { date: string; recipient: string; organization: string; address: string; subject: string; body: string; enclosures: string };
};

export const LIMITS = { entries: 12, extras: 20, text: 4000, short: 200, photo: 400_000, versions: 10, keywords: 25 };

export type Section = 'person' | 'summary' | 'experience' | 'education' | 'skills' | 'languages' | 'extras' | 'letter';

const SECTIONS: Record<Kind, Section[]> = {
    cv: ['person', 'summary', 'experience', 'education', 'skills', 'languages', 'extras'],
    ats: ['person', 'summary', 'experience', 'education', 'skills', 'languages'],
    biodata: ['person', 'extras', 'education', 'experience', 'skills', 'summary'],
    marriage: ['person', 'extras', 'education', 'experience', 'summary'],
    cover: ['person', 'letter'],
    application: ['person', 'letter'],
};

export const sectionsOf = (kind: Kind): Section[] => SECTIONS[kind];

/** An ATS CV is plain text in one column: no photo and no side panel, so that a screening program reads it in order. */
export const usesPhoto = (kind: Kind): boolean => kind === 'cv' || kind === 'biodata' || kind === 'marriage';

export const isLetter = (kind: Kind): boolean => kind === 'cover' || kind === 'application';

export const emptyEntry = (): Entry => ({ title: '', place: '', from: '', to: '', details: '' });

export const hasEntry = (entry: Entry): boolean => Object.values(entry).some((value) => value.trim() !== '');

/** Skills and languages are typed one per line or with commas. */
export const splitList = (text: string): string[] => text.split(/[\n,]+/).map((part) => part.trim()).filter(Boolean);

/** The years of an entry. A start without an end runs to the present. */
export function periodText(entry: Entry, present: string): string {
    const from = entry.from.trim();
    const to = entry.to.trim();
    if (from === '' && to === '') return '';

    return `${from} – ${to || (from ? present : '')}`.replace(/^ – /, '');
}

/** The order of what follows the name on a CV or a biodata. The preview and the Word file share it. */
export const bodyOrder = (kind: Kind): Section[] => (kind === 'biodata' || kind === 'marriage'
    ? ['extras', 'education', 'experience', 'skills', 'summary']
    : ['summary', 'experience', 'education', 'skills', 'languages', 'extras']);

/** The rows a new biodata or marriage biodata starts with. The person fills in the values. */
export function starterExtras(kind: Kind, labels: string[]): Extra[] {
    return kind === 'biodata' || kind === 'marriage' ? labels.map((label) => ({ label, value: '' })) : [];
}

/** A letter has one layout. A two-column layout is only for a CV, because a screening program reads one column in order. */
export const layoutsOf = (kind: Kind): Layout[] => (kind === 'cv' ? [...LAYOUTS] : isLetter(kind) ? ['classic'] : ['classic', 'compact']);

export function blankDoc(kind: Kind, lang: DocLang, labels: string[] = []): Doc {
    return {
        kind, lang, layout: kind === 'ats' ? 'compact' : 'classic',
        person: { name: '', headline: '', phone: '', email: '', address: '', photo: null },
        summary: '', experience: [], education: [], skills: '', languages: '', extras: starterExtras(kind, labels),
        letter: { date: '', recipient: '', organization: '', address: '', subject: '', body: '', enclosures: '' },
    };
}

/** Moving to another kind keeps what was typed. The starting rows of a biodata are only replaced while none of them has a value. */
export function switchKind(doc: Doc, kind: Kind, labels: string[]): Doc {
    const layouts = layoutsOf(kind);
    const untouched = doc.extras.every((extra) => extra.value === '');

    return {
        ...doc, kind,
        layout: layouts.includes(doc.layout) ? doc.layout : kind === 'ats' ? 'compact' : layouts[0],
        extras: untouched ? starterExtras(kind, labels) : doc.extras,
    };
}

/** Changing the language of the document renames the starting rows that are still as they were given, and leaves the person's own rows alone. */
export function switchLang(doc: Doc, lang: DocLang, from: string[], to: string[]): Doc {
    return {
        ...doc, lang,
        extras: doc.extras.map((extra, index) => (index < from.length && extra.label === from[index] && index < to.length ? { ...extra, label: to[index] } : extra)),
    };
}

const STOP_WORDS = new Set([
    'the', 'and', 'for', 'with', 'you', 'your', 'are', 'will', 'have', 'has', 'from', 'that', 'this', 'our', 'their', 'who', 'can', 'all', 'any', 'not',
    'but', 'may', 'must', 'should', 'into', 'such', 'per', 'about', 'also', 'been', 'being', 'both', 'each', 'its', 'more', 'most', 'other', 'than', 'then',
    'they', 'them', 'these', 'those', 'was', 'were', 'what', 'when', 'where', 'which', 'while', 'within', 'work', 'job', 'team', 'role', 'looking',
    'এবং', 'জন্য', 'থেকে', 'করে', 'করা', 'হবে', 'একটি', 'তার', 'তাদের', 'আমরা', 'আপনার', 'আছে', 'থাকতে', 'হলে', 'কোন', 'কোনো', 'মধ্যে', 'পর্যন্ত',
    'ইত্যাদি', 'যাদের', 'যিনি', 'তিনি', 'এছাড়া', 'অথবা', 'কিংবা', 'হিসেবে', 'হিসাবে', 'সাথে', 'সঙ্গে', 'পারে', 'পারেন', 'হয়', 'করতে', 'করার',
]);

/** The words of a job description that matter most, by how often they appear. It is a plain count, not AI. */
export function keywordsOf(text: string, limit: number = LIMITS.keywords): string[] {
    const counts = new Map<string, { count: number; first: number }>();
    const words = text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+(?:[+#]+)?/gu) ?? [];
    words.forEach((word, index) => {
        if ([...word].length < 3 || /^\p{N}+$/u.test(word) || STOP_WORDS.has(word)) return;
        const seen = counts.get(word);
        if (seen) seen.count += 1;
        else counts.set(word, { count: 1, first: index });
    });

    return [...counts.entries()]
        .sort((a, b) => b[1].count - a[1].count || a[1].first - b[1].first)
        .slice(0, limit).map(([word]) => word);
}

/** Every piece of text a reader would see in the document. */
export function docText(doc: Doc): string {
    const entries = (rows: Entry[]) => rows.flatMap((row) => [row.title, row.place, row.from, row.to, row.details]);
    const { person, letter } = doc;

    return [
        person.name, person.headline, person.phone, person.email, person.address, doc.summary, ...entries(doc.experience), ...entries(doc.education),
        doc.skills, doc.languages, ...doc.extras.flatMap((extra) => [extra.label, extra.value]),
        letter.recipient, letter.organization, letter.address, letter.subject, letter.body, letter.enclosures,
    ].filter(Boolean).join('\n');
}

export function checkKeywords(keywords: string[], doc: Doc): { found: string[]; missing: string[] } {
    const text = docText(doc).toLowerCase();
    const found = keywords.filter((word) => text.includes(word));

    return { found, missing: keywords.filter((word) => !found.includes(word)) };
}

const FORMAT = 'digital-studio-document';

/** A photo is only kept for the kinds that show one, so that a file never carries a picture the page does not display. */
export const serialize = (doc: Doc): string => JSON.stringify({
    format: FORMAT, version: 1, doc: usesPhoto(doc.kind) ? doc : { ...doc, person: { ...doc.person, photo: null } },
});

const PHOTO = /^data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/;

class Invalid extends Error {}

function text(value: unknown, max: number): string {
    if (typeof value !== 'string' || value.length > max) throw new Invalid();

    return value;
}

function list<T>(value: unknown, max: number, read: (item: unknown) => T): T[] {
    if (!Array.isArray(value) || value.length > max) throw new Invalid();

    return value.map(read);
}

function record(value: unknown): Record<string, unknown> {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Invalid();

    return value as Record<string, unknown>;
}

function pick<T extends string>(value: unknown, allowed: readonly T[]): T {
    if (typeof value !== 'string' || !allowed.includes(value as T)) throw new Invalid();

    return value as T;
}

/** A document from a saved file, or null when the file is not one of ours or anything in it is out of shape or size. */
export function parse(source: string): Doc | null {
    try {
        const file = record(JSON.parse(source));
        if (file.format !== FORMAT || file.version !== 1) return null;
        const doc = record(file.doc);
        const person = record(doc.person);
        const letter = record(doc.letter);
        const entry = (item: unknown): Entry => {
            const row = record(item);

            return { title: text(row.title, LIMITS.short), place: text(row.place, LIMITS.short), from: text(row.from, 40), to: text(row.to, 40), details: text(row.details, LIMITS.text) };
        };
        const photo = person.photo === null ? null : text(person.photo, LIMITS.photo);
        if (photo !== null && !PHOTO.test(photo)) return null;

        return {
            kind: pick(doc.kind, KINDS), lang: pick(doc.lang, ['bn', 'en'] as const), layout: pick(doc.layout, LAYOUTS),
            person: {
                name: text(person.name, LIMITS.short), headline: text(person.headline, LIMITS.short), phone: text(person.phone, 40),
                email: text(person.email, LIMITS.short), address: text(person.address, 400), photo,
            },
            summary: text(doc.summary, LIMITS.text), experience: list(doc.experience, LIMITS.entries, entry), education: list(doc.education, LIMITS.entries, entry),
            skills: text(doc.skills, LIMITS.text), languages: text(doc.languages, LIMITS.text),
            extras: list(doc.extras, LIMITS.extras, (item) => {
                const row = record(item);

                return { label: text(row.label, 80), value: text(row.value, LIMITS.short) };
            }),
            letter: {
                date: text(letter.date, 40), recipient: text(letter.recipient, LIMITS.short), organization: text(letter.organization, LIMITS.short),
                address: text(letter.address, 400), subject: text(letter.subject, LIMITS.short), body: text(letter.body, LIMITS.text), enclosures: text(letter.enclosures, 600),
            },
        };
    } catch {
        return null;
    }
}

export type Version = { id: number; savedAt: number; doc: Doc };

/** The newest versions first, at most ten. The oldest one is dropped when an eleventh is saved. */
export function addVersion(versions: Version[], doc: Doc, savedAt: number): Version[] {
    const id = versions.reduce((highest, version) => Math.max(highest, version.id), 0) + 1;

    return [{ id, savedAt, doc: structuredClone(doc) }, ...versions].slice(0, LIMITS.versions);
}

/** A starting text for a cover letter or a job application, in the document's own language. */
export function sampleBody(kind: Kind, lang: DocLang, position: string): string {
    const post = position.trim();
    if (lang === 'bn') {
        return kind === 'application'
            ? `জনাব,\nবিনীত নিবেদন এই যে, আমি জানতে পেরেছি আপনার প্রতিষ্ঠানে ${post || '[পদের নাম]'} পদে লোক নেওয়া হবে। আমি উক্ত পদের জন্য আবেদন করছি।\n\nআমার শিক্ষাগত যোগ্যতা ও অভিজ্ঞতার বিবরণ সংযুক্ত জীবনবৃত্তান্তে দেওয়া আছে। আমি আন্তরিকতা ও দায়িত্বের সাথে কাজ করব বলে আশা করি।\n\nঅতএব, মহোদয়ের নিকট বিনীত প্রার্থনা, আমাকে উক্ত পদে নিয়োগ দানে বাধিত করবেন।`
            : `জনাব,\nআমি আপনার প্রতিষ্ঠানের ${post || '[পদের নাম]'} পদে আগ্রহী। আমার অভিজ্ঞতা ও দক্ষতা এই কাজের সাথে মিলে যায় বলে আমি মনে করি।\n\nসংযুক্ত জীবনবৃত্তান্তে আমার কাজের বিবরণ আছে। সুযোগ পেলে আলোচনার জন্য উপস্থিত হতে পারলে খুশি হব।`;
    }

    return kind === 'application'
        ? `Dear Sir or Madam,\nI am writing to apply for the post of ${post || '[position]'} at your organisation. I have attached my CV, which sets out my education and experience.\n\nI would work with care and responsibility, and I would be grateful for the chance to serve in this post.\n\nI therefore request you to consider my application.`
        : `Dear Hiring Manager,\nI am interested in the ${post || '[position]'} role at your organisation. My experience and skills match the work, and I explain how in my attached CV.\n\nI would welcome the chance to discuss the role with you.`;
}
