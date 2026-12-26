// On a phone the return key adds a line. Sending is an explicit tap.
export function sendOnEnter(event, touch) {
  return !touch && event.key === 'Enter' && !event.shiftKey && !event.isComposing;
}

// The on-screen keyboard can shrink and pan the visual viewport without resizing
// the layout viewport. Keep the latest message in view unless reading history.
export function fitChat(back, messages, viewport) {
  if (!viewport) return () => {};
  function fit() {
    if (viewport.scale !== 1) return; // leave pinch zoom to the browser
    const atEnd = messages.scrollHeight - messages.clientHeight - messages.scrollTop < 60;
    back.style.setProperty('--chat-top', viewport.offsetTop + 'px');
    back.style.setProperty('--chat-height', viewport.height + 'px');
    if (atEnd) messages.scrollTop = messages.scrollHeight;
  }
  fit();
  viewport.addEventListener('resize', fit);
  viewport.addEventListener('scroll', fit);
  return () => {
    viewport.removeEventListener('resize', fit);
    viewport.removeEventListener('scroll', fit);
  };
}
