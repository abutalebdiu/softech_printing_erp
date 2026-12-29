import { Link, router, usePage, usePoll } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';
import type { SharedProps } from '../layouts/AccountLayout';
import { textLink } from '../layouts/chrome';
import Pagination, { type Page } from '../layouts/Pagination';
import ShopLayout from '../layouts/ShopLayout';
import { Button, buttonClass, Card, chipLink, Notice, StatusBadge, IconLabel } from '../layouts/ui';
import AgentCard, { type Agents } from '../transfer/AgentCard';
import OrderWork, { stateTone, type Order, type OrderState } from '../transfer/OrderWork';
import { billCopy } from '../transfer/billCopy';
import { MoneyBadge, type MoneyState } from '../transfer/BillPanel';
import { orderCopy } from '../transfer/orderCopy';
import PriceList, { type Prices } from '../transfer/PriceList';
import { askConfirm } from '../layouts/confirm';

type Row = {
    id: number; number: number; name: string; mobile: string | null; state: OrderState; counter: string; at: string;
    files: number; auto: boolean; held: number; openUrl: string; doneUrl: string; money: MoneyState | null;
};
type Tab = { key: 'open' | 'new' | 'ready' | 'due' | 'done'; count: number; url: string };
type Props = { studioUrl: string; tab: Tab['key']; tabs: Tab[]; newest: number; orders: Page<Row>; order: Order | null; agents: Agents; prices: Prices | null };

const SOUND_KEY = 'print-orders.sound';
const refresh = { only: ['tabs', 'orders', 'newest', 'order', 'agents'] };

function soundWanted(): boolean {
    try {
        return window.localStorage.getItem(SOUND_KEY) !== '0';
    } catch {
        return true;
    }
}

/** A short tone. A browser that has not yet been touched keeps quiet, which is no error. */
function beep(): void {
    try {
        const audio = new AudioContext();
        const tone = audio.createOscillator();
        const volume = audio.createGain();
        tone.frequency.value = 880;
        volume.gain.value = 0.2;
        tone.connect(volume).connect(audio.destination);
        tone.onended = () => void audio.close();
        tone.start();
        tone.stop(audio.currentTime + 0.3);
    } catch {
        // No sound on this device.
    }
}

