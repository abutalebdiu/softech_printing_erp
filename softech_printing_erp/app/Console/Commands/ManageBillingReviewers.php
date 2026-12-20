<?php

namespace App\Console\Commands;

use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;

#[Signature('platform:billing-review {action : grant, rotate, or revoke} {email : The existing billing reviewer email}')]
#[Description('Manage payment review access and authenticator enrollment from a trusted console')]
class ManageBillingReviewers extends ManageShopReviewer
{
    protected const CAPABILITY = 'platform_billing_reviewer';

    protected const AUDIT_SCOPE = 'platform.billing_review';
}
