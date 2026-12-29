<?php

return [
    'submitted' => 'Payment request recorded. Check its status below.',
    'approved' => 'Payment approved and the subscription term recorded.',
    'rejected' => 'Payment request rejected.',
    'pending_exists' => 'This shop already has a payment awaiting review.',
    'request_changed' => 'The previous request used different details. Reload and submit a new request.',
    'reference_used' => 'This transaction number has already been recorded.',
    'already_scheduled' => 'This shop already has a paid term scheduled.',
    'plan_unavailable' => 'This plan or price is no longer available. Refresh the plans and try again.',
    'amount_mismatch' => 'Enter the verified amount in BDT. It must match the full plan price.',
    'already_reviewed' => 'This payment already has a review decision.',
    'cannot_activate' => 'The shop or payment terms are no longer eligible for activation.',
    'capacity_exceeded' => 'This plan cannot cover the current branches and staff. Change the plan or reduce usage before continuing.',
    'fields' => [
        'plan_code' => 'plan',
        'reference' => 'transaction number',
        'wallet' => 'payment app',
        'sender_number' => 'sender number',
        'expected_amount' => 'plan amount',
        'idempotency_key' => 'request key',
        'confirmed_amount' => 'verified amount',
        'verified' => 'payment verification',
    ],
];
