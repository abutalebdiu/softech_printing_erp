import { Link, router, usePage } from '@inertiajs/react';
import { useEffect, useState, type FormEvent } from 'react';
import type { SharedProps } from '../layouts/AccountLayout';
import { textLink } from '../layouts/chrome';
import { askConfirm } from '../layouts/confirm';
import { PrintableBill, type Letterhead, type PrintItem } from '../layouts/InvoicePrint';
import { jobCopy, taka, type JobShop } from '../layouts/jobs';
import { decimalText } from '../layouts/lineTotal';
import { paymentMethods, type PaymentMethod } from '../layouts/SalesInvoiceLayout';
import { Button, Card, fieldControl, Notice, Select, StatusBadge, IconLabel } from '../layouts/ui';
import { billCopy } from './billCopy';
import { billTotal, lineTotal, poisha, wholeCount } from './billMath';
import { RestChoice } from '../layouts/BillMoney';
import { settle, type Rest } from '../layouts/settlement';

export type MoneyState = { state: 'unbilled' | 'due' | 'paid'; due: string | null; more?: boolean };

type Line = { kind: string; label: string; label_en: string; price: string | null; quantity: number | null };
type Extra = { id: number; name_bn: string; name_en: string | null; price: string };
type Invoice = {
    number: string; issuedAt: string; customer: string | null; total: string; discount: string; received: string; due: string; items: PrintItem[];
    letterhead: Letterhead; shop: JobShop; url: string;
};
export type Bill = {
    number: number; name: string; state: string; invoice: Invoice | null; printedAfterBill: boolean; lines: Line[]; printed: number; unprinted: number; extras: Extra[];
    canSaveCustomer: boolean; submission: string; paymentKey: string; postUrl: string; receiveUrl: string;
};

/** A line of a bill not yet made. A printed line has its kind, a service its id, and a typed one neither. */
type Row = { key: string; kind?: string; serviceId?: number; name: string; nameEn: string | null; quantity: string; price: string };

type Send = (url: string, data: Parameters<typeof router.post>[1]) => void;
type Where = { from: 'orders' | 'bills'; tab: string };

const methods: PaymentMethod[] = ['cash', 'bkash', 'nagad', 'bank'];
const choice = 'min-h-11 rounded-control border-2 border-line bg-white px-3 font-semibold aria-pressed:border-blue-700 aria-pressed:bg-blue-700 aria-pressed:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700';

function useWords() {
    const { locale } = usePage<SharedProps>().props;

    const localeName = locale === 'bn' ? 'bn-BD' : 'en-BD';

    return {
        locale, copy: billCopy[locale], numbers: new Intl.NumberFormat(localeName),
        tokens: new Intl.NumberFormat(localeName, { minimumIntegerDigits: 3, useGrouping: false }),
    };
}

/** Where the money of one order stands, as a badge in a list. */
export function MoneyBadge({ money }: { money: MoneyState }) {
    const { locale, copy } = useWords();

    return (
        <>
            <StatusBadge tone={money.state === 'paid' ? 'success' : money.state === 'due' ? 'danger' : 'warning'}>
                {money.state === 'paid' ? copy.paid : money.state === 'unbilled' ? copy.unbilled : `${copy.owes} ${taka(money.due!, locale)}`}
            </StatusBadge>
            {money.more && <StatusBadge tone="warning">{copy.more}</StatusBadge>}
        </>
    );
}

/** How the money came, and its transaction number when it did not come as cash. */
function Method({ method, reference, onMethod, onReference }: {
    method: PaymentMethod; reference: string; onMethod: (method: PaymentMethod) => void; onReference: (reference: string) => void;
}) {
    const { locale, copy } = useWords();

    return (
        <div className="space-y-2">
            <div className="flex flex-wrap gap-2" role="group" aria-label={copy.method}>
                {methods.map((item) => <button key={item} type="button" className={choice} aria-pressed={method === item}
                    onClick={() => onMethod(item)}><IconLabel icon={({ cash: 'cash', bkash: 'phone', nagad: 'phone', bank: 'bank' } as const)[item]}>{paymentMethods[locale][item]}</IconLabel></button>)}
            </div>
            {method !== 'cash' && <label className="block font-medium">{copy.reference}
                <input type="text" maxLength={120} autoComplete="off" className={fieldControl + ' uppercase'} value={reference}
                    onChange={(event) => onReference(event.currentTarget.value)} />
            </label>}
        </div>
    );
}

