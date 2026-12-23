<?php

namespace App;

/**
 * Starter templates (M08), kept in source control. A shop copies them into its own library; they are
 * samples to edit, not legal or official wording. Each one exists in Bangla and in English.
 *
 * @phpstan-type Field array{key: string, label: string, type: string, required: bool}
 * @phpstan-type Layout array{page: string, title: string, title_align: string, body: string}
 */
final class TemplatePresets
{
    /** @var array<string, array{bn: string, en: string}> */
    public const CATEGORIES = [
        'applications' => ['bn' => 'আবেদন', 'en' => 'Applications'],
        'letters' => ['bn' => 'চিঠি ও নোটিশ', 'en' => 'Letters and notices'],
        'education' => ['bn' => 'শিক্ষা', 'en' => 'Education'],
        'cards' => ['bn' => 'কার্ড', 'en' => 'Cards'],
    ];

    /**
     * @return list<array{code: string, category: string, type: string, title_bn: string, title_en: string, locale: string, fields: list<array<string, mixed>>, layout: array<string, string>}>
     */
    public static function all(): array
    {
        $presets = [];
        foreach (self::definitions() as $key => $definition) {
            foreach (['bn', 'en'] as $locale) {
                $content = $definition[$locale];
                $presets[] = [
                    'code' => 'starter-'.$key.'-'.$locale,
                    'category' => $definition['category'],
                    'type' => $definition['type'],
                    'title_bn' => $locale === 'bn' ? $definition['title_bn'] : $definition['title_bn'].' (ইংরেজি)',
                    'title_en' => $locale === 'bn' ? $definition['title_en'].' (Bangla)' : $definition['title_en'],
                    'locale' => $locale,
                    'fields' => $content['fields'],
                    'layout' => [
                        'page' => $definition['page'], 'title' => $content['title'] ?? '',
                        'title_align' => $content['align'] ?? 'left', 'body' => $content['body'],
                    ],
                ];
            }
        }

        return $presets;
    }

