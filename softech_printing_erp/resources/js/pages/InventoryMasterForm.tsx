import { useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { primaryButton, type SharedProps } from '../layouts/AccountLayout';
import InventoryLayout, { inventoryCopy, type InventoryLinks, type StockUnit } from '../layouts/inventory';
import { jobButton, type JobShop } from '../layouts/jobs';
import { fieldControl, fieldError, ManagementField, type Names } from '../layouts/ShopManagementLayout';
import { askConfirm } from '../layouts/confirm';
import { IconLabel } from '../layouts/ui';

type Product = Names & { sku: string; unit: StockUnit; reorder_qty: string; active: boolean; unitLocked: boolean };
type Supplier = { name: string; phone: string | null; email: string | null; address: string | null; archived: boolean };
type Props = { shop: JobShop; nav: InventoryLinks; branchId: number; postUrl: string } & (
    { tab: 'stock'; record: Product | null } | { tab: 'suppliers'; record: Supplier | null; stateUrl: string | null }
);

export default function InventoryMasterForm(props: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = inventoryCopy[locale];
    const title = props.tab === 'stock' ? (props.record ? copy.editProduct : copy.addProduct) : (props.record ? copy.editSupplier : copy.addSupplier);

    return (
        <InventoryLayout shop={props.shop} nav={props.nav} tab={props.tab} title={title} error={errors.branch_id ?? errors.inventory} back={props.nav[props.tab]}>
            {props.tab === 'stock' ? <ProductForm {...props} /> : <SupplierForm {...props} />}
        </InventoryLayout>
    );
}

function ProductForm({ record, branchId, postUrl }: Extract<Props, { tab: 'stock' }>) {
    const { locale } = usePage<SharedProps>().props;
    const copy = inventoryCopy[locale];
    const form = useForm({ branch_id: branchId, sku: record?.sku ?? '', name_bn: record?.name_bn ?? '', name_en: record?.name_en ?? '',
        unit: record?.unit ?? 'item' as StockUnit, reorder_qty: record?.reorder_qty ?? '0', active: record?.active ?? true });
    const fields = [{ key: 'sku', label: copy.sku, limit: 64, required: true }, { key: 'name_bn', label: copy.nameBn, limit: 140, required: true },
        { key: 'name_en', label: copy.nameEn, limit: 140, required: false }] as const;

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (record) form.put(postUrl);
        else form.post(postUrl);
    }

    return (
        <form onSubmit={submit} className="form-columns space-y-3">
            {fields.map(({ key, label, limit, required }) => <ManagementField key={key} id={key} label={label} error={form.errors[key]}>
                <input id={key} className={fieldControl} maxLength={limit} required={required} value={form.data[key]} {...fieldError(key, form.errors[key])}
                    onChange={(event) => form.setData(key, event.currentTarget.value)} />
            </ManagementField>)}
            <ManagementField id="unit" label={copy.unit} error={form.errors.unit}>
                <select id="unit" disabled={record?.unitLocked} className={fieldControl} value={form.data.unit} {...fieldError('unit', form.errors.unit)}
                    onChange={(event) => form.setData('unit', event.currentTarget.value as StockUnit)}>
                    {Object.entries(copy.units).map(([unit, label]) => <option key={unit} value={unit}>{label}</option>)}
                </select>
            </ManagementField>
            <ManagementField id="reorder_qty" label={copy.reorder} error={form.errors.reorder_qty}>
                <input id="reorder_qty" required inputMode="decimal" className={fieldControl} maxLength={13} value={form.data.reorder_qty}
                    {...fieldError('reorder_qty', form.errors.reorder_qty)} onChange={(event) => form.setData('reorder_qty', event.currentTarget.value)} />
            </ManagementField>
            <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={form.data.active}
                onChange={(event) => form.setData('active', event.currentTarget.checked)} />{copy.active}</label>
            <button type="submit" className={primaryButton} disabled={form.processing}><IconLabel icon="check">{form.processing ? copy.saving : copy.save}</IconLabel></button>
        </form>
    );
}

function SupplierForm({ record, branchId, postUrl, stateUrl }: Extract<Props, { tab: 'suppliers' }>) {
    const { locale } = usePage<SharedProps>().props;
    const copy = inventoryCopy[locale];
    const form = useForm({ branch_id: branchId, name: record?.name ?? '', phone: record?.phone ?? '', email: record?.email ?? '', address: record?.address ?? '' });
    const state = useForm({ branch_id: branchId });

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (record) form.put(postUrl);
        else form.post(postUrl);
    }

    return (
        <form onSubmit={submit} className="space-y-3">
            <fieldset disabled={record?.archived} className="form-columns space-y-3 disabled:opacity-70">
                <ManagementField id="name" label={copy.name} error={form.errors.name}>
                    <input id="name" required maxLength={160} className={fieldControl} value={form.data.name}
                        {...fieldError('name', form.errors.name)} onChange={(event) => form.setData('name', event.currentTarget.value)} />
                </ManagementField>
                <ManagementField id="phone" label={copy.phone} error={form.errors.phone}>
                    <input id="phone" type="tel" maxLength={20} className={fieldControl} value={form.data.phone}
                        {...fieldError('phone', form.errors.phone)} onChange={(event) => form.setData('phone', event.currentTarget.value)} />
                </ManagementField>
                <ManagementField id="email" label={copy.email} error={form.errors.email}>
                    <input id="email" type="email" maxLength={191} className={fieldControl} value={form.data.email}
                        {...fieldError('email', form.errors.email)} onChange={(event) => form.setData('email', event.currentTarget.value)} />
                </ManagementField>
                <ManagementField id="address" label={copy.address} error={form.errors.address}>
                    <textarea id="address" maxLength={500} rows={2} className={fieldControl + ' py-2'} value={form.data.address}
                        {...fieldError('address', form.errors.address)} onChange={(event) => form.setData('address', event.currentTarget.value)} />
                </ManagementField>
            </fieldset>
            <div className="flex flex-wrap gap-2">
                {!record?.archived && <button type="submit" className={primaryButton} disabled={form.processing || state.processing}><IconLabel icon="check">
                    {form.processing ? copy.saving : copy.save}
                </IconLabel></button>}
                {stateUrl && <button type="button" className={jobButton} disabled={form.processing || state.processing}
                    onClick={() => {
                        if (record?.archived) state.post(stateUrl);
                        else void askConfirm(copy.confirmArchive, { danger: true }).then((yes) => yes && state.post(stateUrl));
                    }}><IconLabel icon={record?.archived ? 'restore' : 'archive'}>
                    {record?.archived ? copy.restore : copy.archive}
                </IconLabel></button>}
            </div>
        </form>
    );
}
