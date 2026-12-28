<?php

return [
    'positive_quantity' => 'Enter a quantity greater than zero.',
    'branch_changed' => 'The branch changed. Open a new sale from the selected branch.',
    'changed_submission' => 'This submission already issued a different invoice. Open a new sale to continue.',
    'quote_changed' => 'The service price or unit changed. Remove this line, search for the service, and add it again.',
    'name_required' => 'Say what each line is for.',
    'fields' => ['items.*.quoted_unit' => 'billing unit', 'items.*.quoted_price' => 'rate', 'items.*.label' => 'name'],
];
