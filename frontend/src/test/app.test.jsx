import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { RequireAuth } from '../components/routes';
import { AuthContext } from '../context/AuthContext';
import AppLayout from '../layouts/AppLayout';
import { Login, Register } from '../pages/AuthPages';

function renderWith(ui, auth = {}, path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthContext.Provider value={{ user: null, loading: false, ...auth }}>{ui}</AuthContext.Provider>
    </MemoryRouter>,
  );
}
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name) => fireEvent.click(screen.getByRole('button', { name }));

describe('authentication forms', () => {
  it('does not submit an empty login', async () => {
    const login = vi.fn();
    renderWith(<Login />, { login });
    click('Log in');
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter your email and password');
    expect(login).not.toHaveBeenCalled();
  });

  it('submits valid credentials', () => {
    const login = vi.fn().mockResolvedValue();
    renderWith(<Login />, { login });
    type('Email', 'a@b.co');
    type('Password', 'Sunrise123');
    click('Log in');
    expect(login).toHaveBeenCalledWith({ email: 'a@b.co', password: 'Sunrise123' });
  });

  it('shows the server error message', async () => {
    const login = vi.fn().mockRejectedValue({ response: { data: { error: { message: 'Incorrect email or password.' } } } });
    renderWith(<Login />, { login });
    type('Email', 'a@b.co');
    type('Password', 'wrong');
    click('Log in');
    expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect email or password.');
  });

  it.each([
    ['A', 'a@b.co', 'Sunrise123', 'Name must be at least 2 characters'],
    ['Asha', 'nope', 'Sunrise123', 'Enter a valid email address'],
    ['Asha', 'a@b.co', 'short1', 'Password must be at least 8 characters'],
    ['Asha', 'a@b.co', 'onlyletters', 'Password needs at least one letter and one number'],
  ])('validates registration: %s / %s / %s', async (name, email, password, message) => {
    const register = vi.fn();
    renderWith(<Register />, { register });
    type('Full name', name);
    type('Email', email);
    type('Password', password);
    click('Create account');
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(register).not.toHaveBeenCalled();
  });
});

describe('role-specific navigation', () => {
  it.each(['resident', 'field_worker', 'community_manager'])('hides admin links from %s', (role) => {
    renderWith(<AppLayout />, { user: { role } });
    expect(screen.getByText('My account')).toBeInTheDocument();
    expect(screen.queryByText('Users and roles')).not.toBeInTheDocument();
  });

  it('shows admin links to an admin', () => {
    renderWith(<AppLayout />, { user: { role: 'admin' } });
    expect(screen.getByText('Users and roles')).toBeInTheDocument();
    expect(screen.getByText('Audit log')).toBeInTheDocument();
  });
});

describe('route guards', () => {
  const tree = (
    <Routes>
      <Route path="/login" element={<p>login page</p>} />
      <Route path="/app/profile" element={<p>profile page</p>} />
      <Route element={<RequireAuth roles={['admin']} />}>
        <Route path="/admin" element={<p>admin page</p>} />
      </Route>
    </Routes>
  );
  it.each([
    [null, 'login page'],
    [{ role: 'resident' }, 'profile page'],
    [{ role: 'admin' }, 'admin page'],
  ])('user %j sees %s', (user, expected) => {
    renderWith(tree, { user }, '/admin');
    expect(screen.getByText(expected)).toBeInTheDocument();
  });
});
