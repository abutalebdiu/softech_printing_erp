<?php

return [
    'saved' => 'Settings saved.',
    'from_needed' => 'Give a sender address, because the user name is not an email address.',
    'not_on' => 'Fill in the settings first, tick “On” and save.',
    'test_subject' => 'Test email',
    'test_mail' => 'If this email reached you, the mail server settings work.',
    'test_sms' => 'এটি জামান ডট কম থেকে পরীক্ষার SMS।',
    'mail_sent' => 'The test email was sent. Check the inbox and the spam folder.',
    'mail_failed' => 'The email was not sent: :reason',
    'sms_sent' => 'The test SMS was sent.',
    'sms_failed' => 'The SMS was not sent: :reason',
    'sms_code' => 'gateway code :code',
    'sms_codes' => [
        0 => 'The gateway did not answer.',
        1002 => 'The sender ID is wrong or disabled (1002).',
        1007 => 'The account has no balance (1007).',
        1011 => 'The API key is wrong (1011).',
        1012 => 'Messages from this sender ID have to be in Bangla (1012).',
        1031 => 'The Bulk SMS BD account is not verified (1031).',
        1032 => 'Add the server’s IP to the whitelist at Bulk SMS BD (1032).',
    ],
    'phone_invalid' => 'Enter a valid mobile number, such as 01712345678.',
    'phone_taken' => 'This mobile number is already registered.',
    'code_wait' => 'A code was sent to this number a moment ago. Try again a little later.',
    'code_wrong' => 'The code is wrong or has expired. Check it, or ask for a new one.',
    // Always Bangla: a masking sender ID takes nothing else, and it fits in one SMS.
    'code_sms' => 'আপনার পাসওয়ার্ড বদলানোর কোড :code। ১০ মিনিট চলবে। -জামান ডট কম',
    'fields' => [
        'enabled' => 'on', 'host' => 'mail server', 'port' => 'port', 'username' => 'user name', 'password' => 'password',
        'from' => 'sender address', 'api_key' => 'API key', 'sender_id' => 'sender ID', 'to' => 'recipient', 'phone' => 'mobile number',
        'code' => 'code',
    ],
];
