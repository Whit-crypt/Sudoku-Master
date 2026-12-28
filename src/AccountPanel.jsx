import React, { useEffect, useState } from 'react';
import { supabase, supabaseConfigured } from './supabaseClient.js';

export default function AccountPanel({ session, recoveryMode, onRecoveryComplete, onClose, onSignOut, onSync }) {
  const [mode, setMode] = useState(recoveryMode ? 'update' : 'signin');
  useEffect(() => { if (recoveryMode) setMode('update'); }, [recoveryMode]);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const run = async (task) => { setBusy(true); setError(''); setMessage(''); try { await task(); } catch (e) { setError(e?.message || 'Something went wrong. Please try again.'); } finally { setBusy(false); } };
  const submit = (e) => { e.preventDefault(); if (mode !== 'update' && !email.trim()) return setError('Enter your email address.'); if (mode !== 'reset' && password.length < 8) return setError('Use a password with at least 8 characters.'); run(async () => {
    if (mode === 'update') { const { error } = await supabase.auth.updateUser({ password }); if (error) throw error; setPassword(''); setMode('signin'); onRecoveryComplete?.(); setMessage('Your password has been updated.'); }
    else if (mode === 'signup') { const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: window.location.origin } }); if (error) throw error; setMessage(data.session ? 'Account created. You are signed in.' : 'Check your email for a confirmation link, then return here to sign in.'); }
    else if (mode === 'signin') { const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password }); if (error) throw error; await onSync?.(); }
    else { const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin }); if (error) throw error; setMessage('If that address has an account, a password-reset email will arrive shortly.'); }
  }); };
  if (!supabaseConfigured) return <div className="account-panel"><p>Supabase is not configured on this copy of Sudoku Master yet.</p><p className="privacy-note">Create a <code>.env.local</code> file using the included <code>.env.example</code>, then restart the development server.</p><button className="brutal-button" onClick={onClose}>Close</button></div>;
  if (session?.user && !recoveryMode) return <div className="account-panel"><div className="account-avatar">{(session.user.email || 'P')[0].toUpperCase()}</div><h3>You're signed in</h3><p className="account-email">{session.user.email}</p><p className="privacy-note">Your progress is linked to this account. It can sync to another device when you sign in there.</p><button className="brutal-button primary" disabled={busy} onClick={() => run(async () => { await onSync?.(); setMessage('Progress sync checked.'); })}>Sync progress now</button><button className="brutal-button" disabled={busy} onClick={() => run(onSignOut)}>Sign out</button><button className="brutal-button" onClick={onClose}>Close</button>{message && <p className="account-message" role="status">{message}</p>}{error && <p className="account-error" role="alert">{error}</p>}</div>;
  return <div className="account-panel"><div className="account-avatar">♙</div><h3>{mode === 'signup' ? 'Create your account' : mode === 'reset' ? 'Reset password' : mode === 'update' ? 'Choose a new password' : 'Welcome back'}</h3><p className="privacy-note">Sign in to keep your Sudoku progress available across devices, or close this window and continue as a guest.</p><form onSubmit={submit}>{mode !== 'update' && <><label className="field-label" htmlFor="account-email">Email address</label><input id="account-email" type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" /></>}{mode !== 'reset' && <><label className="field-label" htmlFor="account-password">Password</label><input id="account-password" type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} minLength={8} required value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 8 characters" /></>}
    <button className="brutal-button primary" type="submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : mode === 'reset' ? 'Send reset email' : mode === 'update' ? 'Update password' : 'Sign in with email'}</button></form>
    {mode !== 'reset' && mode !== 'update' && <button className="brutal-button google-auth" disabled={busy} onClick={() => run(async () => { const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } }); if (error) throw error; })}>Continue with Google</button>}
    {mode === 'signin' && <button className="text-action" onClick={()=>{setMode('reset');setMessage('');setError('');}}>Forgot password?</button>}
    <div className="account-switch">{mode === 'update' ? null : mode === 'signup' ? <>Already registered? <button onClick={()=>setMode('signin')}>Sign in</button></> : <>New to Sudoku Master? <button onClick={()=>setMode('signup')}>Create an account</button></>}</div>
    {mode === 'reset' && <button className="text-action" onClick={()=>setMode('signin')}>Back to sign in</button>}
    {message && <p className="account-message" role="status">{message}</p>}{error && <p className="account-error" role="alert">{error}</p>}
    {mode !== 'update' && <button className="brutal-button" onClick={onClose}>Continue as guest</button>}
  </div>;
}
