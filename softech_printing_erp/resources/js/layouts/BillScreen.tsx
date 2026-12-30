/*
 * The parts of the screen where work is taken or sold at the counter: the customer, the services to pick from, the
 * lines with their quantity and rate, and the sum. Used by the new job and the counter sale.
 */
import { Link, useHttp, usePage } from '@inertiajs/react';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import Icon, { type IconName } from '../shop/Icon';
import { textLink, type SharedProps } from './AccountLayout';
import { toAsciiDigits } from './digits';
import { jobCopy, taka, type CustomerChoice, type Options, type ServiceChoice } from './jobs';
import { decimalText } from './lineTotal';
import NewCustomer from './NewCustomer';
import { fieldControl, shopName } from './ShopManagementLayout';
import { IconLabel, Notice } from './ui';

const words = {
    bn: {
        customer: 'গ্রাহক', newCustomer: 'নতুন গ্রাহক', findCustomer: 'নাম বা মোবাইল নম্বর', clear: 'বাদ দিন',
        added: 'যোগ করা সার্ভিস', all: 'সব সার্ভিস দেখুন', fewer: 'কম দেখুন', findService: 'সার্ভিস খুঁজুন', name: 'সার্ভিস', quantity: 'পরিমাণ', rate: 'একক দর', sum: 'মোট',
        less: 'পরিমাণ কমান', more: 'পরিমাণ বাড়ান', typedName: 'কী বিক্রি করছেন', bill: 'বিলের হিসাব', grand: 'সর্বমোট', none: 'এখনো কিছু যোগ করা হয়নি।',
    },
    en: {
        customer: 'Customer', newCustomer: 'New customer', findCustomer: 'Name or mobile number', clear: 'Remove',
        added: 'Services added', all: 'Show all services', fewer: 'Show fewer', findService: 'Find a service', name: 'Service', quantity: 'Quantity', rate: 'Rate', sum: 'Amount',
        less: 'Less', more: 'More', typedName: 'What are you selling', bill: 'Bill', grand: 'Total', none: 'Nothing is added yet.',
    },
};

function useScreenWords() {
    const { locale } = usePage<SharedProps>().props;

    return { locale, words: words[locale], copy: jobCopy[locale] };
}

/** One card of the screen: a picture, a name, and what may be done from its heading. */
export function Panel({ icon, title, action, className = '', children }: { icon: IconName; title: ReactNode; action?: ReactNode; className?: string; children: ReactNode }) {
    return (
        <section className={'@container min-w-0 space-y-3 rounded-card border border-line bg-white p-4 sm:p-5' + (className ? ' ' + className : '')}>
            <header className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-xl font-bold"><Icon name={icon} className="size-6 shrink-0 text-blue-700" />{title}</h2>
                {action}
            </header>
            {children}
        </section>
    );
}

/** Shown while the shop has nothing to sell, when a search could only ever say that nothing was found. */
export function NoServiceYet({ url }: { url: string | null }) {
    const { copy } = useScreenWords();

    return (
        <Notice tone="neutral" spaced>
            {copy.noService} {url ? <Link href={url} className={textLink}><IconLabel icon="plus">{copy.addService}</IconLabel></Link> : copy.askOwnerForService}
        </Notice>
    );
}

/** Searches as the words are typed. An answer to words that have since changed is left aside. */
function useLookup<T>(url: string, type: 'customer' | 'service') {
    const search = useHttp<{ type: 'customer' | 'service'; term: string }, Options<T>>({ type, term: '' });
    const [term, setTerm] = useState('');
    const [found, setFound] = useState<Options<T> | null>(null);
    const [failed, setFailed] = useState(false);
    const latest = useRef(0);

    useEffect(() => {
        const wanted = term.trim();
        const asked = ++latest.current;
        setFailed(false);
        if (wanted === '') {
            setFound(null);

            return;
        }
        const timer = window.setTimeout(() => {
            search.transform(() => ({ type, term: wanted }));
            search.post(url).then(
                (answer) => { if (asked === latest.current) setFound(answer ?? null); },
                () => { if (asked === latest.current) setFailed(true); },
            );
        }, 300);

        return () => window.clearTimeout(timer);
        // The request object is new on every draw; only the words typed start a search.
    }, [term]);

    return { term, setTerm, found, failed };
}

/** Enter in a search box must not send the form around it. */
const keepInBox = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') event.preventDefault();
};

function SearchBox({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (value: string) => void }) {
    return (
        <div className="relative min-w-0 grow">
            <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted" />
            <input id={id} type="search" aria-label={label} placeholder={label} maxLength={160} autoComplete="off"
                className={fieldControl + ' mt-0 pl-10'} value={value} onKeyDown={keepInBox} onChange={(event) => onChange(event.currentTarget.value)} />
        </div>
    );
}

