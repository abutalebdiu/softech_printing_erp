import { router, usePage } from '@inertiajs/react';
import { useState } from 'react';
import { primaryButton, type SharedProps } from '../layouts/AccountLayout';
import DataTable, { ListTools, type Column, type SortChoice } from '../layouts/DataTable';
import { type JobShop } from '../layouts/jobs';
import { listHref, tableCopy, type ListQuery } from '../layouts/table';
import Pagination, { type Page } from '../layouts/Pagination';
import { IconAction, LinkButton, RowActions, Tabs } from '../layouts/page';
import { fieldControl } from '../layouts/ShopManagementLayout';
import { templateCopy, TemplateShell, templateName, type Category, type TemplateRow } from '../layouts/templates';
import { Button, EmptyState, StatusBadge, IconLabel } from '../layouts/ui';
import { askConfirm } from '../layouts/confirm';

type Row = TemplateRow & { useUrl: string | null; editUrl: string | null; stateUrl: string | null };
type Props = {
    shop: JobShop; archived: boolean; category: number | null; categories: Category[]; templates: Page<Row>; query: ListQuery;
    currentUrl: string; archiveUrl: string; createUrl: string | null; startersUrl: string | null;
};

const listCopy = {
    bn: {
        search: 'টেমপ্লেট খুঁজুন', hint: 'টেমপ্লেটের নাম বা কোড', title: 'নাম', status: 'অবস্থা', action: 'করণীয়',
        added: 'যোগ করার ক্রমে', latest: 'নতুন আগে', nameUp: 'নাম ধরে (শুরু থেকে)', nameDown: 'নাম ধরে (শেষ থেকে)',
    },
    en: {
        search: 'Find a template', hint: 'Template name or code', title: 'Name', status: 'Status', action: 'Action',
        added: 'Order added', latest: 'Newest first', nameUp: 'Name, A to Z', nameDown: 'Name, Z to A',
    },
};

export default function Templates({ shop, archived, category, categories, templates, query, currentUrl, archiveUrl, createUrl, startersUrl }: Props) {
    const { url, props: { locale, errors } } = usePage<SharedProps & { errors: Record<string, string> }>();
    const copy = templateCopy[locale];
    const words = listCopy[locale];
    const [saving, setSaving] = useState(false);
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
        router.get(listHref(url, { category: value }), {}, { preserveState: true });
    }

    const columns: Column<Row>[] = [
        {
            id: 'title', header: words.title, sortKey: 'title', startsIn: 'asc',
            cell: (row) => <>
                <span className="block break-words font-semibold">{templateName(row, locale)}</span>
                <span className="block text-sm text-slate-700">{bangla ? row.category_bn : row.category_en ?? row.category_bn} · {copy.types[row.type]} · {copy.languages[row.locale]}</span>
            </>,
        },
        {
            id: 'status', header: words.status,
            cell: (row) => <span className="inline-flex flex-wrap items-center justify-end gap-2 md:justify-start">
                <StatusBadge tone={row.status === 'published' ? 'success' : row.status === 'draft' ? 'neutral' : 'muted'} className="whitespace-nowrap">
                    {row.status === 'published' ? copy.published : row.status === 'draft' ? copy.draft : copy.archivedState}
                </StatusBadge>
                {row.live_version !== null && row.latest_version > row.live_version && <StatusBadge tone="info">{copy.newDraft}</StatusBadge>}
                <span className="whitespace-nowrap text-sm">{copy.version} · {new Intl.NumberFormat(bangla ? 'bn-BD' : 'en-BD').format(row.live_version ?? row.latest_version)}</span>
            </span>,
        },
        {
            id: 'action', header: words.action, end: true,
            cell: (row) => <RowActions>
                {row.useUrl && <IconAction icon="printer" label={`${copy.use} ${templateName(row, locale)}`} href={row.useUrl} />}
                {row.editUrl && <IconAction icon="pen" label={`${copy.edit} ${templateName(row, locale)}`} href={row.editUrl} />}
                {row.stateUrl && <IconAction icon={archived ? 'restore' : 'archive'} danger={!archived} disabled={saving} label={`${archived ? copy.restore : copy.archive} ${templateName(row, locale)}`}
                    onClick={() => void changeState(row)} />}
            </RowActions>,
        },
    ];
    const choices: SortChoice[] = [
        { sort: 'added', dir: 'asc', label: words.added }, { sort: 'added', dir: 'desc', label: words.latest },
        { sort: 'title', dir: 'asc', label: words.nameUp }, { sort: 'title', dir: 'desc', label: words.nameDown },
    ];

    const starters = startersUrl && !archived
        ? <button type="button" className={primaryButton} disabled={saving} onClick={addStarters}><IconLabel icon="plus">{copy.addStarters}</IconLabel></button>
        : undefined;

    return (
        <TemplateShell shop={shop} title={copy.title} error={errors.template} plain actions={<>
            {createUrl && <LinkButton href={createUrl} icon="plus" variant="accent">{copy.add}</LinkButton>}
            {startersUrl && !archived && templates.data.length > 0 && <Button variant="secondary" disabled={saving} onClick={addStarters}><IconLabel icon="plus">{copy.addStarters}</IconLabel></Button>}
        </>}>
            <Tabs label={copy.title} tabs={[
                { href: currentUrl, label: copy.current, icon: 'list', current: !archived },
                { href: archiveUrl, label: copy.archived, icon: 'archive', current: archived },
            ]} />
            {categories.length > 0 && <div className="max-w-xs">
                <label htmlFor="category" className="block font-medium">{copy.category}</label>
                <select id="category" className={fieldControl} value={category ?? ''} onChange={(event) => filter(event.currentTarget.value)}>
                    <option value="">{copy.allCategories}</option>
                    {categories.map((item) => <option key={item.id} value={item.id}>{bangla ? item.name_bn : item.name_en ?? item.name_bn}</option>)}
                </select>
            </div>}
            <ListTools label={words.search} hint={words.hint} query={query} total={templates.total ?? templates.data.length} choices={choices} />
            {templates.data.length === 0
                ? <EmptyState message={query.q !== '' ? tableCopy[locale].noMatch : archived || category ? copy.empty : starters ? copy.emptyStarters : copy.empty}
                    action={query.q !== '' || archived || category ? undefined : starters} />
                : <DataTable caption={copy.title} columns={columns} rows={templates.data} rowKey={(row) => row.id} query={query} />}
            <Pagination page={templates} locale={locale} />
        </TemplateShell>
    );
}
