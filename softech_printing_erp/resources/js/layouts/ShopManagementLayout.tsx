import { Link, usePage } from '@inertiajs/react';
import type { ReactNode } from 'react';
import AccountLayout, { textLink, type SharedProps } from './AccountLayout';
import { Notice } from './ui';

export type Names = { name_bn: string; name_en: string | null };
export type StaffRole = 'manager' | 'operator' | 'cashier' | 'accountant';
export type MembershipState = 'active' | 'invited' | 'suspended' | 'revoked';

export const managementCopy = {
    bn: {
        workspace: 'কাজের পাতায় ফিরুন', settings: 'দোকানের সেটিং', shopDetails: 'দোকানের তথ্য', branches: 'শাখা', staff: 'কর্মী',
        branchAdd: 'শাখা যোগ করুন', branchEdit: 'শাখা সম্পাদনা', current: 'বর্তমান শাখা', archived: 'সংরক্ষিত শাখা',
        code: 'শাখার কোড', codeHint: 'ইংরেজি অক্ষর ও সংখ্যা ব্যবহার করুন।', nameBn: 'বাংলা নাম',
        nameEn: 'ইংরেজি নাম (ঐচ্ছিক)', address: 'ঠিকানা (ঐচ্ছিক)', phone: 'ফোন (ঐচ্ছিক)', main: 'প্রধান শাখা',
        archive: 'সংরক্ষণে পাঠান', restore: 'ফেরত আনুন', noBranches: 'এই তালিকায় কোনো শাখা নেই।',
        branchSeats: 'আরও শাখা যোগ করা যাবে', staffSeats: 'আরও কর্মী যোগ করা যাবে', edit: 'সম্পাদনা',
        invite: 'কর্মীকে আমন্ত্রণ', staffEdit: 'কর্মীর অনুমতি বদলান', staffEmail: 'কর্মীর যাচাইকৃত ইমেইল',
        inviteHelp: 'কর্মীকে আগে অ্যাকাউন্ট খুলে ইমেইল যাচাই করতে হবে। আমন্ত্রণ তাঁর কাজের পাতায় দেখা যাবে।',
        role: 'ভূমিকা', scope: 'কোন শাখায় কাজ করবেন', all: 'দোকানের সব চালু শাখা', branchSelect: 'একটি শাখা বাছুন',
        suspend: 'অ্যাক্সেস থামান', resume: 'অ্যাক্সেস চালু করুন', revoke: 'অ্যাক্সেস সরান', unknown: 'ভূমিকা নেই',
        manager: 'ম্যানেজার', operator: 'অপারেটর', cashier: 'ক্যাশিয়ার', accountant: 'হিসাবরক্ষক', owner: 'মালিক',
        active: 'চালু', invited: 'আমন্ত্রণ দেওয়া হয়েছে', suspended: 'বন্ধ রাখা হয়েছে', revoked: 'অ্যাক্সেস সরানো হয়েছে',
        branchInactive: 'বন্ধ', invitationTitle: 'দোকানের আমন্ত্রণ', accept: 'গ্রহণ করুন', decline: 'ফিরিয়ে দিন',
        save: 'সেভ করুন', sent: 'আমন্ত্রণ পাঠান', saving: 'সেভ হচ্ছে…', cancel: 'ফিরে যান', discard: 'সেভ না করে বের হবেন?',
        confirmArchive: 'এই শাখা সংরক্ষিত তালিকায় পাঠাবেন?', confirmRevoke: 'এই কর্মীর দোকানের অ্যাক্সেস সরাবেন?',
        confirmSuspend: 'এই কর্মীর অ্যাক্সেস থামাবেন?', managerHelp: 'ম্যানেজার নির্ধারিত শাখার নাম, ঠিকানা ও ফোন বদলাতে পারেন।',
    },
    en: {
        workspace: 'Back to workspace', settings: 'Shop settings', shopDetails: 'Shop details', branches: 'Branches', staff: 'Staff',
        branchAdd: 'Add branch', branchEdit: 'Edit branch', current: 'Current branches', archived: 'Archived branches',
        code: 'Branch code', codeHint: 'Use English letters and numbers.', nameBn: 'Bangla name',
        nameEn: 'English name (optional)', address: 'Address (optional)', phone: 'Phone (optional)', main: 'Main branch',
        archive: 'Archive', restore: 'Restore', noBranches: 'There are no branches in this list.',
        branchSeats: 'Branch slots available', staffSeats: 'Staff seats available', edit: 'Edit',
        invite: 'Invite staff', staffEdit: 'Edit staff access', staffEmail: 'Staff member’s verified email',
        inviteHelp: 'The staff member needs an account with a verified email. The invitation appears in their workspace.',
        role: 'Role', scope: 'Branch access', all: 'All active branches in this shop', branchSelect: 'Choose a branch',
        suspend: 'Suspend access', resume: 'Resume access', revoke: 'Revoke access', unknown: 'No role',
        manager: 'Manager', operator: 'Operator', cashier: 'Cashier', accountant: 'Accountant', owner: 'Owner',
        active: 'Active', invited: 'Invited', suspended: 'Suspended', revoked: 'Revoked',
        branchInactive: 'Inactive', invitationTitle: 'Shop invitations', accept: 'Accept', decline: 'Decline',
        save: 'Save', sent: 'Send invitation', saving: 'Saving…', cancel: 'Back', discard: 'Leave without saving?',
        confirmArchive: 'Move this branch to the archive?', confirmRevoke: 'Revoke this staff member’s access to the shop?',
        confirmSuspend: 'Suspend this staff member’s access?', managerHelp: 'Managers can edit the names, addresses, and phone numbers of their assigned branches.',
    },
};

