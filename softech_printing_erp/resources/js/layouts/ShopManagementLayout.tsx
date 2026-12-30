import { usePage } from '@inertiajs/react';
import type { ReactNode } from 'react';
import AccountLayout, { type SharedProps } from './AccountLayout';
import { Tabs } from './page';
import { Field, fieldControl, Notice } from './ui';

/* The forms of the shop pages import these from here; they are the shared Field and its look. */
export { Field as ManagementField, fieldControl };

export type Names = { name_bn: string; name_en: string | null };
export type StaffRole = 'manager' | 'operator' | 'cashier' | 'accountant';
export type MembershipState = 'active' | 'invited' | 'suspended' | 'revoked';

export const managementCopy = {
    bn: {
        settings: 'দোকানের সেটিং', shopDetails: 'দোকানের তথ্য', branches: 'শাখা', staff: 'কর্মী',
        branchAdd: 'শাখা যোগ করুন', branchEdit: 'শাখা সম্পাদনা', current: 'বর্তমান শাখা', archived: 'সংরক্ষিত শাখা',
        code: 'শাখার কোড', codeHint: 'ইংরেজি অক্ষর ও সংখ্যা ব্যবহার করুন।', nameBn: 'বাংলা নাম',
        nameEn: 'ইংরেজি নাম (ঐচ্ছিক)', address: 'ঠিকানা (ঐচ্ছিক)', phone: 'ফোন (ঐচ্ছিক)', main: 'প্রধান শাখা',
        archive: 'সংরক্ষণে পাঠান', restore: 'ফেরত আনুন', noBranches: 'এই তালিকায় কোনো শাখা নেই।',
        branchSeats: 'আরও শাখা যোগ করা যাবে', staffSeats: 'আরও কর্মী যোগ করা যাবে', edit: 'সম্পাদনা',
        invite: 'কর্মীকে আমন্ত্রণ', staffEdit: 'কর্মীর অনুমতি বদলান', staffName: 'কর্মীর নাম', staffEmail: 'কর্মীর ইমেইল',
        inviteHelp: 'অ্যাকাউন্ট না থাকলে এই ইমেইলে পাসওয়ার্ড দেওয়ার লিংক যাবে। থাকলে আমন্ত্রণ তাঁর কাজের পাতায় দেখা যাবে।',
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
        settings: 'Shop settings', shopDetails: 'Shop details', branches: 'Branches', staff: 'Staff',
        branchAdd: 'Add branch', branchEdit: 'Edit branch', current: 'Current branches', archived: 'Archived branches',
        code: 'Branch code', codeHint: 'Use English letters and numbers.', nameBn: 'Bangla name',
        nameEn: 'English name (optional)', address: 'Address (optional)', phone: 'Phone (optional)', main: 'Main branch',
        archive: 'Archive', restore: 'Restore', noBranches: 'There are no branches in this list.',
        branchSeats: 'Branch slots available', staffSeats: 'Staff seats available', edit: 'Edit',
        invite: 'Invite staff', staffEdit: 'Edit staff access', staffName: 'Staff member’s name', staffEmail: 'Staff member’s email',
        inviteHelp: 'Without an account, a link to choose a password is sent to this email. With one, the invitation appears in their workspace.',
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

/** Whether the header's "Shop · branch" line already says this shop, or this shop and branch. */
export function namedInHeader(heading: string | undefined, shop: string, branch?: string): boolean {
    return heading !== undefined && (branch === undefined ? heading.startsWith(shop + ' · ') : heading === shop + ' · ' + branch);
}

export function fieldError(id: string, error?: string, hint?: string) {
    return { 'aria-invalid': !!error, 'aria-describedby': [hint, error ? id + '-error' : undefined].filter(Boolean).join(' ') || undefined };
}

export function focusError(errors: Record<string, string>) {
    document.getElementById(Object.keys(errors)[0])?.focus();
}

/** What a page may ask its frame to draw around it. */
export type FrameProps = { plain?: boolean; back?: string; backLabel?: string; actions?: ReactNode };

export default function ShopManagementLayout({ title, shop, wide, children, error, ...frame }: { title: string; shop: Names; wide?: boolean; children: ReactNode; error?: string } & FrameProps) {
    const { locale, status, shopMenu } = usePage<SharedProps>().props;
    const name = shopName(shop, locale);
    return (
        <AccountLayout title={title} wide={wide} {...frame}>
            {/* The header already names the selected shop; the page repeats a name only for another shop. */}
            {/* The header is not printed, so paper still needs the name the screen leaves to the header. */}
            <p className={'mb-4 text-sm font-medium text-slate-700' + (namedInHeader(shopMenu?.heading?.[locale], name) ? ' hidden print:block' : '')}>{name}</p>
            {status && <Notice tone="success" spaced>{status}</Notice>}
            {error && <Notice tone="error" spaced>{error}</Notice>}
            {children}
        </AccountLayout>
    );
}

/** The branch a page is about: on screen only when the header names a different shop or branch, on paper always. */
export function BranchLine({ shop }: { shop: Names & { branch_bn: string; branch_en: string | null } }) {
    const { locale, shopMenu } = usePage<SharedProps>().props;
    const branch = locale === 'bn' ? shop.branch_bn : shop.branch_en ?? shop.branch_bn;

    const named = namedInHeader(shopMenu?.heading?.[locale], shopName(shop, locale), branch);

    return <p className={'text-sm font-semibold text-slate-700' + (named ? ' hidden print:block' : '')}>{branch}</p>;
}

export function ManagementNav({ branchUrl, staffUrl, settingsUrl, current }: { branchUrl: string; staffUrl: string | null; settingsUrl: string | null; current: 'branches' | 'staff' }) {
    const { locale } = usePage<SharedProps>().props;
    const copy = managementCopy[locale];

    return (
        <Tabs label={copy.settings} tabs={[
            { href: branchUrl, label: copy.branches, icon: 'store', current: current === 'branches' },
            staffUrl ? { href: staffUrl, label: copy.staff, icon: 'users', current: current === 'staff' } : null,
            settingsUrl ? { href: settingsUrl, label: copy.shopDetails, icon: 'sliders', current: false } : null,
        ]} />
    );
}
