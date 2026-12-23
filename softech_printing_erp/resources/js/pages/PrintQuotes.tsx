import { usePage } from '@inertiajs/react';
import type { SharedProps } from '../layouts/AccountLayout';
import { jobDate, taka, type JobShop } from '../layouts/jobs';
import Pagination, { type Page } from '../layouts/Pagination';
import { Breakdown, PrintCostLayout, printCostCopy, type JobInput, type Nav, type Result } from '../layouts/printCost';
import { EmptyState } from '../layouts/ui';

type Quote = {
    id: number; number: string; note: string | null; total: string; created: string; author: string | null;
    snapshot: Result & { rate_version: number; input: JobInput };
};
type Props = { shop: JobShop; quotes: Page<Quote>; nav: Nav };

export default function PrintQuotes({ shop, quotes, nav }: Props) {
    const { locale } = usePage<SharedProps>().props;
    const copy = printCostCopy[locale];
    const count = (value: number) => new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD').format(value);

    function summary(input: JobInput) {
        const binding = input.binding === null ? '' : ` · ${copy.binding}`;

        return [
            input.size, `${count(input.gsm)} GSM`, copy.colors[input.color], input.duplex ? copy.duplex : null,
            `${count(input.pages)} ${copy.units.sides} × ${count(input.copies)} ${copy.units.copies}`,
            input.lamination === 'none' ? null : `${copy.lamination}: ${copy.laminations[input.lamination]}`, input.urgent ? copy.urgent : null,
        ].filter(Boolean).join(' · ') + binding;
    }

    return (
        <PrintCostLayout shop={shop} title={copy.quotes} nav={nav} current="quotes">
            {quotes.data.length === 0 ? <EmptyState message={copy.emptyQuotes} /> : (
                <ul className="space-y-3">
                    {quotes.data.map((quote) => (
                        <li key={quote.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <p className="font-semibold"><bdi>{quote.number}</bdi></p>
                                <p className="text-lg font-bold tabular-nums">{taka(quote.total, locale)}</p>
                            </div>
                            <p className="text-sm text-slate-700">{jobDate(quote.created, locale)}{quote.author && ` · ${copy.by}: ${quote.author}`}</p>
                            {quote.note && <p className="mt-1">{quote.note}</p>}
                            <p className="mt-1 text-sm text-slate-700">{summary(quote.snapshot.input)}</p>
                            <details className="mt-2 rounded-xl border border-slate-200 p-3">
                                <summary className="min-h-11 cursor-pointer py-2 font-semibold">{copy.details}</summary>
                                <p className="mb-2 text-sm text-slate-600">{copy.rateVersion}: {count(quote.snapshot.rate_version)}</p>
                                <Breakdown result={quote.snapshot} locale={locale} />
                            </details>
                        </li>
                    ))}
                </ul>
            )}
            <Pagination page={quotes} locale={locale} />
        </PrintCostLayout>
    );
}