export default function PrintOrders({ studioUrl, tab, tabs, newest, orders, order, agents, prices }: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = orderCopy[locale];
    const localeName = locale === 'bn' ? 'bn-BD' : 'en-BD';
    const numbers = new Intl.NumberFormat(localeName);
    const tokens = new Intl.NumberFormat(localeName, { minimumIntegerDigits: 3, useGrouping: false });
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' });
    const time = new Intl.DateTimeFormat(localeName, { timeStyle: 'short', timeZone: 'Asia/Dhaka' });
    const dateTime = new Intl.DateTimeFormat(localeName, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Dhaka' });
    const when = (at: string) => (day.format(new Date(at)) === day.format(new Date()) ? time : dateTime).format(new Date(at));
    const [sound, setSound] = useState(soundWanted);
    const heard = useRef(newest);
    // Orders must be heard of while staff are on another tab of the browser.
    const poll = usePoll(8000, refresh, { keepAlive: true });
    const busy = (working: boolean) => (working ? poll.stop() : poll.start());
    const pcReady = agents.list.some((agent) => agent.online && !agent.paused);
    // Above the list once there is a PC, for the button that stops them all; below it while there is none to set up.
    const pcs = <AgentCard agents={agents} onBusy={busy} />;

    useEffect(() => {
        if (newest > heard.current && sound) beep();
        heard.current = Math.max(heard.current, newest);
    }, [newest]);

    async function handOver(row: Row) {
        const unpaid = row.money !== null && row.money.state !== 'paid';
        if (unpaid && !await askConfirm(copy.unpaidAsk, { danger: true })) return;
        router.post(row.doneUrl + (order ? `&keep=${order.id}` : ''), unpaid ? { unpaid_ok: true } : {}, { preserveScroll: true, preserveState: true });
    }

    function keepSound(on: boolean) {
        setSound(on);
        try {
            window.localStorage.setItem(SOUND_KEY, on ? '1' : '0');
        } catch {
            // The choice then lasts until the page is left.
        }
        if (on) beep();
    }

    return (
        <ShopLayout title={copy.title}>
            <div className="space-y-5">
                {errors.order && <Notice tone="error">{errors.order}</Notice>}
                {agents.list.length > 0 && pcs}
                <Card title={copy.list} actions={<label className="inline-flex min-h-11 items-center gap-2">
                    <input type="checkbox" className="size-6" checked={sound} onChange={(event) => keepSound(event.currentTarget.checked)} />{copy.sound}
                </label>}>
                    <div className="space-y-3">
                        <nav aria-label={copy.list} className="flex flex-wrap gap-2">
                            {tabs.map((item) => <Link key={item.key} href={item.url} className={chipLink} preserveScroll preserveState
                                aria-current={tab === item.key ? 'true' : undefined}><IconLabel icon={({ open: 'list', new: 'plus', ready: 'check', due: 'cash', done: 'archive' } as const)[item.key]}>{copy.tabs[item.key]} ({numbers.format(item.count)})</IconLabel></Link>)}
                        </nav>
                        {orders.data.length === 0 ? <div className="space-y-2">
                            <p>{tab === 'due' ? billCopy[locale].none : copy.none}</p>
                            {tab === 'open' && <p className="text-muted">{copy.start} <a href={studioUrl} className={textLink}><IconLabel icon="qr">{copy.studio}</IconLabel></a></p>}
                        </div> : <ul className="space-y-2">
                            {orders.data.map((row) => {
                                const over = row.state === 'done' || row.state === 'unclaimed';
                                // A closed order gets no bill, so nothing is owed for it.
                                const money = row.state === 'unclaimed' ? null : row.money;
                                const owing = money !== null && money.state !== 'paid';

                                return <li key={row.id} data-order={row.number} className={'grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-2 rounded-card border p-3 md:grid-cols-[6rem_minmax(0,1.3fr)_minmax(0,1fr)_auto] '
                                    + (order?.id === row.id ? 'border-2 border-blue-700 bg-blue-50' : 'border-line')}>
                                    <span className="text-3xl font-bold tabular-nums">{tokens.format(row.number)}</span>
                                    <span className="min-w-0">
                                        <strong className="block wrap-anywhere"><bdi>{row.name}</bdi></strong>
                                        <span className="text-sm text-muted">{row.mobile ? <bdi dir="ltr">{row.mobile}</bdi> : copy.noMobile}</span>
                                    </span>
                                    <span className="col-start-2 min-w-0 md:col-start-auto">
                                        <span className="block">{numbers.format(row.files)} {copy.files}</span>
                                        <span className="block text-sm text-muted"><bdi>{row.counter}</bdi> · {when(row.at)}</span>
                                    </span>
                                    <span className="col-span-2 flex flex-wrap items-center gap-2 md:col-span-1 md:justify-end">
                                        {row.auto && !over && <StatusBadge tone="muted">{copy.auto}</StatusBadge>}
                                        <StatusBadge tone={stateTone[row.state]}>{copy.states[row.state]}</StatusBadge>
                                        {row.held > 0 && !over && <StatusBadge tone="warning">{copy.heldBadge}</StatusBadge>}
                                        {money && <MoneyBadge money={money} />}
                                        {row.state === 'ready' && <Button variant={owing ? 'secondary' : 'accent'} onClick={() => void handOver(row)}><IconLabel icon="check">{copy.handOver}</IconLabel></Button>}
                                        <Link href={row.openUrl} preserveState preserveScroll className={'inline-flex items-center ' + buttonClass(row.state === 'new' || row.state === 'printing' ? 'primary' : 'secondary')}><IconLabel icon={row.state === 'new' || row.state === 'printing' ? 'eye' : owing ? 'cash' : 'eye'}>
                                            {row.state === 'new' || row.state === 'printing' ? copy.open : owing ? billCopy[locale].takeMoney : copy.view}
                                        </IconLabel></Link>
                                    </span>
                                </li>;
                            })}
                        </ul>}
                        <Pagination page={orders} locale={locale} />
                    </div>
                </Card>
                {order && <OrderWork key={order.id} order={order} tab={tab} pcReady={pcReady} onBusy={busy} canSetPrices={prices !== null} />}
                {agents.list.length === 0 && pcs}
                {prices && <PriceList prices={prices} />}
            </div>
        </ShopLayout>
    );
}
