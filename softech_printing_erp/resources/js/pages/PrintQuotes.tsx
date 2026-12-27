import { Link, usePage } from '@inertiajs/react';
import { textLink, type SharedProps } from '../layouts/AccountLayout';
import { jobDate, taka, type JobShop } from '../layouts/jobs';
import Pagination, { type Page } from '../layouts/Pagination';
import { Breakdown, jobSummary, PrintCostLayout, printCostCopy, type Nav, type SavedQuote } from '../layouts/printCost';
import { EmptyState } from '../layouts/ui';

type Props = { shop: JobShop; quotes: Page<SavedQuote>; nav: Nav };

export default function PrintQuotes({ shop, quotes, nav }: Props) {
    const { locale } = usePage<SharedProps>().props;
    const copy = printCostCopy[locale];
    const count = (value: number) => new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD').format(value);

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
                            <p className="mt-1 text-sm text-slate-700">{jobSummary(quote.snapshot.input, locale)}</p>
                            <p className="flex flex-wrap gap-x-4">
                                <Link href={quote.url} className={textLink} aria-label={`${copy.open} ${quote.number}`}>{copy.open}</Link>
                                {quote.jobUrl && <Link href={quote.jobUrl} className={textLink} aria-label={`${copy.useForJob} ${quote.number}`}>{copy.useForJob}</Link>}
                            </p>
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
