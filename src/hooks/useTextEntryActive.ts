import { useEffect, useState } from 'react';

/** How much shorter than the page the visible area must be to count as "keyboard open". */
const KEYBOARD_MIN_HEIGHT_PX = 120;

const NON_TEXT_INPUT_TYPES = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

function isTextEntry(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true;
  if (target instanceof HTMLInputElement) {
    return !NON_TEXT_INPUT_TYPES.has(target.type);
  }
  return target instanceof HTMLElement && target.isContentEditable;
}

/**
 * Whether the person is typing: a text field has focus and its on-screen
 * keyboard has not been put away. Fixed bars at the bottom of the screen hide
 * on this, so they neither crowd the space the keyboard leaves nor get drawn
 * over the page, as iOS Safari does with them while a field has focus.
 *
 * Focus alone is not enough on Android, whose back button closes the keyboard
 * and leaves the field focused, so there the keyboard going away also ends it.
 * Elsewhere focus decides: on iOS a field stays in use after its on-screen
 * keyboard goes, when typing moves to a hardware keyboard.
 */
export function useTextEntryActive(): boolean {
  const [focused, setFocused] = useState(false);
  const [keyboardPutAway, setKeyboardPutAway] = useState(false);

  useEffect(() => {
    const viewport = /Android/i.test(navigator.userAgent)
      ? window.visualViewport
      : null;
    let keyboardSeen = false;

    const handleFocusIn = (event: FocusEvent) => {
      keyboardSeen = false;
      setKeyboardPutAway(false);
      setFocused(isTextEntry(event.target));
    };
    const handleFocusOut = () => {
      keyboardSeen = false;
      setFocused(false);
    };
    const handleViewportResize = () => {
      if (!viewport) return;
      const keyboardOpen =
        window.innerHeight - viewport.height * viewport.scale >
        KEYBOARD_MIN_HEIGHT_PX;
      if (keyboardOpen) {
        keyboardSeen = true;
        setKeyboardPutAway(false);
      } else if (keyboardSeen) {
        keyboardSeen = false;
        setKeyboardPutAway(true);
      }
    };

    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('focusout', handleFocusOut);
    viewport?.addEventListener('resize', handleViewportResize);
    return () => {
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('focusout', handleFocusOut);
      viewport?.removeEventListener('resize', handleViewportResize);
    };
  }, []);

  return focused && !keyboardPutAway;
}
