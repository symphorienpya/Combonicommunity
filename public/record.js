(() => {
  const note = document.getElementById('private-note');
  const saveButton = document.getElementById('save-private-note');
  const status = document.getElementById('note-status');
  if (!note || !saveButton || !status) return;

  saveButton.addEventListener('click', async () => {
    saveButton.disabled = true;
    status.textContent = 'Saving…';
    status.classList.remove('error');
    try {
      const response = await fetch(`/api/records/${note.dataset.recordId}/note`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ note: note.value })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Unable to save your note.');
      status.textContent = result.note ? 'Note saved privately.' : 'Private note cleared.';
    } catch (error) {
      status.textContent = error.message;
      status.classList.add('error');
    } finally {
      saveButton.disabled = false;
    }
  });
})();
