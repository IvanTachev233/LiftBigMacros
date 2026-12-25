import { User } from './auth.service';

/** A JWT that jwtDecode accepts, with the user id as its subject as the API signs it; the signature is not checked */
export function fakeToken({ id = 'u1', ...claims }: Partial<User> & { exp?: number; jti?: string; ver?: number } = {}) {
  const payload = btoa(JSON.stringify({ sub: id, email: 'jane@example.com', ...claims }));
  return `header.${payload}.signature`;
}

/** Removes what a spec's session and registration left in the browser's storage */
export function clearStoredSession() {
  sessionStorage.removeItem('pending-email');
  localStorage.removeItem('access_token');
  localStorage.removeItem('refresh_token');
}
