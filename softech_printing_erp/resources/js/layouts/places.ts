export type Place = { id: number; en: string; bn: string };
export type District = Place & { areas: Place[] };

/** The places whose Bangla or English name has the typed text in it, those that start with it first, each group in the reader's order. */
export function matchPlaces<T extends Place>(places: T[], text: string, locale: 'bn' | 'en'): T[] {
    const normal = (value: string) => value.normalize('NFC').toLocaleLowerCase('en').trim();
    const term = normal(text);
    const rank = (place: T) => (normal(place.en).startsWith(term) || normal(place.bn).startsWith(term) ? 0 : 1);

    return places.filter((place) => normal(place.en).includes(term) || normal(place.bn).includes(term))
        .sort((first, second) => rank(first) - rank(second) || first[locale].localeCompare(second[locale], locale));
}
