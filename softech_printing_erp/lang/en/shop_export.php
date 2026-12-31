<?php

return [
    'sheets' => [
        'customers' => 'Customers', 'invoices' => 'Invoices', 'dues' => 'Dues', 'lines' => 'Invoice lines', 'payments' => 'Money received',
        'jobs' => 'Jobs', 'services' => 'Services and prices', 'expenses' => 'Expenses', 'purchases' => 'Purchases', 'stock' => 'Stock', 'staff' => 'Staff',
        'employees' => 'Workers', 'attendance' => 'Attendance', 'salaries' => 'Salaries and advances',
    ],
    'headings' => [
        'customers' => ['Name', 'Phone', 'Email', 'Address', 'Added'],
        'invoices' => ['Branch', 'Invoice number', 'Date', 'Customer', 'Phone', 'Total', 'Received', 'Due', 'State'],
        'dues' => ['Branch', 'Customer', 'Phone', 'Invoice number', 'Date', 'Invoice total', 'Due'],
        'lines' => ['Invoice number', 'Item', 'Quantity', 'Unit price', 'Discount', 'Tax', 'Total'],
        'payments' => ['Branch', 'Invoice number', 'Date', 'Type', 'Method', 'Amount', 'Reference'],
        'jobs' => ['Branch', 'Job number', 'Date', 'Customer', 'Phone', 'State', 'Promised for', 'Notes'],
        'services' => ['Category', 'Code', 'Name', 'English name', 'Unit', 'Price', 'Cost per unit'],
        'expenses' => ['Branch', 'Date', 'Account', 'Description', 'Amount', 'Method', 'State'],
        'purchases' => ['Branch', 'Purchase number', 'Date', 'Supplier', 'Reference', 'Total', 'State'],
        'stock' => ['Branch', 'Code', 'Product', 'Unit', 'On hand'],
        'staff' => ['Name', 'Email', 'Mobile', 'State'],
        'employees' => ['Branch', 'Name', 'Job title', 'Mobile', 'Monthly salary', 'Joined', 'Left'],
        'attendance' => ['Branch', 'Name', 'Date', 'State'],
        'salaries' => ['Branch', 'Name', 'Recorded at', 'Type', 'Month', 'Salary', 'Extra', 'Cut', 'From advance', 'Paid', 'Method', 'Note', 'State'],
    ],
    'job_status' => ['received' => 'Received', 'processing' => 'Processing', 'ready' => 'Ready', 'delivered' => 'Delivered', 'cancelled' => 'Cancelled'],
    'attendance_state' => ['present' => 'Present', 'absent' => 'Absent', 'half' => 'Half day', 'leave' => 'Leave'],
    'pay_kind' => ['advance' => 'Advance', 'salary' => 'Salary'],
    'expense_state' => ['posted' => 'Recorded', 'reversed' => 'Cancelled'],
    'purchase_state' => ['received' => 'Received', 'void' => 'Void'],
    'staff_status' => ['active' => 'Active', 'invited' => 'Invited', 'suspended' => 'Stopped', 'revoked' => 'Removed'],
];
