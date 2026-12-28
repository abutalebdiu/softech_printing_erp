import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasOtherScript, toBijoy, toUnicode } from './bijoy.ts';

/** Each pair was compared on screen: the first drawn in SutonnyMJ, the second in a Unicode font. */
const pairs: [string, string][] = [
    ['Avwg', 'আমি'], ['evsjv‡`k', 'বাংলাদেশ'], ['†mvbvi', 'সোনার'], ['†`Š', 'দৌ'], ['‰ekvL', 'বৈশাখ'],
    // The reph is drawn after its letter and before a য-ফলা.
    ['Kg©', 'কর্ম'], ['wb‡`©k', 'নির্দেশ'], ['mvwK©U', 'সার্কিট'], ['m~h©', 'সূর্য'], ['‰`N©¨', 'দৈর্ঘ্য'],
    // Signs under a letter.
    ['MÖvg', 'গ্রাম'], ['wcÖq', 'প্রিয়'], ['eªZ', 'ব্রত'], ['b«', 'ন্র'], ['µq', 'ক্রয়'], ['K¬vm', 'ক্লাস'], ['cøvw÷K', 'প্লাস্টিক'],
    ['wek¦', 'বিশ্ব'], ['^', '্ব'], ['Rb¥', 'জন্ম'], ['AvZ¥v', 'আত্মা'], ['cÖkœ', 'প্রশ্ন'], ['mœvb', 'স্নান'],
    // Vowel signs that take a shape of their own.
    ['cyKzi', 'পুকুর'], ['iæwU', 'রুটি'], ['iƒc', 'রূপ'], ['¸iæ', 'গুরু'], ['ïiæ', 'শুরু'], ['ûgwK', 'হুমকি'], ['ü`q', 'হৃদয়'],
    ['wKšÍæ', 'কিন্তু'], ['¯‘wZ', 'স্তুতি'], ['kÖæwZ', 'শ্রুতি'],
    // Half letters and conjuncts.
    ['my›`i', 'সুন্দর'], ['kvšÍ', 'শান্ত'], ['gš¿', 'মন্ত্র'], ['¯¿x', 'স্ত্রী'], ['Av¯’v', 'আস্থা'], ['¯‹zj', 'স্কুল'],
    ['wmßv', 'সিপ্তা'], ['Kw¤cDUvi', 'কম্পিউটার'], ['¯^cœ', 'স্বপ্ন'], ['D”Pvi', 'উচ্চার'], ['A™¢yZ', 'অদ্ভুত'],
    ['wk¶v', 'শিক্ষা'], ['weÁvb', 'বিজ্ঞান'], ['j²x', 'লক্ষ্মী'], ['Avãyj', 'আব্দুল'], ['AveŸv', 'আব্বা'], ['Lo&M', 'খড়্গ'],
    // Words that start with a vowel and take a য-ফলা, and র with য-ফলা.
    ['A¨vc', 'অ্যাপ'], ['i¨ve', 'র‍্যাব'], ['nVvr', 'হঠাৎ'], ['`ytL', 'দুঃখ'], ['Pvu`', 'চাঁদ'],
    // Numbers and marks.
    ['$50 gvÎ|', '৳৫০ মাত্র।'], ['ÒKÓ ÔLÕ', '“ক” ‘খ’'], ['(K) M\\', '(ক) গ॥'],
];

test('Bijoy text reads as Unicode', () => {
    for (const [bijoy, unicode] of pairs) {
        assert.equal(toUnicode(bijoy), unicode.normalize('NFC'), bijoy);
    }
});

test('Unicode text is written the way Bijoy draws it', () => {
    for (const [bijoy, unicode] of pairs.filter(([, unicode]) => unicode !== '্ব')) {
        assert.equal(toBijoy(unicode), bijoy, unicode);
    }
});