export function shopName(names: Names, locale: 'bn' | 'en'): string {
    return locale === 'en' ? names.name_en ?? names.name_bn : names.name_bn;
}

export const fieldControl = 'mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3';

export function ManagementField({ id, label, error, children }: { id: string; label: string; error?: string; children: ReactNode }) {
    return (
        <div>
            <label htmlFor={id} className="block font-medium">{label}</label>
            {children}
            {error && <p id={id + '-error'} className="mt-1 text-sm text-red-700" role="alert">{error}</p>}
        </div>
    );
}

export function fieldError(id: string, error?: string, hint?: string) {
    return { 'aria-invalid': !!error, 'aria-describedby': [hint, error ? id + '-error' : undefined].filter(Boolean).join(' ') || undefined };
}

export function focusError(errors: Record<string, string>) {
    document.getElementById(Object.keys(errors)[0])?.focus();
}

export default function ShopManagementLayout({ title, shop, wide, children, error }: { title: string; shop: Names; wide?: boolean; children: ReactNode; error?: string }) {
    const { locale, status } = usePage<SharedProps>().props;
    return (
        <AccountLayout title={title} wide={wide}>
            <p className="mb-4 text-sm font-medium text-slate-700">{shopName(shop, locale)}</p>
            {status && <Notice tone="success" spaced>{status}</Notice>}
            {error && <Notice tone="error" spaced>{error}</Notice>}
            {children}
        </AccountLayout>
    );
}

export function ManagementNav({ branchUrl, staffUrl, settingsUrl, current }: { branchUrl: string; staffUrl: string | null; settingsUrl: string | null; current: 'branches' | 'staff' }) {
    const { locale } = usePage<SharedProps>().props;
    const copy = managementCopy[locale];
    const item = textLink + ' aria-[current=page]:underline aria-[current=page]:underline-offset-4';

    return (
        <nav className="flex flex-wrap gap-x-4" aria-label={copy.settings}>
            <Link href={branchUrl} className={item} aria-current={current === 'branches' ? 'page' : undefined}>{copy.branches}</Link>
            {staffUrl && <Link href={staffUrl} className={item} aria-current={current === 'staff' ? 'page' : undefined}>{copy.staff}</Link>}
            {settingsUrl && <Link href={settingsUrl} className={item}>{copy.shopDetails}</Link>}
        </nav>
    );
}
