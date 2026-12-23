<?php

return [
    'quote_saved' => 'The quote is saved.',
    'rates_saved' => 'The prices are saved.',
    'rates_changed' => 'Someone else changed the prices in the meantime. Reopen this page and save again.',
    'prices_changed' => 'The prices changed in the meantime or the total did not match. Calculate again.',
    'no_rates' => 'This shop has not set its print prices yet.',
    'size_needs_rate' => 'Give a price for black and white or colour for this size, at least one.',
    'duplicate_gsm' => 'The same GSM cannot be given twice for one size.',
    'tiers_must_grow' => 'A higher page count needs a bigger discount than the step before, and the page counts must differ.',
    'not_offered' => [
        'size' => 'This size is not available.',
        'color' => 'This size has no price for this colour.',
        'gsm' => 'This size has no paper of this GSM.',
        'lamination' => 'This size has no such lamination.',
        'binding' => 'This binding is not available.',
    ],
    'fields' => [
        'size' => 'paper size', 'gsm' => 'GSM', 'color' => 'colour', 'duplex' => 'both sides', 'lamination' => 'lamination', 'binding' => 'binding',
        'pages' => 'pages', 'copies' => 'copies', 'urgent' => 'urgent', 'submission' => 'request', 'rate_version' => 'price version',
        'expected_total' => 'total', 'note' => 'note', 'version' => 'version', 'sizes' => 'paper sizes',
        'sizes.*.bw' => 'black and white price', 'sizes.*.color' => 'colour price', 'sizes.*.papers' => 'paper weights',
        'sizes.*.papers.*.gsm' => 'GSM', 'sizes.*.papers.*.price' => 'paper price', 'sizes.*.lamination.matt' => 'matt lamination price',
        'sizes.*.lamination.gloss' => 'gloss lamination price', 'binding' => 'binding', 'binding.*.name_bn' => 'binding name',
        'binding.*.name_en' => 'binding name in English', 'binding.*.price' => 'binding price', 'discounts' => 'quantity discounts',
        'discounts.*.min_sides' => 'pages', 'discounts.*.percent' => 'discount percent', 'minimum' => 'minimum charge',
        'urgent_percent' => 'urgent percent', 'urgent_flat' => 'urgent flat amount',
    ],
];