test('a long list of words comes back unchanged after both conversions', () => {
    const words = `ক্রয় দ্রুত ফ্রি ম্রিয়মাণ হ্রদ সহস্র ত্রুটি ভ্রু ক্রুদ্ধ গ্রীষ্ম পূর্ব বর্তমান কৃষক মৃত্যু স্মৃতি পৃথিবী বিশ্বাস স্বাধীন ধ্বনি জ্বর
        দ্বার অন্ন পদ্মা ব্রাহ্মণ যুগ্ম কল্যাণ উল্কা ফাল্গুন উল্টো বল্লম গুল্ম যত্ন অগ্নি বিঘ্ন শুক্ল ব্লক অম্ল শ্লোক স্লিপ ফ্ল্যাট হ্লাদ অঙ্ক শঙ্খ অঙ্গ
        সঙ্ঘ উচ্ছ্বাস লজ্জা উজ্জ্বল অঞ্চল বাঞ্ছা গঞ্জ ঝঞ্ঝা ঘণ্টা কণ্ঠ কাণ্ড বিষণ্ণ পুণ্য অপরাহ্ণ কৃষ্ণ তীক্ষ্ণ গ্রন্থ অন্ধ কেন্দ্র সন্ধ্যা আন্টি
        ইন্ডিয়া ইন্ট্রো সান্ত্বনা উদ্গম উদ্ঘাটন উদ্দেশ্য শুদ্ধ দ্বিতীয় পদ্ম বিদ্যা ভদ্র উদ্ভ্রান্ত সম্বল আরম্ভ সম্ভ্রম সম্মান নম্ন কম্প্রেস ষ্টেশন কষ্ট
        শ্রেষ্ঠ পুষ্প নিষ্ফল শুষ্ক রাষ্ট্র স্খলন স্টোর স্ট্রিট স্তর স্পষ্ট স্প্রিং স্ফটিক স্ক্রিন স্ট্যাম্প শক্ত রিক্শা অক্সিজেন রুক্মিণী ডক্টর মগ্ন বাগ্দান দগ্ধ
        আড্ডা চট্টগ্রাম পত্তন উত্থান পত্রিকা তত্ত্ব গুপ্ত সেপ্টেম্বর পাপ্পু লিপ্সা কব্জি শব্দ লব্ধ অব্যয় চিহ্ন আহ্বান আহ্লাদ হ্যাঁ ওঁ কাঁঠাল এ্যাড উৎসব রং বই মৌ
        আষাঢ় ভোর বৌ ক্‌ষ ১২৩৪৫৬৭৮৯০`.split(/\s+/);
    for (const word of words) {
        assert.equal(toUnicode(toBijoy(word)), word.normalize('NFC'), `${word} -> ${toBijoy(word)}`);
    }
});

test('other ways of writing the same letters give the same result', () => {
    // য়, ড় and ঢ় as one code point or two, ো in two parts, and ৎ written with a joiner.
    assert.equal(toBijoy('\u09DF \u09DC \u09DD'), 'q o p');
    assert.equal(toBijoy('\u09AF\u09BC \u09A1\u09BC \u09A2\u09BC'), 'q o p');
    assert.equal(toBijoy('ক\u09C7\u09BE'), toBijoy('কো'));
    assert.equal(toBijoy('হঠাত্\u200D'), 'nVvr');
    // A reph typed after the য-ফলা or after the vowel sign is read all the same.
    assert.equal(toUnicode('‰`N¨©'), 'দৈর্ঘ্য');
    assert.equal(toUnicode('Kgx©'), toUnicode('Kg©x'));
    // A second shape of প that some texts use after a half ম.
    assert.equal(toUnicode('¤ú'), 'ম্প');
    // Text that was read byte by byte has Windows-1252 values where the shapes should be.
    assert.equal(toUnicode('\u0086`k \u0095K'), toUnicode('†`k •K'));
});

test('signs that a Bijoy font would draw as letters are replaced', () => {
    assert.equal(toBijoy('ক… খ–গ © ½'), 'K... L-M (c) 1/2');
    assert.equal(toBijoy('ক—খ'), 'KÑL');
});

test('text that is not Bangla is left alone, and reported for the warning', () => {
    assert.equal(toUnicode(''), '');
    assert.equal(toBijoy(''), '');
    assert.equal(toBijoy('A4'), 'A4');
    assert.equal(hasOtherScript('মাপ A4'), true);
    assert.equal(hasOtherScript('২০২৬ সালের হিসাব (১)।'), false);
    assert.equal(toUnicode('আগে থেকেই ইউনিকোড'), 'আগে থেকেই ইউনিকোড'.normalize('NFC'));
});
