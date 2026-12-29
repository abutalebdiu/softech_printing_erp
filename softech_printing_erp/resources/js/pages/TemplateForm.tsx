import { useForm, usePage } from '@inertiajs/react';
import { useRef } from 'react';
import { primaryButton, type SharedProps } from '../layouts/AccountLayout';
import { jobButton, type JobShop } from '../layouts/jobs';
import { fieldControl, fieldError, focusError, ManagementField } from '../layouts/ShopManagementLayout';
import {
    DocumentSheet, sheetScreenCss, templateCopy, TemplateShell,
    type Category, type FieldType, type Locale, type PageSize, type TemplateField, type TemplateLayout, type TemplateType,
} from '../layouts/templates';
import { Notice, IconLabel } from '../layouts/ui';

type Existing = {
    id: number; revision: number; category_id: number; type: TemplateType; title_bn: string; title_en: string | null; locale: Locale;
    version: number; published: boolean; fields: TemplateField[]; layout: TemplateLayout;
};
type Props = {
    shop: JobShop; categories: Category[]; template: Existing | null; types: TemplateType[]; maxFields: number; maxBody: number;
    indexUrl: string; saveUrl: string;
};

const pages: PageSize[] = ['a4', 'a5', 'card'];
const fieldTypes: FieldType[] = ['text', 'textarea', 'date', 'number'];
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function nextKey(fields: TemplateField[]): string {
    let number = fields.length + 1;
    while (fields.some((field) => field.key === 'field_' + number)) number++;

    return 'field_' + number;
}

