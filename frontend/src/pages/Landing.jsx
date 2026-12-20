import { Link } from 'react-router-dom';
import { buttonClass } from '../components/ui';
import { useAuth } from '../context/AuthContext';

export default function Landing() {
  const { user } = useAuth();
  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex items-center justify-between px-5 py-4 sm:px-10">
        <span className="text-lg font-semibold text-navy dark:text-white">CivicLoop</span>
        {user
          ? <Link className={buttonClass()} to="/app/profile">Open app</Link>
          : <Link className={buttonClass('secondary')} to="/login">Log in</Link>}
      </header>
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center px-5 py-16">
        <p className="text-sm font-semibold text-teal dark:text-teal-400">Neighbourhood problem reporting</p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight text-balance sm:text-6xl">A problem isn’t closed until it’s actually fixed.</h1>
        <p className="mt-6 max-w-2xl text-lg text-slate-600 dark:text-slate-300">
          Report a local issue, follow the work on it, and confirm that it was really fixed.
        </p>
        {!user && (
          <div className="mt-8"><Link className={buttonClass()} to="/register">Create a resident account</Link></div>
        )}
        <div className="mt-3"><Link className={buttonClass('secondary')} to="/public">View the public dashboard</Link></div>
      </main>
      <footer className="px-5 py-6 text-xs text-slate-600 sm:px-10 dark:text-slate-400">
        CivicLoop is not a government service and does not submit complaints to any municipality. In an emergency in India, call 112.
      </footer>
    </div>
  );
}
