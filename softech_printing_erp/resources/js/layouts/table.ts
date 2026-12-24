export type Direction = 'asc' | 'desc';
export type ListQuery = { q: string; sort: string; dir: Direction };

/**
 * The address of a list page with part of its query changed. Page numbers are dropped (a new search or sort starts
 * on the first page) and empty values are removed, so addresses stay short and the other filters are kept.
 */
export function listHref(url: string, change: Record<string, string | null | undefined>): string {
    const [path, query = ''] = url.split('#')[0].split('?');
    const params = new URLSearchParams(query);
    params.delete('page');
    for (const [key, value] of Object.entries(change)) {
        if (value === null || value === undefined || value === '') params.delete(key);
        else params.set(key, value);
    }
    const text = params.toString();

    return text === '' ? path : `${path}?${text}`;
}

/** Choosing a column sorts it in the direction it starts in; choosing the sorted column again reverses it. */
export function toggledDirection(current: { sort: string; dir: Direction }, key: string, startsIn: Direction): Direction {
    if (current.sort !== key) return startsIn;

    return current.dir === 'asc' ? 'desc' : 'asc';
}

/** A calendar day in Bangladesh for an instant, as `YYYY-MM-DD` text (to show a date without a time). */
export function dhakaDay(instant: string): string {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(instant));
}

export const tableCopy = {
    bn: {
        search: 'খুঁজুন', clear: 'খোঁজা মুছুন', sortBy: 'সাজান', total: 'মোট :count টি', found: ':count টি পাওয়া গেছে', noMatch: 'এই খোঁজায় কিছু পাওয়া যায়নি।',
        sortedBy: 'সাজানো', ascending: 'ছোট থেকে বড়', descending: 'বড় থেকে ছোট', none: '—',
    },
    en: {
        search: 'Search', clear: 'Clear search', sortBy: 'Sort by', total: ':count in total', found: ':count found', noMatch: 'Nothing matches this search.',
        sortedBy: 'Sorted', ascending: 'ascending', descending: 'descending', none: '—',
    },
};
