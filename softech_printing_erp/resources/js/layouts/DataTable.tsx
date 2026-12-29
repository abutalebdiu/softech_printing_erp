import { Link, router, usePage } from '@inertiajs/react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { primaryButton, textLink, type SharedProps } from './AccountLayout';
import { jobButton } from './jobs';
import { isFiltered, listHref, tableCopy, toggledDirection, type Direction, type ListQuery } from './table';
import { IconLabel } from './ui';

/*
 * One list for the whole shop: a table on a wide screen and one card per row on a phone, with a search box, a
 * sort control and the number of results. The page sends the rows already searched, sorted and cut to a page; this
 * only draws them and builds the addresses for the next search or sort, keeping every other filter in the address.
 */

export type Column<T> = {
    id: string;
    header: string;
    cell: (row: T) => ReactNode;
    /** The sort this column's header chooses. Without it the column is not sortable. */
    sortKey?: string;
    /** The direction the column sorts in the first time it is chosen. */
    startsIn?: Direction;
    end?: boolean;
};

export type SortChoice = { sort: string; dir: Direction; label: string };

const field = 'min-h-11 min-w-0 flex-1 rounded-control border border-field bg-white px-3 py-2 focus:border-blue-700 focus:outline-2 focus:outline-blue-700';

export function SearchBox({ label, hint, value }: { label: string; hint: string; value: string }) {
    const { url, props: { locale } } = usePage<SharedProps>();
    const copy = tableCopy[locale];
    const [text, setText] = useState(value);

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        router.get(listHref(url, { q: text.trim() }));
    }

    return (
        <form role="search" onSubmit={submit} className="min-w-0 flex-1 sm:max-w-xl">
            <label htmlFor="list-search" className="block font-medium">{label}</label>
            <div className="mt-1 flex flex-wrap gap-2 sm:flex-nowrap">
                <input id="list-search" type="search" name="q" className={field} maxLength={60} autoComplete="off" enterKeyHint="search"
                    placeholder={hint} value={text} onChange={(event) => setText(event.currentTarget.value)} />
                <button type="submit" className={primaryButton}><IconLabel icon="search">{copy.search}</IconLabel></button>
                {value !== '' && <Link href={listHref(url, { q: null })} className={textLink + ' whitespace-nowrap'}><IconLabel icon="close">{copy.clear}</IconLabel></Link>}
            </div>
        </form>
    );
}

/** Two days that limit a list to what was made on them or between them. Either one may be left empty. */
export function DateRange({ from, to }: { from: string; to: string }) {
    const { url, props: { locale } } = usePage<SharedProps>();
    const copy = tableCopy[locale];
    const [days, setDays] = useState({ from, to });

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        router.get(listHref(url, days));
    }

    return (
        <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
            {(['from', 'to'] as const).map((key) => (
                <div key={key} className="min-w-40 flex-1 sm:max-w-52">
                    <label htmlFor={'list-' + key} className="block font-medium">{copy[key]}</label>
                    <input id={'list-' + key} type="date" min="2000-01-01" max="2100-12-31" className={field + ' mt-1 w-full'} value={days[key]}
                        onChange={(event) => setDays({ ...days, [key]: event.currentTarget.value })} />
                </div>
            ))}
            <button type="submit" className={jobButton}><IconLabel icon="calendar">{copy.showDays}</IconLabel></button>
            {(from !== '' || to !== '') && <Link href={listHref(url, { from: null, to: null })} className={textLink}><IconLabel icon="close">{copy.clearDays}</IconLabel></Link>}
        </form>
    );
}

/** On a phone the table headers are hidden, so the sort is chosen here instead. */
export function SortSelect({ choices, query }: { choices: SortChoice[]; query: ListQuery }) {
    const { url, props: { locale } } = usePage<SharedProps>();
    const copy = tableCopy[locale];
    const current = `${query.sort}:${query.dir}`;

    return (
        <div className="md:hidden">
            <label htmlFor="list-sort" className="block font-medium">{copy.sortBy}</label>
            <select id="list-sort" className={field + ' mt-1 w-full'} value={current} onChange={(event) => {
                const [sort, dir] = event.currentTarget.value.split(':');
                router.get(listHref(url, { sort, dir }));
            }}>
                {choices.map((choice) => <option key={choice.sort + choice.dir} value={`${choice.sort}:${choice.dir}`}>{choice.label}</option>)}
            </select>
        </div>
    );
}