/** More money for a bill that is already made. */
function Due({ bill, invoice, where, send, saving }: { bill: Bill; invoice: Invoice; where: Where; send: Send; saving: boolean }) {
    const { locale, copy } = useWords();
    const [paymentKey] = useState(bill.paymentKey);
    const [received, setReceived] = useState(invoice.due);
    const [method, setMethod] = useState<PaymentMethod>('cash');
    const [reference, setReference] = useState('');
    const amount = poisha(received);
    const tooMuch = amount !== null && amount > poisha(invoice.due)!;
    const give = bill.state !== 'done';
    const usable = amount !== null && amount > 0n && !tooMuch;

    function submit(event: FormEvent) {
        event.preventDefault();
        if (!usable || saving) return;
        send(bill.receiveUrl, { ...where, payment_key: paymentKey, received: decimalText(amount), method, reference, give });
    }

    return (
        <form className="space-y-3 border-t-2 border-dashed border-line pt-3" onSubmit={submit}>
            <label className="block font-medium">{copy.received}
                <input type="text" inputMode="decimal" maxLength={16} className={fieldControl} value={received} aria-invalid={!usable}
                    onChange={(event) => setReceived(event.currentTarget.value)} />
            </label>
            {(amount === null || tooMuch) && <Notice tone="error">{tooMuch ? copy.tooMuch : copy.badReceived}</Notice>}
            <Method method={method} reference={reference} onMethod={setMethod} onReference={setReference} />
            <Button type="submit" variant="accent" className="w-full" disabled={!usable || saving}><IconLabel icon="cash">
                {usable ? `${taka(decimalText(amount), locale)} ${copy.taken[method]}${give ? `, ${copy.given}` : ''}` : copy.takeMoney}
            </IconLabel></Button>
        </form>
    );
}

/** A bill that is made: what is on it, what has come in, and printing it. */
function Made({ bill, invoice, where, send, saving }: { bill: Bill; invoice: Invoice; where: Where; send: Send; saving: boolean }) {
    const { locale, copy, numbers, tokens } = useWords();
    const units = jobCopy[locale].units;
    const [printing, setPrinting] = useState(false);

    // The bill is drawn only while it is printed, so that printing the page at any other time prints the page.
    useEffect(() => {
        if (!printing) return;
        let current = true;
        const done = () => setPrinting(false);
        window.addEventListener('afterprint', done);
        const logo = invoice.letterhead.logoUrl;
        const ready = logo ? Object.assign(new Image(), { src: logo }).decode().catch(() => undefined) : Promise.resolve();
        void ready.then(() => {
            if (current) window.print();
        });

        return () => {
            current = false;
            window.removeEventListener('afterprint', done);
        };
    }, [printing]);

    return (
        <div className="space-y-3" data-bill="made">
            <p><span className="text-muted">{copy.invoiceNo}</span> <bdi className="font-bold">{invoice.number}</bdi>
                {invoice.customer && <> · <span className="text-muted">{copy.customer}</span> <bdi>{invoice.customer}</bdi></>}</p>
            <ul className="space-y-1 border-y border-line py-2">
                {invoice.items.map((item, index) => (
                    <li key={index} className="flex flex-wrap justify-between gap-x-3">
                        <span className="min-w-0 wrap-anywhere">{locale === 'bn' ? item.name_bn : item.name_en ?? item.name_bn} <span className="text-muted">
                            {numbers.format(Number(item.quantity))}{item.unit && ` ${units[item.unit as keyof typeof units] ?? item.unit}`} × {taka(item.price, locale)}</span></span>
                        <bdi>{taka(item.total, locale)}</bdi>
                    </li>
                ))}
            </ul>
            <dl className="space-y-1">
                {invoice.discount !== '0.00' && <div className="flex justify-between gap-3"><dt>{copy.discount}</dt><dd>{taka('-' + invoice.discount, locale)}</dd></div>}
                <div className="flex justify-between gap-3"><dt>{copy.total}</dt><dd className="font-bold">{taka(invoice.total, locale)}</dd></div>
                <div className="flex justify-between gap-3"><dt>{copy.soFar}</dt><dd>{taka(invoice.received, locale)}</dd></div>
                {invoice.due !== '0.00' && <div className="flex justify-between gap-3 text-danger"><dt>{copy.due}</dt><dd className="text-xl font-bold">{taka(invoice.due, locale)}</dd></div>}
            </dl>
            {bill.printedAfterBill && <Notice tone="neutral">{copy.moreHelp}</Notice>}
            {invoice.due === '0.00' ? <Notice tone="success">{copy.settled}</Notice>
                // A new form after each payment, so that the next one is not taken for the last one sent again.
                : <Due key={invoice.received} bill={bill} invoice={invoice} where={where} send={send} saving={saving} />}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <Button variant="secondary" onClick={() => setPrinting(true)}><IconLabel icon="printer">{copy.print}</IconLabel></Button>
                <Link href={invoice.url} className={textLink}><IconLabel icon="eye">{copy.view}</IconLabel></Link>
            </div>
            {printing && <PrintableBill shop={invoice.shop} letterhead={invoice.letterhead} number={invoice.number} customer={invoice.customer} jobNumber={null}
                token={tokens.format(bill.number)} issuedAt={invoice.issuedAt} items={invoice.items} total={invoice.total} discount={invoice.discount} received={invoice.received}
                due={invoice.due} locale={locale} />}
        </div>
    );
}

