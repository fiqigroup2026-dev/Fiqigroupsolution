/**
 * Soo gal — one sign-in for everyone with an account. What happens next
 * depends on the role the database holds for that email:
 *   maamule / xisaabiye / guddi  → the staff workspace (after the 6-digit code)
 *   xubin                        → back to the public app, with "Aniga" showing
 *                                  their gifts and membership
 */
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { Radius } from '@/constants/theme';
import { SITE } from '@/lib/config';
import { phoneHint, useCountry } from '@/lib/country';
import { can, useSession } from '@/lib/session';
import { signInWithGoogle } from '@/lib/google';
import { friendly, supabase } from '@/lib/supabase';
import { Icon } from '@/ui/icon';
import { Button, Check, Field, Notice, Screen, Segmented, tap, Txt, useTheme } from '@/ui/kit';
import { useToast } from '@/ui/toast';
import { tr } from '@/lib/i18n';

export default function SignInScreen() {
  const { ready, session, needsCode, profile } = useSession();
  const toast = useToast();
  // Once signed in (and verified), go where this role belongs.
  useEffect(() => {
    if (!ready || !session || needsCode || !profile) return;
    if (can.staff(profile)) { toast(`Ku soo dhawoow, ${profile.full_name.split(' ')[0]}`); router.replace('/maamul'); }
    else { toast('Waad soo gashay'); router.replace('/aniga'); }
  }, [ready, session, needsCode, profile, toast]);
  return session && needsCode ? <Code /> : <SignIn />;
}

