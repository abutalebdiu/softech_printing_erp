import { Link, router, usePage } from '@inertiajs/react';
import { useState } from 'react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import { jobButton, type JobShop } from '../layouts/jobs';
import Pagination, { type Page } from '../layouts/Pagination';
import { fieldControl } from '../layouts/ShopManagementLayout';
import { templateCopy, TemplateShell, templateName, type Category, type TemplateRow } from '../layouts/templates';
import { EmptyState, StatusBadge } from '../layouts/ui';
import { askConfirm } from '../layouts/confirm';

type Row = TemplateRow & { useUrl: string | null; editUrl: string | null; stateUrl: string | null };
type Props = {
    shop: JobShop; archived: boolean; category: number | null; categories: Category[]; templates: Page<Row>;
    currentUrl: string; archiveUrl: string; createUrl: string | null; startersUrl: string | null;
};

export default function Templates({ shop, archived, category, categories, templates, currentUrl, archiveUrl, createUrl, startersUrl }: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = templateCopy[locale];
    const [saving, setSaving] = useState(false);
    const navLink = textLink + ' aria-[current=page]:underline aria-[current=page]:underline-offset-4';
    const bangla = locale === 'bn';

    async function changeState(row: Row) {
        if (saving || !row.stateUrl || !(await askConfirm(archived ? copy.confirmRestore : copy.confirmArchive, { danger: !archived }))) return;
        setSaving(true);
        router.post(row.stateUrl, { revision: row.revision }, { onFinish: () => setSaving(false) });
    }

    function addStarters() {
        if (saving || !startersUrl) return;
        setSaving(true);
        router.post(startersUrl, {}, { onFinish: () => setSaving(false) });
    }

    function filter(value: string) {
        router.get(archived ? archiveUrl.split('?')[0] : currentUrl, { ...(archived && { archived: 1 }), ...(value !== '' && { category: value }) }, { preserveState: true });
    }

    const starters = startersUrl && !archived
        ? <button type="button" className={primaryButton} disabled={saving} onClick={addStarters}>{copy.addStarters}</button>
        : undefined;

    return (
        <TemplateShell shop={shop} title={copy.title} error={errors.template}>
            <div className="flex flex-wrap items-center justify-between gap-3">
                <nav className="flex flex-wrap gap-4" aria-label={copy.title}>
                    <Link href={currentUrl} className={navLink} aria-current={archived ? undefined : 'page'}>{copy.current}</Link>
                    <Link href={archiveUrl} className={navLink} aria-current={archived ? 'page' : undefined}>{copy.archived}</Link>
                </nav>
                <div className="flex flex-wrap gap-3">
                    {startersUrl && !archived && templates.data.length > 0 && <button type="button" className={jobButton} disabled={saving} onClick={addStarters}>{copy.addStarters}</button>}
                    {createUrl && <Link href={createUrl} className={primaryButton}>{copy.add}</Link>}
                </div>
            </div>
            {categories.length > 0 && <div className="max-w-xs">
                <label htmlFor="category" className="block font-medium">{copy.category}</label>
                <select id="category" className={fieldControl} value={category ?? ''} onChange={(event) => filter(event.currentTarget.value)}>
                    <option value="">{copy.allCategories}</option>
                    {categories.map((item) => <option key={item.id} value={item.id}>{bangla ? item.name_bn : item.name_en ?? item.name_bn}</option>)}
                </select>
            </div>}
            {templates.data.length === 0 ? <EmptyState message={archived || category ? copy.empty : starters ? copy.emptyStarters : copy.empty} action={archived || category ? undefined : starters} /> : (
                <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 px-3">
                    {templates.data.map((row) => (
                        <li key={row.id} className="flex flex-wrap justify-between gap-3 py-3">
                            <div className="min-w-0">
                                <p className="wrap-anywhere font-semibold">{templateName(row, locale)}</p>
                                <p className="text-sm text-slate-700">
                                    {bangla ? row.category_bn : row.category_en ?? row.category_bn} · {copy.types[row.type]} · {copy.languages[row.locale]}
                                </p>
                                <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                                    <StatusBadge tone={row.status === 'published' ? 'success' : row.status === 'draft' ? 'neutral' : 'muted'}>
                                        {row.status === 'published' ? copy.published : row.status === 'draft' ? copy.draft : copy.archivedState}
                                    </StatusBadge>
                                    {row.live_version !== null && row.latest_version > row.live_version && <StatusBadge tone="info">{copy.newDraft}</StatusBadge>}
                                    <span>{copy.version} · {new Intl.NumberFormat(bangla ? 'bn-BD' : 'en-BD').format(row.live_version ?? row.latest_version)}</span>
                                </p>
                            </div>
                            <div className="flex flex-wrap items-start gap-3">
                                {row.useUrl && <Link href={row.useUrl} className={jobButton}>{copy.use}</Link>}
                                {row.editUrl && <Link href={row.editUrl} className={jobButton}>{copy.edit}</Link>}
                                {row.stateUrl && <button type="button" className={jobButton} disabled={saving}
                                    onClick={() => changeState(row)}>{archived ? copy.restore : copy.archive}</button>}
                            </div>
                        </li>
                    ))}
                </ul>
            )}
            <Pagination page={templates} locale={locale} />
        </TemplateShell>
    );
}
