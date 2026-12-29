import { useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { type SharedProps } from '../layouts/AccountLayout';
import { FormFooter } from '../layouts/page';
import { fieldError, focusError } from '../layouts/ShopManagementLayout';
import ShopLayout from '../layouts/ShopLayout';
import { Field, fieldControl, Notice } from '../layouts/ui';

const words = {
    bn: {
        title: 'পাসওয়ার্ড বদলান', current: 'বর্তমান পাসওয়ার্ড', next: 'নতুন পাসওয়ার্ড', again: 'নতুন পাসওয়ার্ড আবার লিখুন',
        hint: 'অন্তত ১২ অক্ষর। বদলালে অন্য সব ডিভাইস থেকে বের করে দেওয়া হবে।', save: 'পাসওয়ার্ড বদলান', done: 'পাসওয়ার্ড বদলানো হয়েছে।',
    },
    en: {
        title: 'Change password', current: 'Current password', next: 'New password', again: 'New password again',
        hint: 'At least 12 characters. Every other device is signed out.', save: 'Change password', done: 'The password has been changed.',
    },
};

export default function AccountPassword({ saveUrl, backUrl }: { saveUrl: string; backUrl: string }) {
    const { locale, status } = usePage<SharedProps>().props;
    const copy = words[locale];
    const form = useForm({ current_password: '', password: '', password_confirmation: '' });

    function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.put(saveUrl, { onSuccess: () => form.reset(), onError: focusError });
    }

    const box = (name: keyof typeof form.data, label: string, autoComplete: string, hint?: string) => (
        <Field id={name} label={label} hint={hint} error={form.errors[name]}>
            <input id={name} name={name} type="password" className={fieldControl} required autoComplete={autoComplete} value={form.data[name]}
                {...fieldError(name, form.errors[name], hint ? name + '-hint' : undefined)} onChange={(event) => form.setData(name, event.target.value)} />
        </Field>
    );

    return (
        <ShopLayout title={copy.title} back={backUrl}>
            {status === 'password-changed' && <Notice tone="success" spaced>{copy.done}</Notice>}
            <form onSubmit={save} className="max-w-xl space-y-4" noValidate>
                {box('current_password', copy.current, 'current-password')}
                {box('password', copy.next, 'new-password', copy.hint)}
                {box('password_confirmation', copy.again, 'new-password')}
                <FormFooter cancel={backUrl} saving={form.processing} label={copy.save} icon="lock" />
            </form>
        </ShopLayout>
    );
}
