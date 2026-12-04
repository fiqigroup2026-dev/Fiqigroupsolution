/**
 * Staff sign-in for the portal tab: email + password, then the 6-digit
 * code from an authenticator app when the account has 2-step verification
 * (administrators and treasurers must). The database itself refuses their
 * writes without the second step, so this mirrors — not replaces — that rule.
 */
import type { Session } from '@supabase/supabase-js';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';

import { supabase } from './supabase';
import { tr } from '@/lib/i18n';

export type Role = 'maamule' | 'xisaabiye' | 'guddi' | 'xubin';
export type Profile = { id: string; full_name: string; role: Role; is_active: boolean; phone: string | null };
export const ROLE_LABEL: Record<Role, string> = { maamule: 'Maamule', xisaabiye: 'Xisaabiye', guddi: 'Guddi', xubin: 'Xubin' };

type State = {
  ready: boolean; session: Session | null; profile: Profile | null; needsCode: boolean; factorId: string | null;
  signIn: (email: string, password: string) => Promise<string | null>;
  verify: (code: string) => Promise<string | null>;
  signOut: () => Promise<void>;
  reload: () => Promise<void>;
};
const Ctx = createContext<State | null>(null);
export const useSession = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error('SessionProvider missing');
  return v;
};

export const can = {
  staff: (p: Profile | null) => !!p && p.is_active && ['maamule', 'xisaabiye', 'guddi'].includes(p.role),
  approve: (p: Profile | null) => !!p && p.is_active && ['maamule', 'guddi'].includes(p.role),
  decide: (p: Profile | null) => !!p && p.is_active && ['maamule', 'guddi'].includes(p.role),
};

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [needsCode, setNeedsCode] = useState(false);
  const [factorId, setFactorId] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const { data: { session: s } } = await supabase.auth.getSession();
    setSession(s);
    if (!s) { setProfile(null); setNeedsCode(false); setReady(true); return; }
    const [{ data: p }, aal, factors] = await Promise.all([
      supabase.from('profiles').select('id, full_name, role, is_active, phone').eq('id', s.user.id).maybeSingle(),
      supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
      supabase.auth.mfa.listFactors(),
    ]);
    setProfile((p as Profile) || null);
    const totp = factors.data?.totp?.find((f) => f.status === 'verified') || null;
    setFactorId(totp?.id || null);
    setNeedsCode(!!totp && aal.data?.currentLevel !== 'aal2');
    setReady(true);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(() => reload());
    const { data: sub } = supabase.auth.onAuthStateChange(() => { reload(); });
    return () => sub.subscription.unsubscribe();
  }, [reload]);

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    if (error) return /invalid/i.test(error.message) ? tr("Iimaylka ama furaha ayaa khaldan.", "The email or password is wrong.") : /fetch|network/i.test(error.message) ? tr("Internetka ayaa go’ay.", "No internet connection.") : error.message;
    await reload();
    return null;
  };
  const verify = async (code: string) => {
    if (!factorId) return tr("Ma jiro qalab xaqiijin ah oo akoonkan ku xiran.", "No verification app is linked to this account.");
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: code.replace(/\D/g, '') });
    if (error) return /invalid|expired/i.test(error.message) ? tr("Koodhku waa khaldan yahay ama wuu dhacay. Isku day koodhka cusub.", "The code is wrong or has expired. Try the new code.") : error.message;
    await reload();
    return null;
  };
  const signOut = async () => { await supabase.auth.signOut(); await reload(); };

  return <Ctx.Provider value={{ ready, session, profile, needsCode, factorId, signIn, verify, signOut, reload }}>{children}</Ctx.Provider>;
}
