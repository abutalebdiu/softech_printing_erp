import { useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { primaryButton, type SharedProps } from '../layouts/AccountLayout';
import type { JobShop } from '../layouts/jobs';
import { PrintCostLayout, printRatesCopy, type Nav, type Rules } from '../layouts/printCost';
import { fieldControl, fieldError, focusError, ManagementField } from '../layouts/ShopManagementLayout';
import { IconLabel } from '../layouts/ui';

type SizeDraft = { enabled: boolean; bw: string; color: string; papers: { gsm: string; price: string }[]; matt: string; gloss: string };
type Draft = {
    version: number; sizes: Record<string, SizeDraft>; binding: { name_bn: string; name_en: string; price: string }[];
    discounts: { min_sides: string; percent: string }[]; minimum: string; urgent_percent: string; urgent_flat: string;
};
type Props = {
    shop: JobShop; version: number; rules: Rules | null; saveUrl: string; nav: Nav;
    limits: { sizes: string[]; papers: number; binding: number; tiers: number };
};

const smallButton = 'min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700';
const card = 'space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5';

function draftOf(version: number, rules: Rules | null, sizes: string[]): Draft {
    const empty = (): SizeDraft => ({ enabled: false, bw: '', color: '', papers: [{ gsm: '80', price: '0.00' }], matt: '', gloss: '' });
    const drafts = Object.fromEntries(sizes.map((size) => {
        const row = rules?.sizes[size];

        return [size, row ? {
            enabled: true, bw: row.bw ?? '', color: row.color ?? '', papers: row.papers.map((paper) => ({ gsm: String(paper.gsm), price: paper.price })),
            matt: row.lamination.matt ?? '', gloss: row.lamination.gloss ?? '',
        } : { ...empty(), enabled: !rules && size === 'A4' }];
    }));

    return {
        version, sizes: drafts,
        binding: (rules?.binding ?? []).map((option) => ({ name_bn: option.name_bn, name_en: option.name_en ?? '', price: option.price })),
        discounts: (rules?.discounts ?? []).map((tier) => ({ min_sides: String(tier.min_sides), percent: tier.percent })),
        minimum: rules?.minimum ?? '0.00', urgent_percent: rules?.urgent.percent ?? '0.00', urgent_flat: rules?.urgent.flat ?? '0.00',
    };
}

export default function PrintRates({ shop, version, rules, saveUrl, nav, limits }: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = printRatesCopy[locale];
    const form = useForm<Draft>(draftOf(version, rules, limits.sizes));
    const { data } = form;

    const error = (path: string) => errors[path];
    const input = (path: string, label: string, value: string, change: (value: string) => void, extra: { max?: number } = {}) => (
        <ManagementField id={path} label={label} error={error(path)}>
            <input id={path} inputMode="decimal" autoComplete="off" maxLength={extra.max ?? 9} className={fieldControl} value={value}
                {...fieldError(path, error(path))} onChange={(event) => change(event.currentTarget.value)} />
        </ManagementField>
    );
    const size = (name: string, changes: Partial<SizeDraft>) => form.setData('sizes', { ...data.sizes, [name]: { ...data.sizes[name], ...changes } });

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (form.processing) return;
        form.transform((draft) => ({
            ...draft,
            sizes: Object.fromEntries(Object.entries(draft.sizes).filter(([, row]) => row.enabled).map(([name, row]) => [name, {
                bw: row.bw, color: row.color, papers: row.papers, lamination: { matt: row.matt, gloss: row.gloss },
            }])),
        }));
        form.put(saveUrl, { preserveScroll: true, onError: focusError });
    }

    return (
        <PrintCostLayout shop={shop} title={copy.title} nav={nav} current="rates" error={errors.rates}>
            <p className="text-slate-700">{copy.intro}</p>
            <p className="text-sm font-medium text-slate-700">{copy.version}: {version === 0 ? copy.unset : new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD').format(version)}</p>
            {errors.sizes && <p role="alert" className="text-sm text-red-700">{errors.sizes}</p>}
            <form onSubmit={submit} className="space-y-5" noValidate>
                <section className={card} aria-labelledby="sizes-title">
                    <h2 id="sizes-title" className="text-xl font-semibold">{copy.sizesTitle}</h2>
                    <p className="text-sm text-slate-600">{copy.sizeHint}</p>
                    {limits.sizes.map((name) => {
                        const row = data.sizes[name];

                        return (
                            <fieldset key={name} className="space-y-3 rounded-xl border border-slate-200 p-3">
                                <legend className="px-1 font-semibold">
                                    <label className="flex min-h-11 items-center gap-3">
                                        <input type="checkbox" className="size-5" checked={row.enabled} onChange={(event) => size(name, { enabled: event.currentTarget.checked })} />
                                        {name} · {copy.offer}
                                    </label>
                                </legend>
                                {row.enabled && (
                                    <>
                                        <div className="grid gap-3 sm:grid-cols-2">
                                            {input(`sizes.${name}.bw`, copy.bw, row.bw, (value) => size(name, { bw: value }))}
                                            {input(`sizes.${name}.color`, copy.color, row.color, (value) => size(name, { color: value }))}
                                        </div>
                                        <div className="space-y-2">
                                            <p className="font-medium">{copy.papers}</p>
                                            {row.papers.map((paper, index) => (
                                                <div key={index} className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
                                                    {input(`sizes.${name}.papers.${index}.gsm`, copy.gsm, paper.gsm, (value) => size(name, { papers: row.papers.map((item, at) => at === index ? { ...item, gsm: value } : item) }), { max: 3 })}
                                                    {input(`sizes.${name}.papers.${index}.price`, copy.paperPrice, paper.price, (value) => size(name, { papers: row.papers.map((item, at) => at === index ? { ...item, price: value } : item) }))}
                                                    <button type="button" className={smallButton} disabled={row.papers.length === 1}
                                                        onClick={() => size(name, { papers: row.papers.filter((_, at) => at !== index) })}><IconLabel icon="trash">{copy.remove}</IconLabel></button>
                                                </div>
                                            ))}
                                            <p className="text-sm text-slate-600">{copy.paperHint}</p>
                                            <button type="button" className={smallButton} disabled={row.papers.length >= limits.papers}
                                                onClick={() => size(name, { papers: [...row.papers, { gsm: '', price: '0.00' }] })}><IconLabel icon="plus">{copy.addPaper}</IconLabel></button>
                                        </div>
                                        <div className="space-y-2">
                                            <p className="font-medium">{copy.lamination}</p>
                                            <div className="grid gap-3 sm:grid-cols-2">
                                                {input(`sizes.${name}.lamination.matt`, copy.matt, row.matt, (value) => size(name, { matt: value }))}
                                                {input(`sizes.${name}.lamination.gloss`, copy.gloss, row.gloss, (value) => size(name, { gloss: value }))}
                                            </div>
                                            <p className="text-sm text-slate-600">{copy.laminationHint}</p>
                                        </div>
                                    </>
                                )}
                            </fieldset>
                        );
                    })}
                </section>

                <section className={card} aria-labelledby="binding-title">
                    <h2 id="binding-title" className="text-xl font-semibold">{copy.bindingTitle}</h2>
                    <p className="text-sm text-slate-600">{copy.bindingHint}</p>
                    {data.binding.map((option, index) => (
                        <div key={index} className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_10rem_auto]">
                            <ManagementField id={`binding.${index}.name_bn`} label={copy.bindingBn} error={error(`binding.${index}.name_bn`)}>
                                <input id={`binding.${index}.name_bn`} maxLength={60} className={fieldControl} value={option.name_bn} {...fieldError(`binding.${index}.name_bn`, error(`binding.${index}.name_bn`))}
                                    onChange={(event) => form.setData('binding', data.binding.map((item, at) => at === index ? { ...item, name_bn: event.currentTarget.value } : item))} />
                            </ManagementField>
                            <ManagementField id={`binding.${index}.name_en`} label={copy.bindingEn} error={error(`binding.${index}.name_en`)}>
                                <input id={`binding.${index}.name_en`} maxLength={60} className={fieldControl} value={option.name_en} {...fieldError(`binding.${index}.name_en`, error(`binding.${index}.name_en`))}
                                    onChange={(event) => form.setData('binding', data.binding.map((item, at) => at === index ? { ...item, name_en: event.currentTarget.value } : item))} />
                            </ManagementField>
                            {input(`binding.${index}.price`, copy.bindingPrice, option.price, (value) => form.setData('binding', data.binding.map((item, at) => at === index ? { ...item, price: value } : item)))}
                            <button type="button" className={smallButton} onClick={() => form.setData('binding', data.binding.filter((_, at) => at !== index))}><IconLabel icon="trash">{copy.remove}</IconLabel></button>
                        </div>
                    ))}
                    <button type="button" className={smallButton} disabled={data.binding.length >= limits.binding}
                        onClick={() => form.setData('binding', [...data.binding, { name_bn: '', name_en: '', price: '' }])}><IconLabel icon="plus">{copy.addBinding}</IconLabel></button>
                </section>

                <section className={card} aria-labelledby="discounts-title">
                    <h2 id="discounts-title" className="text-xl font-semibold">{copy.discountsTitle}</h2>
                    <p className="text-sm text-slate-600">{copy.discountsHint}</p>
                    {data.discounts.map((tier, index) => (
                        <div key={index} className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
                            {input(`discounts.${index}.min_sides`, copy.minSides, tier.min_sides, (value) => form.setData('discounts', data.discounts.map((item, at) => at === index ? { ...item, min_sides: value } : item)), { max: 9 })}
                            {input(`discounts.${index}.percent`, copy.percent, tier.percent, (value) => form.setData('discounts', data.discounts.map((item, at) => at === index ? { ...item, percent: value } : item)), { max: 5 })}
                            <button type="button" className={smallButton} onClick={() => form.setData('discounts', data.discounts.filter((_, at) => at !== index))}><IconLabel icon="trash">{copy.remove}</IconLabel></button>
                        </div>
                    ))}
                    <button type="button" className={smallButton} disabled={data.discounts.length >= limits.tiers}
                        onClick={() => form.setData('discounts', [...data.discounts, { min_sides: '', percent: '' }])}><IconLabel icon="plus">{copy.addTier}</IconLabel></button>
                </section>

                <section className={card} aria-labelledby="charges-title">
                    <h2 id="charges-title" className="text-xl font-semibold">{copy.chargesTitle}</h2>
                    <div className="grid gap-3 sm:grid-cols-3">
                        {input('minimum', copy.minimum, data.minimum, (value) => form.setData('minimum', value))}
                        {input('urgent_percent', copy.urgentPercent, data.urgent_percent, (value) => form.setData('urgent_percent', value), { max: 6 })}
                        {input('urgent_flat', copy.urgentFlat, data.urgent_flat, (value) => form.setData('urgent_flat', value))}
                    </div>
                    <p className="text-sm text-slate-600">{copy.minimumHint}</p>
                    <p className="text-sm text-slate-600">{copy.urgentHint}</p>
                </section>

                <button type="submit" className={primaryButton} disabled={form.processing}><IconLabel icon="check">{form.processing ? copy.saving : copy.save}</IconLabel></button>
            </form>
        </PrintCostLayout>
    );
}
