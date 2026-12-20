import { useState } from 'react';
import { api, errorMessage } from '../api/client';
import { Button, Card, ConfirmDialog, Field } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useUI } from '../context/UIContext';

const prefLabels = {
  email: 'Send me email notifications',
  statusChanges: 'Notify me about status changes',
  comments: 'Notify me about comments on complaints I follow',
};

export default function Profile() {
  const { user, setUser, clear } = useAuth();
  const { toast } = useUI();
  const [form, setForm] = useState({ name: user.name, phone: user.phone, notificationPrefs: user.notificationPrefs });
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [deactivatePw, setDeactivatePw] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState('');

  const run = (key, fn) => async (e) => {
    e?.preventDefault();
    setBusy(key);
    try { await fn(); } catch (err) { toast(errorMessage(err), 'error'); } finally { setBusy(''); }
  };

  const save = run('save', async () => {
    const { data } = await api.patch('/users/me', form);
    setUser(data.data);
    toast('Profile saved');
  });
  const changePassword = run('password', async () => {
    await api.post('/users/me/password', pw);
    toast('Password changed. Please log in again.');
    clear();
  });
  const deactivate = run('deactivate', async () => {
    try {
      await api.post('/users/me/deactivate', { password: deactivatePw });
    } finally {
      setConfirming(false);
    }
    toast('Your account is deactivated');
    clear();
  });
  const resend = run('resend', async () => {
    await api.post('/auth/resend-verification');
    toast('Verification email requested');
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">My account</h1>
        <p className="mt-1 break-words text-sm text-slate-600 dark:text-slate-400">{user.email} · {user.role.replaceAll('_', ' ')}</p>
      </div>
      {!user.emailVerified && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50 p-4 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          Your email address is not verified yet.
          <Button variant="secondary" loading={busy === 'resend'} onClick={resend}>Resend verification email</Button>
        </div>
      )}
      <Card title="Profile" description="Your phone number is never shown publicly.">
        <form onSubmit={save} className="space-y-4">
          <Field label="Full name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Field label="Phone (optional)" type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <fieldset className="space-y-1">
            <legend className="text-sm font-medium">Notification preferences</legend>
            {Object.entries(prefLabels).map(([key, label]) => (
              <label key={key} className="flex min-h-11 items-center gap-3 text-sm">
                <input type="checkbox" className="size-5 accent-blue-600" checked={form.notificationPrefs[key]}
                  onChange={(e) => setForm({ ...form, notificationPrefs: { ...form.notificationPrefs, [key]: e.target.checked } })} />
                {label}
              </label>
            ))}
          </fieldset>
          <Button loading={busy === 'save'}>Save changes</Button>
        </form>
      </Card>
      <Card title="Password" description="Changing your password logs you out on every device.">
        <form onSubmit={changePassword} className="space-y-4">
          <Field label="Current password" type="password" autoComplete="current-password" required value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} />
          <Field label="New password" type="password" autoComplete="new-password" required minLength={8} hint="At least 8 characters, with a letter and a number." value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} />
          <Button loading={busy === 'password'}>Change password</Button>
        </form>
      </Card>
      <Card title="Deactivate account" description="You will be logged out, and only an administrator can reactivate the account.">
        <form onSubmit={(e) => { e.preventDefault(); setConfirming(true); }} className="space-y-4">
          <Field label="Confirm with your password" type="password" autoComplete="current-password" required value={deactivatePw} onChange={(e) => setDeactivatePw(e.target.value)} />
          <Button variant="danger">Deactivate account</Button>
        </form>
      </Card>
      <ConfirmDialog open={confirming} title="Deactivate your account?" body="You won’t be able to log in until an administrator reactivates it."
        confirmLabel="Deactivate" loading={busy === 'deactivate'} onConfirm={deactivate} onCancel={() => setConfirming(false)} />
    </div>
  );
}