export function CustomerPanel({ url, chosen, choose, addUrl, disabled, error }: {
    url: string; chosen: CustomerChoice | null; choose: (customer: CustomerChoice | null) => void; addUrl: string | null; disabled: boolean; error?: string;
}) {
    const { words, copy } = useScreenWords();
    const { term, setTerm, found, failed } = useLookup<CustomerChoice>(url, 'customer');
    const [adding, setAdding] = useState(false);
    const chip = 'inline-flex min-h-11 max-w-full items-center gap-2 rounded-control bg-blue-100 px-4 font-semibold text-blue-800';

    function pick(customer: CustomerChoice) {
        choose(customer);
        setTerm('');
    }

    return (
        <Panel icon="users" title={words.customer} action={addUrl && !adding && <button type="button" className={textLink} disabled={disabled}
            onClick={() => setAdding(true)}><IconLabel icon="userPlus">{words.newCustomer}</IconLabel></button>}>
            <div className="flex flex-wrap items-center gap-2">
                <SearchBox id="customer-lookup" label={words.findCustomer} value={term} onChange={setTerm} />
                {chosen === null ? <span className={chip}><Icon name="check" className="size-5 shrink-0" />{copy.walkIn}</span>
                    : <button type="button" className={chip} disabled={disabled} onClick={() => choose(null)} aria-label={`${words.clear}: ${chosen.name}`}>
                        <Icon name="check" className="size-5 shrink-0" /><span className="min-w-0 wrap-anywhere">{chosen.name}</span><Icon name="close" className="size-4 shrink-0" />
                    </button>}
            </div>
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            {failed && <p role="alert" className="text-sm text-danger">{copy.lookupFailed}</p>}
            {found && (found.entries.length === 0 ? <p className="text-sm text-muted">{copy.noMatches}</p>
                : <ul className="max-h-56 divide-y divide-slate-200 overflow-y-auto rounded-control border border-line">
                    {found.entries.map((entry) => <li key={entry.id}>
                        <button type="button" className="flex min-h-11 w-full flex-wrap items-center justify-between gap-x-3 px-3 py-1 text-left hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-700"
                            disabled={disabled} onClick={() => pick(entry)}>
                            <span className="min-w-0 wrap-anywhere font-medium">{entry.name}</span>
                            {entry.phone && <bdi className="text-sm text-muted">{entry.phone}</bdi>}
                        </button>
                    </li>)}
                </ul>)}
            {found?.hasMore && <p className="text-sm text-muted">{copy.refine}</p>}
            {adding && addUrl && <NewCustomer url={addUrl} select={pick} close={() => setAdding(false)} />}
        </Panel>
    );
}

/** A picture and a colour for each kind of service a shop starts with; anything else gets a price tag. */
const looks: Record<string, [IconName, string]> = {
    photocopy: ['copy', 'bg-blue-100 text-blue-700'], printing: ['printer', 'bg-sky-100 text-sky-700'], composing: ['pen', 'bg-slate-100 text-slate-700'],
    scanning: ['scan', 'bg-cyan-100 text-cyan-700'], 'online-form': ['globe', 'bg-indigo-100 text-indigo-700'], 'photo-print': ['image', 'bg-rose-100 text-rose-700'],
    'passport-photo': ['idCard', 'bg-amber-100 text-amber-700'], 'photo-frame': ['image', 'bg-orange-100 text-orange-700'],
    lamination: ['shield', 'bg-teal-100 text-teal-700'], binding: ['book', 'bg-violet-100 text-violet-700'], design: ['wand', 'bg-fuchsia-100 text-fuchsia-700'],
    'offset-print': ['printer', 'bg-emerald-100 text-emerald-700'], 'card-print': ['mail', 'bg-pink-100 text-pink-700'], banner: ['cover', 'bg-lime-100 text-lime-700'],
    seal: ['target', 'bg-red-100 text-red-700'], 'gift-print': ['box', 'bg-yellow-100 text-yellow-700'], 'event-photo': ['camera', 'bg-purple-100 text-purple-700'],
    'computer-service': ['sliders', 'bg-stone-100 text-stone-700'],
};

/** How many services wait to be pressed before anything is searched for. */
const ready = 6;

