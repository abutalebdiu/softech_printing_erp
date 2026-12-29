import { Link, usePage } from '@inertiajs/react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import { LetterHead, PrintDocument, printCopy, type Letterhead } from '../layouts/InvoicePrint';
import { jobDate, type JobShop } from '../layouts/jobs';
import { Breakdown, jobSummary, PrintCostLayout, printCostCopy, type Nav, type SavedQuote } from '../layouts/printCost';
import { IconLabel } from '../layouts/ui';

type Props = { shop: JobShop; letterhead: Letterhead; quote: SavedQuote; nav: Nav };

export default function PrintQuote({ shop, letterhead, quote, nav }: Props) {
    const { locale } = usePage<SharedProps>().props;
    const copy = printCostCopy[locale];
    const summary = jobSummary(quote.snapshot.input, locale);

    return (
        <PrintCostLayout shop={shop} title={copy.quote} nav={nav} current="quotes" back={nav.quotes}>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <p className="font-semibold"><bdi>{quote.number}</bdi></p>
                <p className="text-sm text-slate-700">{jobDate(quote.created, locale)}{quote.author && ` · ${copy.by}: ${quote.author}`}</p>
                {quote.note && <p className="mt-1 wrap-anywhere">{quote.note}</p>}
                <p className="my-2 text-slate-700">{summary}</p>
                <Breakdown result={quote.snapshot} locale={locale} />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-4">
                <button type="button" onClick={() => window.print()} className={primaryButton}><IconLabel icon="printer">{copy.print}</IconLabel></button>
                {quote.jobUrl && <Link href={quote.jobUrl} className={textLink}><IconLabel icon="clipboard">{copy.useForJob}</IconLabel></Link>}
            </div>
            <PrintDocument>
                <LetterHead shop={shop} letterhead={letterhead} title={copy.quote} locale={locale} />
                <dl className="my-2 space-y-0.5">
                    <div className="flex justify-between gap-3"><dt>{copy.quoteNumber}</dt><dd><bdi>{quote.number}</bdi></dd></div>
                    <div className="flex justify-between gap-3"><dt>{copy.quoteDate}</dt><dd>{jobDate(quote.created, locale)}</dd></div>
                </dl>
                {quote.note && <p className="break-words">{quote.note}</p>}
                <p className="mb-1 break-words">{summary}</p>
                <div className="border-t border-black"><Breakdown result={quote.snapshot} locale={locale} /></div>
                <p className="mt-4 text-center">{printCopy[locale].thanks}</p>
            </PrintDocument>
        </PrintCostLayout>
    );
}
