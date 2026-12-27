import { useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { primaryButton, type SharedProps } from '../layouts/AccountLayout';
import type { JobShop } from '../layouts/jobs';
import { PrinterLayout, printerCopy, type ColorMode, type PrinterKind, type PrinterProfile } from '../layouts/printers';
import { fieldControl, fieldError, focusError, ManagementField, managementCopy } from '../layouts/ShopManagementLayout';

type Props = {
    shop: JobShop; branchId: number; profile: PrinterProfile | null; paperSizes: Record<PrinterKind, string[]>;
    maxCopies: number; indexUrl: string; saveUrl: string;
};

export default function PrinterProfileForm({ shop, branchId, profile, paperSizes, maxCopies, indexUrl, saveUrl }: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = printerCopy[locale];
    const form = useForm({
        branch_id: branchId, ...(profile && { version: profile.version }),
        code: profile?.code ?? '', name: profile?.name ?? '', kind: profile?.kind ?? ('document' as PrinterKind),
        paper_sizes: profile?.paper_sizes ?? [paperSizes.document[0]], default_paper: profile?.default_paper ?? paperSizes.document[0],
        copies: profile?.copies.toString() ?? '1', color_mode: profile?.color_mode ?? ('grayscale' as ColorMode),
    });
    const { data } = form;
    const paperError = errors.paper_sizes ?? Object.entries(errors).find(([key]) => key.startsWith('paper_sizes.'))?.[1];

    function switchKind(kind: PrinterKind) {
        const paper = paperSizes[kind][0];
        form.setData({ ...data, kind, paper_sizes: [paper], default_paper: paper, color_mode: kind === 'photo' ? 'color' : 'grayscale' });
    }

    function togglePaper(paper: string) {
        const selected = data.paper_sizes.includes(paper) ? data.paper_sizes.filter((size) => size !== paper) : [...data.paper_sizes, paper];
        form.setData({ ...data, paper_sizes: selected, default_paper: selected.includes(data.default_paper) ? data.default_paper : selected[0] ?? '' });
    }

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!form.processing) form.submit(profile ? 'put' : 'post', saveUrl, { onError: focusError });
    }

    return (
        <PrinterLayout shop={shop} title={profile ? copy.edit : copy.add} backUrl={indexUrl} error={errors.profile ?? errors.branch_id ?? errors.version}>
            <form onSubmit={submit} className="form-columns max-w-4xl space-y-4">
                <ManagementField id="name" label={copy.name} error={errors.name}>
                    <input id="name" required maxLength={120} className={fieldControl} value={data.name}
                        {...fieldError('name', errors.name)} onChange={(event) => form.setData('name', event.currentTarget.value)} />
                </ManagementField>
                <ManagementField id="code" label={copy.code} error={errors.code}>
                    <input id="code" required maxLength={32} autoComplete="off" className={fieldControl} value={data.code}
                        {...fieldError('code', errors.code)} onChange={(event) => form.setData('code', event.currentTarget.value)} />
                </ManagementField>
                <ManagementField id="kind" label={copy.kind} error={errors.kind}>
                    <select id="kind" className={fieldControl} value={data.kind} {...fieldError('kind', errors.kind)}
                        onChange={(event) => switchKind(event.currentTarget.value as PrinterKind)}>
                        {Object.entries(copy.kinds).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
                    </select>
                </ManagementField>
                <fieldset aria-describedby={paperError ? 'paper_sizes-error' : undefined}>
                    <legend className="font-medium">{copy.paperSizes}</legend>
                    <div className="mt-1 flex flex-wrap gap-2">
                        {paperSizes[data.kind].map((paper) => <label key={paper} className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 px-3">
                            <input type="checkbox" checked={data.paper_sizes.includes(paper)} onChange={() => togglePaper(paper)} />{paper}
                        </label>)}
                    </div>
                    {paperError && <p id="paper_sizes-error" role="alert" className="mt-1 text-sm text-red-700">{paperError}</p>}
                </fieldset>
                <ManagementField id="default_paper" label={copy.defaultPaper} error={errors.default_paper}>
                    <select id="default_paper" required className={fieldControl} value={data.default_paper} {...fieldError('default_paper', errors.default_paper)}
                        onChange={(event) => form.setData('default_paper', event.currentTarget.value)}>
                        <option value="" disabled>{copy.choosePaper}</option>
                        {data.paper_sizes.map((paper) => <option key={paper} value={paper}>{paper}</option>)}
                    </select>
                </ManagementField>
                <ManagementField id="copies" label={copy.copies} error={errors.copies}>
                    <input id="copies" required inputMode="numeric" maxLength={String(maxCopies).length} className={fieldControl} value={data.copies}
                        {...fieldError('copies', errors.copies)} onChange={(event) => form.setData('copies', event.currentTarget.value)} />
                </ManagementField>
                <ManagementField id="color_mode" label={copy.colorMode} error={errors.color_mode}>
                    <select id="color_mode" className={fieldControl} value={data.color_mode} {...fieldError('color_mode', errors.color_mode)}
                        onChange={(event) => form.setData('color_mode', event.currentTarget.value as ColorMode)}>
                        <option value="grayscale">{copy.colors.grayscale}</option>
                        {data.kind !== 'thermal' && <option value="color">{copy.colors.color}</option>}
                    </select>
                </ManagementField>
                <button type="submit" className={primaryButton} disabled={form.processing}>
                    {form.processing ? managementCopy[locale].saving : managementCopy[locale].save}
                </button>
            </form>
        </PrinterLayout>
    );
}