    /** @return array<string, mixed> */
    private static function definitions(): array
    {
        $f = fn (string $key, string $label, string $type = 'text', bool $required = true): array => [
            'key' => $key, 'label' => $label, 'type' => $type, 'required' => $required,
        ];

        return [
            'application-general' => [
                'category' => 'applications', 'type' => 'application', 'page' => 'a4',
                'title_bn' => 'সাধারণ আবেদন', 'title_en' => 'General application',
                'bn' => [
                    'fields' => [
                        $f('to_title', 'প্রাপকের পদবি'), $f('to_org', 'প্রতিষ্ঠানের নাম'), $f('subject', 'বিষয়'),
                        $f('details', 'আবেদনের বিবরণ', 'textarea'), $f('applicant', 'আবেদনকারীর নাম'),
                        $f('address', 'ঠিকানা', 'text', false), $f('date', 'তারিখ', 'date'),
                    ],
                    'body' => "বরাবর,\n{{to_title}}\n{{to_org}}\n\nবিষয়: {{subject}}\n\nজনাব,\nসবিনয় নিবেদন এই যে, {{details}}\n\nঅতএব, মহোদয়ের নিকট বিনীত প্রার্থনা, বিষয়টি সদয় বিবেচনা করে প্রয়োজনীয় ব্যবস্থা গ্রহণ করতে আজ্ঞা হয়।\n\nতারিখ: {{date}}\n\nবিনীত নিবেদক,\n{{applicant}}\n{{address}}",
                ],
                'en' => [
                    'fields' => [
                        $f('to_title', 'Recipient title'), $f('to_org', 'Organisation'), $f('subject', 'Subject'),
                        $f('details', 'Details of the request', 'textarea'), $f('applicant', 'Applicant name'),
                        $f('address', 'Address', 'text', false), $f('date', 'Date', 'date'),
                    ],
                    'body' => "To,\n{{to_title}}\n{{to_org}}\n\nSubject: {{subject}}\n\nDear Sir or Madam,\nI respectfully state that {{details}}\n\nI therefore request you to kindly consider this matter and take the necessary action.\n\nDate: {{date}}\n\nYours faithfully,\n{{applicant}}\n{{address}}",
                ],
            ],
            'application-leave' => [
                'category' => 'applications', 'type' => 'application', 'page' => 'a4',
                'title_bn' => 'ছুটির আবেদন', 'title_en' => 'Leave application',
                'bn' => [
                    'fields' => [
                        $f('to_title', 'প্রাপকের পদবি'), $f('institution', 'প্রতিষ্ঠানের নাম'), $f('days', 'ছুটির দিন', 'number'),
                        $f('from_date', 'ছুটি শুরুর তারিখ', 'date'), $f('reason', 'ছুটির কারণ'), $f('applicant', 'আবেদনকারীর নাম'),
                        $f('class_or_post', 'শ্রেণি বা পদবি', 'text', false), $f('date', 'আবেদনের তারিখ', 'date'),
                    ],
                    'body' => "বরাবর,\n{{to_title}}\n{{institution}}\n\nবিষয়: {{days}} দিনের ছুটির আবেদন।\n\nজনাব,\nসবিনয় নিবেদন এই যে, আমার ছুটির কারণ: {{reason}}। তাই আমি {{from_date}} তারিখ থেকে {{days}} দিনের ছুটি প্রার্থনা করছি।\n\nঅতএব, মহোদয় অনুগ্রহপূর্বক আমাকে উক্ত সময়ের জন্য ছুটি মঞ্জুর করতে আজ্ঞা হয়।\n\nতারিখ: {{date}}\n\nবিনীত,\n{{applicant}}\n{{class_or_post}}",
                ],
                'en' => [
                    'fields' => [
                        $f('to_title', 'Recipient title'), $f('institution', 'Organisation'), $f('days', 'Days of leave', 'number'),
                        $f('from_date', 'First day of leave', 'date'), $f('reason', 'Reason'), $f('applicant', 'Applicant name'),
                        $f('class_or_post', 'Class or position', 'text', false), $f('date', 'Date of application', 'date'),
                    ],
                    'body' => "To,\n{{to_title}}\n{{institution}}\n\nSubject: Application for {{days}} days of leave\n\nDear Sir or Madam,\nI respectfully request leave for {{days}} days starting {{from_date}}. The reason is: {{reason}}.\n\nI therefore request you to kindly grant me leave for this period.\n\nDate: {{date}}\n\nYours faithfully,\n{{applicant}}\n{{class_or_post}}",
                ],
            ],
            'letter-general' => [
                'category' => 'letters', 'type' => 'letter', 'page' => 'a4',
                'title_bn' => 'সাধারণ চিঠি', 'title_en' => 'General letter',
                'bn' => [
                    'fields' => [
                        $f('date', 'তারিখ', 'date'), $f('recipient', 'প্রাপকের নাম ও ঠিকানা', 'textarea'), $f('subject', 'বিষয়'),
                        $f('message', 'চিঠির বক্তব্য', 'textarea'), $f('sender', 'প্রেরকের নাম'), $f('sender_details', 'পদবি বা ঠিকানা', 'text', false),
                    ],
                    'body' => "{{date}}\n\nপ্রতি,\n{{recipient}}\n\nবিষয়: {{subject}}\n\nজনাব,\n{{message}}\n\nধন্যবাদান্তে,\n{{sender}}\n{{sender_details}}",
                ],
                'en' => [
                    'fields' => [
                        $f('date', 'Date', 'date'), $f('recipient', 'Recipient name and address', 'textarea'), $f('subject', 'Subject'),
                        $f('message', 'Message', 'textarea'), $f('sender', 'Sender name'), $f('sender_details', 'Position or address', 'text', false),
                    ],
                    'body' => "{{date}}\n\nTo,\n{{recipient}}\n\nSubject: {{subject}}\n\nDear Sir or Madam,\n{{message}}\n\nSincerely,\n{{sender}}\n{{sender_details}}",
                ],
            ],
            'notice-general' => [
                'category' => 'letters', 'type' => 'notice', 'page' => 'a4',
                'title_bn' => 'নোটিশ', 'title_en' => 'Notice',
                'bn' => [
                    'title' => 'নোটিশ', 'align' => 'center',
                    'fields' => [
                        $f('issuer', 'প্রতিষ্ঠানের নাম'), $f('date', 'তারিখ', 'date'), $f('subject', 'নোটিশের বিষয়'),
                        $f('details', 'বিবরণ', 'textarea'), $f('signer', 'স্বাক্ষরকারীর নাম'), $f('designation', 'পদবি', 'text', false),
                    ],
                    'body' => "{{issuer}}\n\nতারিখ: {{date}}\n\nবিষয়: {{subject}}\n\n{{details}}\n\n(স্বাক্ষর)\n{{signer}}\n{{designation}}",
                ],
                'en' => [
                    'title' => 'Notice', 'align' => 'center',
                    'fields' => [
                        $f('issuer', 'Organisation'), $f('date', 'Date', 'date'), $f('subject', 'Subject of the notice'),
                        $f('details', 'Details', 'textarea'), $f('signer', 'Name of the signatory'), $f('designation', 'Position', 'text', false),
                    ],
                    'body' => "{{issuer}}\n\nDate: {{date}}\n\nSubject: {{subject}}\n\n{{details}}\n\n(Signature)\n{{signer}}\n{{designation}}",
                ],
            ],
            'letterhead' => [
                'category' => 'letters', 'type' => 'letterhead', 'page' => 'a4',
                'title_bn' => 'লেটারহেড', 'title_en' => 'Letterhead',
                'bn' => [
                    'title' => '{{org_name}}', 'align' => 'center',
                    'fields' => [$f('org_name', 'প্রতিষ্ঠানের নাম'), $f('address', 'ঠিকানা'), $f('phone', 'ফোন', 'text', false), $f('email', 'ইমেইল', 'text', false)],
                    'body' => "{{address}}\nফোন: {{phone}} | ইমেইল: {{email}}",
                ],
                'en' => [
                    'title' => '{{org_name}}', 'align' => 'center',
                    'fields' => [$f('org_name', 'Organisation name'), $f('address', 'Address'), $f('phone', 'Phone', 'text', false), $f('email', 'Email', 'text', false)],
                    'body' => "{{address}}\nPhone: {{phone}} | Email: {{email}}",
                ],
            ],
            'assignment-cover' => [
                'category' => 'education', 'type' => 'assignment_cover', 'page' => 'a4',
                'title_bn' => 'অ্যাসাইনমেন্ট কভার পেজ', 'title_en' => 'Assignment cover page',
                'bn' => [
                    'title' => 'অ্যাসাইনমেন্ট', 'align' => 'center',
                    'fields' => [
                        $f('institution', 'প্রতিষ্ঠানের নাম'), $f('department', 'বিভাগ', 'text', false), $f('course_title', 'কোর্সের নাম'),
                        $f('course_code', 'কোর্স কোড', 'text', false), $f('assignment_title', 'অ্যাসাইনমেন্টের বিষয়'), $f('student_name', 'শিক্ষার্থীর নাম'),
                        $f('student_id', 'আইডি বা রোল', 'text', false), $f('submitted_to', 'যাঁর কাছে জমা'), $f('submit_date', 'জমার তারিখ', 'date'),
                    ],
                    'body' => "প্রতিষ্ঠান: {{institution}}\nবিভাগ: {{department}}\n\nকোর্সের নাম: {{course_title}}\nকোর্স কোড: {{course_code}}\n\nবিষয়: {{assignment_title}}\n\nজমাদানকারী\nনাম: {{student_name}}\nআইডি: {{student_id}}\n\nজমা দেওয়া হলো: {{submitted_to}}\nজমার তারিখ: {{submit_date}}",
                ],
                'en' => [
                    'title' => 'Assignment', 'align' => 'center',
                    'fields' => [
                        $f('institution', 'Institution'), $f('department', 'Department', 'text', false), $f('course_title', 'Course title'),
                        $f('course_code', 'Course code', 'text', false), $f('assignment_title', 'Assignment topic'), $f('student_name', 'Student name'),
                        $f('student_id', 'Student ID or roll', 'text', false), $f('submitted_to', 'Submitted to'), $f('submit_date', 'Date of submission', 'date'),
                    ],
                    'body' => "Institution: {{institution}}\nDepartment: {{department}}\n\nCourse title: {{course_title}}\nCourse code: {{course_code}}\n\nTopic: {{assignment_title}}\n\nSubmitted by\nName: {{student_name}}\nID: {{student_id}}\n\nSubmitted to: {{submitted_to}}\nDate of submission: {{submit_date}}",
                ],
            ],
            'admit-card' => [
                'category' => 'education', 'type' => 'admit_card', 'page' => 'a5',
                'title_bn' => 'প্রবেশপত্র', 'title_en' => 'Admit card',
                'bn' => [
                    'title' => 'প্রবেশপত্র', 'align' => 'center',
                    'fields' => [
                        $f('institution', 'প্রতিষ্ঠানের নাম'), $f('exam_name', 'পরীক্ষার নাম'), $f('student_name', 'পরীক্ষার্থীর নাম'),
                        $f('class_name', 'শ্রেণি', 'text', false), $f('roll', 'রোল নম্বর'), $f('exam_date', 'পরীক্ষার তারিখ', 'date'), $f('center', 'পরীক্ষাকেন্দ্র', 'text', false),
                    ],
                    'body' => "{{institution}}\n{{exam_name}}\n\nপরীক্ষার্থীর নাম: {{student_name}}\nশ্রেণি: {{class_name}}\nরোল নম্বর: {{roll}}\n\nপরীক্ষার তারিখ: {{exam_date}}\nকেন্দ্র: {{center}}\n\nপরীক্ষা নিয়ন্ত্রকের স্বাক্ষর",
                ],
                'en' => [
                    'title' => 'Admit card', 'align' => 'center',
                    'fields' => [
                        $f('institution', 'Institution'), $f('exam_name', 'Name of the exam'), $f('student_name', 'Candidate name'),
                        $f('class_name', 'Class', 'text', false), $f('roll', 'Roll number'), $f('exam_date', 'Exam date', 'date'), $f('center', 'Exam centre', 'text', false),
                    ],
                    'body' => "{{institution}}\n{{exam_name}}\n\nCandidate: {{student_name}}\nClass: {{class_name}}\nRoll number: {{roll}}\n\nExam date: {{exam_date}}\nCentre: {{center}}\n\nController of examinations",
                ],
            ],
            'visiting-card' => [
                'category' => 'cards', 'type' => 'visiting_card', 'page' => 'card',
                'title_bn' => 'ভিজিটিং কার্ড', 'title_en' => 'Visiting card',
                'bn' => [
                    'title' => '{{name}}',
                    'fields' => [
                        $f('name', 'নাম'), $f('designation', 'পদবি', 'text', false), $f('org', 'প্রতিষ্ঠান', 'text', false),
                        $f('phone', 'মোবাইল'), $f('email', 'ইমেইল', 'text', false), $f('address', 'ঠিকানা', 'text', false),
                    ],
                    'body' => "{{designation}}\n{{org}}\n\nমোবাইল: {{phone}}\nইমেইল: {{email}}\n{{address}}",
                ],
                'en' => [
                    'title' => '{{name}}',
                    'fields' => [
                        $f('name', 'Name'), $f('designation', 'Position', 'text', false), $f('org', 'Organisation', 'text', false),
                        $f('phone', 'Mobile'), $f('email', 'Email', 'text', false), $f('address', 'Address', 'text', false),
                    ],
                    'body' => "{{designation}}\n{{org}}\n\nMobile: {{phone}}\nEmail: {{email}}\n{{address}}",
                ],
            ],
        ];
    }
}
