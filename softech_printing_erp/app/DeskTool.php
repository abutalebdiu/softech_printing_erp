<?php

namespace App;

use Illuminate\Http\Request;

/**
 * The shop's desk and press tools. Each runs in the browser; the server only checks who may open it.
 */
enum DeskTool: string
{
    case PdfForm = 'pdf-form';
    case AgeCalculator = 'age';
    case BulkCards = 'bulk-cards';
    case MemoBook = 'memo-book';
    case PhotoSheet = 'photo-sheet';
    case CardSheet = 'card-sheet';
    case Booklet = 'booklet';
    case Poster = 'poster';

    /** The plan module that sells the tool: FR-06-16, FR-08-03 to 08-15 and FR-24-01 to 24-07. */
    public function module(): string
    {
        return match ($this) {
            self::PdfForm => 'M06',
            self::AgeCalculator => 'M07',
            self::BulkCards, self::MemoBook => 'M08',
            self::PhotoSheet, self::CardSheet, self::Booklet, self::Poster => 'M24',
        };
    }

    public function page(): string
    {
        return $this->name;
    }

    public function route(): string
    {
        return $this->value.'.studio';
    }

    /** The shop the person is working in, when their role and the shop's plan give them this tool. */
    public function workspace(Request $request): object
    {
        $workspace = WorkspaceAccess::selected($request);
        abort_if($workspace === null, 404);
        abort_unless(TenantRoles::canUseDocumentTools($request->user(), $workspace->tenant_id)
            && SubscriptionAccess::hasModule(SubscriptionAccess::effective($workspace->tenant_id), $this->module()), 403);

        return $workspace;
    }
}
