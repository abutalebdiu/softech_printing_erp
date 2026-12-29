import { usePage } from '@inertiajs/react';
import { useState } from 'react';
import { primaryButton, type SharedProps } from '../layouts/AccountLayout';
import { jobButton, type JobShop } from '../layouts/jobs';
import { fieldControl, ManagementField } from '../layouts/ShopManagementLayout';
import {
    DocumentSheet, printSheet, sheetScreenCss, templateCopy, TemplateShell, templateName,
    type Locale, type TemplateField, type TemplateLayout, type TemplateType,
} from '../layouts/templates';
import { IconLabel } from '../layouts/ui';

type Props = {
    shop: JobShop; indexUrl: string; fields: TemplateField[]; layout: TemplateLayout;
    template: { id: number; title_bn: string; title_en: string | null; type: TemplateType; locale: Locale; version: number };
};

export default function TemplateUse({ shop, indexUrl, fields, layout, template }: Props) {
    const { locale } = usePage<SharedProps>().props;
    const copy = templateCopy[locale];
    const [values, setValues] = useState<Record<string, string>>({});
    const name = templateName(template, locale);
    const change = (key: string, value: string) => setValues((current) => ({ ...current, [key]: value }));

    return (
        <TemplateShell shop={shop} title={name} backUrl={indexUrl}>
            <style>{sheetScreenCss}</style>
            <p className="text-sm text-slate-700">{copy.types[template.type]} · {copy.languages[template.locale]} · {copy.version} {new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD').format(template.version)}</p>
            <div className="grid gap-6 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
                <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); printSheet(layout.page, template.locale, name); }}>
                    <h2 className="text-lg font-bold">{copy.fillTitle}</h2>
                    {fields.map((field) => (
                        <ManagementField key={field.key} id={'field-' + field.key} label={field.label}>
                            {field.type === 'textarea' ? (
                                <textarea id={'field-' + field.key} rows={4} maxLength={2000} className={fieldControl} value={values[field.key] ?? ''}
                                    onChange={(event) => change(field.key, event.currentTarget.value)} />
                            ) : (
                                <input id={'field-' + field.key} maxLength={200} className={fieldControl} value={values[field.key] ?? ''}
                                    type={field.type === 'date' ? 'date' : 'text'} inputMode={field.type === 'number' ? 'decimal' : undefined}
                                    onChange={(event) => change(field.key, event.currentTarget.value)} />
                            )}
                        </ManagementField>
                    ))}
                    <div className="flex flex-wrap gap-3">
                        <button type="submit" className={primaryButton}><IconLabel icon="printer">{copy.print}</IconLabel></button>
                        <button type="button" className={jobButton} onClick={() => setValues({})}><IconLabel icon="close">{copy.clear}</IconLabel></button>
                    </div>
                    <p className="text-sm text-slate-700">{copy.printHint}</p>
                    {layout.page === 'card' && <p className="text-sm text-slate-700">{copy.cardNote}</p>}
                    <p className="text-sm text-slate-700">{copy.notStored}</p>
                </form>
                <div aria-label={copy.sheetLabel} className="min-w-0 rounded-xl bg-slate-100 p-3 sm:p-5">
                    <DocumentSheet layout={layout} fields={fields} values={values} locale={template.locale} />
                </div>
            </div>
        </TemplateShell>
    );
}
