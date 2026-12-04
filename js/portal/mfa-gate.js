/**
 * Fiqi Group portal — required two-factor sign-in for money roles.
 *
 * Administrators (maamule) and treasurers (xisaabiye) move money and manage
 * people, so the database refuses their changes unless the session is aal2
 * (password + authenticator code). This gate makes that a guided first step
 * instead of a wall of "permission denied" errors: set up the app, scan the
 * code, type six digits, done.
 */
import { supabase } from './data.js';
import { h, icon } from './ui.js';

export const MFA_ROLES = ['maamule', 'xisaabiye', 'guddi']; // the roles that move or approve money (the database checks the same: mfa_ok())

/** Resolves true when the portal may open; otherwise it shows the setup screen. */
export async function twoFactorGate(profile) {
  if (!MFA_ROLES.includes(profile.role)) return true;
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (data?.currentLevel === 'aal2') return true;
  // Has a factor but has not used it this session: the sign-in page asks for the code.
  if (data?.nextLevel === 'aal2') {
    location.replace(`soo-gal.html?2fa=1&ku-noqo=${encodeURIComponent('maamulka.html' + location.hash)}`);
    return false;
  }
  await enrolScreen(profile);
  return false;
}

async function enrolScreen(profile) {
  // Clear any half-finished attempt before starting.
  const { data: list } = await supabase.auth.mfa.listFactors();
  for (const f of (list?.all || []).filter((x) => x.status !== 'verified')) await supabase.auth.mfa.unenroll({ factorId: f.id });

  const enr = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Fiqi Group ${new Date().toISOString().slice(0, 10)}` });
  const role = { maamule: 'maamule', xisaabiye: 'xisaabiye', guddi: 'xubin guddi' }[profile.role] || profile.role;
  const msg = h('p', { class: 'gate-msg', role: 'alert', hidden: true });
  const code = h('input', { class: 'gate-code', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 6, placeholder: '000000', 'aria-label': 'Koodka lixda lambar' });
  const go = h('button', { type: 'submit', class: 'b b-pri gate-go', text: 'Xaqiiji oo gal portalka' });

  const card = h('main', { class: 'gate' },
    h('div', { class: 'gate-card' },
      h('div', { class: 'gate-top' },
        h('img', { src: 'assets/img/mark-wide-240.webp', alt: '', width: 58, height: 36 }),
        h('span', { class: 'gate-chip' }, icon('lock', 14), 'Tallaabo amni oo qasab ah')),
      h('h1', { text: `Ilaali akoonkaaga, ${profile.full_name.split(' ')[0]}` }),
      h('p', { class: 'gate-lead', text: `Sida ${role}, waxaad maareysaa ama ansixisaa lacagta bulshada. Furaha oo keliya kuma filna: waxaad sidoo kale u baahan tahay kood ka yimaada telefoonkaaga. Waxay qaadanaysaa laba daqiiqo.` }),
      enr.error
        ? h('p', { class: 'gate-msg', text: 'Xaqiijinta labaad lama bilaabi karin hadda. Dib u cusboonaysii boggan.' })
        : h('form', { class: 'gate-steps', novalidate: true, on: { submit: async (e) => {
            e.preventDefault();
            msg.hidden = true;
            const v = code.value.replace(/\D/g, '');
            if (v.length !== 6) { msg.textContent = 'Koodku waa lix lambar.'; msg.hidden = false; return; }
            go.disabled = true; go.textContent = 'Waa la hubinayaa…';
            const r = await supabase.auth.mfa.challengeAndVerify({ factorId: enr.data.id, code: v });
            if (r.error) {
              go.disabled = false; go.textContent = 'Xaqiiji oo gal portalka';
              msg.textContent = 'Koodku waa khaldan yahay ama wuu dhacay. Geli kan hadda app-ka ka muuqda.';
              msg.hidden = false; code.value = ''; code.focus();
              return;
            }
            location.reload();
          } } },
          h('ol', {},
            h('li', {}, h('b', { text: 'Soo deji app-ka xaqiijinta' }),
              h('span', { text: 'Google Authenticator ama Microsoft Authenticator — bilaash, App Store ama Play Store.' })),
            h('li', {}, h('b', { text: 'Ku sawir koodkan' }),
              h('span', { text: 'App-ka gudihiisa: "Ku dar akoon" → "Sawir QR".' }),
              h('div', { class: 'gate-qr' }, h('img', { src: enr.data.totp.qr_code, alt: 'QR — ku sawir app-ka xaqiijinta', width: 176, height: 176 })),
              h('details', {}, h('summary', { text: 'Ma sawiri kartid? Geli furahan gacanta' }), h('code', { text: enr.data.totp.secret }))),
            h('li', {}, h('b', { text: 'Geli koodka lixda lambar' }),
              h('span', { text: 'Koodku wuxuu isbeddelaa 30-kii ilbiriqsi kasta.' }),
              code)),
          msg, go)),
      h('p', { class: 'gate-foot' },
        'Telefoonka ma lumisay hadhow? Maamule kale ayaa ka saari kara xaqiijinta. ',
        h('button', { type: 'button', class: 'linkbtn', text: 'Ka bax', on: { click: async () => { await supabase.auth.signOut(); location.href = 'soo-gal.html'; } } })));

  document.body.replaceChildren(card);
  code.addEventListener('input', () => {
    code.value = code.value.replace(/\D/g, '').slice(0, 6);
    if (code.value.length === 6) card.querySelector('form')?.requestSubmit();
  });
  setTimeout(() => code.focus(), 50);
}