/** The bill to be: the printed pages with their prices, anything added, and the money taken for it. */
function Draft({ bill, where, send, saving, canSetPrices }: { bill: Bill; where: Where; send: Send; saving: boolean; canSetPrices: boolean }) {
    const { locale, copy, numbers } = useWords();
    // One bill and one receipt however often this is sent, though the page is refreshed meanwhile.
    const [submission] = useState(bill.submission);
    const [paymentKey] = useState(bill.paymentKey);
    const [rows, setRows] = useState<Row[]>(() => bill.lines.map((line) => ({
        key: line.kind, kind: line.kind, name: line.label, nameEn: line.label_en,
        quantity: line.quantity === null ? '' : String(line.quantity), price: line.price ?? '',
    })));
    const [added, setAdded] = useState(0);
    // Null until typed in: until then the whole total is taken to have been paid.
    const [typed, setTyped] = useState<string | null>(null);
    const [method, setMethod] = useState<PaymentMethod>('cash');
    const [reference, setReference] = useState('');
    const [keep, setKeep] = useState(true);
    // What is not paid of a part payment is given as a discount unless "due" is pressed.
    const [rest, setRest] = useState<Rest>('discount');
    const total = billTotal(rows);
    const received = typed ?? (total === null ? '' : decimalText(total));
    const amount = poisha(received);
    const tooMuch = total !== null && amount !== null && amount > total;
    const figures = total !== null && amount !== null && !tooMuch ? settle(total, received, rest) : null;
    const due = figures?.due ?? null;
    const give = bill.state !== 'done';
    const complete = total !== null && rows.every((row) => row.kind !== undefined || row.serviceId !== undefined || row.name.trim() !== '');
    const usable = complete && amount !== null && !tooMuch;
    const money = (value: bigint) => taka(decimalText(value), locale);
    const label = (row: Row) => locale === 'bn' ? row.name : row.nameEn ?? row.name;
    // A printed line with no price of its own: the shop has not set one for that paper and colour.
    const unpriced = bill.lines.some((line) => line.price === null);

    /** The shop's price list is further down the same page, folded away. */
    function openPrices() {
        const list = document.querySelector<HTMLDetailsElement>('details[data-prices]');
        if (!list) return;
        list.open = true;
        list.scrollIntoView({ behavior: 'smooth', block: 'start' });
        list.querySelector('input')?.focus({ preventScroll: true });
    }

    function change(key: string, part: Partial<Row>) {
        setRows((all) => all.map((row) => row.key === key ? { ...row, ...part } : row));
    }

    function add(value: string) {
        if (value === '') return;
        const extra = bill.extras.find((item) => String(item.id) === value);
        setRows((all) => [...all, extra ? { key: 'service-' + extra.id, serviceId: extra.id, name: extra.name_bn, nameEn: extra.name_en, quantity: '1', price: extra.price }
            : { key: 'typed-' + added, name: '', nameEn: null, quantity: '1', price: '' }]);
        setAdded(added + 1);
    }

    function post(received: bigint, give: boolean) {
        if (total === null || saving) return;
        send(bill.postUrl, {
            ...where, submission, payment_key: paymentKey, received: decimalText(received), rest, method, reference, give,
            save_customer: bill.canSaveCustomer && keep && settle(total, decimalText(received), rest)!.due > 0n,
            items: rows.map((row) => ({
                ...(row.kind !== undefined ? { kind: row.kind } : row.serviceId !== undefined ? { service_id: row.serviceId } : { label: row.name.trim() }),
                quantity: String(wholeCount(row.quantity)), price: decimalText(poisha(row.price)!),
            })),
        });
    }

    function submit(event: FormEvent) {
        event.preventDefault();
        if (usable && (give || amount > 0n)) post(amount, give);
    }

    return (
        <form className="space-y-3" onSubmit={submit} data-bill="draft">
            {bill.unprinted > 0 && <Notice tone="neutral">{copy.unprinted.replace(':count', numbers.format(bill.unprinted))}</Notice>}
            <ul className="space-y-2">
                {rows.map((row) => {
                    const typedLine = row.kind === undefined && row.serviceId === undefined;
                    const sum = lineTotal(row.quantity, row.price);

                    return (
                        <li key={row.key} className="space-y-2 rounded-card border border-line p-3" data-line={row.kind ?? row.key}>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                {typedLine ? <span className="min-w-0 flex-1"><input type="text" maxLength={200} aria-label={copy.what} placeholder={copy.what} className={fieldControl}
                                    value={row.name} onChange={(event) => change(row.key, { name: event.currentTarget.value })} /></span>
                                    : <span className="min-w-0 wrap-anywhere font-semibold">{label(row)}</span>}
                                {rows.length > 1 && <button type="button" className={textLink}
                                    onClick={() => setRows((all) => all.filter((item) => item.key !== row.key))}><IconLabel icon="trash">{copy.remove}</IconLabel></button>}
                            </div>
                            <div className="flex flex-wrap items-end justify-between gap-2">
                                <div className="flex flex-wrap items-end gap-2">
                                    <label className="block w-20 text-sm text-muted">{copy.quantity}
                                        <input type="text" inputMode="numeric" maxLength={6} className={fieldControl + ' text-base text-ink'} value={row.quantity}
                                            aria-invalid={wholeCount(row.quantity) === null} onChange={(event) => change(row.key, { quantity: event.currentTarget.value })} />
                                    </label>
                                    <span className="pb-2" aria-hidden="true">×</span>
                                    <label className="block w-24 text-sm text-muted">{copy.price}
                                        <input type="text" inputMode="decimal" maxLength={12} className={fieldControl + ' text-base text-ink'} value={row.price}
                                            aria-invalid={row.price !== '' && poisha(row.price) === null} onChange={(event) => change(row.key, { price: event.currentTarget.value })} />
                                    </label>
                                </div>
                                <bdi className="ml-auto pb-2 font-bold tabular-nums">{sum === null ? '—' : money(sum)}</bdi>
                            </div>
                        </li>
                    );
                })}
            </ul>
            {canSetPrices && unpriced && <p className="text-sm text-muted">
                {copy.priceOnce} <button type="button" className={textLink} onClick={openPrices}><IconLabel icon="tag">{copy.setPrice}</IconLabel></button>
            </p>}
            {rows.length < 20 && <Select aria-label={copy.addMore} value="" onChange={(event) => add(event.currentTarget.value)}>
                <option value="">+ {copy.addMore}</option>
                <option value="custom">{copy.custom}</option>
                {bill.extras.map((extra) => <option key={extra.id} value={extra.id} disabled={rows.some((row) => row.serviceId === extra.id)}>
                    {locale === 'bn' ? extra.name_bn : extra.name_en ?? extra.name_bn} — {taka(extra.price, locale)}</option>)}
            </Select>}

            <p className="flex items-center justify-between gap-3 border-t-2 border-dashed border-line pt-3">
                <span className="font-semibold">{copy.total}</span>
                <span className="text-2xl font-bold tabular-nums" data-total>{total === null ? '—' : money(total)}</span>
            </p>
            {!complete && <p className="text-sm text-danger">{copy.incomplete}</p>}
            <Method method={method} reference={reference} onMethod={setMethod} onReference={setReference} />
            <label className="block font-medium">{copy.received}
                <input type="text" inputMode="decimal" maxLength={16} className={fieldControl} value={received} aria-invalid={complete && (amount === null || tooMuch)}
                    onChange={(event) => setTyped(event.currentTarget.value)} />
            </label>
            {complete && (amount === null || tooMuch) && <Notice tone="error">{tooMuch ? copy.tooMuch : copy.badReceived}</Notice>}
            {figures !== null && figures.short > 0n && <RestChoice rest={rest} short={figures.short} onChange={setRest} disabled={saving} locale={locale} />}
            {due !== null && due > 0n && <>
                <p className="font-semibold text-danger">{copy.dueLeft} {money(due)}</p>
                {bill.canSaveCustomer && <label className="flex min-h-11 items-center gap-2">
                    <input type="checkbox" className="size-6 shrink-0" checked={keep} onChange={(event) => setKeep(event.currentTarget.checked)} />
                    <span>{copy.saveCustomer}</span>
                </label>}
            </>}
            <div className="space-y-2">
                {(give || (amount !== null && amount > 0n)) && <Button type="submit" variant="accent" className="w-full" disabled={!usable || saving}><IconLabel icon="cash">
                    {!usable ? copy.takeMoney : amount === 0n ? copy.giveDue : `${money(amount)} ${copy.taken[method]}${give ? `, ${copy.given}` : ''}`}
                </IconLabel></Button>}
                <Button variant="secondary" className="w-full" disabled={!complete || saving} onClick={() => post(0n, false)}><IconLabel icon="receipt">{copy.billOnly}</IconLabel></Button>
            </div>
        </form>
    );
}

