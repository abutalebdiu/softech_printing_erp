<?php

return [
    'invoices' => ['Invoice number', 'Date', 'Customer', 'Phone', 'Total', 'Received', 'Due', 'State'],
    'dues' => ['Customer', 'Phone', 'Invoice number', 'Date', 'Invoice total', 'Due'],
    'state' => ['posted' => 'Issued', 'void' => 'Void'],
    'sheets' => [
        'invoices' => 'Invoices', 'dues' => 'Dues', 'summary' => 'Summary', 'methods' => 'By payment method', 'days' => 'By day',
        'services' => 'By service', 'income' => 'Income by account', 'expense' => 'Expenses by account', 'entries' => 'Cash transactions',
    ],
    'labels' => [
        'shop' => 'Shop', 'branch' => 'Branch', 'from' => 'Start date', 'to' => 'End date', 'date' => 'Date',
        'invoices' => 'Invoices', 'sales' => 'Total sales', 'voided_bills' => 'Voided invoices', 'voided' => 'Voided',
        'received' => 'Received', 'refunded' => 'Refunded', 'net_received' => 'Net received', 'still_due' => 'Still unpaid on these invoices',
        'method' => 'Payment method', 'service' => 'Service', 'quantity' => 'Quantity',
        'income' => 'Income', 'expense' => 'Expenses', 'income_net' => 'Income less expenses',
        'purchases' => 'Goods received (not counted in expenses)', 'account' => 'Account', 'amount' => 'Amount',
        'opening' => 'Recorded opening balance', 'cash_received' => 'Cash received', 'cash_spent' => 'Cash spent', 'closing' => 'Recorded closing balance',
        'number' => 'Number', 'type' => 'Type', 'description' => 'Description',
    ],
    'method' => ['cash' => 'Cash', 'bkash' => 'bKash', 'nagad' => 'Nagad', 'bank' => 'Bank transfer'],
    'cash_type' => ['receipt' => 'Receipt', 'expense' => 'Expense', 'refund' => 'Refund', 'reversal' => 'Cancelled expense'],
];
