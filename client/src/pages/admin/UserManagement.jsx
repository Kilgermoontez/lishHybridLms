import { useCallback, useEffect, useRef, useState } from 'react';
import { api, formatDate } from '../../lib/api';
import { Notice, PageHeader, StatusBadge } from '../../components/shared/Ui';
import { useAuth } from '../../context/useAuth';

const roles = ['admin', 'support', 'tutor', 'student', 'accountant'];
const sections = ['overview', 'courses', 'homepage', 'applications', 'payments', 'payroll', 'users', 'support', 'logs', 'settings'];

export default function UserManagement() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);
  const [authorization, setAuthorization] = useState({ userId: '', challengeId: '' });
  const [creation, setCreation] = useState(null);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const createForm = useRef(null);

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
    Promise.all([api('/admin/users'), api('/admin/departments')])
      .then(([userResult, departmentResult]) => {
        setUsers(userResult.users);
        setDepartments(departmentResult.departments);
      })
      .catch(requestError => setError(requestError.message));
  }, []);

  async function requestCreationCode(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    try {
      const result = await api('/admin/users/authorization', { method: 'POST', body: JSON.stringify(data) });
      setCreation({ details: data, challengeId: result.challengeId });
      setSuccess(result.message);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function createUser(event) {
    event.preventDefault();
    const code = new FormData(event.currentTarget).get('code');
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await api('/admin/users', { method: 'POST', body: JSON.stringify({ ...creation.details, challengeId: creation.challengeId, code }) });
      setCreation(null);
      createForm.current.reset();
      setPasswordVisible(false);
      setSuccess('Account created and temporary password emailed to the member.');
      await loadUsers();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function createDepartment(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const name = new FormData(form).get('name');
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await api('/admin/departments', { method: 'POST', body: JSON.stringify({ name }) });
      const result = await api('/admin/departments');
      setDepartments(result.departments);
      form.reset();
      setSuccess('Department added.');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function removeDepartment(department) {
    if (!window.confirm(`Remove "${department.name}"? Users and courses in this department will be changed to "No department".`)) return;
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const result = await api(`/admin/departments/${department.id}`, { method: 'DELETE' });
      setSuccess(result.message);
      const [departmentResult] = await Promise.all([api('/admin/departments'), loadUsers()]);
      setDepartments(departmentResult.departments);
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
        <div className="section-heading"><div><p className="eyebrow">DEPARTMENTS</p><h2>Add a department</h2></div></div>
        <form className="inline-form" onSubmit={createDepartment}>
          <label>Department name<input name="name" maxLength="120" required /></label>
          <button className="button button-primary" disabled={saving}>Add department</button>
        </form>
        {departments.length > 0 && <div className="department-chips">{departments.map(department =>
          <span key={department.id}>{department.name}<button type="button" aria-label={`Remove ${department.name}`} title={`Remove ${department.name}`} disabled={saving} onClick={() => removeDepartment(department)}>×</button></span>)}</div>}
      </section>
      <section className="content-card form-card">
        <div className="section-heading"><div><p className="eyebrow">NEW ACCOUNT</p><h2>Add a team member</h2></div></div>
        <form ref={createForm} className="inline-form user-create-form" onSubmit={requestCreationCode}>
          <label>Full name<input name="fullName" minLength="2" maxLength="120" disabled={saving || Boolean(creation)} required /></label>
          <label>Email<input name="email" type="email" disabled={saving || Boolean(creation)} required /></label>
          <label>Temporary password<span className="password-field">
            <input name="password" type={passwordVisible ? 'text' : 'password'} minLength="10" maxLength="128" autoComplete="new-password" disabled={saving || Boolean(creation)} required />
            <button type="button" className="password-visibility" aria-label={passwordVisible ? 'Hide password' : 'Show password'} onClick={() => setPasswordVisible(visible => !visible)}>
              {passwordVisible
                ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A10.7 10.7 0 0 1 12 5c5.4 0 9 7 9 7a15.7 15.7 0 0 1-3.1 3.8M6.2 6.2C3.9 7.7 2 12 2 12s3.6 7 10 7a9.9 9.9 0 0 0 3-.5" /></svg>
                : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></svg>}
            </button>
          </span></label>
          <label>Role<select name="role" defaultValue="tutor" disabled={saving || Boolean(creation)}>{roles.filter(role => role !== 'admin').map(role => <option key={role}>{role}</option>)}</select></label>
          <label>Department<select name="department" defaultValue="" disabled={saving || Boolean(creation)}><option value="">No department</option>{departments.map(department => <option key={department.id} value={department.name}>{department.name}</option>)}</select></label>
          <button className="button button-primary" disabled={saving || Boolean(creation)}>{saving ? 'Sending…' : 'Send verification code'}</button>
        </form>
        {creation && <form className="inline-form" onSubmit={createUser}>
          <label>6-digit email code<input name="code" inputMode="numeric" pattern="[0-9]{6}" maxLength="6" autoComplete="one-time-code" required /></label>
          <button className="button button-primary" disabled={saving}>{saving ? 'Creating…' : 'Confirm and create account'}</button>
          <button type="button" className="button button-quiet" disabled={saving} onClick={() => { setCreation(null); setError(''); setSuccess(''); }}>Cancel or request a new code</button>
        </form>}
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
                  {currentUser.is_super_admin && ['admin', 'support'].includes(user.role) && !user.is_super_admin && <details className="admin-permissions">
                    <summary>Panel access</summary><div>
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
                <td><select aria-label={`Department for ${user.full_name}`} value={user.department || ''} onChange={event => updateUser(user.id, { department: event.target.value }, 'Department assignment updated.')}>
                  <option value="">No department</option>
                  {user.department && !departments.some(department => department.name === user.department) && <option value={user.department}>{user.department}</option>}
                  {departments.map(department => <option key={department.id} value={department.name}>{department.name}</option>)}
                </select></td>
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
