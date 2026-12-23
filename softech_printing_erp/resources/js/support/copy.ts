/** Words for the support pages, for the shop owner and for the platform team. */
export const supportCopy = {
    bn: {
        title: 'সহায়তা', intro: 'কোনো সমস্যা হলে বা কিছু জানতে চাইলে সহায়তা দলকে লিখুন। উত্তর এই পাতাতেই দেখা যাবে।',
        newRequest: 'নতুন অনুরোধ', formTitle: 'সহায়তা চান', subject: 'বিষয়', subjectHint: 'এক লাইনে সমস্যাটি লিখুন।', message: 'বিস্তারিত লিখুন',
        priority: 'কতটা জরুরি', normal: 'সাধারণ', urgent: 'জরুরি', urgentHint: 'কাজ আটকে গেলে বা টাকার সমস্যা হলে জরুরি বাছুন।',
        send: 'পাঠান', sending: 'পাঠানো হচ্ছে…', reply: 'উত্তর লিখুন', replyLabel: 'আপনার বার্তা', cancel: 'ফিরে যান', discard: 'পাঠানো ছাড়া বের হবেন?',
        close: 'অনুরোধ বন্ধ করুন', confirmClose: 'অনুরোধটি বন্ধ করবেন? বন্ধ করলে আর উত্তর দেওয়া যাবে না।',
        none: 'এখনো কোনো অনুরোধ নেই।', stateOpen: 'সহায়তা দলের উত্তরের অপেক্ষায়', stateAnswered: 'উত্তর এসেছে', stateClosed: 'বন্ধ',
        you: 'আপনি', team: 'সহায়তা দল', closedNote: 'এই অনুরোধ বন্ধ। নতুন সমস্যা হলে নতুন অনুরোধ খুলুন।', lastMessage: 'শেষ বার্তা', opened: 'খোলা হয়েছে',
        back: 'সব অনুরোধ', workspace: 'কাজের পাতায় ফিরুন',
        platformTitle: 'সহায়তার অনুরোধ', tabOpen: 'উত্তরের অপেক্ষায়', tabAnswered: 'উত্তর দেওয়া হয়েছে', tabClosed: 'বন্ধ', shop: 'দোকান', openedBy: 'খুলেছেন',
        assignedTo: 'দায়িত্বে', nobody: 'কেউ নেই', take: 'আমি নিচ্ছি', release: 'ছেড়ে দিন', makeUrgent: 'জরুরি করুন', makeNormal: 'সাধারণ করুন', mine: 'আপনি',
        viewShop: 'দোকানের তথ্য', noTickets: 'এই তালিকায় কোনো অনুরোধ নেই।', platformDiscard: 'উত্তর না পাঠিয়ে বের হবেন?',
    },
    en: {
        title: 'Help and support', intro: 'If something goes wrong or you need to ask a question, write to the support team. The answer will appear on this page.',
        newRequest: 'New request', formTitle: 'Ask for help', subject: 'Subject', subjectHint: 'Describe the problem in one line.', message: 'Details',
        priority: 'How urgent is it', normal: 'Normal', urgent: 'Urgent', urgentHint: 'Choose urgent if your work is stuck or there is a problem with money.',
        send: 'Send', sending: 'Sending…', reply: 'Write a reply', replyLabel: 'Your message', cancel: 'Back', discard: 'Leave without sending?',
        close: 'Close the request', confirmClose: 'Close this request? You will not be able to reply after it is closed.',
        none: 'There are no requests yet.', stateOpen: 'Waiting for the support team', stateAnswered: 'Answered', stateClosed: 'Closed',
        you: 'You', team: 'Support team', closedNote: 'This request is closed. Open a new request for a new problem.', lastMessage: 'Last message', opened: 'Opened',
        back: 'All requests', workspace: 'Back to workspace',
        platformTitle: 'Support requests', tabOpen: 'Waiting for an answer', tabAnswered: 'Answered', tabClosed: 'Closed', shop: 'Shop', openedBy: 'Opened by',
        assignedTo: 'Handled by', nobody: 'Nobody', take: 'I will take it', release: 'Let it go', makeUrgent: 'Mark urgent', makeNormal: 'Mark normal', mine: 'You',
        viewShop: 'Shop details', noTickets: 'There are no requests in this list.', platformDiscard: 'Leave without sending the reply?',
    },
};

export type TicketState = 'open' | 'answered' | 'closed';
export type TicketMessage = { id: number; body: string; created_at: string; from_platform: boolean; author: string | null };

export function stateLabel(copy: (typeof supportCopy)['bn'], state: TicketState): string {
    return state === 'open' ? copy.stateOpen : state === 'answered' ? copy.stateAnswered : copy.stateClosed;
}
