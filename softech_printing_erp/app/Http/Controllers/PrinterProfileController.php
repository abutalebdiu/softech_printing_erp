<?php

namespace App\Http\Controllers;

use App\Http\Requests\SavePrinterProfileRequest;
use App\ListQuery;
use App\PrinterProfiles;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class PrinterProfileController extends Controller
{
    public function index(Request $request): Response
    {
        $workspace = $request->attributes->get('printerWorkspace');
        $archived = $request->boolean('archived');
        $canManage = PrinterProfiles::canManage($request->user(), $workspace->tenant_id);
        $term = ListQuery::term($request);
        $order = ListQuery::sort($request, ['added' => 'asc', 'name' => 'asc'], 'added');
        $listing = ListQuery::contains(PrinterProfiles::query($workspace)->where('status', $archived ? 'archived' : 'active'), $term, ['name', 'code']);
        if ($order['sort'] === 'name') {
            $listing->orderBy('name', $order['dir']);
        }
        $profiles = $listing->orderBy('id', $order['dir'])->paginate(25)
            ->appends([...($archived ? ['archived' => '1'] : []), ...ListQuery::carried($request, $term, $order)])->through(fn (object $profile): array => [
                ...$this->profile($profile),
                'editUrl' => $canManage && ! $archived ? route('printers.edit', $profile->id) : null,
                'stateUrl' => $canManage ? route('printers.state', [$profile->id, $archived ? 'restore' : 'archive']) : null,
            ]);

        return Inertia::render('PrinterProfiles', [
            'shop' => $this->shop($workspace), 'archived' => $archived, 'profiles' => $profiles, 'query' => ['q' => $term, ...$order],
            'currentUrl' => route('printers.index'), 'archiveUrl' => route('printers.index', ['archived' => '1']),
            'createUrl' => $canManage ? route('printers.create') : null,
        ]);
    }

    public function form(Request $request, ?int $printer = null): Response
    {
        $workspace = $request->attributes->get('printerWorkspace');
        abort_unless(PrinterProfiles::canManage($request->user(), $workspace->tenant_id), 403);
        $profile = $printer === null ? null : PrinterProfiles::query($workspace)->where('id', $printer)->where('status', 'active')->firstOrFail();

        return Inertia::render('PrinterProfileForm', [
            'shop' => $this->shop($workspace), 'branchId' => (int) $workspace->branch_id,
            'profile' => $profile === null ? null : $this->profile($profile),
            'paperSizes' => PrinterProfiles::PAPER_SIZES, 'maxCopies' => PrinterProfiles::MAX_COPIES,
            'indexUrl' => route('printers.index'), 'saveUrl' => $printer === null ? route('printers.store') : route('printers.update', $printer),
        ]);
    }

    public function save(SavePrinterProfileRequest $request, ?int $printer = null): RedirectResponse
    {
        try {
            PrinterProfiles::save($request->attributes->get('printerWorkspace'), $request->user(), $printer, $request->validated());
        } catch (ValidationException $error) {
            $route = $printer === null ? route('printers.create') : route('printers.edit', $printer);

            return redirect($route)->withErrors($error->errors());
        }

        return to_route('printers.index')->with('status', __('printers.saved'));
    }

    public function state(Request $request, int $printer, string $action): RedirectResponse
    {
        $workspace = $request->attributes->get('printerWorkspace');
        abort_unless(PrinterProfiles::canManage($request->user(), $workspace->tenant_id), 403);
        $version = $request->validate(['version' => ['required', 'integer', 'min:1']])['version'];
        $archive = $action === 'archive';
        try {
            PrinterProfiles::archive($workspace, $request->user(), $printer, $version, $archive);
        } catch (ValidationException $error) {
            return to_route('printers.index', $archive ? [] : ['archived' => '1'])->withErrors($error->errors());
        }

        return to_route('printers.index', $archive ? ['archived' => '1'] : [])->with('status', __($archive ? 'printers.archived' : 'printers.restored'));
    }

    private function profile(object $profile): array
    {
        return ['id' => (int) $profile->id, 'version' => (int) $profile->version, 'code' => $profile->code, 'name' => $profile->name,
            ...PrinterProfiles::settings($profile)];
    }

    private function shop(object $workspace): array
    {
        return ['name_bn' => $workspace->name_bn, 'name_en' => $workspace->name_en, 'branch_bn' => $workspace->branch_bn, 'branch_en' => $workspace->branch_en];
    }
}
