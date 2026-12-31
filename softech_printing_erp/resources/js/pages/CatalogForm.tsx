import { Link, useForm, usePage } from '@inertiajs/react';
import type { FormEvent, ReactNode } from 'react';
import { textLink, useDraftConfirmation, type SharedProps } from '../layouts/AccountLayout';
import CatalogLayout, { catalogCopy, control, localizedName, type Entity, type Entry, type Names } from '../layouts/CatalogLayout';
import { Notice, IconLabel } from '../layouts/ui';
import { FormFooter } from '../layouts/page';

type Category = Names & { id: number; active: boolean };
type Props = {
    entity: Entity;
    shop: Names;
    entry: Entry | null;
    categories: Category[];
    categoryCreateUrl: string;
    actionUrl: string;
    indexUrl: string;
};

function Field({ id, label, error, children }: { id: string; label: string; error?: string; children: ReactNode }) {
    return (
        <div>
            <label className="block font-medium" htmlFor={id}>{label}</label>
            {children}
            {error && <p id={id + '-error'} className="mt-1 text-sm text-red-700" role="alert">{error}</p>}
        </div>
    );
}

export default function CatalogForm({ entity, shop, entry, categories, categoryCreateUrl, actionUrl, indexUrl }: Props) {
    const { locale, status } = usePage<SharedProps>().props;
    const labels = catalogCopy[locale];
    const isCategory = entity === 'categories';
    const title = isCategory ? (entry ? labels.categoryEdit : labels.categoryCreate) : (entry ? labels.serviceEdit : labels.serviceCreate);
    const form = useForm({
        code: entry?.code ?? '',
        name_bn: entry?.name_bn ?? '',
        name_en: entry?.name_en ?? '',
        sort_order: entry?.sort_order?.toString() ?? '0',
        category_id: entry?.category_id?.toString() ?? (categories.length === 1 ? String(categories[0].id) : ''),
        unit: entry?.unit ?? 'item',
        base_price: entry?.base_price ?? '',
        unit_cost: entry?.unit_cost ?? '',
        is_public: entry?.is_public ?? false,
        active: entry?.active ?? true,
    });

    useDraftConfirmation(form.isDirty && !form.processing, labels.discard);

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.submit(entry ? 'put' : 'post', actionUrl, {
            // The first category leads to this same page for the first service, which has to start empty.
            preserveState: 'errors',
            onError: (errors) => document.getElementById(Object.keys(errors)[0])?.focus(),
        });
    }

    function errorProps(field: keyof typeof form.data, hint?: string) {
        const error = form.errors[field];
        return {
            'aria-invalid': !!error,
            'aria-describedby': [hint, error ? field + '-error' : null].filter(Boolean).join(' ') || undefined,
        };
    }

    return (
        <CatalogLayout title={title} shop={localizedName(shop, locale)} back={indexUrl}>
            {status && <Notice tone="success" spaced>{status}</Notice>}
            {!isCategory && categories.length === 0 ? (
                <>
                    <p className="text-slate-700">{labels.noCategory}</p>
                    <Link href={categoryCreateUrl} className={textLink}><IconLabel icon="plus">{labels.categoryCreate}</IconLabel></Link>
                </>
            ) : (
                <form onSubmit={submit} className="form-columns space-y-4">
                    <Field id="code" label={labels.code} error={form.errors.code}>
                        <input id="code" name="code" value={form.data.code} maxLength={32} className={control} {...errorProps('code', 'code-hint')} onChange={(event) => form.setData('code', event.target.value)} />
                        <p id="code-hint" className="mt-1 text-sm text-slate-600">{labels.codeHint}</p>
                    </Field>
                    <Field id="name_bn" label={labels.nameBn} error={form.errors.name_bn}>
                        <input id="name_bn" name="name_bn" lang="bn" value={form.data.name_bn} required maxLength={isCategory ? 120 : 140} className={control} {...errorProps('name_bn')} onChange={(event) => form.setData('name_bn', event.target.value)} />
                    </Field>
                    <Field id="name_en" label={labels.nameEn} error={form.errors.name_en}>
                        <input id="name_en" name="name_en" lang="en" value={form.data.name_en} maxLength={isCategory ? 120 : 140} className={control} {...errorProps('name_en')} onChange={(event) => form.setData('name_en', event.target.value)} />
                    </Field>
                    {isCategory ? (
                        <Field id="sort_order" label={labels.sortOrder} error={form.errors.sort_order}>
                            <input id="sort_order" name="sort_order" value={form.data.sort_order} inputMode="numeric" required className={control} {...errorProps('sort_order')} onChange={(event) => form.setData('sort_order', event.target.value)} />
                        </Field>
                    ) : (
                        <>
                            <Field id="category_id" label={labels.category} error={form.errors.category_id}>
                                <select id="category_id" name="category_id" value={form.data.category_id} required className={control} {...errorProps('category_id')} onChange={(event) => form.setData('category_id', event.target.value)}>
                                    <option value="" disabled>{labels.chooseCategory}</option>
                                    {categories.map((category) => <option key={category.id} value={category.id}>
                                        {localizedName(category, locale)}{category.active ? '' : ' · ' + labels.inactive}
                                    </option>)}
                                </select>
                            </Field>
                            <div className="grid gap-4 sm:grid-cols-2">
                                <Field id="base_price" label={labels.price} error={form.errors.base_price}>
                                    <input id="base_price" name="base_price" value={form.data.base_price} required inputMode="decimal" maxLength={19} className={control} {...errorProps('base_price')} onChange={(event) => form.setData('base_price', event.target.value)} />
                                </Field>
                                <Field id="unit" label={labels.unit} error={form.errors.unit}>
                                    <select id="unit" name="unit" value={form.data.unit} className={control} {...errorProps('unit')} onChange={(event) => form.setData('unit', event.target.value as NonNullable<Entry['unit']>)}>
                                        {Object.entries(labels.units).map(([unit, label]) => <option key={unit} value={unit}>{label}</option>)}
                                    </select>
                                </Field>
                            </div>
                            <Field id="unit_cost" label={labels.cost} error={form.errors.unit_cost}>
                                <input id="unit_cost" name="unit_cost" value={form.data.unit_cost} inputMode="decimal" maxLength={19} className={control} {...errorProps('unit_cost', 'unit_cost-hint')} onChange={(event) => form.setData('unit_cost', event.target.value)} />
                                <p id="unit_cost-hint" className="mt-1 text-sm text-slate-600">{labels.costHint}</p>
                            </Field>
                            <label className="flex min-h-11 cursor-pointer items-center gap-2" htmlFor="is_public">
                                <input id="is_public" name="is_public" type="checkbox" checked={form.data.is_public} className="size-5 accent-blue-700" {...errorProps('is_public')} onChange={(event) => form.setData('is_public', event.target.checked)} />
                                {labels.public}
                            </label>
                            {form.errors.is_public && <p id="is_public-error" className="text-sm text-red-700" role="alert">{form.errors.is_public}</p>}
                        </>
                    )}
                    <label className="flex min-h-11 cursor-pointer items-center gap-2" htmlFor="active">
                        <input id="active" name="active" type="checkbox" checked={form.data.active} className="size-5 accent-blue-700" {...errorProps('active')} onChange={(event) => form.setData('active', event.target.checked)} />
                        {labels.active}
                    </label>
                    {form.errors.active && <p id="active-error" className="text-sm text-red-700" role="alert">{form.errors.active}</p>}
                    <FormFooter cancel={indexUrl} saving={form.processing} />
                </form>
            )}
        </CatalogLayout>
    );
}
