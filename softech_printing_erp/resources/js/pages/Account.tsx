import { Link, useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import AccountLayout, { primaryButton, type SharedProps } from '../layouts/AccountLayout';
import { buttonClass, Field, fieldControl, Notice } from '../layouts/ui';

const copy = {
    bn: {
        login: 'লগইন করুন', register: 'অ্যাকাউন্ট খুলুন', verify: 'ইমেইল যাচাই করুন',
        district: 'জেলা', upazila: 'থানা/উপজেলা', address: 'ঠিকানা', choose: 'বেছে নিন', chooseDistrict: 'আগে জেলা বেছে নিন',
        name: 'নাম', email: 'ইমেইল', password: 'পাসওয়ার্ড', confirm: 'পাসওয়ার্ড আবার লিখুন',
        logout: 'লগআউট', resend: 'আবার ইমেইল পাঠান', sent: 'যাচাইয়ের লিংক আবার পাঠানো হয়েছে।',
        verifyHelp: 'আপনার ইনবক্সে পাঠানো লিংকে চাপ দিন। তারপর দোকানের কাজের পাতায় যেতে পারবেন।',
        sentTo: 'লিংক পাঠানো হয়েছে এই ঠিকানায়:', wrongEmail: 'ঠিকানা ভুল লিখেছেন?', newEmail: 'সঠিক ইমেইল', yourPassword: 'আপনার পাসওয়ার্ড', changeEmail: 'ঠিকানা বদলে আবার পাঠান',
        forgot: 'পাসওয়ার্ড ভুলে গেছেন?', forgotHelp: 'আপনার ইমেইল লিখুন। সেই ঠিকানায় একটি লিংক যাবে, তাতে চেপে নতুন পাসওয়ার্ড দিন।',
        sendLink: 'লিংক পাঠান', linkSent: 'এই ইমেইল দিয়ে অ্যাকাউন্ট থাকলে একটি লিংক পাঠানো হয়েছে। ইনবক্স ও স্প্যাম ফোল্ডার দেখুন। লিংকটি এক ঘণ্টা কাজ করবে।',
        reset: 'নতুন পাসওয়ার্ড দিন', newPassword: 'নতুন পাসওয়ার্ড', hint: 'কমপক্ষে ১২ অক্ষর।', change: 'পাসওয়ার্ড বদলান',
        changed: 'পাসওয়ার্ড বদলানো হয়েছে। নতুন পাসওয়ার্ড দিয়ে লগইন করুন।', askNew: 'নতুন লিংক চান',
    },
    en: {
        login: 'Sign in', register: 'Create an account', verify: 'Verify your email',
        district: 'District', upazila: 'Thana/Upazila', address: 'Address', choose: 'Choose', chooseDistrict: 'Choose a district first',
        name: 'Name', email: 'Email', password: 'Password', confirm: 'Confirm password',
        logout: 'Sign out', resend: 'Resend email', sent: 'A new verification link was sent.',
        verifyHelp: 'Open the link we sent to your inbox to continue to the shop workspace.',
        sentTo: 'The link was sent to:', wrongEmail: 'Typed the wrong address?', newEmail: 'Correct email address', yourPassword: 'Your password', changeEmail: 'Change it and send again',
        forgot: 'Forgot your password?', forgotHelp: 'Enter your email. We will send a link to that address where you can choose a new password.',
        sendLink: 'Send link', linkSent: 'If an account uses this email, we sent it a link. Check your inbox and spam folder. The link works for one hour.',
        reset: 'Choose a new password', newPassword: 'New password', hint: 'At least 12 characters.', change: 'Change password',
        changed: 'Your password was changed. Sign in with the new password.', askNew: 'Ask for a new link',
    },
};

const inputClass = 'block ' + fieldControl;
const linkClass = 'inline-flex min-h-11 items-center font-bold text-blue-700 underline underline-offset-4';
// The one main action of each of these pages.
const mainButton = buttonClass('accent');

type Mode = 'login' | 'register' | 'verify' | 'forgot' | 'reset';
type Place = { en: string; bn: string };
type District = Place & { areas: Place[] };

export default function Account({ mode, token = '', email = '', verifyEmail = '', changeEmailUrl = '', locations = [] }: {
    mode: Mode; token?: string; email?: string; verifyEmail?: string; changeEmailUrl?: string; locations?: District[];
}) {
    const { locale, links, status } = usePage<SharedProps>().props;
    const labels = copy[locale];
    const form = useForm({ name: '', email, password: '', password_confirmation: '', district: '', upazila: '', address: '' });
    const registration = mode === 'register';
    const choosing = registration || mode === 'reset';
    const byName = (places: Place[]) => [...places].sort((first, second) => first[locale].localeCompare(second[locale], locale));
    const areas = locations.find((district) => district.en === form.data.district)?.areas ?? [];

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const target = { login: links.login, register: links.register, forgot: links.forgot, reset: links.reset }[mode as 'login' | 'register' | 'forgot' | 'reset'];
        form.transform((data) => {
            if (mode === 'forgot') return { email: data.email };
            if (mode === 'reset') return { token, email: data.email, password: data.password, password_confirmation: data.password_confirmation };
            return data;
        });
        form.post(target, { onFinish: () => form.reset('password', 'password_confirmation') });
    }

    if (mode === 'verify') {
        return (
            <AccountLayout title={labels.verify}>
                <p>{labels.verifyHelp}</p>
                <p className="mt-3">{labels.sentTo} <bdi className="wrap-anywhere font-bold">{verifyEmail}</bdi></p>
                {status === 'verification-sent' && <Notice tone="success" className="mt-3">{labels.sent}</Notice>}
                <div className="mt-5 flex flex-wrap items-center gap-4">
                    <Link href={links.resend} method="post" as="button" className={mainButton}>{labels.resend}</Link>
                    <Link href={links.logout} method="post" as="button" className={linkClass}>{labels.logout}</Link>
                </div>
                <ChangeEmail url={changeEmailUrl} labels={labels} />
            </AccountLayout>
        );
    }

    const title = { login: labels.login, register: labels.register, forgot: labels.forgot, reset: labels.reset }[mode];
    const submitLabel = { login: labels.login, register: labels.register, forgot: labels.sendLink, reset: labels.change }[mode];

    return (
        <AccountLayout title={title}>
            {mode === 'login' && status === 'password-reset' && <Notice tone="success" spaced>{labels.changed}</Notice>}
            {mode === 'forgot' && <p className="mb-4">{labels.forgotHelp}</p>}
            {mode === 'forgot' && status === 'reset-link-sent' && <Notice tone="success" spaced>{labels.linkSent}</Notice>}
            {mode === 'reset' && form.errors.email && (
                <Notice tone="error" spaced>
                    {form.errors.email} <Link href={links.forgot} className="inline-flex min-h-11 items-center font-bold underline">{labels.askNew}</Link>
                </Notice>
            )}
            <form onSubmit={submit} className="space-y-4">
                {registration && (
                    <Field id="name" label={labels.name} error={form.errors.name}>
                        <input id="name" name="name" autoComplete="name" required maxLength={120} value={form.data.name} onChange={(event) => form.setData('name', event.target.value)} className={inputClass} aria-invalid={!!form.errors.name} aria-describedby={form.errors.name ? 'name-error' : undefined} />
                    </Field>
                )}
                <Field id="email" label={labels.email} error={mode === 'reset' ? undefined : form.errors.email}>
                    <input id="email" name="email" type="email" autoComplete="email" required readOnly={mode === 'reset'} maxLength={registration ? 191 : 255} value={form.data.email} onChange={(event) => form.setData('email', event.target.value)} className={inputClass} aria-invalid={!!form.errors.email} aria-describedby={form.errors.email && mode !== 'reset' ? 'email-error' : undefined} />
                </Field>
                {registration && (
                    <>
                        <Field id="district" label={labels.district} error={form.errors.district}>
                            <select id="district" name="district" required value={form.data.district} onChange={(event) => form.setData((data) => ({ ...data, district: event.target.value, upazila: '' }))} className={inputClass} aria-invalid={!!form.errors.district} aria-describedby={form.errors.district ? 'district-error' : undefined}>
                                <option value="">{labels.choose}</option>
                                {byName(locations).map((district) => <option key={district.en} value={district.en}>{district[locale]}</option>)}
                            </select>
                        </Field>
                        <Field id="upazila" label={labels.upazila} error={form.errors.upazila}>
                            <select id="upazila" name="upazila" required disabled={areas.length === 0} value={form.data.upazila} onChange={(event) => form.setData('upazila', event.target.value)} className={inputClass} aria-invalid={!!form.errors.upazila} aria-describedby={form.errors.upazila ? 'upazila-error' : undefined}>
                                <option value="">{areas.length === 0 ? labels.chooseDistrict : labels.choose}</option>
                                {byName(areas).map((area) => <option key={area.en} value={area.en}>{area[locale]}</option>)}
                            </select>
                        </Field>
                        <Field id="address" label={labels.address} error={form.errors.address}>
                            <textarea id="address" name="address" autoComplete="street-address" required maxLength={500} rows={3} value={form.data.address} onChange={(event) => form.setData('address', event.target.value)} className={inputClass} aria-invalid={!!form.errors.address} aria-describedby={form.errors.address ? 'address-error' : undefined} />
                        </Field>
                    </>
                )}
                {mode !== 'forgot' && (
                    <Field id="password" label={mode === 'reset' ? labels.newPassword : labels.password} hint={choosing ? labels.hint : undefined} error={form.errors.password}>
                        <input id="password" name="password" type="password" autoComplete={choosing ? 'new-password' : 'current-password'} minLength={choosing ? 12 : undefined} maxLength={choosing ? 72 : undefined} required value={form.data.password} onChange={(event) => form.setData('password', event.target.value)} className={inputClass} aria-invalid={!!form.errors.password} aria-describedby={[choosing ? 'password-hint' : null, form.errors.password ? 'password-error' : null].filter(Boolean).join(' ') || undefined} />
                    </Field>
                )}
                {choosing && (
                    <Field id="password_confirmation" label={labels.confirm}>
                        <input id="password_confirmation" name="password_confirmation" type="password" autoComplete="new-password" required value={form.data.password_confirmation} onChange={(event) => form.setData('password_confirmation', event.target.value)} className={inputClass} />
                    </Field>
                )}
                <button type="submit" className={`${mainButton} w-full`} disabled={form.processing}>{submitLabel}</button>
            </form>
            <div className="mt-4 flex flex-wrap gap-x-6">
                {mode === 'login' && <Link href={links.forgot} className={linkClass}>{labels.forgot}</Link>}
                <Link href={registration ? links.login : mode === 'login' ? links.register : links.login} className={linkClass}>
                    {registration || mode === 'forgot' || mode === 'reset' ? labels.login : labels.register}
                </Link>
            </div>
        </AccountLayout>
    );
}

