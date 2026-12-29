import { Link, usePage, usePoll } from '@inertiajs/react';
import { useEffect, useRef } from 'react';
import type { SharedProps } from '../layouts/AccountLayout';
import Pagination, { type Page } from '../layouts/Pagination';
import ShopLayout from '../layouts/ShopLayout';
import { buttonClass, Card, IconLabel } from '../layouts/ui';
import { billCopy } from '../transfer/billCopy';
import BillPanel, { MoneyBadge, type Bill, type MoneyState } from '../transfer/BillPanel';

type Row = { id: number; number: number; name: string; mobile: string | null; at: string; pages: number | null; money: MoneyState | null; openUrl: string };
type Props = { orders: Page<Row>; bill: Bill | null };

/** Money still to come for prints, for those who take it but do not open the print orders. No file is shown here. */
export default function PrintBills({ orders, bill }: Props) {
    const { props: { locale }, url } = usePage<SharedProps>();
    const copy = billCopy[locale];
    const localeName = locale === 'bn' ? 'bn-BD' : 'en-BD';
    const numbers = new Intl.NumberFormat(localeName);
    const tokens = new Intl.NumberFormat(localeName, { minimumIntegerDigits: 3, useGrouping: false });
    const when = new Intl.DateTimeFormat(localeName, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Dhaka' });
    const poll = usePoll(8000, { only: ['orders', 'bill'] });
    const selected = Number(new URL(url, 'http://localhost').searchParams.get('order') ?? 0);
    const box = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (selected > 0) box.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, [selected]);

    return (
        <ShopLayout title={copy.duesTitle}>
            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_420px]">
                <Card title={copy.duesList}>
                    <div className="space-y-3">
                        {orders.data.length === 0 ? <p>{copy.none}</p> : <ul className="space-y-2">
                            {orders.data.map((row) => (
                                <li key={row.id} data-order={row.number} className={'flex flex-wrap items-center gap-x-4 gap-y-2 rounded-card border p-3 '
                                    + (selected === row.id ? 'border-2 border-blue-700 bg-blue-50' : 'border-line')}>
                                    <span className="text-3xl font-bold tabular-nums">{tokens.format(row.number)}</span>
                                    <span className="min-w-0 flex-1">
                                        <strong className="block wrap-anywhere"><bdi>{row.name}</bdi></strong>
                                        <span className="block text-sm text-muted">{row.mobile ? <bdi dir="ltr">{row.mobile}</bdi> : copy.noMobile}</span>
                                        <span className="block text-sm text-muted">{row.pages === null ? copy.pagesUnknown : `${numbers.format(row.pages)} ${copy.pages}`} · {when.format(new Date(row.at))}</span>
                                    </span>
                                    <span className="flex flex-wrap items-center gap-2">
                                        {row.money && <MoneyBadge money={row.money} />}
                                        <Link href={row.openUrl} preserveScroll preserveState className={'inline-flex items-center ' + buttonClass('secondary')}><IconLabel icon="cash">{copy.takeMoney}</IconLabel></Link>
                                    </span>
                                </li>
                            ))}
                        </ul>}
                        <Pagination page={orders} locale={locale} />
                    </div>
                </Card>
                <div ref={box} className="scroll-mt-20">
                    {bill && <BillPanel key={selected} bill={bill} from="bills" onBusy={(busy) => (busy ? poll.stop() : poll.start())} />}
                </div>
            </div>
        </ShopLayout>
    );
}
