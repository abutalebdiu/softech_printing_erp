<?php

return [
    'posted' => 'Expense recorded. Reference :number.',
    'reversed' => 'Expense :number is cancelled.',
    'branch_changed' => 'The selected branch has changed. Reopen the expense form for that branch.',
    'positive_amount' => 'Enter an expense amount greater than zero.',
    'changed_submission' => 'This submission already recorded a different expense. Open a new expense form.',
    'account_unavailable' => 'The shop cannot record this expense right now.',
    'fields' => ['branch_id' => 'branch', 'category' => 'expense category', 'description' => 'expense description', 'expense_date' => 'expense date',
        'amount' => 'amount spent', 'method' => 'payment method', 'idempotency_key' => 'expense submission', 'date' => 'cashbook date'],
];
