import { Link, useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import AccountLayout, { primaryButton, type SharedProps } from '../layouts/AccountLayout';

const copy = {
    bn: {
        login: 'লগইন করুন', register: 'অ্যাকাউন্ট খুলুন', verify: 'ইমেইল যাচাই করুন',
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

const inputClass = 'mt-1 block min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-blue-700 focus:outline-2 focus:outline-blue-700 aria-invalid:border-red-600';
const linkClass = 'inline-flex min-h-11 items-center font-semibold text-blue-800 hover:underline';

type Mode = 'login' | 'register' | 'verify' | 'forgot' | 'reset';

export default function Account({ mode, token = '', email = '', verifyEmail = '', changeEmailUrl = '' }: {
    mode: Mode; token?: string; email?: string; verifyEmail?: string; changeEmailUrl?: string;
}) {
    const { locale, links, status } = usePage<SharedProps>().props;
    const labels = copy[locale];
    const form = useForm({ name: '', email, password: '', password_confirmation: '' });
    const registration = mode === 'register';
    const choosing = registration || mode === 'reset';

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
                <p className="text-slate-700">{labels.verifyHelp}</p>
                <p className="mt-3 text-slate-700">{labels.sentTo} <bdi className="wrap-anywhere font-semibold">{verifyEmail}</bdi></p>
                {status === 'verification-sent' && <p role="status" className="mt-3 text-green-800">{labels.sent}</p>}
                <div className="mt-5 flex flex-wrap items-center gap-4">
                    <Link href={links.resend} method="post" as="button" className={primaryButton}>{labels.resend}</Link>
                    <Link href={links.logout} method="post" as="button" className="min-h-11 px-2 font-semibold text-blue-800 hover:underline">{labels.logout}</Link>
                </div>
                <ChangeEmail url={changeEmailUrl} labels={labels} />
            </AccountLayout>
        );
    }

    const title = { login: labels.login, register: labels.register, forgot: labels.forgot, reset: labels.reset }[mode];
    const submitLabel = { login: labels.login, register: labels.register, forgot: labels.sendLink, reset: labels.change }[mode];

    return (
        <AccountLayout title={title}>
            {mode === 'login' && status === 'password-reset' && <p role="status" className="mb-4 text-green-800">{labels.changed}</p>}
            {mode === 'forgot' && <p className="mb-4 text-slate-700">{labels.forgotHelp}</p>}
            {mode === 'forgot' && status === 'reset-link-sent' && <p role="status" className="mb-4 text-green-800">{labels.linkSent}</p>}
            {mode === 'reset' && form.errors.email && (
                <p role="alert" className="mb-4 text-red-700">
                    {form.errors.email} <Link href={links.forgot} className="font-semibold text-blue-800 underline">{labels.askNew}</Link>
                </p>
            )}
            <form onSubmit={submit} className="space-y-4">
                {registration && (
                    <div>
                        <label htmlFor="name" className="font-medium">{labels.name}</label>
                        <input id="name" name="name" autoComplete="name" required maxLength={120} value={form.data.name} onChange={(event) => form.setData('name', event.target.value)} className={inputClass} aria-invalid={!!form.errors.name} aria-describedby={form.errors.name ? 'name-error' : undefined} />
                        {form.errors.name && <p id="name-error" role="alert" className="mt-1 text-sm text-red-700">{form.errors.name}</p>}
                    </div>
                )}
                <div>
                    <label htmlFor="email" className="font-medium">{labels.email}</label>
                    <input id="email" name="email" type="email" autoComplete="email" required readOnly={mode === 'reset'} maxLength={registration ? 191 : 255} value={form.data.email} onChange={(event) => form.setData('email', event.target.value)} className={inputClass} aria-invalid={!!form.errors.email} aria-describedby={form.errors.email && mode !== 'reset' ? 'email-error' : undefined} />
                    {form.errors.email && mode !== 'reset' && <p id="email-error" role="alert" className="mt-1 text-sm text-red-700">{form.errors.email}</p>}
                </div>
                {mode !== 'forgot' && (
                    <div>
                        <label htmlFor="password" className="font-medium">{mode === 'reset' ? labels.newPassword : labels.password}</label>
                        <input id="password" name="password" type="password" autoComplete={choosing ? 'new-password' : 'current-password'} minLength={choosing ? 12 : undefined} maxLength={choosing ? 72 : undefined} required value={form.data.password} onChange={(event) => form.setData('password', event.target.value)} className={inputClass} aria-invalid={!!form.errors.password} aria-describedby={[choosing ? 'password-hint' : null, form.errors.password ? 'password-error' : null].filter(Boolean).join(' ') || undefined} />
                        {choosing && <p id="password-hint" className="mt-1 text-sm text-slate-700">{labels.hint}</p>}
                        {form.errors.password && <p id="password-error" role="alert" className="mt-1 text-sm text-red-700">{form.errors.password}</p>}
                    </div>
                )}
                {choosing && (
                    <div>
                        <label htmlFor="password_confirmation" className="font-medium">{labels.confirm}</label>
                        <input id="password_confirmation" name="password_confirmation" type="password" autoComplete="new-password" required value={form.data.password_confirmation} onChange={(event) => form.setData('password_confirmation', event.target.value)} className={inputClass} />
                    </div>
                )}
                <button type="submit" className={`${primaryButton} w-full`} disabled={form.processing}>{submitLabel}</button>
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
        <details className="mt-6 rounded-lg border border-slate-200 p-3">
            <summary className="min-h-11 cursor-pointer py-2 font-semibold text-blue-800">{labels.wrongEmail}</summary>
            <form onSubmit={submit} className="mt-2 space-y-4">
                <div>
                    <label htmlFor="new-email" className="font-medium">{labels.newEmail}</label>
                    <input id="new-email" type="email" autoComplete="email" required maxLength={191} value={form.data.email} className={inputClass}
                        onChange={(event) => form.setData('email', event.target.value)} aria-invalid={!!form.errors.email} aria-describedby={form.errors.email ? 'new-email-error' : undefined} />
                    {form.errors.email && <p id="new-email-error" role="alert" className="mt-1 text-sm text-red-700">{form.errors.email}</p>}
                </div>
                <div>
                    <label htmlFor="current-password" className="font-medium">{labels.yourPassword}</label>
                    <input id="current-password" type="password" autoComplete="current-password" required maxLength={72} value={form.data.password} className={inputClass}
                        onChange={(event) => form.setData('password', event.target.value)} aria-invalid={!!form.errors.password} aria-describedby={form.errors.password ? 'current-password-error' : undefined} />
                    {form.errors.password && <p id="current-password-error" role="alert" className="mt-1 text-sm text-red-700">{form.errors.password}</p>}
                </div>
                <button type="submit" className={primaryButton} disabled={form.processing}>{labels.changeEmail}</button>
            </form>
        </details>
    );
}
