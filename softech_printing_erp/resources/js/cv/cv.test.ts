import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addVersion, blankDoc, checkKeywords, docText, keywordsOf, layoutsOf, LIMITS, parse, sampleBody, sectionsOf, serialize, switchKind, switchLang, usesPhoto, type Doc } from './model.ts';

const filled = (): Doc => ({
    ...blankDoc('cv', 'en', []),
    person: { name: 'Rahim Uddin', headline: 'Graphic designer', phone: '01700000000', email: 'rahim@example.test', address: 'Dhaka', photo: null },
    summary: 'Designer with Photoshop and Illustrator skills.',
    experience: [{ title: 'Designer', place: 'Print House', from: '2021', to: '2024', details: 'Banners and flex' }],
    skills: 'Photoshop\nCorelDRAW',
});

test('a new document starts empty, with the biodata rows only for the kinds that use them', () => {
    const cv = blankDoc('cv', 'en', ['Height']);
    assert.deepEqual([cv.experience, cv.education, cv.extras], [[], [], []]);
    assert.equal(cv.person.photo, null);
    assert.deepEqual(blankDoc('biodata', 'bn', ['উচ্চতা', 'ধর্ম']).extras, [{ label: 'উচ্চতা', value: '' }, { label: 'ধর্ম', value: '' }]);
    assert.equal(blankDoc('marriage', 'en', ['Height']).extras.length, 1);
    assert.equal(blankDoc('ats', 'en').layout, 'compact', 'an ATS document starts in the plain layout');
    assert.equal(blankDoc('cover', 'en', ['Height']).extras.length, 0);
});

test('each kind shows its own sections, and only some kinds take a photo', () => {
    assert.deepEqual(sectionsOf('cover'), ['person', 'letter']);
    assert.ok(sectionsOf('cv').includes('experience') && !sectionsOf('cv').includes('letter'));
    assert.ok(!sectionsOf('ats').includes('extras'));
    assert.deepEqual((['cv', 'ats', 'biodata', 'marriage', 'cover', 'application'] as const).map(usesPhoto), [true, false, true, true, false, false]);
});

test('the keywords of a job description are its repeated meaningful words', () => {
    const description = 'We are looking for a Graphic Designer. The designer will use Photoshop and Illustrator, and design banners. Photoshop is a must. 2024 5 years';
    const words = keywordsOf(description);
    assert.deepEqual(words.slice(0, 2), ['designer', 'photoshop'], 'both appear twice, so the one met first comes first');
    assert.equal(keywordsOf('rare rare rare common common once')[0], 'rare', 'the most repeated word comes first');
    assert.ok(words.includes('illustrator') && words.includes('banners'));
    for (const skipped of ['the', 'and', 'for', 'are', 'will', '2024', 'a', 'is']) assert.ok(!words.includes(skipped), skipped);
    assert.equal(new Set(words).size, words.length, 'no word twice');
    assert.equal(keywordsOf('word '.repeat(5) + Array.from({ length: 60 }, (_, index) => `term${index}`).join(' ')).length, LIMITS.keywords);
    assert.deepEqual(keywordsOf(''), []);
});

test('Bangla job descriptions give Bangla keywords without the common joining words', () => {
    const words = keywordsOf('গ্রাফিক ডিজাইনার চাই। ফটোশপ জানা থাকতে হবে এবং ফটোশপ ও ইলাস্ট্রেটর দিয়ে কাজ করতে পারেন এমন প্রার্থী');
    assert.equal(words[0], 'ফটোশপ');
    assert.ok(words.includes('ডিজাইনার') && words.includes('ইলাস্ট্রেটর'));
    assert.ok(!words.includes('এবং') && !words.includes('থাকতে') && !words.includes('ও'));
});

test('the checklist separates what the document already says from what it lacks', () => {
    const result = checkKeywords(['photoshop', 'illustrator', 'designer', 'indesign'], filled());
    assert.deepEqual(result, { found: ['photoshop', 'illustrator', 'designer'], missing: ['indesign'] });
    assert.deepEqual(checkKeywords(['corel'], filled()).found, ['corel'], 'a part of a longer word counts, so that Bangla endings do not hide a match');
    assert.deepEqual(checkKeywords(['photoshop'], blankDoc('cv', 'en')), { found: [], missing: ['photoshop'] });
});

test('the text of a document is everything a reader would see', () => {
    const text = docText(filled());
    for (const part of ['Rahim Uddin', 'Graphic designer', '01700000000', 'Photoshop and Illustrator', 'Print House', 'Banners and flex', 'CorelDRAW']) assert.ok(text.includes(part), part);
});

