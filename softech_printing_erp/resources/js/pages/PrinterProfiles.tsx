import { Link, router, usePage } from '@inertiajs/react';
import { useState } from 'react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import { jobButton, type JobShop } from '../layouts/jobs';
import Pagination, { type Page } from '../layouts/Pagination';
import { PrinterLayout, printerCopy, type PrinterProfile } from '../layouts/printers';
import { askConfirm } from '../layouts/confirm';

type Row = PrinterProfile & { editUrl: string | null; stateUrl: string | null };
type Props = { shop: JobShop; archived: boolean; profiles: Page<Row>; currentUrl: string; archiveUrl: string; createUrl: string | null };

export default function PrinterProfiles({ shop, archived, profiles, currentUrl, archiveUrl, createUrl }: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = printerCopy[locale];
    const [saving, setSaving] = useState(false);
    const number = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');
    const navLink = textLink + ' aria-[current=page]:underline aria-[current=page]:underline-offset-4';

    async function changeState(row: Row) {
        if (saving || !row.stateUrl || !(await askConfirm(archived ? copy.confirmRestore : copy.confirmArchive, { danger: !archived }))) return;
        setSaving(true);
        router.post(row.stateUrl, { version: row.version }, { onFinish: () => setSaving(false) });
    }

    return (
        <PrinterLayout shop={shop} title={copy.title} error={errors.profile ?? errors.version}>
            <div className="flex flex-wrap items-center justify-between gap-3">
                <nav className="flex flex-wrap gap-4" aria-label={copy.title}>
                    <Link href={currentUrl} className={navLink} aria-current={archived ? undefined : 'page'}>{copy.current}</Link>
                    <Link href={archiveUrl} className={navLink} aria-current={archived ? 'page' : undefined}>{copy.archived}</Link>
                </nav>
                {createUrl && <Link href={createUrl} className={primaryButton}>{copy.add}</Link>}
            </div>
            {profiles.data.length === 0 ? <p>{copy.empty}</p> : (
                <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 px-3">
                    {profiles.data.map((row) => (
                        <li key={row.id} className="flex flex-wrap justify-between gap-3 py-3">
                            <div className="min-w-0">
                                <p className="wrap-anywhere font-semibold">{row.name}</p>
                                <p className="text-sm text-slate-700"><bdi>{row.code}</bdi> · {copy.kinds[row.kind]}</p>
                                <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                                    <span>{copy.paperSizes} · {row.paper_sizes.join(', ')}</span>
                                    <span>{copy.defaultPaper} · {row.default_paper}</span>
                                    <span>{copy.copies} · {number.format(row.copies)}</span>
                                    <span>{copy.colors[row.color_mode]}</span>
                                </p>
                            </div>
                            {(row.editUrl || row.stateUrl) && <div className="flex flex-wrap items-start gap-3">
                                {row.editUrl && <Link href={row.editUrl} className={jobButton}>{copy.edit}</Link>}
                                {row.stateUrl && <button type="button" className={jobButton} disabled={saving}
                                    onClick={() => changeState(row)}>{archived ? copy.restore : copy.archive}</button>}
                            </div>}
                        </li>
                    ))}
                </ul>
            )}
            <Pagination page={profiles} locale={locale} />
        </PrinterLayout>
    );
}
