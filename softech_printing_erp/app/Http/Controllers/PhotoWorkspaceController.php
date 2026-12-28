<?php

namespace App\Http\Controllers;

use App\FileTransfers;
use App\SubscriptionAccess;
use App\TenantRoles;
use App\WorkspaceAccess;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class PhotoWorkspaceController extends Controller
{
    public function freeTool(): Response
    {
        return Inertia::render('PhotoWorkspace', ['shop' => null, 'printSheets' => false, 'transferUrl' => null, 'received' => null, 'segmentationBase' => asset('segmentation')]);
    }

    public function studio(Request $request): Response
    {
        $workspace = WorkspaceAccess::selected($request);
        abort_if($workspace === null, 404);
        abort_unless(
            TenantRoles::canUseDocumentTools($request->user(), $workspace->tenant_id)
            && SubscriptionAccess::hasModule(SubscriptionAccess::effective($workspace->tenant_id), 'M03'),
            403,
        );

        $transfer = SubscriptionAccess::hasModule(SubscriptionAccess::effective($workspace->tenant_id), 'M11');

        return Inertia::render('PhotoWorkspace', [
            'shop' => ['name_bn' => $workspace->name_bn, 'name_en' => $workspace->name_en],
            'printSheets' => true,
            'segmentationBase' => asset('segmentation'),
            'transferUrl' => $transfer ? route('transfer.studio') : null,
            'received' => $transfer ? fn (): array => FileTransfers::inbox($workspace)
                ->whereIn('files.mime', array_values(array_filter(array_keys(FileTransfers::MIMES), fn (string $mime): bool => str_starts_with($mime, 'image/'))))
                ->orderByDesc('files.id')->limit(12)->get(['files.id', 'files.original_name', 'files.size_bytes'])
                ->map(fn (object $file): array => [
                    'id' => (int) $file->id,
                    'name' => $file->original_name,
                    'bytes' => (int) $file->size_bytes,
                    'previewUrl' => route('transfer.preview', $file->id),
                ])->all() : null,
        ]);
    }
}
