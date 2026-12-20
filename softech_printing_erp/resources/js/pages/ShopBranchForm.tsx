import { Link, useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { primaryButton, textLink, useDraftConfirmation, type SharedProps } from '../layouts/AccountLayout';
import ShopManagementLayout, { ManagementField, fieldControl, fieldError, focusError, managementCopy, type Names } from '../layouts/ShopManagementLayout';

type Branch = Names & { code: string; address: string | null; phone: string | null };

export default function ShopBranchForm({ shop, branch, saveUrl, indexUrl }: { shop: Names; branch: Branch | null; saveUrl: string; indexUrl: string }) {
    const { locale } = usePage<SharedProps>().props;
    const copy = managementCopy[locale];
    const form = useForm({ code: branch?.code ?? '', name_bn: branch?.name_bn ?? '', name_en: branch?.name_en ?? '', address: branch?.address ?? '', phone: branch?.phone ?? '' });
    const leave = useDraftConfirmation(form.isDirty && !form.processing, copy.discard);
    const fields = [
        { id: 'name_bn', label: copy.nameBn, required: true, max: 120, type: 'text' },
        { id: 'name_en', label: copy.nameEn, required: false, max: 120, type: 'text' },
        { id: 'phone', label: copy.phone, required: false, max: 20, type: 'tel' },
    ] as const;

    function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.submit(branch ? 'put' : 'post', saveUrl, { onError: focusError });
    }

    return (
        <ShopManagementLayout title={branch ? copy.branchEdit : copy.branchAdd} shop={shop}>
            <form onSubmit={save} className="space-y-4">
                {branch ? <p className="text-sm text-slate-700">{copy.code} · {branch.code}</p> : (
                    <ManagementField id="code" label={copy.code} error={form.errors.code}>
                        <input id="code" name="code" className={fieldControl} required maxLength={24} value={form.data.code}
                            {...fieldError('code', form.errors.code, 'branch-code-hint')} onChange={(event) => form.setData('code', event.target.value)} />
                        <p className="mt-1 text-sm text-slate-600" id="branch-code-hint">{copy.codeHint}</p>
                    </ManagementField>
                )}
                {fields.map((field) => <ManagementField key={field.id} id={field.id} label={field.label} error={form.errors[field.id]}>
                    <input id={field.id} name={field.id} type={field.type} className={fieldControl} required={field.required} maxLength={field.max}
                        value={form.data[field.id]} {...fieldError(field.id, form.errors[field.id])} onChange={(event) => form.setData(field.id, event.target.value)} />
                </ManagementField>)}
                <ManagementField id="address" label={copy.address} error={form.errors.address}>
                    <textarea id="address" name="address" className={fieldControl + ' py-2'} rows={3} maxLength={1000} value={form.data.address}
                        {...fieldError('address', form.errors.address)} onChange={(event) => form.setData('address', event.target.value)} />
                </ManagementField>
                <button type="submit" className={primaryButton} disabled={form.processing}>{form.processing ? copy.saving : copy.save}</button>
            </form>
            <Link href={indexUrl} onBefore={leave} className={textLink + ' mt-3'}>{copy.cancel}</Link>
        </ShopManagementLayout>
    );
}