export function ServicePicker({ url, initial, add, taken, disabled }: {
    url: string; initial: Options<ServiceChoice>; add: (service: ServiceChoice) => void; taken: (id: number) => boolean; disabled: boolean;
}) {
    const { locale, words, copy } = useScreenWords();
    const { term, setTerm, found, failed } = useLookup<ServiceChoice>(url, 'service');
    const [all, setAll] = useState(false);
    const entries = found ? found.entries : all ? initial.entries : initial.entries.slice(0, ready);

    return (
        <div className="space-y-3">
            <SearchBox id="service-lookup" label={words.findService} value={term} onChange={setTerm} />
            {failed && <p role="alert" className="text-sm text-danger">{copy.lookupFailed}</p>}
            {found?.entries.length === 0 && <p className="text-sm text-muted">{copy.noMatches}</p>}
            {entries.length > 0 && <ul className={'grid grid-cols-2 gap-2 @2xl:grid-cols-3' + (found || all ? ' max-h-80 overflow-y-auto' : '')}>
                {entries.map((entry) => {
                    const [icon, tone] = looks[entry.category ?? ''] ?? ['tag', 'bg-blue-100 text-blue-700'];
                    const on = taken(entry.id);

                    return <li key={entry.id} className="min-w-0">
                        <button type="button" disabled={disabled || on} onClick={() => add(entry)} data-service={entry.id}
                            className="relative flex h-full w-full flex-col items-start gap-2 rounded-card border border-line p-2 text-left hover:border-blue-700 focus-visible:outline-2 focus-visible:outline-blue-700 disabled:opacity-60 @md:flex-row @md:items-center">
                            <span className={'grid size-11 shrink-0 place-items-center rounded-lg ' + tone}><Icon name={icon} className="size-6" /></span>
                            <span className="min-w-0 grow">
                                <span className="line-clamp-2 font-semibold wrap-anywhere leading-tight">{shopName(entry, locale)}</span>
                                <bdi className="block text-sm text-muted">{taka(entry.price, locale)}</bdi>
                            </span>
                            <Icon name={on ? 'check' : 'plus'} className="absolute top-3 right-3 size-5 shrink-0 text-blue-700 @md:static" />
                        </button>
                    </li>;
                })}
            </ul>}
            {!found && initial.entries.length > ready && <button type="button" className={textLink} onClick={() => setAll(!all)}>
                <IconLabel icon={all ? 'up' : 'down'}>{all ? words.fewer : words.all}</IconLabel>
            </button>}
            {(found ? found.hasMore : all && initial.hasMore) && <p className="text-sm text-muted">{copy.refine}</p>}
        </div>
    );
}

/** A line as the table shows it. `typed` lines have their name typed in, not picked. */
export type ScreenLine = { key: string; name: string; typed: boolean; unit: string | null; quantity: string; price: string; amount: bigint | null };

/** The quantity one more or one less, from whatever digits it was typed in. It never goes below one by pressing. */
export function stepped(quantity: string, by: number): string {
    const now = Number(toAsciiDigits(quantity).trim());
    if (!Number.isFinite(now) || now <= 0) return '1';
    const next = now + by;

    return next < 1 ? quantity : String(Math.round(next * 1000) / 1000);
}

const columns = '@md:grid-cols-[minmax(0,1fr)_7rem_5.5rem_5.5rem_2.75rem]';
const cell = 'min-h-11 w-full rounded-control border border-field bg-white px-2 focus-visible:outline-2 focus-visible:outline-blue-700 aria-invalid:border-danger';
const stepButton = 'w-8 shrink-0 text-xl font-bold text-blue-800 hover:bg-blue-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-50';

