<?php

return [
    'recorded' => 'Payment recorded. Receipt :number.',
    'changed_submission' => 'This submission already recorded a different payment. Reload the invoice to start a new payment.',
    'invoice_unavailable' => 'This invoice cannot receive payments.',
    'amount_due' => 'Enter an amount greater than zero and no more than the balance due.',
    'reference_used' => 'This transaction reference is already recorded on bill :invoice.',
    'refund_recorded' => 'Refund recorded. Refund number :number.',
    'changed_refund' => 'This submission already recorded a different transaction. Reopen the refund form to start a new refund.',
    'refund_unavailable' => 'This payment cannot be refunded.',
    'refund_limit' => 'Enter an amount greater than zero and no more than the amount still refundable on this receipt.',
    'cash_refund_reference' => 'Leave the reference blank for a cash refund.',
    'digital_refund_reference' => 'Enter the reference for the refund transaction.',
    'refund_fields' => ['amount' => 'refund amount', 'reference' => 'refund reference', 'idempotency_key' => 'refund submission'],
    'fields' => ['received' => 'money received', 'amount' => 'amount received', 'method' => 'payment method', 'reference' => 'transaction reference', 'idempotency_key' => 'payment submission'],
];
