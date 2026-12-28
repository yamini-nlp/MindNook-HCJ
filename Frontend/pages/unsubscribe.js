const params = new URLSearchParams(window.location.search);
const button = document.getElementById('confirm');
const message = document.getElementById('message');

button.addEventListener('click', async () => {
  button.disabled = true;
  message.textContent = 'Unsubscribing…';
  try {
    const query = new URLSearchParams({ u: params.get('u') || '', t: params.get('t') || '' }).toString();
    const response = await fetch(`${window._env.SUPABASE_URL}/functions/v1/unsubscribe?${query}`, { method: 'POST' });
    if (!response.ok) throw new Error('unsubscribe_failed');
    message.textContent = 'You will no longer receive reminder emails.';
    button.hidden = true;
  } catch (e) {
    message.textContent = 'That did not work. Please try again, or turn reminders off in Settings.';
    button.disabled = false;
  }
});
