import { Link, router, usePage } from '@inertiajs/react';
import { useState, type FormEvent } from 'react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import type { JobShop } from '../layouts/jobs';
import { Breakdown, PrintCostLayout, printCostCopy, type JobInput, type Nav, type Result, type Rules } from '../layouts/printCost';
import { fieldControl, fieldError, ManagementField } from '../layouts/ShopManagementLayout';
import { Notice } from '../layouts/ui';

type Form = { size: string; gsm: string; color: string; duplex: boolean; lamination: string; binding: string; pages: string; copies: string; urgent: boolean };
type Props = {
    shop: JobShop; rates: (Rules & { version: number }) | null; input: JobInput | null; result: Result | null; problems: Record<string, string>;
    limits: { pages: number; copies: number }; submission: string; calculateUrl: string; saveUrl: string; nav: Nav;
};

function initial(rates: Rules, input: JobInput | null): Form {
    if (input) {
        return { ...input, gsm: String(input.gsm), binding: input.binding ?? '', pages: String(input.pages), copies: String(input.copies) };
    }
    const size = Object.keys(rates.sizes)[0];
    const row = rates.sizes[size];

    return {
        size, gsm: String(row.papers.find((paper) => paper.gsm === 80)?.gsm ?? row.papers[0].gsm), color: row.bw !== null ? 'bw' : 'color', duplex: false,
        lamination: 'none', binding: '', pages: '1', copies: '1', urgent: false,
    };
}

const query = (form: Form) => ({
    size: form.size, gsm: form.gsm, color: form.color, duplex: form.duplex ? '1' : '0', lamination: form.lamination,
    ...(form.binding !== '' && { binding: form.binding }), pages: form.pages, copies: form.copies, urgent: form.urgent ? '1' : '0',
});