/** The search box, the sort control for phones, chosen days where a list has them, and how many rows were found. */
export function ListTools({ label, hint, query, total, choices, dates = false }: { label: string; hint: string; query: ListQuery; total: number; choices?: SortChoice[]; dates?: boolean }) {
    const { props: { locale } } = usePage<SharedProps>();
    const copy = tableCopy[locale];
    const count = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD').format(total);

    return (
        <div className="my-4 space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <SearchBox key={query.q} label={label} hint={hint} value={query.q} />
                {choices && choices.length > 1 && <SortSelect choices={choices} query={query} />}
            </div>
            {dates && <DateRange key={(query.from ?? '') + ':' + (query.to ?? '')} from={query.from ?? ''} to={query.to ?? ''} />}
            <p role="status" className="text-sm text-slate-700">{(isFiltered(query) ? copy.found : copy.total).replace(':count', count)}</p>
        </div>
    );
}

export default function DataTable<T>({ caption, columns, rows, rowKey, query }: {
    caption: string; columns: Column<T>[]; rows: T[]; rowKey: (row: T) => string | number; query?: ListQuery;
}) {
    const { url, props: { locale } } = usePage<SharedProps>();
    const copy = tableCopy[locale];
    const box = useRef<HTMLDivElement>(null);
    const [wider, setWider] = useState(false);

    // A table that fits keeps its header row in view while a long list scrolls. One that is wider than its place
    // scrolls sideways inside it instead: a box that scrolls cannot also hold the header to the top of the window.
    useEffect(() => {
        const place = box.current;
        const table = place?.firstElementChild;
        if (!place || !table) return;
        const sizes = new ResizeObserver(() => setWider(table.scrollWidth > place.clientWidth));
        sizes.observe(place);
        sizes.observe(table);

        return () => sizes.disconnect();
    }, []);

    return (
        <div ref={box} className={'relative rounded-card border border-line bg-white ' + (wider ? 'md:overflow-x-auto' : 'md:max-xl:overflow-x-auto')}>
            <table role="table" className="block w-full text-left md:table">
                <caption className="sr-only">{caption}</caption>
                <thead role="rowgroup" className={'hidden bg-carbon text-sm text-ink md:table-header-group ' + (wider ? '' : 'xl:sticky xl:top-16 xl:z-10')}>
                    <tr role="row">
                        {columns.map((column) => {
                            const sorted = query !== undefined && column.sortKey !== undefined && query.sort === column.sortKey;
                            const direction = sorted ? query.dir : null;
                            return (
                                <th key={column.id} role="columnheader" scope="col" className={'whitespace-nowrap border-b border-line px-3 py-1 font-semibold ' + (column.end ? 'text-right' : '')}
                                    aria-sort={direction === 'asc' ? 'ascending' : direction === 'desc' ? 'descending' : undefined}>
                                    {column.sortKey !== undefined && query !== undefined ? (
                                        <Link href={listHref(url, { sort: column.sortKey, dir: toggledDirection(query, column.sortKey, column.startsIn ?? 'asc') })}
                                            className={textLink + ' gap-1 text-ink'}>
                                            {column.header}
                                            {direction && <span aria-hidden="true">{direction === 'asc' ? '▲' : '▼'}</span>}
                                            {direction && <span className="sr-only">{copy.sortedBy} {direction === 'asc' ? copy.ascending : copy.descending}</span>}
                                        </Link>
                                    ) : column.header}
                                </th>
                            );
                        })}
                    </tr>
                </thead>
                <tbody role="rowgroup" className="block divide-y divide-line md:table-row-group">
                    {rows.map((row) => (
                        <tr key={rowKey(row)} role="row" className="block px-3 py-3 hover:bg-blue-50 md:table-row md:p-0">
                            {columns.map((column, index) => (
                                <td key={column.id} role="cell" className={'flex items-baseline justify-between gap-3 py-1 md:table-cell md:px-3 md:py-2 ' + (index === 0 ? 'mb-1 border-b-2 border-dashed border-line pb-2 font-bold md:mb-0 md:border-0 md:font-normal ' : '') + (column.end ? 'md:text-right' : '')}>
                                    {index > 0 && <span className="shrink-0 text-sm text-slate-700 md:hidden">{column.header}</span>}
                                    <span className={'min-w-0 break-words ' + (index > 0 ? 'text-right md:[text-align:inherit]' : '')}>{column.cell(row)}</span>
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
