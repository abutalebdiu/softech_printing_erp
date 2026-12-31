import { usePage } from '@inertiajs/react';
import type { SharedProps } from '../layouts/AccountLayout';
import DataTable, { type Column } from '../layouts/DataTable';
import { taka, type JobShop } from '../layouts/jobs';
import { IconAction, LinkButton, RowActions, Tabs } from '../layouts/page';
import { monthName, payrollCopy } from '../layouts/payroll';
import SalesInvoiceLayout from '../layouts/SalesInvoiceLayout';
import { EmptyState, StatusBadge } from '../layouts/ui';

type Row = { id: number; name: string; designation: string | null; phone: string | null; salary: string; advance: string; paid: boolean; url: string; editUrl: string };
type Props = { shop: JobShop; month: string; showingLeft: boolean; employees: Row[]; indexUrl: string; createUrl: string; attendanceUrl: string };

export default function Payroll({ shop, month, showingLeft, employees, indexUrl, createUrl, attendanceUrl }: Props) {
    const { locale } = usePage<SharedProps>().props;
    const copy = payrollCopy[locale];

    const columns: Column<Row>[] = [
        {
            id: 'name', header: copy.current,
            cell: (row) => <>
                <span className="block break-words font-semibold text-slate-950">{row.name}</span>
                {row.designation && <span className="block break-words text-sm text-slate-700">{row.designation}</span>}
            </>,
        },
        { id: 'salary', header: copy.salary, end: true, cell: (row) => <bdi className="whitespace-nowrap">{taka(row.salary, locale)}</bdi> },
        {
            id: 'advance', header: copy.advanceLeft, end: true,
            cell: (row) => <bdi className={'whitespace-nowrap' + (row.advance === '0.00' ? ' text-slate-600' : ' font-semibold')}>{taka(row.advance, locale)}</bdi>,
        },
        {
            id: 'paid', header: copy.thisMonth + ' (' + monthName(month, locale) + ')',
            cell: (row) => <StatusBadge tone={row.paid ? 'success' : 'warning'} className="whitespace-nowrap">{row.paid ? copy.paid : copy.unpaid}</StatusBadge>,
        },
        {
            id: 'action', header: copy.action, end: true,
            cell: (row) => <RowActions>
                <IconAction icon="cash" label={copy.open + ' · ' + row.name} href={row.url} />
                <IconAction icon="pen" label={copy.edit + ' · ' + row.name} href={row.editUrl} />
            </RowActions>,
        },
    ];

    return (
        <SalesInvoiceLayout shop={shop} title={copy.title} plain actions={<>
            <LinkButton href={createUrl} icon="userPlus" variant="accent">{copy.add}</LinkButton>
            <LinkButton href={attendanceUrl} icon="check">{copy.attendance}</LinkButton>
        </>}>
            <p className="mt-3 text-sm text-slate-700">{copy.intro}</p>
            <Tabs label={copy.title} className="my-3" tabs={[
                { href: indexUrl, label: copy.current, icon: 'users', current: !showingLeft },
                { href: indexUrl + '?show=left', label: copy.gone, icon: 'logout', current: showingLeft },
            ]} />
            {employees.length === 0
                ? <EmptyState message={showingLeft ? copy.emptyGone : copy.empty} />
                : <DataTable caption={copy.title} columns={columns} rows={employees} rowKey={(row) => row.id} />}
        </SalesInvoiceLayout>
    );
}