/** A plain title block — a sign-in sheet needs no photograph. */
function Hero({ title, text }: { title: string; text: string }) {
  const t = useTheme();
  return (
    <View style={{ gap: 8, paddingTop: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
        <Image accessibilityLabel="Fiqi Group" source={require('@/assets/images/mark.png')} style={{ width: 24, height: 24 }} contentFit="contain" />
        <Text style={{ color: t.muted, fontSize: 13.5 }}>Akoonka Fiqi Group</Text>
      </View>
      <Txt v="h1">{title}</Txt>
      <Txt v="body">{text}</Txt>
    </View>
  );
}

type Mode = 'login' | 'signup' | 'forgot' | 'check';

/** Length is what makes a password strong (NIST 800-63B); 12 is the floor, as on the website. */
function strength(pw: string): [number, string] {
  const p = pw.toLowerCase();
  if (!pw) return [0, tr("Ugu yaraan 12 xaraf. Weedh dheer oo aad xasuusan karto ayaa ugu adag.", "At least 12 characters. A long phrase you can remember is strongest.")];
  if (['password', 'qwerty', '123456', 'fiqigroup', 'soomaaliya', 'somalia'].some((c) => p.includes(c)) && pw.length < 18) return [1, tr("Furahan waa mid caan ah — dooro mid kale.", "This password is too common — choose another.")];
  if (pw.length < 12) return [1, tr(`Weli ${12 - pw.length} xaraf ayaa ka dhiman.`, `${12 - pw.length} more characters to go.`)];
  if (pw.length < 16) return [2, tr("Waa la aqbali karaa.", "Acceptable.")];
  if (pw.length < 20) return [3, tr("Wanaagsan.", "Good.")];
  return [4, tr("Aad u adag.", "Very strong.")];
}

function SignIn() {
  const t = useTheme();
  const { signIn } = useSession();
  const { code: country, countries } = useCountry();
  const { mode: start } = useLocalSearchParams<{ mode?: string }>();
  const [mode, setMode] = useState<Mode>(start === 'signup' ? 'signup' : 'login');
  const [gBusy, setGBusy] = useState(false);
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [consent, setConsent] = useState(false);
  const [show, setShow] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const to = (m: Mode) => { tap(); setErr(null); setOk(null); setMode(m); };
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const [lvl, hint] = strength(pw);

  const login = async () => {
    if (!email.trim() || !pw) return setErr(tr("Geli iimaylka iyo furaha.", "Enter your email and password."));
    setBusy(true); setErr(null);
    const e = await signIn(email, pw);
    setBusy(false);
    if (e && /confirm/i.test(e)) { tap('warning'); setMode('check'); setOk(null); return; }
    if (e) { tap('warning'); setErr(e); } else tap('success');
  };
  const signup = async () => {
    if (name.trim().length < 2) return setErr('Geli magacaaga.');
    if (!validEmail) return setErr('Geli iimayl sax ah.');
    if (phone && phone.replace(/\D/g, '').length < 7) return setErr(tr("Taleefanku sax ma aha — sax ama ka tag madhan.", "The phone number isn’t valid — fix it or leave it empty."));
    if (lvl < 2) return setErr(hint);
    if (!consent) return setErr('Fadlan aqbal siyaasadda asturnaanta.');
    setBusy(true); setErr(null);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim().toLowerCase(), password: pw,
      options: { data: { full_name: name.trim(), phone: phone.trim() || null, country }, emailRedirectTo: `${SITE}/akoon.html` },
    });
    setBusy(false);
    if (error) { tap('warning'); return setErr(/rate|many/i.test(error.message) ? tr("Codsiyo badan. Sug dhowr daqiiqo.", "Too many attempts. Wait a few minutes.") : /password/i.test(error.message) ? tr("Furahan lama aqbalin — dooro mid dheer.", "That password wasn’t accepted — choose a longer one.") : friendly(error, 'Akoonka lama samayn karin. Isku day mar kale.')); }
    tap('success');
    if (data.session) return; // confirmation switched off: the session effect routes onward
    setMode('check');
  };
  const forgot = async () => {
    if (!validEmail) return setErr('Geli iimayl sax ah.');
    setBusy(true); setErr(null);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${SITE}/furaha.html` });
    setBusy(false);
    if (error && /rate|many/i.test(error.message)) return setErr(tr("Codsiyo badan. Sug dhowr daqiiqo.", "Too many attempts. Wait a few minutes."));
    // Same answer whether or not the address has an account.
    setOk(tr(`Haddii akoon ku xiran yahay ${email.trim()}, xiriir aad ku dooranayso furo cusub ayaa hadda loo diray.`, `If an account uses ${email.trim()}, a link to choose a new password has been sent.`));
  };
  const resend = async () => {
    setBusy(true);
    const { error } = await supabase.auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo: `${SITE}/akoon.html` } });
    setBusy(false);
    if (error) setErr(/rate|many|seconds/i.test(error.message) ? tr("Sug hal daqiiqo ka hor intaadan mar kale codsan.", "Wait a minute before asking again.") : tr("Lama diri karin.", "Couldn’t send."));
    else setOk(tr("Waa la diray. Eeg sanduuqaaga (iyo Spam).", "Sent. Check your inbox (and Spam)."));
  };

  if (mode === 'check') {
    return (
      <Screen>
        <Animated.View entering={FadeInDown.duration(240)} style={{ gap: 12, paddingTop: 24 }}>
          <Icon name="mail" size={30} color={t.ink} width={1.5} />
          <Txt v="h1">{tr("Eeg iimaylkaaga", "Check your email")}</Txt>
          <Txt>{tr(`Xiriir xaqiijin ah ayaan u dirnay ${email.trim()}. Riix si akoonkaagu u furmo, kadibna halkan ku soo gal.`, `We sent a confirmation link to ${email.trim()}. Tap it to open your account, then sign in here.`)}</Txt>
        </Animated.View>
        {ok ? <Notice tone="ok" text={ok} /> : null}
        {err ? <Notice tone="bad" text={err} /> : null}
        <Button title="Mar kale ii soo dir" kind="secondary" icon="refresh" loading={busy} onPress={resend} />
        <Button title={tr("Soo gal", "Sign in")} icon="lock" onPress={() => to('login')} />
        <Txt v="small" center>{tr("Ma arkin? Eeg galka Spam. Email-ku wuxuu ka imanayaa ogeysiis@fiqigroup.org.", "Not there? Check Spam. The email comes from ogeysiis@fiqigroup.org.")}</Txt>
      </Screen>
    );
  }

  return (
    <Screen>
      <Animated.View entering={FadeInDown.duration(400)}>
        <Hero title={mode === 'signup' ? tr("Samee akoon", "Create account") : mode === 'forgot' ? tr("Furo cusub", "New password") : tr("Soo gal", "Sign in")}
          text={mode === 'signup' ? tr("Tabarucyadaada, rasiidyadaada iyo xubinnimadaada — meel keliya. Bilaash.", "Your gifts, receipts and membership — in one place. Free.")
            : mode === 'forgot' ? tr("Geli iimaylkaaga — xiriir aad ku dooranayso furo cusub ayaan kuu soo diraynaa.", "Enter your email — we’ll send you a link to choose a new password.")
            : tr("Xubnaha: tabarucyadaada iyo xubinnimadaada. Shaqaalaha: ansixinta, codsiyada iyo wada-hadallada.", "Members: your gifts and membership. Staff: approvals, requests and conversations.")} />
      </Animated.View>
      {mode !== 'forgot' ? (
        <Segmented<'login' | 'signup'> options={[['login', tr("Soo gal", "Sign in")], ['signup', tr("Samee akoon", "Create account")]]} value={mode === 'signup' ? 'signup' : 'login'} onChange={(m) => to(m)} />
      ) : null}

      {mode === 'signup' ? <Field label={tr("Magacaaga oo dhan", "Your full name")} value={name} onChangeText={setName} autoComplete="name" textContentType="name" /> : null}
      <Field label={tr("Iimaylka", "Email")} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType={mode === 'signup' ? 'emailAddress' : 'username'} />
      {mode === 'signup' ? <Field label={tr("Taleefan", "Phone")} optional value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" placeholder={phoneHint(country, countries)} /> : null}
      {mode !== 'forgot' ? (
        <View style={{ gap: 8 }}>
          <View>
            <Field label={mode === 'signup' ? tr("Furo sir ah", "Choose a password") : tr("Furaha", "Password")} value={pw} onChangeText={setPw} secureTextEntry={!show}
              autoComplete={mode === 'signup' ? 'new-password' : 'password'} textContentType={mode === 'signup' ? 'newPassword' : 'password'}
              onSubmitEditing={mode === 'login' ? login : undefined} returnKeyType={mode === 'login' ? 'go' : 'next'} />
            <Text onPress={() => setShow((v) => !v)} style={{ position: 'absolute', right: 14, top: 40, color: t.pri, fontWeight: '700', fontSize: 13 }}>{show ? tr("Qari", "Hide") : tr("Muuji", "Show")}</Text>
          </View>
          {mode === 'signup' ? (
            <>
              <View style={{ flexDirection: 'row', gap: 4 }}>
                {[1, 2, 3, 4].map((n) => <View key={n} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: n <= lvl ? ['#F04438', '#F5A524', '#12B76A', '#067647'][lvl - 1] : t.line2 }} />)}
              </View>
              <Txt v="small">{hint}</Txt>
            </>
          ) : (
            <Text onPress={() => to('forgot')} style={{ alignSelf: 'flex-end', color: t.pri, fontWeight: '700', fontSize: 13.5, paddingVertical: 4 }}>{tr("Furaha ma ilaawday?", "Forgot your password?")}</Text>
          )}
        </View>
      ) : null}
      {mode === 'signup' ? <Check value={consent} onChange={setConsent} label={tr("Waan aqbalay siyaasadda asturnaanta ee Fiqi Group.", "I accept Fiqi Group’s privacy policy.")} /> : null}

      {err ? <Notice tone="bad" text={err} /> : null}
      {ok ? <Notice tone="ok" text={ok} /> : null}
      {mode === 'login' ? <Button title={tr("Soo gal", "Sign in")} icon="lock" loading={busy} onPress={login} /> : null}
      {mode === 'signup' ? <Button title={tr("Samee akoon", "Create account")} icon="user" loading={busy} onPress={signup} haptic="medium" /> : null}
      {mode !== 'forgot' ? (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ flex: 1, height: 1, backgroundColor: t.line }} />
            <Text style={{ color: t.muted, fontSize: 13 }}>{tr("ama", "or")}</Text>
            <View style={{ flex: 1, height: 1, backgroundColor: t.line }} />
          </View>
          <Button title={tr("Ku sii wad Google", "Continue with Google")} kind="secondary" icon="globe" loading={gBusy} onPress={async () => {
            setErr(null); setGBusy(true);
            const e = await signInWithGoogle();
            setGBusy(false);
            if (e) setErr(e);
          }} />
        </>
      ) : null}
      {mode === 'forgot' ? (
        <>
          <Button title={tr("Ii soo dir xiriirka", "Send me the link")} icon="send" loading={busy} onPress={forgot} />
          <Button title={tr("Ku noqo soo galka", "Back to sign in")} kind="ghost" onPress={() => to('login')} />
        </>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 10, padding: 14, borderRadius: Radius.md, backgroundColor: t.surface2 }}>
        <Icon name="shield" size={17} color={t.muted} />
        <Txt v="small" style={{ flex: 1 }}>{tr("Akoon cusub waa xubin. Shaqaalaha (guddi, xisaabiye, maamule) waxaa doorka siiya maamulaha oo keliya.", "A new account is a member. Only an administrator can give a staff role (committee, treasurer, admin).")}</Txt>
      </View>
    </Screen>
  );
}

function Code() {
  const t = useTheme();
  const { verify, signOut } = useSession();
  const [code, setCode] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const go = async (c = code) => {
    if (c.replace(/\D/g, '').length !== 6) return setErr('Geli 6-da lambar.');
    setBusy(true); setErr(null);
    const e = await verify(c);
    setBusy(false);
    if (e) { tap('warning'); setErr(e); setCode(''); } else tap('success');
  };
  return (
    <Screen>
      <Hero title="Xaqiijinta labaad" text="Fur barnaamijka xaqiijinta (Google ama Microsoft Authenticator) oo geli 6-da lambar ee Fiqi Group." />
      <Pressable onPress={() => input.current?.focus()} accessibilityLabel="Geli koodhka" style={{ flexDirection: 'row', justifyContent: 'center', gap: 8 }}>
        {Array.from({ length: 6 }).map((_, i) => (
          <View key={i} style={{ width: 46, height: 58, borderRadius: 14, borderWidth: 1.5, borderColor: i === code.length ? t.pri : t.line2, backgroundColor: t.surface, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 26, fontWeight: '800', color: t.ink }}>{code[i] || ''}</Text>
          </View>
        ))}
      </Pressable>
      <TextInput ref={input} value={code} onChangeText={(v) => { const d = v.replace(/\D/g, '').slice(0, 6); setCode(d); setErr(null); if (d.length === 6) go(d); }}
        keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={6} autoFocus accessibilityLabel="Koodhka 6-da lambar"
        style={{ position: 'absolute', opacity: 0, width: 1, height: 1 }} />
      <Text style={{ textAlign: 'center', color: t.muted, fontSize: 13 }}>Koodhku wuxuu isbeddelaa 30-kii ilbiriqsi.</Text>
      {err ? <Notice tone="bad" text={err} /> : null}
      <Button title="Xaqiiji" icon="shield" loading={busy} onPress={() => go()} />
      <Button title="Ka bax" kind="ghost" onPress={signOut} />
    </Screen>
  );
}
