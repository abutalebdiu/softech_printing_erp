<?php

return [
    'fields' => ['customer_id' => 'customer', 'priority' => 'priority', 'due_at' => 'deadline', 'notes' => 'notes', 'items' => 'services', 'items.*.quantity' => 'quantity'],
    'created' => 'Job created.',
    'from_file' => 'File sent by the customer: :name',
    'from_quote' => 'Quote :number (total ৳:total): :size, :gsm GSM, :pages pages × :copies copies',
    'branch_changed' => 'The branch changed. Open a fresh job form from the selected branch.',
    'customer_unavailable' => 'This customer is unavailable. Select the customer again.',
    'service_unavailable' => 'This service is unavailable. Choose another service.',
    'whole_quantity' => 'This unit takes a whole number, such as 1 or 2.',
    'delivery_unpaid' => [
        'unbilled' => 'This job is not billed. Bill it, or hand it over again and confirm.',
        'due' => 'Money is still due on this job. Collect it, or hand it over again and confirm.',
    ],
    'price_changed' => 'The service price changed. Remove this line, search for the service and add it again.',
    'status_changed' => 'The job status changed. Check the current status and try again.',
    'status_invalid' => 'This change is unavailable for the current job status.',
    'status_saved' => 'Job status saved.',
    'updated' => 'The changes to the job are saved.',
    'not_editable' => 'This job can no longer be changed: it is delivered or cancelled, or it has a bill.',
    'job_changed' => 'The job changed meanwhile. Open it again and make your change.',
    'cancel_reason' => 'Write why the job is cancelled.',
    'assignment_saved' => 'Staff assignment saved.',
    'assignment_changed' => 'The job changed or closed. Check the current job before assigning staff.',
    'worker_unavailable' => 'This worker is unavailable for this branch. Choose another worker.',
];