/**
 * The bill and the money of one print order. `from` says which page it is on, so that the answer comes back to it.
 * Give it a `key` of the order so that another order starts afresh.
 */
export default function BillPanel({ bill, from, tab = '', closeUrl, reopenUrl, onBusy, canSetPrices = false }: {
    bill: Bill; from: 'orders' | 'bills'; tab?: string; closeUrl?: string; reopenUrl?: string; onBusy?: (busy: boolean) => void;
    /** The price list is on the page, so a line without a price can point to it. */
    canSetPrices?: boolean;
}) {
    const { copy, tokens } = useWords();
    const [saving, setSaving] = useState(false);
    const [problem, setProblem] = useState<string | null>(null);
    const closed = bill.state === 'unclaimed';
    const where = { from, tab };

    const send: Send = (url, data) => {
        onBusy?.(true);
        setSaving(true);
        setProblem(null);
        router.post(url, data, {
            preserveScroll: true, preserveState: true,
            onError: (errors) => setProblem([...new Set(Object.values(errors))].join(' ')),
            onFinish: () => {
                setSaving(false);
                onBusy?.(false);
            },
        });
    };

    async function close() {
        if (closeUrl && await askConfirm(copy.noShowAsk, { danger: true })) send(closeUrl, {});
    }

    return (
        <Card title={<>{copy.title} · {copy.token} {tokens.format(bill.number)}</>}>
            <div className="space-y-3">
                {problem && <Notice tone="error">{problem}</Notice>}
                {closed ? <>
                    <p>{copy.closedNote}</p>
                    {reopenUrl && <Button variant="secondary" disabled={saving} onClick={() => send(reopenUrl, {})}><IconLabel icon="restore">{copy.reopen}</IconLabel></Button>}
                </> : bill.invoice ? <Made bill={bill} invoice={bill.invoice} where={where} send={send} saving={saving} />
                    : bill.printed === 0 ? <p className="text-muted">{copy.printFirst}</p>
                        // Printing more, or a new price, starts the lines afresh.
                        : <Draft key={bill.lines.map((line) => `${line.kind}:${line.quantity}:${line.price}`).join('|')}
                            bill={bill} where={where} send={send} saving={saving} canSetPrices={canSetPrices} />}
                {!closed && !bill.invoice && bill.state !== 'done' && closeUrl && <Button variant="secondary" disabled={saving} onClick={() => void close()}><IconLabel icon="ban">{copy.noShow}</IconLabel></Button>}
            </div>
        </Card>
    );
}
