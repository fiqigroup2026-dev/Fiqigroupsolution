/**
 * Fiqi Group — contact form, wired to Supabase.
 *
 * Replaces the original mock handler, which showed a success toast without
 * sending anything. Submissions land in public.contact_messages; the RLS
 * policy lets anonymous visitors INSERT and nobody SELECT, so messages are
 * readable only from the Supabase dashboard or with the service_role key.
 */
import { icon } from './icons.js';
import { supabase, GENERIC_ERROR } from './supabase-client.js';
import { current } from './country.js';

const form = document.getElementById('contactForm');
if (form) {
  const btn = document.getElementById('sendBtn');
  const note = document.getElementById('formMsg');
  const nameEl = document.getElementById('cf-name');
  const contactEl = document.getElementById('cf-contact');
  const reasonEl = document.getElementById('cf-reason');
  const messageEl = document.getElementById('cf-message');
  const label = btn ? btn.textContent : 'Dir fariinta';

  const toast = (m) => (window.fxToast ? window.fxToast(m) : undefined);

  const say = (text, ok) => {
    if (!note) return;
    note.replaceChildren(icon(ok ? 'checkCircle' : 'alert', 16), document.createTextNode(' ' + text));
    note.style.color = ok ? 'var(--mint)' : '#b3261e';
    note.style.display = 'block';
  };

  const busy = (on) => {
    if (!btn) return;
    btn.disabled = on;
    btn.style.opacity = on ? '0.7' : '';
    btn.style.cursor = on ? 'wait' : '';
    btn.textContent = on ? 'Waa la dirayaa…' : label;
  };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();

    const payload = {
      full_name: (nameEl?.value || '').trim(),
      contact: (contactEl?.value || '').trim(),
      reason: reasonEl?.value || 'Wax kale',
      message: (messageEl?.value || '').trim(),
      country: current(),   // the branch of the visitor's country reads it
    };

    // Mirror the CHECK constraints so the visitor gets a useful message
    // instead of a 400 from the API.
    if (payload.full_name.length < 2) {
      say('Fadlan geli magacaaga.', false);
      nameEl?.focus();
      return;
    }
    if (payload.contact.length < 3) {
      say('Fadlan geli iimayl ama taleefan aan kugu soo helno.', false);
      contactEl?.focus();
      return;
    }
    if (!payload.message) {
      say('Fadlan qor fariintaada.', false);
      messageEl?.focus();
      return;
    }

    busy(true);
    try {
      const { error } = await supabase.from('contact_messages').insert(payload);
      if (error) throw error;

      say('Mahadsanid! Fariintaada waa la helay — waan kula soo xiriiri doonaa.', true);
      toast('Fariintaada waa la diray — mahadsanid!');
      form.reset();
    } catch (error) {
      console.error('[fiqi] contact submit failed:', error);
      say(GENERIC_ERROR, false);
      toast('Dirista way fashilantay — isku day mar kale.');
    } finally {
      busy(false);
    }
  });
}
