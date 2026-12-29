import { Link, useHttp, usePage } from '@inertiajs/react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { textLink, type SharedProps } from './AccountLayout';
import { jobButton, jobCopy, type Options } from './jobs';
import { fieldControl } from './ShopManagementLayout';
import { Notice, IconLabel } from './ui';

/** Shown while the shop has nothing to sell, when a search could only ever say that nothing was found. */
export function NoServiceYet({ url }: { url: string | null }) {
    const { locale } = usePage<SharedProps>().props;
    const copy = jobCopy[locale];

    return (
        <Notice tone="neutral" spaced>
            {copy.noService} {url ? <Link href={url} className={textLink}><IconLabel icon="plus">{copy.addService}</IconLabel></Link> : copy.askOwnerForService}
        </Notice>
    );
}

export default function ServiceLookup<T extends { id: number }>({ url, type, initial, select, row, disabled, requireTerm = false }: {
    url: string; type: 'customer' | 'service'; initial?: Options<T>; select: (entry: T) => void;
    row: (entry: T) => ReactNode; disabled: (entry: T) => boolean; requireTerm?: boolean;
}) {
    const { locale } = usePage<SharedProps>().props;
    const copy = jobCopy[locale];
    const search = useHttp<{ type: 'customer' | 'service'; term: string }, Options<T>>({ type, term: '' });
    const [results, setResults] = useState(initial);
    const [failed, setFailed] = useState(false);
    const id = type + '-lookup';

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setFailed(false);
        try {
            setResults(await search.post(url));
        } catch {
            setFailed(true);
        }
    }

    return <section className="space-y-2 rounded-xl border border-slate-200 p-3">
        <h2 className="font-semibold">{type === 'customer' ? copy.chooseCustomer : copy.chooseService}</h2>
        <form role="search" onSubmit={(event) => void submit(event)} className="space-y-1">
            <label className="text-sm" htmlFor={id}>{type === 'customer' ? copy.searchCustomer : copy.searchService}</label>
            <div className="flex gap-2">
                <input id={id} className={fieldControl + ' min-w-0'} required={requireTerm} maxLength={160} autoComplete="off"
                    value={search.data.term} onChange={(event) => search.setData('term', event.currentTarget.value)} />
                <button className={jobButton + ' mt-1'} type="submit" disabled={search.processing}><IconLabel icon="search">{copy.search}</IconLabel></button>
            </div>
        </form>
        {failed && <p role="alert" className="text-sm text-red-800">{copy.lookupFailed}</p>}
        {results && (results.entries.length === 0 ? <p className="text-sm text-slate-600">{copy.noMatches}</p>
            : <ul className="max-h-48 divide-y divide-slate-200 overflow-y-auto">
                {results.entries.map((entry) => <li key={entry.id} className="flex items-center justify-between gap-2 py-1">
                    <div className="min-w-0 wrap-anywhere text-sm">{row(entry)}</div>
                    <button type="button" className={jobButton + ' shrink-0'} disabled={disabled(entry)}
                        onClick={() => select(entry)}><IconLabel icon={type === 'customer' ? 'check' : 'plus'}>{type === 'customer' ? copy.choose : copy.add}</IconLabel></button>
                </li>)}
            </ul>)}
        {results?.hasMore && <p className="text-sm text-slate-600">{copy.refine}</p>}
    </section>;
}