export default function PrintCost({ shop, rates, input, result, problems, limits, submission, calculateUrl, saveUrl, nav }: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = printCostCopy[locale];
    const [form, setForm] = useState<Form>(() => (rates ? initial(rates, input) : ({} as Form)));
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);

    if (!rates) {
        return (
            <PrintCostLayout shop={shop} title={copy.title} nav={nav} current="calculator">
                <Notice tone="neutral">{copy.noRates}</Notice>
                <p className="mt-3">{nav.rates ? <Link href={nav.rates} className={textLink}>{copy.setPrices}</Link> : copy.askManager}</p>
            </PrintCostLayout>
        );
    }

    const row = rates.sizes[form.size] ?? Object.values(rates.sizes)[0];
    const applied = input ? JSON.stringify(query(initial(rates, input))) : null;
    const stale = result === null || applied !== JSON.stringify(query(form));
    const numberOf = (text: string) => String(Number(text.replace(/[০-৯]/g, (digit) => String('০১২৩৪৫৬৭৮৯'.indexOf(digit))).trim()) || '');

    function change(changes: Partial<Form>) {
        setForm((current) => {
            const next = { ...current, ...changes };
            const size = rates!.sizes[next.size];
            if (changes.size !== undefined) {
                if (!size.papers.some((paper) => String(paper.gsm) === next.gsm)) next.gsm = String(size.papers[0].gsm);
                if (size[next.color as 'bw' | 'color'] === null) next.color = size.bw !== null ? 'bw' : 'color';
                if (next.lamination !== 'none' && size.lamination[next.lamination as 'matt' | 'gloss'] === null) next.lamination = 'none';
            }

            return next;
        });
    }

    function calculate(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        router.get(calculateUrl, query({ ...form, pages: numberOf(form.pages), copies: numberOf(form.copies) }), {
            preserveState: true, preserveScroll: true, only: ['input', 'result', 'problems', 'submission'],
        });
    }

    function save() {
        if (busy || !result || !input) return;
        setBusy(true);
        router.post(saveUrl, { ...input, submission, rate_version: rates!.version, expected_total: result.total, note: note.trim() }, {
            preserveScroll: true, onFinish: () => setBusy(false),
        });
    }

    const field = (name: keyof Form) => ({ ...fieldError(name, problems[name] ?? errors[name]) });

    return (
        <PrintCostLayout shop={shop} title={copy.title} nav={nav} current="calculator" error={errors.quote}>
            <div className="grid gap-6 lg:grid-cols-2">
                <form onSubmit={calculate} className="space-y-4" noValidate>
                    <ManagementField id="size" label={copy.size} error={problems.size}>
                        <select id="size" className={fieldControl} value={form.size} {...field('size')} onChange={(event) => change({ size: event.currentTarget.value })}>
                            {Object.keys(rates.sizes).map((size) => <option key={size} value={size}>{size}</option>)}
                        </select>
                    </ManagementField>
                    <ManagementField id="gsm" label={copy.gsm} error={problems.gsm}>
                        <select id="gsm" className={fieldControl} value={form.gsm} {...field('gsm')} onChange={(event) => change({ gsm: event.currentTarget.value })}>
                            {row.papers.map((paper) => <option key={paper.gsm} value={paper.gsm}>{paper.gsm}</option>)}
                        </select>
                    </ManagementField>
                    <fieldset>
                        <legend className="font-medium">{copy.color}</legend>
                        <div className="mt-1 flex flex-wrap gap-2">
                            {(['bw', 'color'] as const).filter((color) => row[color] !== null).map((color) => (
                                <label key={color} className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 px-3">
                                    <input type="radio" name="color" checked={form.color === color} onChange={() => change({ color })} />{copy.colors[color]}
                                </label>
                            ))}
                        </div>
                        {problems.color && <p role="alert" className="mt-1 text-sm text-red-700">{problems.color}</p>}
                    </fieldset>
                    <label className="flex min-h-11 items-center gap-3 font-medium">
                        <input type="checkbox" className="size-5" checked={form.duplex} onChange={(event) => change({ duplex: event.currentTarget.checked })} />{copy.duplex}
                    </label>
                    <div className="grid gap-4 sm:grid-cols-2">
                        <ManagementField id="pages" label={copy.pages} error={problems.pages}>
                            <input id="pages" required inputMode="numeric" autoComplete="off" maxLength={String(limits.pages).length + 3} className={fieldControl} value={form.pages}
                                {...field('pages')} onChange={(event) => change({ pages: event.currentTarget.value })} />
                        </ManagementField>
                        <ManagementField id="copies" label={copy.copies} error={problems.copies}>
                            <input id="copies" required inputMode="numeric" autoComplete="off" maxLength={String(limits.copies).length + 3} className={fieldControl} value={form.copies}
                                {...field('copies')} onChange={(event) => change({ copies: event.currentTarget.value })} />
                        </ManagementField>
                    </div>
                    <p className="text-sm text-slate-600">{copy.sizeNote}</p>
                    <ManagementField id="lamination" label={copy.lamination} error={problems.lamination}>
                        <select id="lamination" className={fieldControl} value={form.lamination} {...field('lamination')} onChange={(event) => change({ lamination: event.currentTarget.value })}>
                            <option value="none">{copy.laminations.none}</option>
                            {(['matt', 'gloss'] as const).filter((type) => row.lamination[type] !== null).map((type) => <option key={type} value={type}>{copy.laminations[type]}</option>)}
                        </select>
                    </ManagementField>
                    {rates.binding.length > 0 && (
                        <ManagementField id="binding" label={copy.binding} error={problems.binding}>
                            <select id="binding" className={fieldControl} value={form.binding} {...field('binding')} onChange={(event) => change({ binding: event.currentTarget.value })}>
                                <option value="">{copy.noBinding}</option>
                                {rates.binding.map((option) => <option key={option.code} value={option.code}>{locale === 'bn' ? option.name_bn : option.name_en ?? option.name_bn}</option>)}
                            </select>
                        </ManagementField>
                    )}
                    <label className="flex min-h-11 items-center gap-3 font-medium">
                        <input type="checkbox" className="size-5" checked={form.urgent} onChange={(event) => change({ urgent: event.currentTarget.checked })} />{copy.urgent}
                    </label>
                    <button type="submit" className={primaryButton}>{copy.calculate}</button>
                </form>

                <section aria-live="polite" aria-labelledby="result-title" className="space-y-4">
                    <h2 id="result-title" className="text-xl font-semibold">{copy.result}</h2>
                    {result ? (
                        <>
                            {stale && <Notice tone="neutral">{copy.stale}</Notice>}
                            <div className={stale ? 'opacity-60' : ''}><Breakdown result={result} locale={locale} /></div>
                            {!stale && (
                                <div className="space-y-2 rounded-xl border border-slate-200 p-4">
                                    <ManagementField id="note" label={copy.note} error={errors.note}>
                                        <input id="note" maxLength={120} autoComplete="off" className={fieldControl} value={note} onChange={(event) => setNote(event.currentTarget.value)} />
                                    </ManagementField>
                                    <p className="text-sm text-slate-600">{copy.noteHint}</p>
                                    <button type="button" className={primaryButton} disabled={busy} onClick={save}>{busy ? copy.saving : copy.saveQuote}</button>
                                    <p className="text-sm text-slate-600">{copy.saveHint}</p>
                                </div>
                            )}
                        </>
                    ) : <p className="text-slate-700">{copy.emptyResult}</p>}
                </section>
            </div>
        </PrintCostLayout>
    );
}
