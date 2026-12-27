import { Link, usePage } from '@inertiajs/react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import DataTable, { type Column } from '../layouts/DataTable';
import Pagination, { type Page } from '../layouts/Pagination';
import ShopManagementLayout, { ManagementNav, managementCopy, shopName, type Names } from '../layouts/ShopManagementLayout';
import { ConfirmPost } from '../layouts/ConfirmHost';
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

                return <span className="inline-flex flex-wrap justify-end gap-x-4">
                    {branch.editUrl && <Link href={branch.editUrl} className={textLink} aria-label={copy.edit + ' ' + name}>{copy.edit}</Link>}
                    {branch.stateUrl && (archived
                        ? <Link href={branch.stateUrl} method="post" as="button" className={textLink} aria-label={copy.restore + ' ' + name}>{copy.restore}</Link>
                        : <ConfirmPost href={branch.stateUrl} className={textLink} label={copy.archive + ' ' + name} message={name + '\n' + copy.confirmArchive}>{copy.archive}</ConfirmPost>)}
                </span>;
            },
        },
    ];

    return (
        <ShopManagementLayout title={copy.branches} shop={shop} error={errors.branch} wide>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <ManagementNav branchUrl={indexUrl} staffUrl={staffUrl} settingsUrl={settingsUrl} current="branches" />
                {createUrl && <Link href={createUrl} className={'inline-flex items-center ' + primaryButton}>{copy.branchAdd}</Link>}
            </div>
            {remaining !== null && <p className="text-sm text-slate-700">{copy.branchSeats} · {number.format(remaining)}</p>}
            {archivedUrl && <Link href={archived ? indexUrl : archivedUrl} className={textLink}>{archived ? copy.current : copy.archived}</Link>}
            {branches.data.length === 0 && <p className="rounded-lg border border-slate-200 p-4 text-slate-700">{copy.noBranches}</p>}
            {branches.data.length > 0 && <div className="mt-3"><DataTable caption={copy.branches} columns={columns} rows={branches.data} rowKey={(branch) => branch.id} /></div>}
            <Pagination page={branches} locale={locale} />
        </ShopManagementLayout>
    );
}
