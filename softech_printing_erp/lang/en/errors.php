<?php

return [
    'code' => 'Error code :code',
    'home' => 'Go to the first page',
    'dashboard' => 'Go to my work page',
    'login' => 'Log in',
    'back' => 'Go back to the previous page',
    'renew' => 'Renew the plan',
    'codes' => [
        'expired_owner' => [
            'title' => 'The plan has run out',
            'text' => 'This page is closed until the plan is renewed. Old bills, dues and the sales report can still be opened from the menu.',
        ],
        'expired_staff' => [
            'title' => 'The plan has run out',
            'text' => 'This page is closed until the shop owner renews the plan. Old bills and dues can still be opened from the menu by people who handle money.',
        ],
        '403' => [
            'title' => 'You do not have permission to see this page',
            'text' => 'Your account is not allowed to do this. If you need it, talk to the shop owner.',
        ],
        '404' => [
            'title' => 'Page not found',
            'text' => 'The link may be wrong, or the page has been moved. Use the button below to go back.',
        ],
        '419' => [
            'title' => 'The page has expired',
            'text' => 'The page was open for a long time, so for safety the information you sent was not accepted. Go back and try again.',
        ],
        '429' => [
            'title' => 'Too many tries in a short time',
            'text' => 'Wait a little while and try again.',
        ],
        '500' => [
            'title' => 'Something went wrong on our side',
            'text' => 'The work was not completed. Try again after a while. If the problem stays, tell support.',
        ],
        '503' => [
            'title' => 'The site is being maintained right now',
            'text' => 'Please try again in a little while.',
        ],
        'generic' => [
            'title' => 'The request could not be completed',
            'text' => 'Go back to the previous page and try again.',
        ],
    ],
];
