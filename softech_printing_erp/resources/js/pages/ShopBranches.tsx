import { router, usePage } from '@inertiajs/react';
import { type SharedProps } from '../layouts/AccountLayout';
import DataTable, { type Column } from '../layouts/DataTable';
import Pagination, { type Page } from '../layouts/Pagination';
import { confirmPost, IconAction, LinkButton, RowActions, Tabs } from '../layouts/page';
import ShopManagementLayout, { ManagementNav, managementCopy, shopName, type Names } from '../layouts/ShopManagementLayout';
import { StatusBadge } from '../layouts/ui';

type Branch = Names & { id: number; code: string; address: string | null; phone: string | null; status: string; editUrl: string | null; stateUrl: string | null };
type Props = {
    shop: Names;
    branches: Page<Branch>;
    createUrl: string | null;
    indexUrl: string;
    staffUrl: string | null;
    settingsUrl: string | null;
    archivedUrl: string | null;
    archived: boolean;
    remaining: number | null;
};

export default function ShopBranches({ shop, branches, createUrl, indexUrl, staffUrl, settingsUrl, archivedUrl, archived, remaining }: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = managementCopy[locale];
    const number = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');
    const words = locale === 'bn'
        ? { name: 'শাখা', status: 'অবস্থা', address: 'ঠিকানা', phone: 'ফোন', action: 'করণীয়' }
        : { name: 'Branch', status: 'Status', address: 'Address', phone: 'Phone', action: 'Action' };
    const columns: Column<Branch>[] = [
        { id: 'name', header: words.name, cell: (branch) => <span className="wrap-anywhere font-semibold text-slate-950">{shopName(branch, locale)}</span> },
        {
            id: 'status', header: words.status,
            cell: (branch) => <StatusBadge tone={branch.status === 'active' ? 'success' : 'muted'} className="whitespace-nowrap">
                {branch.code === 'MAIN' ? copy.main : branch.status === 'active' ? copy.active : copy.branchInactive}</StatusBadge>,
        },
        { id: 'address', header: words.address, cell: (branch) => <span className="wrap-anywhere">{branch.address ?? '—'}</span> },
        { id: 'phone', header: words.phone, cell: (branch) => branch.phone ? <bdi className="whitespace-nowrap">{branch.phone}</bdi> : '—' },
        {
            id: 'action', header: words.action, end: true,
            cell: (branch) => {
                const name = shopName(branch, locale);

                const stateUrl = branch.stateUrl;

                return <RowActions>
                    {branch.editUrl && <IconAction icon="pen" label={copy.edit + ' ' + name} href={branch.editUrl} />}
                    {stateUrl && (archived
                        ? <IconAction icon="restore" label={copy.restore + ' ' + name} onClick={() => router.post(stateUrl)} />
                        : <IconAction icon="archive" danger label={copy.archive + ' ' + name} onClick={() => void confirmPost(stateUrl, name + '\n' + copy.confirmArchive)} />)}
                </RowActions>;
            },
        },
    ];

    return (
        <ShopManagementLayout title={copy.branches} shop={shop} error={errors.branch} wide plain
            actions={createUrl ? <LinkButton href={createUrl} icon="plus" variant="accent">{copy.branchAdd}</LinkButton> : undefined}>
            <ManagementNav branchUrl={indexUrl} staffUrl={staffUrl} settingsUrl={settingsUrl} current="branches" />
            {archivedUrl && <Tabs label={copy.branches} tabs={[
                { href: indexUrl, label: copy.current, icon: 'list', current: !archived },
                { href: archivedUrl, label: copy.archived, icon: 'archive', current: archived },
            ]} />}
            {remaining !== null && <p className="text-sm text-slate-700">{copy.branchSeats} · {number.format(remaining)}</p>}
            {branches.data.length === 0 && <p className="rounded-lg border border-slate-200 p-4 text-slate-700">{copy.noBranches}</p>}
            {branches.data.length > 0 && <div className="mt-3"><DataTable caption={copy.branches} columns={columns} rows={branches.data} rowKey={(branch) => branch.id} /></div>}
            <Pagination page={branches} locale={locale} />
        </ShopManagementLayout>
    );
}
