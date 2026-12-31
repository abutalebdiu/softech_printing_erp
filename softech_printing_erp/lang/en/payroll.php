<?php

return [
    'employee_saved' => 'The worker was saved.',
    'marked_left' => 'The worker was moved to those who left.',
    'taken_back' => 'The worker is back on the list.',
    'attendance_saved' => 'Attendance saved.',
    'advance_given' => 'The advance is recorded, in the expenses and the cashbook too.',
    'salary_paid' => 'The salary is recorded, in the expenses and the cashbook too.',
    'cancelled' => 'The payment was cancelled.',
    'reason_needed' => 'Write why it is cancelled.',
    'positive_amount' => 'Enter an amount above zero.',
    'has_left' => 'A worker who has left cannot be given an advance.',
    'month_paid' => 'This month’s salary is already recorded. If it is wrong, cancel it first.',
    'nothing_earned' => 'Nothing is left to pay after the cut.',
    'adjusted_more_than_salary' => 'No more advance can be taken out than the salary.',
    'adjusted_more_than_advance' => 'No more can be taken out than was given ahead.',
    'advance_used' => 'A salary has already taken this advance out. Cancel that salary first.',
    'changed_submission' => 'This request already recorded something else. Open the page again.',
    'expense_advance' => 'Advance: :name',
    'expense_salary' => 'Salary: :name (:month)',
    'fields' => [
        'name' => 'name', 'phone' => 'mobile number', 'designation' => 'job title', 'monthly_salary' => 'monthly salary', 'joined_on' => 'joining date',
        'date' => 'date', 'marks' => 'attendance', 'marks.*' => 'attendance', 'amount' => 'amount', 'method' => 'payment method', 'note' => 'note',
        'month' => 'month', 'gross' => 'salary for the month', 'bonus' => 'extra', 'deduction' => 'cut', 'advance_adjusted' => 'advance taken out',
        'idempotency_key' => 'request',
    ],
];