export default function TemplateForm({ shop, categories, template, types, maxFields, maxBody, indexUrl, saveUrl }: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = templateCopy[locale];
    const bodyBox = useRef<HTMLTextAreaElement>(null);
    const form = useForm({
        ...(template && { revision: template.revision }),
        category_id: template?.category_id ?? categories[0]?.id ?? 0, type: template?.type ?? ('custom' as TemplateType),
        title_bn: template?.title_bn ?? '', title_en: template?.title_en ?? '', locale: template?.locale ?? ('bn' as Locale),
        fields: template?.fields ?? ([] as TemplateField[]), page: template?.layout.page ?? ('a4' as PageSize),
        title: template?.layout.title ?? '', title_align: template?.layout.title_align ?? ('left' as 'left' | 'center'),
        body: template?.layout.body ?? '', publish: false,
    });
    const { data } = form;
    const layout: TemplateLayout = { page: data.page, title: data.title, title_align: data.title_align, body: data.body };

    function setField(index: number, change: Partial<TemplateField>) {
        form.setData('fields', data.fields.map((field, position) => (position === index ? { ...field, ...change } : field)));
    }

    function renameKey(index: number, key: string) {
        const old = data.fields[index].key;
        const swap = (text: string) => (old && key ? text.replace(new RegExp('\\{\\{\\s*' + escape(old) + '\\s*\\}\\}', 'g'), '{{' + key + '}}') : text);
        form.setData({ ...data, title: swap(data.title), body: swap(data.body), fields: data.fields.map((field, position) => (position === index ? { ...field, key } : field)) });
    }

    function insert(key: string) {
        const box = bodyBox.current;
        const token = '{{' + key + '}}';
        const start = box?.selectionStart ?? data.body.length;
        const end = box?.selectionEnd ?? start;
        form.setData('body', data.body.slice(0, start) + token + data.body.slice(end));
        requestAnimationFrame(() => {
            box?.focus();
            box?.setSelectionRange(start + token.length, start + token.length);
        });
    }

    function submit(publish: boolean) {
        if (form.processing) return;
        form.transform((current) => ({ ...current, publish }));
        form.submit(template ? 'put' : 'post', saveUrl, { onError: focusError });
    }

    const fieldsError = errors.fields ?? errors['fields.0'];

    return (
        <TemplateShell shop={shop} title={template ? copy.edit : copy.add} backUrl={indexUrl} error={errors.template ?? errors.revision}>
            <style>{sheetScreenCss}</style>
            <form onSubmit={(event) => { event.preventDefault(); submit(false); }} className="max-w-3xl space-y-5">
                {template?.published && <Notice tone="neutral">
                    {copy.newVersionNote.replace('{version}', new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD').format(template.version + 1))}
                </Notice>}
                <div className="grid gap-4 sm:grid-cols-2">
                    <ManagementField id="title_bn" label={copy.titleBn} error={errors.title_bn}>
                        <input id="title_bn" required maxLength={150} className={fieldControl} value={data.title_bn} {...fieldError('title_bn', errors.title_bn)}
                            onChange={(event) => form.setData('title_bn', event.currentTarget.value)} />
                    </ManagementField>
                    <ManagementField id="title_en" label={copy.titleEn} error={errors.title_en}>
                        <input id="title_en" maxLength={150} className={fieldControl} value={data.title_en} {...fieldError('title_en', errors.title_en)}
                            onChange={(event) => form.setData('title_en', event.currentTarget.value)} />
                    </ManagementField>
                    <ManagementField id="category_id" label={copy.category} error={errors.category_id}>
                        <select id="category_id" className={fieldControl} value={data.category_id} {...fieldError('category_id', errors.category_id)}
                            onChange={(event) => form.setData('category_id', Number(event.currentTarget.value))}>
                            {categories.map((item) => <option key={item.id} value={item.id}>{locale === 'bn' ? item.name_bn : item.name_en ?? item.name_bn}</option>)}
                        </select>
                    </ManagementField>
                    <ManagementField id="type" label={copy.type} error={errors.type}>
                        <select id="type" className={fieldControl} value={data.type} {...fieldError('type', errors.type)}
                            onChange={(event) => form.setData('type', event.currentTarget.value as TemplateType)}>
                            {types.map((type) => <option key={type} value={type}>{copy.types[type]}</option>)}
                        </select>
                    </ManagementField>
                    <ManagementField id="locale" label={copy.docLanguage} error={errors.locale}>
                        <select id="locale" className={fieldControl} value={data.locale} {...fieldError('locale', errors.locale)}
                            onChange={(event) => form.setData('locale', event.currentTarget.value as Locale)}>
                            <option value="bn">{copy.languages.bn}</option>
                            <option value="en">{copy.languages.en}</option>
                        </select>
                    </ManagementField>
                </div>

                <fieldset className="space-y-3" aria-describedby={fieldsError ? 'fields-error' : undefined}>
                    <legend className="text-lg font-bold">{copy.fields}</legend>
                    <p className="text-sm text-slate-700">{copy.fieldsHelp}</p>
                    {fieldsError && <p id="fields-error" role="alert" className="text-sm text-red-700">{fieldsError}</p>}
                    <ul className="space-y-3">
                        {data.fields.map((field, index) => (
                            <li key={index} className="space-y-3 rounded-xl border border-slate-200 p-3">
                                <p className="text-sm font-semibold text-slate-700">{copy.fieldNumber} {new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD').format(index + 1)}</p>
                                <ManagementField id={`fields.${index}.label`} label={copy.fieldLabel} error={errors[`fields.${index}.label`]}>
                                    <input id={`fields.${index}.label`} required maxLength={80} className={fieldControl} value={field.label}
                                        {...fieldError(`fields.${index}.label`, errors[`fields.${index}.label`])} onChange={(event) => setField(index, { label: event.currentTarget.value })} />
                                </ManagementField>
                                <div className="grid gap-3 sm:grid-cols-2">
                                    <ManagementField id={`fields.${index}.key`} label={copy.fieldKey} error={errors[`fields.${index}.key`]}>
                                        <input id={`fields.${index}.key`} required maxLength={32} autoComplete="off" spellCheck={false} className={fieldControl} value={field.key}
                                            {...fieldError(`fields.${index}.key`, errors[`fields.${index}.key`], `fields.${index}.key-hint`)} onChange={(event) => renameKey(index, event.currentTarget.value)} />
                                        <p id={`fields.${index}.key-hint`} className="mt-1 text-sm text-slate-700">{copy.fieldKeyHint}</p>
                                    </ManagementField>
                                    <ManagementField id={`fields.${index}.type`} label={copy.fieldType} error={errors[`fields.${index}.type`]}>
                                        <select id={`fields.${index}.type`} className={fieldControl} value={field.type}
                                            onChange={(event) => setField(index, { type: event.currentTarget.value as FieldType })}>
                                            {fieldTypes.map((type) => <option key={type} value={type}>{copy.fieldTypes[type]}</option>)}
                                        </select>
                                    </ManagementField>
                                </div>
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <label className="flex min-h-11 items-center gap-2">
                                        <input type="checkbox" checked={field.required} onChange={(event) => setField(index, { required: event.currentTarget.checked })} />{copy.fieldRequired}
                                    </label>
                                    <button type="button" className={jobButton} onClick={() => form.setData('fields', data.fields.filter((_, position) => position !== index))}><IconLabel icon="trash">{copy.removeField}</IconLabel></button>
                                </div>
                            </li>
                        ))}
                    </ul>
                    {data.fields.length < maxFields && <button type="button" className={jobButton}
                        onClick={() => form.setData('fields', [...data.fields, { key: nextKey(data.fields), label: '', type: 'text', required: true }])}><IconLabel icon="plus">{copy.addField}</IconLabel></button>}
                </fieldset>

                <fieldset className="space-y-4">
                    <legend className="text-lg font-bold">{copy.layout}</legend>
                    <div className="grid gap-4 sm:grid-cols-2">
                        <ManagementField id="page" label={copy.page} error={errors.page}>
                            <select id="page" className={fieldControl} value={data.page} {...fieldError('page', errors.page)}
                                onChange={(event) => form.setData('page', event.currentTarget.value as PageSize)}>
                                {pages.map((page) => <option key={page} value={page}>{copy.pages[page]}</option>)}
                            </select>
                        </ManagementField>
                        <ManagementField id="title_align" label={copy.align} error={errors.title_align}>
                            <select id="title_align" className={fieldControl} value={data.title_align} {...fieldError('title_align', errors.title_align)}
                                onChange={(event) => form.setData('title_align', event.currentTarget.value as 'left' | 'center')}>
                                <option value="left">{copy.alignLeft}</option>
                                <option value="center">{copy.alignCenter}</option>
                            </select>
                        </ManagementField>
                    </div>
                    <ManagementField id="title" label={copy.docTitle} error={errors.title}>
                        <input id="title" maxLength={150} className={fieldControl} value={data.title} {...fieldError('title', errors.title)}
                            onChange={(event) => form.setData('title', event.currentTarget.value)} />
                    </ManagementField>
                    <ManagementField id="body" label={copy.body} error={errors.body}>
                        <textarea id="body" ref={bodyBox} rows={10} maxLength={maxBody} className={fieldControl} value={data.body}
                            {...fieldError('body', errors.body, 'body-help')} onChange={(event) => form.setData('body', event.currentTarget.value)} />
                    </ManagementField>
                    <p id="body-help" className="text-sm text-slate-700">{copy.bodyHelp}</p>
                    {data.fields.some((field) => field.key && field.label) && <ul className="flex flex-wrap gap-2" aria-label={copy.insert}>
                        {data.fields.filter((field) => field.key).map((field) => (
                            <li key={field.key}><button type="button" className={jobButton} onClick={() => insert(field.key)}><IconLabel icon="plus">{copy.insert}: {field.label || field.key}</IconLabel></button></li>
                        ))}
                    </ul>}
                </fieldset>

                <div className="flex flex-wrap gap-3">
                    <button type="submit" className={jobButton} disabled={form.processing}><IconLabel icon="save">{form.processing ? copy.saving : copy.saveDraft}</IconLabel></button>
                    <button type="button" className={primaryButton} disabled={form.processing} onClick={() => submit(true)}><IconLabel icon="upload">{copy.publish}</IconLabel></button>
                </div>
            </form>

            <section aria-labelledby="preview-title" className="space-y-2">
                <h2 id="preview-title" className="text-lg font-bold">{copy.preview}</h2>
                <p className="text-sm text-slate-700">{copy.previewHint}</p>
                <div className="min-w-0 rounded-xl bg-slate-100 p-3 sm:p-5">
                    <DocumentSheet layout={layout} fields={data.fields} values={{}} locale={data.locale} sample />
                </div>
            </section>
        </TemplateShell>
    );
}
