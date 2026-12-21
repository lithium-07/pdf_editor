const NON_TEXT_INPUTS = new Set(['range', 'checkbox', 'radio', 'button', 'color', 'submit', 'reset', 'file']);

// True when a key press is going into a text field, so editor shortcuts
// should leave it alone. Sliders, checkboxes and buttons do not count.
export function isTyping(e) {
  const t = e.target;
  if (!t) return false;
  if (t.isContentEditable || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') return true;
  return t.tagName === 'INPUT' && !NON_TEXT_INPUTS.has((t.type || 'text').toLowerCase());
}
