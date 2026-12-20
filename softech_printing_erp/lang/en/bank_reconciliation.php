<?php

return [
    'matched' => 'Bank transfer matched to the statement.',
    'reference_mismatch' => 'The statement reference must match the recorded transfer reference.',
    'amount_mismatch' => 'The statement amount must match the recorded transfer amount.',
    'direction_mismatch' => 'The direction on the statement differs from the recorded transfer.',
    'already_confirmed' => 'This transfer has already been matched using a different statement date.',
    'fields' => ['reference' => 'statement reference', 'amount' => 'statement amount', 'direction' => 'transfer direction', 'statement_date' => 'statement date'],
];
