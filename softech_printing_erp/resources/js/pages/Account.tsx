import { Link, useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import AccountLayout, { primaryButton, type SharedProps } from '../layouts/AccountLayout';

const copy = {
    bn: {
        login: 'লগইন করুন', register: 'অ্যাকাউন্ট খুলুন', verify: 'ইমেইল যাচাই করুন',
        name: 'নাম', email: 'ইমেইল', password: 'পাসওয়ার্ড', confirm: 'পাসওয়ার্ড আবার লিখুন',
        logout: 'লগআউট', resend: 'আবার ইমেইল পাঠান', sent: 'যাচাইয়ের লিংক আবার পাঠানো হয়েছে।',
        verifyHelp: 'আপনার ইনবক্সে পাঠানো লিংকে চাপ দিন। তারপর দোকানের কাজের পাতায় যেতে পারবেন।',
    },
    en: {
        login: 'Sign in', register: 'Create an account', verify: 'Verify your email',
        name: 'Name', email: 'Email', password: 'Password', confirm: 'Confirm password',
        logout: 'Sign out', resend: 'Resend email', sent: 'A new verification link was sent.',
        verifyHelp: 'Open the link we sent to your inbox to continue to the shop workspace.',
    },
};

const inputClass = 'mt-1 block min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-blue-700 focus:outline-2 focus:outline-blue-700 aria-invalid:border-red-600';

export default function Account({ mode }: { mode: 'login' | 'register' | 'verify' }) {
    const { locale, links, status } = usePage<SharedProps>().props;
    const labels = copy[locale];
    const form = useForm({ name: '', email: '', password: '', password_confirmation: '' });
    const registration = mode === 'register';

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.post(registration ? links.register : links.login, {
            onFinish: () => form.reset('password', 'password_confirmation'),
        });
    }

    if (mode === 'verify') {
        return (
            <AccountLayout title={labels.verify}>
                <p className="text-slate-700">{labels.verifyHelp}</p>
                {status === 'verification-sent' && <p role="status" className="mt-3 text-green-800">{labels.sent}</p>}
                <div className="mt-5 flex flex-wrap items-center gap-4">
                    <Link href={links.resend} method="post" as="button" className={primaryButton}>{labels.resend}</Link>
                    <Link href={links.logout} method="post" as="button" className="min-h-11 px-2 font-semibold text-blue-800 hover:underline">{labels.logout}</Link>
                </div>
            </AccountLayout>
        );
    }

    return (
        <AccountLayout title={labels[mode]}>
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
                    <input id="email" name="email" type="email" autoComplete="email" required maxLength={registration ? 191 : 255} value={form.data.email} onChange={(event) => form.setData('email', event.target.value)} className={inputClass} aria-invalid={!!form.errors.email} aria-describedby={form.errors.email ? 'email-error' : undefined} />
                    {form.errors.email && <p id="email-error" role="alert" className="mt-1 text-sm text-red-700">{form.errors.email}</p>}
                </div>
                <div>
                    <label htmlFor="password" className="font-medium">{labels.password}</label>
                    <input id="password" name="password" type="password" autoComplete={registration ? 'new-password' : 'current-password'} minLength={registration ? 12 : undefined} required value={form.data.password} onChange={(event) => form.setData('password', event.target.value)} className={inputClass} aria-invalid={!!form.errors.password} aria-describedby={form.errors.password ? 'password-error' : undefined} />
                    {form.errors.password && <p id="password-error" role="alert" className="mt-1 text-sm text-red-700">{form.errors.password}</p>}
                </div>
                {registration && (
                    <div>
                        <label htmlFor="password_confirmation" className="font-medium">{labels.confirm}</label>
                        <input id="password_confirmation" name="password_confirmation" type="password" autoComplete="new-password" required value={form.data.password_confirmation} onChange={(event) => form.setData('password_confirmation', event.target.value)} className={inputClass} />
                    </div>
                )}
                <button type="submit" className={`${primaryButton} w-full`} disabled={form.processing}>{labels[mode]}</button>
            </form>
            <Link href={registration ? links.login : links.register} className="mt-4 inline-flex min-h-11 items-center font-semibold text-blue-800 hover:underline">
                {registration ? labels.login : labels.register}
            </Link>
        </AccountLayout>
    );
}
