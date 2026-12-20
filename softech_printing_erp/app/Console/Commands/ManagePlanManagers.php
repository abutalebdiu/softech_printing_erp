<?php

namespace App\Console\Commands;

use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;

#[Signature('platform:plan-management {action : grant, rotate, or revoke} {email : The existing manager account email}')]
#[Description('Manage plan administration access and authenticator enrollment from a trusted console')]
class ManagePlanManagers extends ManageShopReviewer
{
    protected const CAPABILITY = 'platform_plan_manager';

    protected const AUDIT_SCOPE = 'platform.plan_management';
}
