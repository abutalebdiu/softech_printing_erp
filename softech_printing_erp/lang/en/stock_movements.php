<?php

return [
    'issued' => 'Stock issue recorded.',
    'adjusted' => 'Stock updated to the counted quantity.',
    'no_difference' => 'The count matches the current stock.',
    'insufficient_stock' => 'Enter a quantity within the available stock for this branch.',
    'count_changed' => 'Stock changed after you opened this page. Check the current balance and count again.',
    'changed_submission' => 'This submission already recorded a different movement. Open a new stock form.',
    'quantity_limit' => 'The stock change exceeds the supported quantity for one movement.',
    'fields' => ['branch_id' => 'branch', 'action' => 'stock action', 'unit' => 'stock unit', 'quantity' => 'quantity',
        'reason' => 'reason', 'submission' => 'stock submission', 'revision' => 'stock version'],
];
