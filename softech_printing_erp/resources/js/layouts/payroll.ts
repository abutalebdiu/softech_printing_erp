export type AttendanceState = 'present' | 'absent' | 'half' | 'leave';
export type AttendanceDays = Record<AttendanceState, number>;

export const attendanceStates: AttendanceState[] = ['present', 'absent', 'half', 'leave'];

export const payrollCopy = {
    bn: {
        title: 'কর্মীর হাজিরা ও বেতন', add: 'কর্মী যোগ করুন', attendance: 'হাজিরা', back: 'কর্মীর তালিকা',
        current: 'কাজ করছেন', gone: 'চলে গেছেন', empty: 'এখনো কোনো কর্মী যোগ করা হয়নি।', emptyGone: 'এই তালিকায় কেউ নেই।',
        intro: 'যাঁদের বেতন দেন তাঁদের নাম এখানে রাখুন। সফটওয়্যারে লগইন না করলেও চলবে।',
        name: 'নাম', designation: 'পদ (ঐচ্ছিক)', phone: 'মোবাইল (ঐচ্ছিক)', salary: 'মাসিক বেতন (৳)', joined: 'যোগদানের তারিখ (ঐচ্ছিক)', left: 'চলে যাওয়ার তারিখ',
        advanceLeft: 'অগ্রিম বাকি', thisMonth: 'এই মাসের বেতন', paid: 'দেওয়া হয়েছে', unpaid: 'দেওয়া হয়নি', action: 'করণীয়', open: 'বেতন ও অগ্রিম', edit: 'সম্পাদনা',
        newTitle: 'নতুন কর্মী', editTitle: 'কর্মীর তথ্য', markLeft: 'চলে গেছেন', takeBack: 'আবার যোগ দিলেন',
        leftConfirm: 'এই কর্মীকে “চলে গেছেন” তালিকায় রাখবেন? আগের হিসাব থেকে যাবে।',
        date: 'তারিখ', showDay: 'দিন দেখুন', allPresent: 'সবাই উপস্থিত', save: 'হাজিরা সেভ করুন', noWorkers: 'এই দিনে কোনো কর্মী নেই।',
        present: 'উপস্থিত', absent: 'অনুপস্থিত', half: 'আধা বেলা', leave: 'ছুটি', none: 'দাগ নেই', inMonth: 'এই মাসে',
        paySalary: 'বেতন দিন', giveAdvance: 'অগ্রিম দিন', month: 'কোন মাসের', monthPaid: 'এই মাসের বেতন দেওয়া হয়েছে।',
        gross: 'মাসের বেতন (৳)', bonus: 'বাড়তি বা বোনাস (৳)', deduction: 'কাটা (৳)', deductionHint: 'অনুপস্থিতি ধরে হিসাব: :amount। ইচ্ছামতো বদলাতে পারেন।',
        adjusted: 'অগ্রিম থেকে কাটা (৳)', net: 'হাতে দিতে হবে', netZero: 'অগ্রিমেই পুরো বেতন হয়ে যাচ্ছে, হাতে কিছু দিতে হবে না।',
        amount: 'টাকার পরিমাণ (৳)', paidOn: 'টাকা দেওয়ার তারিখ', method: 'টাকা দেওয়ার মাধ্যম', note: 'নোট (ঐচ্ছিক)',
        confirmSalary: ':name-কে :amount বেতন লিখবেন?', confirmAdvance: ':name-কে :amount অগ্রিম লিখবেন?',
        bookNote: 'এখানে লিখলে খরচ ও ক্যাশবুকে নিজে থেকে উঠবে। আলাদা করে খরচ লিখবেন না।',
        saving: 'জমা হচ্ছে…', history: 'আগের হিসাব', noHistory: 'এখনো কোনো টাকা দেওয়া হয়নি।',
        job: 'পদ', joinedDate: 'যোগদানের তারিখ',
        advanceEntry: 'অগ্রিম', salaryEntry: 'বেতন', cancelled: 'বাতিল', cancel: 'বাতিল করুন', reason: 'বাতিলের কারণ', keep: 'রেখে দিন',
        ofSalary: 'বেতন', extra: 'বাড়তি', cut: 'কাটা', taken: 'অগ্রিম কাটা',
    },
    en: {
        title: 'Staff attendance and pay', add: 'Add a worker', attendance: 'Attendance', back: 'Workers',
        current: 'Working', gone: 'Left', empty: 'No workers have been added yet.', emptyGone: 'Nobody is on this list.',
        intro: 'Keep the names of the people you pay here. They do not need to sign in to the software.',
        name: 'Name', designation: 'Job title (optional)', phone: 'Mobile (optional)', salary: 'Monthly salary (BDT)', joined: 'Joining date (optional)', left: 'Date left',
        advanceLeft: 'Advance owing', thisMonth: 'This month’s salary', paid: 'Paid', unpaid: 'Not paid', action: 'Action', open: 'Salary and advance', edit: 'Edit',
        newTitle: 'New worker', editTitle: 'Worker details', markLeft: 'Has left', takeBack: 'Joined again',
        leftConfirm: 'Move this worker to those who left? Their records stay.',
        date: 'Date', showDay: 'Show day', allPresent: 'Everyone present', save: 'Save attendance', noWorkers: 'There are no workers for this day.',
        present: 'Present', absent: 'Absent', half: 'Half day', leave: 'Leave', none: 'Not marked', inMonth: 'This month',
        paySalary: 'Pay salary', giveAdvance: 'Give advance', month: 'For which month', monthPaid: 'This month’s salary has been paid.',
        gross: 'Salary for the month (BDT)', bonus: 'Extra or bonus (BDT)', deduction: 'Cut (BDT)', deductionHint: 'By the days missed: :amount. Change it as you like.',
        adjusted: 'Taken from the advance (BDT)', net: 'To hand over', netZero: 'The advance covers the whole salary, so nothing is handed over.',
        amount: 'Amount (BDT)', paidOn: 'Date of payment', method: 'Payment method', note: 'Note (optional)',
        confirmSalary: 'Record :amount salary for :name?', confirmAdvance: 'Record :amount advance for :name?',
        bookNote: 'What you record here goes into the expenses and the cashbook by itself. Do not write it again as an expense.',
        saving: 'Saving…', history: 'Past payments', noHistory: 'Nothing has been paid yet.',
        job: 'Job title', joinedDate: 'Joining date',
        advanceEntry: 'Advance', salaryEntry: 'Salary', cancelled: 'Cancelled', cancel: 'Cancel payment', reason: 'Reason for cancelling', keep: 'Keep it',
        ofSalary: 'Salary', extra: 'Extra', cut: 'Cut', taken: 'Advance taken out',
    },
};

/** A month as people say it, such as ডিসেম্বর ২০২৬. */
export function monthName(value: string, locale: 'bn' | 'en') {
    return new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { month: 'long', year: 'numeric', timeZone: 'Asia/Dhaka' })
        .format(new Date(value + 'T00:00:00+06:00'));
}
