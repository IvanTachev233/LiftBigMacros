import { focusField } from './focus-field';

describe('focusField', () => {
  let field: HTMLIonInputElement;
  let calls: string[];
  let tags = 0;

  // A tag of its own for each test: Ionic's are loaded once for the whole run
  beforeEach(() => {
    calls = [];
    field = document.createElement(`late-field-${++tags}`) as Element as HTMLIonInputElement;
  });

  afterEach(() => field.remove());

  /** What Ionic does a moment after the app has started */
  const load = () => {
    customElements.define(
      field.localName,
      class extends HTMLElement {
        async componentOnReady() {
          await Promise.resolve();
          calls.push('ready');
        }
        async setFocus() {
          calls.push('focus');
        }
      },
    );
  };

  it('focuses a loaded field at once', () => {
    document.body.append(field);
    load();
    void focusField(field);
    expect(calls).toEqual(['focus']);
  });

  it('waits until a field is loaded and rendered', async () => {
    document.body.append(field);
    const focused = focusField(field);
    await Promise.resolve();
    expect(calls).toEqual([]);
    load();
    await focused;
    expect(calls).toEqual(['ready', 'focus']);
  });

  it('leaves a field alone that was not on the page when it was loaded', async () => {
    const focused = focusField(field);
    load();
    await expectAsync(focused).toBeResolved();
    expect(calls).toEqual([]);
  });

  it('does nothing without a field', async () => {
    await expectAsync(focusField(null)).toBeResolved();
    await expectAsync(focusField(undefined)).toBeResolved();
  });
});
