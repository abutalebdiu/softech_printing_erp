import { Link, router, useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import PlatformLayout from '../layouts/PlatformLayout';
import { IconLabel } from '../layouts/ui';

export default function PlatformVerification({ hasAuthenticator }: { hasAuthenticator: boolean }) {
    const { locale, links } = usePage<SharedProps>().props;
    const bangla = locale === 'bn';
    const form = useForm({ authenticator_code: '' });

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.post(links.platformChallenge, { onFinish: () => form.reset() });
    }

    return (
        <PlatformLayout title={bangla ? '২-ধাপ যাচাই' : 'Two-step verification'}>
            {hasAuthenticator ? (
                <form onSubmit={submit}>
                    <label className="font-medium" htmlFor="authenticator_code">{bangla ? 'অথেন্টিকেটর অ্যাপের ৬ সংখ্যার কোড' : 'Six-digit code from your authenticator'}</label>
                    <input id="authenticator_code" name="authenticator_code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={form.data.authenticator_code} onChange={(event) => form.setData('authenticator_code', event.target.value)} className="mt-2 block min-h-11 w-full rounded-lg border border-slate-300 px-3" aria-invalid={!!form.errors.authenticator_code} aria-describedby={form.errors.authenticator_code ? 'authenticator-error' : undefined} />
                    {form.errors.authenticator_code && <p id="authenticator-error" role="alert" className="mt-2 text-sm text-red-700">{form.errors.authenticator_code}</p>}
                    <button type="submit" disabled={form.processing} className={`${primaryButton} mt-4`}><IconLabel icon="check">{bangla ? 'যাচাই করুন' : 'Verify code'}</IconLabel></button>
                </form>
            ) : (
                <p className="text-slate-700">{bangla ? 'অথেন্টিকেটর সেটআপ করতে সার্ভার প্রশাসকের সঙ্গে যোগাযোগ করুন।' : 'Contact the server administrator to set up your authenticator.'}</p>
            )}
            {/* There is no menu before the second step, so the way out is here. */}
            <Link href={links.logout} method="post" as="button" onBefore={() => router.clearHistory()} className={`${textLink} mt-4`}><IconLabel icon="logout">
                {bangla ? 'লগআউট' : 'Sign out'}
            </IconLabel></Link>
        </PlatformLayout>
    );
}
