export type ShopStatus = 'pending' | 'active' | 'suspended' | 'archived';
export type ShopEvent = 'tenant.registered' | 'tenant.verified' | 'tenant.suspended' | 'tenant.reactivated' | 'tenant.archived';

export const shopStatusCopy = {
    bn: { pending: 'যাচাইয়ের অপেক্ষায়', active: 'চালু', suspended: 'সাময়িক বন্ধ', archived: 'স্থায়ী বন্ধ' },
    en: { pending: 'Pending', active: 'Active', suspended: 'Suspended', archived: 'Archived' },
};

export const shopStatusStyle: Record<ShopStatus, string> = {
    pending: 'bg-blue-50 text-blue-950',
    active: 'bg-emerald-50 text-emerald-900',
    suspended: 'bg-amber-50 text-amber-950',
    archived: 'bg-slate-100 text-slate-800',
};

export const shopEventCopy = {
    bn: {
        'tenant.registered': 'নিবন্ধন হয়েছে', 'tenant.verified': 'যাচাই হয়েছে', 'tenant.suspended': 'সাময়িক বন্ধ করা হয়েছে',
        'tenant.reactivated': 'আবার চালু করা হয়েছে', 'tenant.archived': 'স্থায়ীভাবে বন্ধ করা হয়েছে',
    },
    en: {
        'tenant.registered': 'Registered', 'tenant.verified': 'Verified', 'tenant.suspended': 'Suspended',
        'tenant.reactivated': 'Reactivated', 'tenant.archived': 'Archived',
    },
};

/** Database timestamps are UTC without a zone marker. */
export function platformDate(value: string, locale: 'bn' | 'en') {
    return new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', {
        dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka',
    }).format(new Date(value.replace(' ', 'T') + 'Z'));
}