export function LineTable({ lines, change, remove, errors, disabled }: {
    lines: ScreenLine[]; change: (index: number, part: { name?: string; quantity?: string; price?: string }) => void; remove: (index: number) => void;
    errors: Record<string, string>; disabled: boolean;
}) {
    const { locale, words, copy } = useScreenWords();

    if (lines.length === 0) return <p className="rounded-card border-2 border-dashed border-line p-4 text-center text-muted">{words.none}</p>;

    return (
        <div className="overflow-hidden rounded-card border border-line">
            <div aria-hidden="true" className={'hidden gap-2 bg-blue-50 px-3 py-2 text-sm font-semibold @md:grid ' + columns}>
                <span>{words.name}</span><span>{words.quantity}</span><span>{words.rate}</span><span className="text-right">{words.sum}</span><span />
            </div>
            <ul className="divide-y divide-slate-200">
                {lines.map((line, index) => {
                    const key = (field: string) => `items.${index}.${field}`;
                    const label = line.typed ? line.name || words.typedName : line.name;
                    const problem = errors[key('service_id')] ?? errors[key('quoted_unit')] ?? errors[key('label')] ?? errors[key('quantity')] ?? errors[key('quoted_price')];

                    return <li key={line.key} className={'grid grid-cols-[1fr_1fr_auto] items-center gap-2 px-3 py-2 ' + columns}>
                        <div className="order-1 col-span-2 min-w-0 @md:col-span-1">
                            {line.typed ? <input id={key('label')} required maxLength={200} autoComplete="off" aria-label={words.typedName} placeholder={words.typedName}
                                className={cell} value={line.name} readOnly={disabled} aria-invalid={!!errors[key('label')]}
                                onChange={(event) => change(index, { name: event.currentTarget.value })} />
                                : <p className="font-medium wrap-anywhere">{line.name}
                                    {line.unit && <span className="block text-sm text-muted">{copy.units[line.unit as keyof typeof copy.units] ?? line.unit}</span>}</p>}
                        </div>
                        <button type="button" className="order-2 grid size-11 place-items-center justify-self-end rounded-control text-muted hover:bg-danger-tint hover:text-danger focus-visible:outline-2 focus-visible:outline-blue-700 @md:order-5"
                            disabled={disabled} onClick={() => remove(index)} aria-label={`${copy.remove}: ${label}`}><Icon name="trash" /></button>
                        <div className="order-3 flex items-stretch overflow-hidden rounded-control border border-field bg-white @md:order-2">
                            <button type="button" className={stepButton} disabled={disabled} aria-label={`${words.less}: ${label}`}
                                onClick={() => change(index, { quantity: stepped(line.quantity, -1) })}>−</button>
                            <input id={key('quantity')} required maxLength={10} inputMode={line.unit === 'hour' ? 'decimal' : 'numeric'} aria-label={`${words.quantity}: ${label}`}
                                className="min-h-11 w-full min-w-0 border-x border-field text-center focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-700 aria-invalid:bg-danger-tint"
                                value={line.quantity} readOnly={disabled} aria-invalid={!!errors[key('quantity')]} onChange={(event) => change(index, { quantity: event.currentTarget.value })} />
                            <button type="button" className={stepButton} disabled={disabled} aria-label={`${words.more}: ${label}`}
                                onClick={() => change(index, { quantity: stepped(line.quantity, 1) })}>+</button>
                        </div>
                        <div className="relative order-4 @md:order-3">
                            <span aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-muted">৳</span>
                            <input id={key('quoted_price')} required maxLength={12} inputMode="decimal" aria-label={`${words.rate}: ${label}`} className={cell + ' pl-6'}
                                value={line.price} readOnly={disabled} aria-invalid={!!errors[key('quoted_price')]} onChange={(event) => change(index, { price: event.currentTarget.value })} />
                        </div>
                        <bdi className="order-5 text-right font-semibold @md:order-4">{line.amount === null ? '—' : taka(decimalText(line.amount), locale)}</bdi>
                        {problem && <p role="alert" className="order-6 col-span-full text-sm text-danger">{problem}</p>}
                    </li>;
                })}
            </ul>
        </div>
    );
}

/** The bill so far: each line, the sum of them, and below it whatever finishes the sale. */
export function BillSummary({ lines, total, children }: { lines: ScreenLine[]; total: bigint | null; children: ReactNode }) {
    const { locale, words } = useScreenWords();
    const digits = (text: string) => locale === 'bn' ? toAsciiDigits(text).replace(/[0-9]/g, (digit) => '০১২৩৪৫৬৭৮৯'[Number(digit)]) : text;

    return (
        <Panel icon="receipt" title={words.bill}>
            {lines.length === 0 ? <p className="text-muted">{words.none}</p> : <ul className="divide-y divide-slate-200">
                {lines.map((line) => <li key={line.key} className="flex justify-between gap-3 py-1.5">
                    <span className="min-w-0 wrap-anywhere">{line.name || words.typedName} × {digits(line.quantity)}</span>
                    <bdi className="shrink-0">{line.amount === null ? '—' : taka(decimalText(line.amount), locale)}</bdi>
                </li>)}
            </ul>}
            <p className="flex flex-wrap items-center justify-between gap-2 rounded-card border-t-2 border-dashed border-line bg-blue-50 px-4 py-3">
                <span className="text-lg font-bold">{words.grand}</span>
                <bdi className="text-2xl font-bold text-blue-800 tabular-nums" data-total>{total === null ? '—' : taka(decimalText(total), locale)}</bdi>
            </p>
            {children}
        </Panel>
    );
}

/** The heading over the lines, with how many there are. */
export function AddedHeading({ count }: { count: number }) {
    const { locale, words } = useScreenWords();

    return (
        <h3 className="flex items-center gap-2 border-t border-line pt-3 font-bold">
            {words.added}<span className="rounded-full bg-blue-100 px-2.5 text-blue-800">{new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD').format(count)}</span>
        </h3>
    );
}

/** One of a few choices shown side by side. Give the chosen one `aria-pressed`. */
export const choiceButton = 'min-h-11 rounded-control border-2 border-line bg-white px-3 font-semibold aria-pressed:border-blue-700 aria-pressed:bg-blue-700 aria-pressed:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-60';

/** Where the cards of the screen go: the work on the left, the sum beside it on a wide screen and below it on a narrow one. */
export const screenGrid = 'grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_21rem] xl:grid-rows-[auto_1fr]';
export const screenSide = 'min-w-0 space-y-4 xl:col-start-2 xl:row-span-2 xl:row-start-1';
