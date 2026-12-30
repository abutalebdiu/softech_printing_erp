import { useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { useDraftConfirmation, type SharedProps } from '../layouts/AccountLayout';
import ShopManagementLayout, { ManagementField, fieldControl, fieldError, focusError, managementCopy, shopName, type Names, type StaffRole } from '../layouts/ShopManagementLayout';
import { FormFooter } from '../layouts/page';

type Member = { name: string; email: string; branch_id: number | null; role: StaffRole | null };
type Props = { shop: Names; member: Member | null; roles: StaffRole[]; branches: (Names & { id: number })[]; saveUrl: string; indexUrl: string };

export default function ShopStaffForm({ shop, member, roles, branches, saveUrl, indexUrl }: Props) {
    const { locale } = usePage<SharedProps>().props;
    const copy = managementCopy[locale];
    const selectedBranch = branches.find((branch) => branch.id === member?.branch_id);
    const form = useForm({
        name: '',
        email: member?.email ?? '',
        role: member?.role ?? 'operator' as StaffRole,
        scope: member && member.branch_id === null ? 'all' : 'branch',
        branch_id: selectedBranch?.id.toString() ?? (!member && branches.length === 1 ? String(branches[0].id) : ''),
    });
    useDraftConfirmation(form.isDirty && !form.processing, copy.discard);
    const scopeError = form.errors.branch_id ?? form.errors.scope;

    function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.submit(member ? 'put' : 'post', saveUrl, { onError: focusError });
    }

    return (
        <ShopManagementLayout title={member ? copy.staffEdit : copy.invite} shop={shop} back={indexUrl}>
            {member && <p className="mb-4 break-words text-slate-800">{member.name} · {member.email}</p>}
            <form onSubmit={save} className="form-columns space-y-4">
                {!member && <ManagementField id="name" label={copy.staffName} error={form.errors.name}>
                    <input id="name" name="name" autoComplete="off" className={fieldControl} required maxLength={120} value={form.data.name}
                        {...fieldError('name', form.errors.name)} onChange={(event) => form.setData('name', event.target.value)} />
                </ManagementField>}
                {!member && <ManagementField id="email" label={copy.staffEmail} error={form.errors.email}>
                    <input id="email" name="email" type="email" className={fieldControl} required maxLength={191} value={form.data.email}
                        {...fieldError('email', form.errors.email, 'staff-invite-hint')} onChange={(event) => form.setData('email', event.target.value)} />
                    <p id="staff-invite-hint" className="mt-1 text-sm text-slate-600">{copy.inviteHelp}</p>
                </ManagementField>}
                <ManagementField id="role" label={copy.role} error={form.errors.role}>
                    <select id="role" name="role" className={fieldControl} value={form.data.role}
                        {...fieldError('role', form.errors.role, form.data.role === 'manager' ? 'manager-hint' : undefined)}
                        onChange={(event) => form.setData('role', event.target.value as StaffRole)}>
                        {roles.map((role) => <option key={role} value={role}>{copy[role]}</option>)}
                    </select>
                    {form.data.role === 'manager' && <p id="manager-hint" className="mt-1 text-sm text-slate-600">{copy.managerHelp}</p>}
                </ManagementField>
                <ManagementField id="branch_id" label={copy.scope} error={scopeError}>
                    <select id="branch_id" name="branch_id" className={fieldControl} required value={form.data.scope === 'all' ? 'all' : form.data.branch_id}
                        {...fieldError('branch_id', scopeError)} onChange={(event) => {
                            const value = event.target.value;
                            form.setData((previous) => ({ ...previous, scope: value === 'all' ? 'all' : 'branch', branch_id: value === 'all' ? '' : value }));
                        }}>
                        <option value="" disabled>{copy.branchSelect}</option>
                        {branches.map((branch) => <option key={branch.id} value={branch.id}>{shopName(branch, locale)}</option>)}
                        <option value="all">{copy.all}</option>
                    </select>
                </ManagementField>
                <FormFooter cancel={indexUrl} saving={form.processing} label={member ? copy.save : copy.sent} icon={member ? 'check' : 'send'} />
            </form>
        </ShopManagementLayout>
    );
}
