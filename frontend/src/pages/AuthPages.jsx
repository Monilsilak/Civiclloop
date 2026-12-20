import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api, errorMessage } from '../api/client';
import { Alert, Button, Field, buttonClass } from '../components/ui';
import { useAuth } from '../context/AuthContext';

function Shell({ title, subtitle, children }) {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-slate-900">
        <Link to="/" className="text-sm font-semibold text-teal dark:text-teal-400">CivicLoop</Link>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{subtitle}</p>}
        <div className="mt-6">{children}</div>
      </div>
    </main>
  );
}

function useSubmit(action) {
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const submit = async (e) => {
    e?.preventDefault();
    setError('');
    setLoading(true);
    try { await action(); } catch (err) { setError(err.local ? err.message : errorMessage(err)); } finally { setLoading(false); }
  };
  return { error, loading, submit };
}

const localError = (message) => Object.assign(new Error(message), { local: true });

function checkPassword(p) {
  if (p.length < 8) throw localError('Password must be at least 8 characters');
  if (new TextEncoder().encode(p).length > 72) throw localError('Password must be at most 72 bytes');
  if (!/[a-zA-Z]/.test(p) || !/\d/.test(p)) throw localError('Password needs at least one letter and one number');
}

const link = 'font-medium text-electric underline-offset-2 hover:underline dark:text-blue-400';

export function Login() {
  const { login } = useAuth();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const { error, loading, submit } = useSubmit(async () => {
    if (!form.email || !form.password) throw localError('Enter your email and password');
    await login(form);
  });
  return (
    <Shell title="Log in" subtitle={location.state?.message}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <Alert>{error}</Alert>
        <Field label="Email" type="email" autoComplete="username" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <Field label="Password" type="password" autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        <Button loading={loading} className="w-full">Log in</Button>
      </form>
      <div className="mt-5 flex flex-wrap justify-between gap-2 text-sm">
        <Link className={link} to="/forgot-password">Forgot password?</Link>
        <Link className={link} to="/register">Create an account</Link>
      </div>
    </Shell>
  );
}

export function Register() {
  const { register } = useAuth();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const { error, loading, submit } = useSubmit(async () => {
    if (form.name.trim().length < 2) throw localError('Name must be at least 2 characters');
    if (!/^\S+@\S+\.\S+$/.test(form.email)) throw localError('Enter a valid email address');
    checkPassword(form.password);
    await register(form);
  });
  return (
    <Shell title="Create your account" subtitle="New accounts are resident accounts.">
      <form onSubmit={submit} noValidate className="space-y-4">
        <Alert>{error}</Alert>
        <Field label="Full name" autoComplete="name" value={form.name} onChange={set('name')} />
        <Field label="Email" type="email" autoComplete="email" value={form.email} onChange={set('email')} />
        <Field label="Password" type="password" autoComplete="new-password" hint="At least 8 characters, with a letter and a number." value={form.password} onChange={set('password')} />
        <Button loading={loading} className="w-full">Create account</Button>
      </form>
      <p className="mt-5 text-sm">Already registered? <Link className={link} to="/login">Log in</Link></p>
    </Shell>
  );
}

export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const { error, loading, submit } = useSubmit(async () => {
    if (!email) throw localError('Enter your email address');
    await api.post('/auth/forgot-password', { email });
    setSent(true);
  });
  return (
    <Shell title="Reset your password">
      {sent ? (
        <p role="status" className="text-sm">If that address belongs to an active account, a reset link is on its way. It expires in 30 minutes.</p>
      ) : (
        <form onSubmit={submit} noValidate className="space-y-4">
          <Alert>{error}</Alert>
          <Field label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Button loading={loading} className="w-full">Send reset link</Button>
        </form>
      )}
      <p className="mt-5 text-sm"><Link className={link} to="/login">Back to log in</Link></p>
    </Shell>
  );
}

const tokenFrom = (hash) => new URLSearchParams(hash.slice(1)).get('token');

export function ResetPassword() {
  const token = tokenFrom(useLocation().hash);
  const { clear } = useAuth();
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);
  const { error, loading, submit } = useSubmit(async () => {
    if (!token) throw localError('This reset link is incomplete. Request a new one.');
    checkPassword(password);
    await api.post('/auth/reset-password', { token, password });
    clear();
    setDone(true);
  });
  return (
    <Shell title="Choose a new password">
      {done ? (
        <div className="space-y-4">
          <p role="status" className="text-sm">Your password has been changed and all sessions were logged out.</p>
          <Link className={buttonClass()} to="/login">Log in</Link>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="space-y-4">
          <Alert>{error}</Alert>
          <Field label="New password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <Button loading={loading} className="w-full">Change password</Button>
        </form>
      )}
    </Shell>
  );
}

export function VerifyEmail() {
  const token = tokenFrom(useLocation().hash);
  const { user, setUser } = useAuth();
  const [done, setDone] = useState(false);
  // Requires a click, so email scanners that prefetch links cannot consume the token.
  const { error, loading, submit } = useSubmit(async () => {
    if (!token) throw localError('This verification link is incomplete.');
    await api.post('/auth/verify-email', { token });
    if (user) setUser({ ...user, emailVerified: true });
    setDone(true);
  });
  return (
    <Shell title="Verify your email">
      {done ? (
        <div className="space-y-4">
          <p role="status" className="text-sm">Your email address is verified.</p>
          <Link className={buttonClass()} to="/app/profile">Continue</Link>
        </div>
      ) : (
        <div className="space-y-4">
          <Alert>{error}</Alert>
          <Button loading={loading} className="w-full" onClick={submit}>Confirm my email address</Button>
        </div>
      )}
    </Shell>
  );
}
