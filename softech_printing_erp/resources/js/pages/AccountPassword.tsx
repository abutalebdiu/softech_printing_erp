import { useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { type SharedProps } from '../layouts/AccountLayout';
import { FormFooter } from '../layouts/page';
import { fieldError, focusError } from '../layouts/ShopManagementLayout';
import ShopLayout from '../layouts/ShopLayout';
import { Button, Card, Field, fieldControl, IconLabel, Notice } from '../layouts/ui';

const words = {
    bn: {
        title: 'পাসওয়ার্ড বদলান', current: 'বর্তমান পাসওয়ার্ড', next: 'নতুন পাসওয়ার্ড', again: 'নতুন পাসওয়ার্ড আবার লিখুন',
        hint: 'অন্তত ৬টি সংখ্যা বা অক্ষর। বদলালে অন্য সব ডিভাইস থেকে বের করে দেওয়া হবে।', save: 'পাসওয়ার্ড বদলান', done: 'পাসওয়ার্ড বদলানো হয়েছে।',
        phoneTitle: 'মোবাইল নম্বর', phone: 'মোবাইল নম্বর', phoneHint: 'পাসওয়ার্ড ভুলে গেলে এই নম্বরে SMS যাবে।', phoneSave: 'নম্বর সেভ করুন', phoneDone: 'মোবাইল নম্বর সেভ হয়েছে।',
    },
    en: {
        title: 'Change password', current: 'Current password', next: 'New password', again: 'New password again',
        hint: 'At least 6 digits or characters. Every other device is signed out.', save: 'Change password', done: 'The password has been changed.',
        phoneTitle: 'Mobile number', phone: 'Mobile number', phoneHint: 'A forgotten password can be sent to this number by SMS.', phoneSave: 'Save number', phoneDone: 'The mobile number was saved.',
    },
};

export default function AccountPassword({ saveUrl, backUrl, phone, phoneUrl }: { saveUrl: string; backUrl: string; phone: string; phoneUrl: string }) {
    const { locale, status } = usePage<SharedProps>().props;
    const copy = words[locale];
    const form = useForm({ current_password: '', password: '', password_confirmation: '' });
    const number = useForm({ phone, current_password: '' });

    function saveNumber(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        number.put(phoneUrl, { preserveScroll: true, onSuccess: () => number.setData('current_password', ''), onError: () => number.setData('current_password', '') });
    }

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
            <Card title={copy.phoneTitle} className="mt-6 max-w-xl">
                {status === 'phone-saved' && <Notice tone="success" spaced>{copy.phoneDone}</Notice>}
                <form onSubmit={saveNumber} className="space-y-4" noValidate>
                    <Field id="phone" label={copy.phone} hint={copy.phoneHint} error={number.errors.phone}>
                        <input id="phone" name="phone" type="tel" inputMode="numeric" autoComplete="tel" maxLength={20} required placeholder="01XXXXXXXXX" className={fieldControl} value={number.data.phone}
                            {...fieldError('phone', number.errors.phone, 'phone-hint')} onChange={(event) => number.setData('phone', event.target.value)} />
                    </Field>
                    <Field id="phone_password" label={copy.current} error={number.errors.current_password}>
                        <input id="phone_password" type="password" autoComplete="current-password" required className={fieldControl} value={number.data.current_password}
                            {...fieldError('phone_password', number.errors.current_password)} onChange={(event) => number.setData('current_password', event.target.value)} />
                    </Field>
                    <Button type="submit" variant="primary" disabled={number.processing}><IconLabel icon="check">{copy.phoneSave}</IconLabel></Button>
                </form>
            </Card>
        </ShopLayout>
    );
}
