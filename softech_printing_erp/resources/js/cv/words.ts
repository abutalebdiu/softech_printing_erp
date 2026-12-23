import type { DocLang, Kind } from './model';

/**
 * The words printed on the document itself, in the language chosen for the document. They do not follow the language of
 * the page: a person can read this page in English and write a Bangla CV.
 */
export const docWords = {
    bn: {
        summary: 'সংক্ষিপ্ত পরিচিতি', summaryMarriage: 'নিজের সম্পর্কে ও প্রত্যাশা', summaryBiodata: 'অন্যান্য তথ্য',
        experience: 'কাজের অভিজ্ঞতা', education: 'শিক্ষাগত যোগ্যতা', skills: 'দক্ষতা', languages: 'ভাষা', extras: 'ব্যক্তিগত তথ্য',
        contact: 'যোগাযোগ', present: 'বর্তমান', biodata: 'বায়োডাটা', marriage: 'বিবাহের বায়োডাটা',
        phone: 'ফোন', email: 'ইমেইল', address: 'ঠিকানা', date: 'তারিখ', subject: 'বিষয়', enclosures: 'সংযুক্তি', closing: 'বিনীত,',
    },
    en: {
        summary: 'Summary', summaryMarriage: 'About me and expectations', summaryBiodata: 'Other details',
        experience: 'Work experience', education: 'Education', skills: 'Skills', languages: 'Languages', extras: 'Personal details',
        contact: 'Contact', present: 'Present', biodata: 'Biodata', marriage: 'Marriage biodata',
        phone: 'Phone', email: 'Email', address: 'Address', date: 'Date', subject: 'Subject', enclosures: 'Enclosures', closing: 'Yours sincerely,',
    },
};

/** The rows a new biodata starts with. The person fills in the values and may rename, remove or add rows. */
export const starterLabels = {
    bn: {
        biodata: ['জন্ম তারিখ', 'পিতার নাম', 'মাতার নাম', 'বৈবাহিক অবস্থা', 'ধর্ম', 'জাতীয়তা', 'জাতীয় পরিচয়পত্র নম্বর', 'রক্তের গ্রুপ', 'উচ্চতা'],
        marriage: ['জন্ম তারিখ ও বয়স', 'উচ্চতা', 'গায়ের রং', 'ধর্ম', 'বৈবাহিক অবস্থা', 'পিতার নাম ও পেশা', 'মাতার নাম ও পেশা', 'ভাইবোন', 'রক্তের গ্রুপ'],
    },
    en: {
        biodata: ['Date of birth', "Father's name", "Mother's name", 'Marital status', 'Religion', 'Nationality', 'National ID number', 'Blood group', 'Height'],
        marriage: ['Date of birth and age', 'Height', 'Complexion', 'Religion', 'Marital status', "Father's name and occupation", "Mother's name and occupation", 'Siblings', 'Blood group'],
    },
};

export function labelsFor(kind: Kind, lang: DocLang): string[] {
    return kind === 'biodata' || kind === 'marriage' ? starterLabels[lang][kind] : [];
}
