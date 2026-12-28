<?php

return [
    // Files are taken only with a clean verdict from ClamAV. M11_SCAN=off drops that, for a host that cannot run
    // ClamAV. Only that exact word does: a scanner that has merely stopped still refuses files.
    'scan' => strtolower((string) env('M11_SCAN', 'on')) !== 'off',
    'clamav_port' => (int) env('M11_CLAMAV_PORT', 3310),
];
