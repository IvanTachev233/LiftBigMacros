import { ComponentFixture } from '@angular/core/testing';

/** Reads and works a page the way its user does, through its elements */
export function pageDriver(fixture: ComponentFixture<unknown>) {
  const el = <T = HTMLElement>(selector: string) =>
    (fixture.nativeElement as HTMLElement).querySelector(selector) as T | null;
  const inputs = () =>
    Array.from<HTMLIonInputElement>((fixture.nativeElement as HTMLElement).querySelectorAll('ion-input'));
  const submitButton = () => el<HTMLIonButtonElement>('form ion-button[type="submit"]');

  return {
    el,
    inputs,
    submitButton,
    text: (selector: string) => el(selector)?.textContent?.replace(/\s+/g, ' ').trim(),
    field: (name: string) => el<HTMLIonInputElement>(`ion-input[name="${name}"]`),
    /** Waits for ngModel, which writes to its field a moment later */
    settle: async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    },
    fill: (values: Record<string, string>) => {
      for (const [name, value] of Object.entries(values)) {
        const input = el<HTMLIonInputElement>(`ion-input[name="${name}"]`)!;
        input.value = value;
        input.dispatchEvent(new CustomEvent('ionInput', { detail: { value } }));
      }
      fixture.detectChanges();
    },
    /** What Enter and the submit button both do */
    submit: () => {
      el('form')!.dispatchEvent(new Event('submit'));
      fixture.detectChanges();
    },
    click: (selector: string) => {
      el(selector)!.click();
      fixture.detectChanges();
    },
    /** The form can't be used, by touch, keyboard or screen reader, and shows it */
    isLocked: () => el('form')!.hasAttribute('inert') && submitButton()!.disabled,
  };
}

/** Everything written to localStorage and sessionStorage from now on, even if removed again */
export function recordStorageWrites(): () => string {
  const setItem = spyOn(Storage.prototype, 'setItem').and.callThrough();
  return () => JSON.stringify(setItem.calls.allArgs());
}
