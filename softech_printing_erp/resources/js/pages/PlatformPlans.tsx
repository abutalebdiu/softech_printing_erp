import { useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import Pagination, { type Page } from '../layouts/Pagination';
import PlatformLayout from '../layouts/PlatformLayout';
import { EmptyState, IconLabel } from '../layouts/ui';
import { PlanTerms, type ModuleNames, type Terms } from '../layouts/PlanTerms';
import { ConfirmPost } from '../layouts/ConfirmHost';

type Plan = Terms & { status: 'active' | 'retired'; retireUrl: string };

const copy = {
    bn: {
        title: 'প্ল্যান পরিচালনা', publish: 'প্ল্যান প্রকাশ করুন', code: 'প্ল্যানের কোড', nameBn: 'বাংলা নাম', nameEn: 'ইংরেজি নাম',
        price: 'দাম (টাকা)', term: 'মেয়াদ (দিন)', trial: 'বিনামূল্যের ট্রায়াল (দিন)', branches: 'শাখার সীমা',
        staff: 'কর্মীর সীমা', storage: 'ফাইল রাখার জায়গা (MB)', features: 'অন্তর্ভুক্ত সুবিধা', empty: 'এখনো কোনো প্ল্যান প্রকাশ হয়নি।',
        active: 'চালু', retired: 'বন্ধ', retire: 'নতুন গ্রাহকের জন্য বন্ধ করুন', confirm: 'নতুন গ্রাহকের জন্য এই প্ল্যান বন্ধ করবেন?',
        trialHint: '০ দিলে এই প্ল্যানে ট্রায়াল পাওয়া যাবে না।', existing: 'প্রকাশিত প্ল্যান', soon: 'তৈরি হয়নি',
    },
    en: {
        title: 'Manage plans', publish: 'Publish plan', code: 'Plan code', nameBn: 'Bangla name', nameEn: 'English name',
        price: 'Price (BDT)', term: 'Term (days)', trial: 'Free trial (days)', branches: 'Branch limit',
        staff: 'Staff limit', storage: 'Storage (MB)', features: 'Included features', empty: 'No plans have been published yet.',
        active: 'Active', retired: 'Retired', retire: 'Retire for new shops', confirm: 'Retire this plan for new shops?',
        trialHint: 'Enter 0 for a plan without a trial.', existing: 'Published plans', soon: 'not built yet',
    },
};

export default function PlatformPlans({ plans, moduleNames, publishUrl }: { plans: Page<Plan>; moduleNames: ModuleNames; publishUrl: string }) {
    const { locale } = usePage<SharedProps>().props;
    const labels = copy[locale];
    const form = useForm({
        code: '', name_bn: '', name_en: '', price: '', term_days: '30', trial_days: '0',
        branch_limit: '1', staff_limit: '1', storage_mb: '0', modules: [] as string[],
    });
    const fields = [
        { key: 'code', label: labels.code, mode: 'text', maxLength: 32 },
        { key: 'name_bn', label: labels.nameBn, mode: 'text', maxLength: 100 },
        { key: 'name_en', label: labels.nameEn, mode: 'text', maxLength: 100 },
        { key: 'price', label: labels.price, mode: 'decimal', maxLength: 19 },
        { key: 'term_days', label: labels.term, mode: 'numeric', maxLength: 4 },
        { key: 'trial_days', label: labels.trial, mode: 'numeric', maxLength: 4 },
        { key: 'branch_limit', label: labels.branches, mode: 'numeric', maxLength: 10 },
        { key: 'staff_limit', label: labels.staff, mode: 'numeric', maxLength: 10 },
        { key: 'storage_mb', label: labels.storage, mode: 'numeric', maxLength: 10 },
    ] as const;

    function publish(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.post(publishUrl, { onSuccess: () => form.reset() });
    }

    return (
        <PlatformLayout title={labels.title}>
            <div className="grid items-start gap-6 lg:grid-cols-2">
                <form onSubmit={publish} className="rounded-card border border-line bg-white p-4 sm:p-5">
                    <div className="grid gap-3 sm:grid-cols-2">
                        {fields.map((field) => (
                            <div key={field.key}>
                                <label className="block font-medium" htmlFor={field.key}>{field.label}</label>
                                <input id={field.key} name={field.key} inputMode={field.mode} maxLength={field.maxLength} required value={form.data[field.key]} onChange={(event) => form.setData(field.key, event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3" aria-invalid={!!form.errors[field.key]} aria-describedby={form.errors[field.key] ? field.key + '-error' : undefined} />
                                {field.key === 'trial_days' && <p className="mt-1 text-sm text-slate-600">{labels.trialHint}</p>}
                                {form.errors[field.key] && <p id={field.key + '-error'} className="text-sm text-red-700" role="alert">{form.errors[field.key]}</p>}
                            </div>
                        ))}
                    </div>
                    <fieldset className="mt-4">
                        <legend className="font-medium">{labels.features}</legend>
                        <div className="mt-2 grid max-h-56 gap-x-4 overflow-y-auto rounded-lg border border-slate-200 p-2 sm:grid-cols-2">
                            {Object.entries(moduleNames).map(([code, names]) => (
                                <label className={'flex min-h-11 items-center gap-2 px-2 text-sm ' + (names.soon ? 'text-slate-500' : 'cursor-pointer')} key={code}>
                                    <input type="checkbox" name="modules[]" value={code} disabled={names.soon} checked={form.data.modules.includes(code)} onChange={(event) => form.setData('modules', event.target.checked ? [...form.data.modules, code] : form.data.modules.filter((item) => item !== code))} className="h-4 w-4 shrink-0 accent-blue-700" />
                                    {names[locale]}{names.soon && ` (${labels.soon})`}
                                </label>
                            ))}
                        </div>
                        {form.errors.modules && <p className="text-sm text-red-700" role="alert">{form.errors.modules}</p>}
                    </fieldset>
                    <button type="submit" className={primaryButton + ' mt-4'} disabled={form.processing}><IconLabel icon="upload">{labels.publish}</IconLabel></button>
                </form>
                <section aria-label={labels.existing} className="space-y-3">
                    {plans.data.length === 0 && <EmptyState message={labels.empty} />}
                    {plans.data.map((plan) => (
                        <article key={plan.code} className="rounded-card border border-line bg-white p-4 sm:p-5">
                            <p className="mb-2 text-sm font-medium text-slate-700">{labels[plan.status]}</p>
                            <PlanTerms plan={plan} locale={locale} moduleNames={moduleNames} />
                            {plan.status === 'active' && <ConfirmPost href={plan.retireUrl} message={labels.confirm} className={textLink + ' mt-2'}><IconLabel icon="archive">{labels.retire}</IconLabel></ConfirmPost>}
                        </article>
                    ))}
                    <Pagination page={plans} locale={locale} />
                </section>
            </div>
        </PlatformLayout>
    );
}