/** For an address typed wrongly at registration: the link can never arrive there, so it can be put right here. */
function ChangeEmail({ url, labels }: { url: string; labels: (typeof copy)['bn'] }) {
    const form = useForm({ email: '', password: '' });

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.put(url, { preserveScroll: true, onSuccess: () => form.reset(), onError: () => form.reset('password') });
    }

    return (
        <details className="mt-6 rounded-control border-2 border-dashed border-line px-3 py-1">
            <summary className="min-h-11 cursor-pointer py-2 font-bold text-blue-700">{labels.wrongEmail}</summary>
            <form onSubmit={submit} className="mt-2 space-y-4 pb-3">
                <Field id="new-email" label={labels.newEmail} error={form.errors.email}>
                    <input id="new-email" type="email" autoComplete="email" required maxLength={191} value={form.data.email} className={inputClass}
                        onChange={(event) => form.setData('email', event.target.value)} aria-invalid={!!form.errors.email} aria-describedby={form.errors.email ? 'new-email-error' : undefined} />
                </Field>
                <Field id="current-password" label={labels.yourPassword} error={form.errors.password}>
                    <input id="current-password" type="password" autoComplete="current-password" required maxLength={72} value={form.data.password} className={inputClass}
                        onChange={(event) => form.setData('password', event.target.value)} aria-invalid={!!form.errors.password} aria-describedby={form.errors.password ? 'current-password-error' : undefined} />
                </Field>
                <button type="submit" className={primaryButton} disabled={form.processing}>{labels.changeEmail}</button>
            </form>
        </details>
    );
}