test('a saved file opens again as the same document', () => {
    const doc = { ...filled(), kind: 'marriage' as const, lang: 'bn' as const, extras: [{ label: 'উচ্চতা', value: '৫ ফুট ৮ ইঞ্চি' }], summary: 'প্রত্যাশা' };
    assert.deepEqual(parse(serialize(doc)), doc);
    const withPhoto = { ...doc, person: { ...doc.person, photo: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==' } };
    assert.deepEqual(parse(serialize(withPhoto)), withPhoto);
});

test('a file that is not ours, or is out of shape or size, is refused', () => {
    const good = JSON.parse(serialize(filled()));
    const bad = (change: (copy: Record<string, any>) => void) => {
        const copy = structuredClone(good);
        change(copy);

        return parse(JSON.stringify(copy));
    };
    assert.equal(parse('not json'), null);
    assert.equal(parse('[]'), null);
    assert.equal(parse('{}'), null);
    assert.equal(bad((file) => { file.format = 'other'; }), null);
    assert.equal(bad((file) => { file.version = 2; }), null);
    assert.equal(bad((file) => { file.doc.kind = 'poster'; }), null);
    assert.equal(bad((file) => { file.doc.layout = 'fancy'; }), null);
    assert.equal(bad((file) => { file.doc.person.name = 5; }), null);
    assert.equal(bad((file) => { file.doc.summary = 'x'.repeat(LIMITS.text + 1); }), null);
    assert.equal(bad((file) => { file.doc.experience = Array.from({ length: LIMITS.entries + 1 }, () => file.doc.experience[0]); }), null);
    assert.equal(bad((file) => { file.doc.experience = 'many'; }), null);
    assert.equal(bad((file) => { file.doc.extras = [{ label: 'a' }]; }), null);
    assert.equal(bad((file) => { file.doc.person.photo = 'javascript:alert(1)'; }), null);
    assert.equal(bad((file) => { file.doc.person.photo = 'data:image/svg+xml;base64,PHN2Zz4='; }), null);
    assert.equal(bad((file) => { file.doc.person.photo = 'data:image/jpeg;base64,' + 'A'.repeat(LIMITS.photo); }), null);
    assert.equal(bad((file) => { delete file.doc.letter; }), null);
    assert.ok(bad(() => undefined) !== null, 'the unchanged copy still opens');
});

test('only the newest ten versions are kept, newest first, and a saved version does not change with the document', () => {
    let versions = addVersion([], filled(), 1);
    const doc = filled();
    versions = addVersion(versions, doc, 2);
    doc.person.name = 'Changed later';
    assert.equal(versions[0].doc.person.name, 'Rahim Uddin');
    for (let at = 3; at <= 14; at++) versions = addVersion(versions, filled(), at);
    assert.equal(versions.length, LIMITS.versions);
    assert.deepEqual([versions[0].savedAt, versions[9].savedAt], [14, 5]);
    assert.equal(new Set(versions.map((version) => version.id)).size, 10, 'every version has its own number');
});

test('a sample letter names the position in the language of the document', () => {
    assert.match(sampleBody('application', 'en', 'Sales Officer'), /post of Sales Officer/);
    assert.match(sampleBody('cover', 'en', ''), /\[position\]/);
    assert.match(sampleBody('application', 'bn', 'বিক্রয় কর্মকর্তা'), /বিক্রয় কর্মকর্তা পদে/);
    assert.match(sampleBody('cover', 'bn', ''), /\[পদের নাম\]/);
});

test('only a CV has a side column, and a letter has one layout', () => {
    assert.deepEqual(layoutsOf('cv'), ['classic', 'modern', 'compact']);
    assert.deepEqual(layoutsOf('ats'), ['classic', 'compact']);
    assert.deepEqual(layoutsOf('marriage'), ['classic', 'compact']);
    assert.deepEqual(layoutsOf('cover'), ['classic']);
    assert.deepEqual(layoutsOf('application'), ['classic']);
});

test('moving to another kind keeps what was typed and fixes what the new kind cannot show', () => {
    const modern = { ...filled(), layout: 'modern' as const };
    const biodata = switchKind(modern, 'biodata', ['Height', 'Religion']);
    assert.equal(biodata.layout, 'classic', 'a biodata has no side column');
    assert.deepEqual(biodata.extras, [{ label: 'Height', value: '' }, { label: 'Religion', value: '' }]);
    assert.equal(biodata.person.name, 'Rahim Uddin');
    assert.equal(biodata.experience.length, 1);

    const typed = { ...biodata, extras: [{ label: 'Height', value: '5 ft 8 in' }, { label: 'Religion', value: '' }] };
    assert.deepEqual(switchKind(typed, 'cv', []).extras, typed.extras, 'rows with a value are never thrown away');
    assert.deepEqual(switchKind(biodata, 'cover', ['Height']).extras, [], 'empty starting rows go when the kind has none');
    assert.equal(switchKind({ ...filled(), layout: 'modern' as const }, 'ats', []).layout, 'compact');
    assert.equal(switchKind(filled(), 'ats', []).layout, 'classic', 'a layout the new kind can show is kept');
});

test('changing the document language renames only the starting rows that were not touched', () => {
    const en = ['Height', 'Religion', 'Blood group'];
    const bn = ['উচ্চতা', 'ধর্ম', 'রক্তের গ্রুপ'];
    const doc: Doc = { ...blankDoc('biodata', 'en', en), extras: [{ label: 'Height', value: '' }, { label: 'My faith', value: 'x' }, { label: 'Blood group', value: '' }, { label: 'Hobby', value: 'Reading' }] };
    const changed = switchLang(doc, 'bn', en, bn);
    assert.equal(changed.lang, 'bn');
    assert.deepEqual(changed.extras.map((extra) => extra.label), ['উচ্চতা', 'My faith', 'রক্তের গ্রুপ', 'Hobby'], 'a row the person renamed or added keeps its name');
    assert.deepEqual(switchLang(doc, 'bn', [], []).extras, doc.extras);
});

test('a saved file carries a photo only when the kind shows one', () => {
    const photo = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
    const withPhoto = { ...filled(), person: { ...filled().person, photo } };
    assert.equal(parse(serialize(withPhoto))?.person.photo, photo);
    assert.equal(parse(serialize({ ...withPhoto, kind: 'ats' }))?.person.photo, null);
    assert.equal(withPhoto.person.photo, photo, 'the document in memory is not changed');
});
