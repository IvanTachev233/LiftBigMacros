/** Puts the focus in a field, which has no setFocus until Ionic has loaded it */
export async function focusField(field: HTMLIonInputElement | null | undefined): Promise<void> {
  if (!field) return;
  if (!field.setFocus) {
    await customElements.whenDefined(field.localName);
    // Before its first render it would lose the focus
    await field.componentOnReady?.();
  }
  // Still missing in one that was taken off the page meanwhile
  await field.setFocus?.();
}
