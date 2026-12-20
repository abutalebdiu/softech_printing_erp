<?php

return [
    'branch_changed' => 'The selected branch has changed. Reopen the form for that branch.',
    'supplier_saved' => 'Supplier saved.',
    'supplier_archived' => 'Restore this supplier before changing its details.',
    'supplier_unavailable' => 'Choose an active supplier for this shop.',
    'product_unavailable' => 'Choose an active product for this shop.',
    'product_saved' => 'Product saved.',
    'sku_exists' => 'This product code is already in use.',
    'unit_locked' => 'The stock unit was fixed when the first movement was recorded.',
    'unit_changed' => 'The product’s stock unit changed. Search for it again and reselect it.',
    'archived' => 'Supplier archived.',
    'restored' => 'Supplier restored.',
    'positive_quantity' => 'Enter a quantity greater than zero.',
    'total_limit' => 'The purchase total exceeds the supported amount.',
    'changed_submission' => 'This submission already recorded a different purchase. Open a new receipt form.',
    'received' => 'Purchase received and branch stock updated.',
    'fields' => [
        'branch_id' => 'branch', 'supplier_id' => 'supplier', 'name' => 'supplier name', 'phone' => 'phone', 'email' => 'email',
        'address' => 'address', 'sku' => 'product code', 'name_bn' => 'Bangla product name', 'name_en' => 'English product name',
        'unit' => 'stock unit', 'reorder_qty' => 'low-stock threshold', 'active' => 'active state', 'received_on' => 'date goods arrived',
        'reference' => 'supplier reference', 'receiving_key' => 'receipt submission', 'items' => 'goods received',
        'items.*.product_id' => 'product on line :position', 'items.*.quantity' => 'quantity on line :position', 'items.*.unit_cost' => 'unit cost on line :position',
        'items.*.unit' => 'stock unit on line :position',
    ],
];
