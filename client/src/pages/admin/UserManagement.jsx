import { useCallback, useEffect, useState } from 'react';
import { api, formatDate } from '../../lib/api';
import { Notice, PageHeader, StatusBadge } from '../../components/shared/Ui';
import { useAuth } from '../../context/useAuth';

const roles = ['admin', 'tutor', 'student', 'accountant'];
const sections = ['overview', 'courses', 'homepage', 'applications', 'payments', 'payroll', 'users', 'logs', 'settings'];

export default function UserManagement() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState([]);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);
  const [authorization, setAuthorization] = useState({ userId: '', challengeId: '' });

  const loadUsers = useCallback(async () => {
    try {
      const result = await api('/admin/users');
      setUsers(result.users);
      setError('');
    } catch (requestError) {
      setError(requestError.message);
    }
  }, []);

  useEffect(() => {
    api('/admin/users')
      .then(result => setUsers(result.users))
      .catch(requestError => setError(requestError.message));
  }, []);

  async function createUser(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    try {
      await api('/admin/users', { method: 'POST', body: JSON.stringify(data) });
      form.reset();
      setSuccess('Account created.');
      await loadUsers();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function changeRole(userId, role) {
    setError('');
    setSuccess('');
    try {
      if (role === 'admin') {
        const result = await api(`/admin/users/${userId}/admin-authorization`, { method: 'POST' });
        setAuthorization({ userId, challengeId: result.challengeId });
        setSuccess(`${result.message} Enter the code below to finish promotion.`);
        return;
      }
      await api(`/admin/users/${userId}/role`, { method: 'PATCH', body: JSON.stringify({ role }) });
      setSuccess('User role updated.');
      await loadUsers();
    } catch (requestError) {
      setError(requestError.message);
      await loadUsers();
    }

  }

  async function confirmAdminPromotion(event) {
    event.preventDefault();
    const code = new FormData(event.currentTarget).get('code');
    setSaving(true); setError(''); setSuccess('');
    try {
      await api(`/admin/users/${authorization.userId}/role`, {
        method: 'PATCH', body: JSON.stringify({ role: 'admin', challengeId: authorization.challengeId, code }),
      });
      setAuthorization({ userId: '', challengeId: '' });
      setSuccess('Administrator role authorized and assigned successfully.');
      await loadUsers();
    } catch (requestError) { setError(requestError.message); }
    finally { setSaving(false); }
  }

  async function savePermissions(user, permissions) {
    setError(''); setSuccess('');
    try {
      await api(`/admin/users/${user.id}/permissions`, { method: 'PATCH', body: JSON.stringify({ permissions }) });
      setSuccess(`Navigation access updated for ${user.full_name}.`);
      await loadUsers();
    } catch (requestError) { setError(requestError.message); await loadUsers(); }
  }

  async function updateUser(userId, changes, message) {
    setError('');
    setSuccess('');
    try {
      await api(`/admin/users/${userId}`, { method: 'PATCH', body: JSON.stringify(changes) });
      setSuccess(message);
      await loadUsers();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function forcePasswordReset(user) {
    setError('');
    setSuccess('');
    try {
      await api(`/admin/users/${user.id}/force-password-reset`, { method: 'POST' });
      setSuccess(`A password change is now required for ${user.full_name} at next sign-in.`);
      await loadUsers();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  return (
    <>
      <PageHeader eyebrow="PEOPLE" title="Manage accounts" description="Create team accounts and set the right level of access." />
      <Notice>{error}</Notice>
      <Notice tone="success">{success}</Notice>
      <section className="content-card form-card">
        <div className="section-heading"><div><p className="eyebrow">NEW ACCOUNT</p><h2>Add a team member</h2></div></div>
        <form className="inline-form user-create-form" onSubmit={createUser}>
          <label>Full name<input name="fullName" minLength="2" maxLength="120" required /></label>
          <label>Email<input name="email" type="email" required /></label>
          <label>Temporary password<input name="password" type="password" minLength="10" required /></label>
          <label>Role<select name="role" defaultValue="tutor">{roles.filter(role => role !== 'admin').map(role => <option key={role}>{role}</option>)}</select></label>
          <label>Department<input name="department" maxLength="120" placeholder="e.g. Business" /></label>
          <button className="button button-primary" disabled={saving}>{saving ? 'Creating…' : 'Create account'}</button>
        </form>
      </section>
      {authorization.challengeId && <section className="content-card form-card">
        <div className="section-heading"><div><p className="eyebrow">SUPER ADMIN AUTHORIZATION</p><h2>Confirm administrator promotion</h2></div></div>
        <form className="inline-form" onSubmit={confirmAdminPromotion}>
          <label>6-digit email code<input name="code" inputMode="numeric" pattern="[0-9]{6}" maxLength="6" autoFocus required /></label>
          <button className="button button-primary" disabled={saving}>{saving ? 'Authorizing…' : 'Confirm admin access'}</button>
          <button type="button" className="button button-quiet" onClick={() => setAuthorization({ userId: '', challengeId: '' })}>Cancel</button>
        </form>
      </section>}
      <section className="content-card table-card">
        <div className="section-heading"><div><p className="eyebrow">DIRECTORY</p><h2>All members <span className="count-chip">{users.length}</span></h2></div></div>
        <div className="table-scroll">
          <table><thead><tr><th>Member</th><th>Access</th><th>Department</th><th>Joined</th><th>Account controls</th></tr></thead>
            <tbody>{users.map(user => (
              <tr key={user.id}>
                <td><div className="table-person"><div className="avatar">{user.full_name.slice(0, 1).toUpperCase()}</div><div><strong>{user.full_name}</strong><span>{user.email}</span></div></div></td>
                <td><div className="user-access-cell"><StatusBadge>{user.role}</StatusBadge>{currentUser.is_super_admin
                  ? <select aria-label={`Change role for ${user.full_name}`} value={user.role} disabled={user.is_super_admin}
                    onChange={event => changeRole(user.id, event.target.value)}>{roles.map(role => <option key={role}>{role}</option>)}</select>
                  : <span className="muted small-text">Managed by super admin</span>}
                  {currentUser.is_super_admin && user.role === 'admin' && !user.is_super_admin && <details className="admin-permissions">
                    <summary>Sidebar access</summary><div>
                      {sections.map(section => <label key={section}><input type="checkbox" checked={(user.admin_permissions || []).includes(section)}
                        onChange={event => {
                          const permissions = event.target.checked
                            ? [...(user.admin_permissions || []), section]
                            : (user.admin_permissions || []).filter(item => item !== section);
                          savePermissions(user, permissions);
                        }} />{section === 'overview' ? 'Overview' : section[0].toUpperCase() + section.slice(1)}</label>)}
                    </div>
                  </details>}
                </div></td>
                <td><input aria-label={`Department for ${user.full_name}`} defaultValue={user.department || ''} maxLength="120" onBlur={event => {
                  if (event.target.value !== (user.department || '')) updateUser(user.id, { department: event.target.value }, 'Department assignment updated.');
                }} /></td>
                <td>{formatDate(user.created_at)}</td>
                <td><div className="user-control-actions">
                  <button type="button" className="button button-quiet button-small" onClick={() => updateUser(user.id, { isActive: !user.is_active }, `Account ${user.is_active ? 'suspended' : 'reactivated'}.`)}>{user.is_active ? 'Suspend' : 'Reactivate'}</button>
                  <button type="button" className="button button-secondary button-small" disabled={user.must_reset_password} onClick={() => forcePasswordReset(user)}>{user.must_reset_password ? 'Reset required' : 'Force reset'}</button>
                </div></td>
              </tr>
            ))}</tbody>
          </table>
          {users.length === 0 && <p className="table-empty">No accounts found yet.</p>}
        </div>
      </section>
    </>
  );
}
