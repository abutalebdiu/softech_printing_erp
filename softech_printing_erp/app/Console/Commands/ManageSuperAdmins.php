<?php

namespace App\Console\Commands;

use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;

#[Signature('platform:super-admin {action : grant, rotate, or revoke} {email : The existing account email}')]
#[Description('Manage the super admin, who holds every platform permission, from a trusted console')]
class ManageSuperAdmins extends ManageShopReviewer
{
    protected const CAPABILITY = 'platform_super_admin';

    protected const AUDIT_SCOPE = 'platform.super_admin';
}
