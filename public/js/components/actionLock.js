/** Serialize related actions while preserving each control's original disabled state. */
export function createButtonLock(controls) {
  let active = false;
  return function acquire() {
    if (active) return null;
    active = true;
    const previous = [...controls].map(control => [control, control.disabled]);
    previous.forEach(([control]) => { control.disabled = true; });
    let released = false;
    return function release() {
      if (released) return;
      released = true;
      previous.forEach(([control, wasDisabled]) => { control.disabled = wasDisabled; });
      active = false;
    };
  };
}
