/*
 * The money of a bill as it is made: what was received, what becomes of the rest, and how the money came. Used by the
 * counter sale and by the bill of a job; the print order's bill shares the choice about the rest.
 */
import { taka } from './jobs';
import { decimalText } from './lineTotal';
import { paymentMethods, type PaymentMethod } from './SalesInvoiceLayout';
import { settle, type Rest } from './settlement';
import { fieldControl, fieldError, ManagementField } from './ShopManagementLayout';
import { IconLabel } from './ui';

type Locale = 'bn' | 'en';
/** `received` is null until typed in: until then the whole total is taken to have been paid. */
export type BillMoneyValue = { received: string | null; rest: Rest; method: PaymentMethod; reference: string };

export const startingMoney: BillMoneyValue = { received: null, rest: 'discount', method: 'cash', reference: '' };

const words = {
    bn: {
        received: 'পেলাম (৳)', bad: 'টাকার পরিমাণটা ঠিক করে লিখুন।', short: 'কম পেলেন', discount: 'ছাড়', due: 'বাকি', change: 'ফেরত দিন',
        nothing: 'টাকা নেওয়া হচ্ছে না। পুরো বিল বাকি থাকবে।', method: 'টাকা নেওয়ার উপায়', reference: 'লেনদেন নম্বর', paid: 'পেলাম',
    },
    en: {
        received: 'Received (BDT)', bad: 'Correct the amount of money.', short: 'Short by', discount: 'Discount', due: 'Due', change: 'Give back',
        nothing: 'No money is taken now. The whole bill stays due.', method: 'Payment method', reference: 'Transaction number', paid: 'Received',
    },
};

const choice = 'min-h-11 rounded-control border-2 border-line bg-white px-4 font-semibold aria-pressed:border-blue-700 aria-pressed:bg-blue-700 aria-pressed:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700';

const received = (value: BillMoneyValue, total: bigint) => value.received ?? decimalText(total);

/** What goes to the server with the bill. Only ask when `settle` can read what was typed. */
export function moneyFields(value: BillMoneyValue, total: bigint) {
    const { paid } = settle(total, received(value, total), value.rest)!;

    return { received: decimalText(paid), rest: value.rest, method: value.method, reference: value.method === 'cash' || paid === 0n ? '' : value.reference.trim() };
}

/** The money in one line, for the question asked before the bill is made. */
export function moneySummary(value: BillMoneyValue, total: bigint, locale: Locale): string {
    const figures = settle(total, received(value, total), value.rest)!;
    const copy = words[locale];
    const money = (amount: bigint) => taka(decimalText(amount), locale);

    return [
        figures.paid > 0n && `${copy.paid} ${money(figures.paid)} (${paymentMethods[locale][value.method]})`,
        figures.discount > 0n && `${copy.discount} ${money(figures.discount)}`,
        figures.due > 0n && `${copy.due} ${money(figures.due)}`,
    ].filter(Boolean).join(' · ');
}

/** The two buttons for the part of a bill that was not paid. */
export function RestChoice({ rest, short, onChange, disabled, locale }: {
    rest: Rest; short: bigint; onChange: (rest: Rest) => void; disabled?: boolean; locale: Locale;
}) {
    const copy = words[locale];
    const label = `${copy.short} ${taka(decimalText(short), locale)}`;

    return (
        <div className="space-y-1">
            <p className="font-semibold">{label}</p>
            <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
                {(['discount', 'due'] as const).map((item) => <button key={item} type="button" className={choice} aria-pressed={rest === item} disabled={disabled}
                    onClick={() => onChange(item)}><IconLabel icon={item === 'discount' ? 'tag' : 'clock'}>{copy[item]}</IconLabel></button>)}
            </div>
        </div>
    );
}

export default function BillMoney({ total, value, onChange, errors, disabled, locale }: {
    total: bigint; value: BillMoneyValue; onChange: (value: BillMoneyValue) => void; errors: Record<string, string>; disabled: boolean; locale: Locale;
}) {
    const copy = words[locale];
    const typed = received(value, total);
    const figures = settle(total, typed, value.rest);
    const amountError = figures === null ? copy.bad : errors.received ?? errors.amount;

    return (
        <div className="space-y-3">
            <div className="max-w-xs">
                <ManagementField id="received" label={copy.received} error={amountError}>
                    <input id="received" inputMode="decimal" maxLength={19} autoComplete="off" className={fieldControl} value={typed} readOnly={disabled}
                        {...fieldError('received', amountError)} onChange={(event) => onChange({ ...value, received: event.currentTarget.value })} />
                </ManagementField>
            </div>
            {figures !== null && figures.short > 0n && <RestChoice rest={value.rest} short={figures.short} disabled={disabled} locale={locale}
                onChange={(rest) => onChange({ ...value, rest })} />}
            {figures !== null && figures.change > 0n && <p className="font-semibold">{copy.change} <bdi>{taka(decimalText(figures.change), locale)}</bdi></p>}
            {figures !== null && figures.paid === 0n && total > 0n && <p className="text-sm text-slate-700">{copy.nothing}</p>}
            {figures !== null && figures.paid > 0n && <>
                <div className="flex flex-wrap gap-2" role="group" aria-label={copy.method}>
                    {(Object.keys(paymentMethods[locale]) as PaymentMethod[]).map((method) => <button key={method} type="button" className={choice}
                        aria-pressed={value.method === method} disabled={disabled} onClick={() => onChange({ ...value, method, reference: '' })}>
                        {paymentMethods[locale][method]}</button>)}
                </div>
                {value.method !== 'cash' && <div className="max-w-xs">
                    <ManagementField id="reference" label={copy.reference} error={errors.reference}>
                        <input id="reference" required maxLength={120} autoComplete="off" className={fieldControl + ' uppercase'} value={value.reference} readOnly={disabled}
                            {...fieldError('reference', errors.reference)} onChange={(event) => onChange({ ...value, reference: event.currentTarget.value })} />
                    </ManagementField>
                </div>}
            </>}
        </div>
    );
}
