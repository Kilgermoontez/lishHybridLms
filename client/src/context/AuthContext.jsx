import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { AuthContext } from './AuthContextValue';
const TOKEN_KEY = 'hybrid-lms-token';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [passwordMessage, setPasswordMessage] = useState('');
  const [loading, setLoading] = useState(Boolean(localStorage.getItem(TOKEN_KEY)));

  useEffect(() => {
    if (!localStorage.getItem(TOKEN_KEY)) return;
    api('/auth/me')
      .then(({ user: currentUser }) => setUser(currentUser))
      .catch(() => {
        localStorage.removeItem(TOKEN_KEY);
        setUser(null);
        setPasswordMessage('');
      })
      .finally(() => setLoading(false));
  }, []);

  const authenticate = useCallback(async (endpoint, credentials) => {
    const result = await api(endpoint, {
      method: 'POST',
      body: JSON.stringify(credentials),
    });
    if (result.requiresOtp) return result;
    localStorage.setItem(TOKEN_KEY, result.token);
    setUser(result.user);
    return result.user;
  }, []);

  const login = useCallback(credentials => authenticate('/auth/login', credentials), [authenticate]);
  const verifyLoginOtp = useCallback(
    credentials => authenticate('/auth/login/verify-otp', credentials),
    [authenticate]
  );
  const logout = useCallback(() => {
    api('/audit/logout', { method: 'POST', keepalive: true })
      .catch(error => console.error('Could not record sign-out:', error));
    localStorage.removeItem(TOKEN_KEY);
    setUser(null);
    setPasswordMessage('');
  }, []);
  const completePasswordReset = useCallback(async (password, challengeId, code) => {
    const result = await api('/auth/password', {
      method: 'PATCH',
      body: JSON.stringify({ password, challengeId, code }),
    });
    setPasswordMessage('Your password was updated successfully.');
    setUser(result.user);
    return result.user;
  }, []);
  const updateProfile = useCallback(async data => {
    const result = await api('/profile', { method: 'PATCH', body: data });
    setUser(result.user);
    return result.user;
  }, []);

  const value = useMemo(() => ({
    user, loading, login, verifyLoginOtp, logout, completePasswordReset, updateProfile, passwordMessage, setPasswordMessage,
  }), [user, loading, login, verifyLoginOtp, logout, completePasswordReset, updateProfile, passwordMessage]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
