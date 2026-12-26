import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { ModalController } from '@ionic/angular';
import { LoginPage } from '../app/pages/login/login.page';
import { MorePage } from '../app/pages/more/more.page';
import { TabsPage } from '../app/pages/tabs/tabs.page';
import { contrast } from './colour.testing';

/** Every style rule on the page, those inside @media and the like included */
function styleRules(): CSSStyleRule[] {
  const found: CSSStyleRule[] = [];
  const visit = (rules: CSSRuleList) =>
    Array.from(rules).forEach((rule) => {
      // Not those of Ionic's own elements, which are there once another test has drawn one
      if (rule instanceof CSSStyleRule && !rule.selectorText.includes('.sc-ion-')) found.push(rule);
      if ('cssRules' in rule) visit((rule as CSSGroupingRule).cssRules);
    });
  Array.from(document.styleSheets).forEach((sheet) => visit(sheet.cssRules));
  return found;
}

/**
 * Pairs below the spec's 4.5:1 that wait for Ivan's decision, as measured. A
 * new value fails the test: then update or remove the exception.
 */
const AWAITING_DECISION = {
  dark: [],
  // The search field
  light: [{ text: '--placeholder', on: '--surface-2', ratio: 4.25 }],
};

describe('Theme', () => {
  const root = document.documentElement;
  const token = (name: string) => getComputedStyle(root).getPropertyValue(name).trim();
  const use = (theme: 'dark' | 'light') => {
    root.setAttribute('data-theme', theme);
    root.classList.toggle('ion-palette-dark', theme === 'dark');
  };
  let pages: ComponentFixture<unknown>[];

  // Pages with styles of their own, so those are on the page too
  beforeEach(() => {
    TestBed.configureTestingModule({
      // More asks for the controller, which only IonicModule.forRoot() provides
      providers: [provideHttpClient(), provideRouter([]), { provide: ModalController, useValue: {} }],
    });
    pages = [TabsPage, MorePage, LoginPage].map((page) => TestBed.createComponent<unknown>(page));
  });

  afterEach(() => {
    root.removeAttribute('data-theme');
    root.classList.remove('ion-palette-dark');
  });

  it('gives the weekdays of a calendar the colour of secondary text', () => {
    const calendar = document.body.appendChild(document.createElement('ion-datetime'));
    for (const theme of ['dark', 'light'] as const) {
      use(theme);
      // Which of Ionic's greys it is differs between Android and the iPhone
      for (const grey of ['--ion-text-color-step-500', '--ion-text-color-step-700']) {
        expect(getComputedStyle(calendar).getPropertyValue(grey).trim()).toBe(token('--text-2'));
      }
    }
    calendar.remove();
  });

  it('is dark by default and light with data-theme="light"', () => {
    expect(token('--bg')).toBe('#0c0d0f');
    expect(getComputedStyle(root).colorScheme).toBe('dark');
    use('light');
    expect(token('--bg')).toBe('#f6f5f2');
    expect(token('--ion-background-color')).toBe('#f6f5f2');
    expect(getComputedStyle(root).colorScheme).toBe('light');
  });

  for (const theme of ['dark', 'light'] as const) {
    it(`${theme}: defines every token the styles use`, () => {
      expect(pages.length).toBe(3);
      const rules = styleRules();
      // Set by some other rule (e.g. a component's --padding-start), so not a token
      const setLocally = new Set<string>();
      // Without a fallback; Ionic's own --ion-* variables have theirs in its components
      const used = new Set<string>();
      for (const rule of rules) {
        if (!rule.selectorText.startsWith(':root')) {
          Array.from(rule.style).forEach((property) => setLocally.add(property));
        }
        (rule.cssText.match(/var\(--[\w-]+\)/g) ?? []).forEach((use) => used.add(use.slice(4, -1)));
      }
      const tokens = [...used].filter((name) => !setLocally.has(name));
      expect(tokens).toContain('--accent-text');
      expect(tokens).toContain('--tabbar-bg');

      use(theme);
      expect(tokens.filter((name) => token(name) === '')).toEqual([]);
    });

    it(`${theme}: text has a contrast of at least 4.5:1 on all it lies on, bar the known exceptions`, () => {
      use(theme);
      const pairs: [text: string, on: string][] = [
        ...['--bg', '--surface', '--surface-2', '--surface-input', '--track'].map((on): [string, string] => ['--text', on]),
        ...['--bg', '--surface', '--surface-2'].map((on): [string, string] => ['--text-2', on]),
        ['--placeholder', '--surface-input'],
        ['--placeholder', '--surface-2'],
        // The coming days of a habit's month
        ['--placeholder', '--surface'],
        ['--accent-text', '--bg'],
        ['--accent-text', '--surface'],
        ['--danger-text', '--bg'],
        ['--danger-text', '--surface'],
        ['--warning-text', '--bg'],
        ['--on-accent', '--accent'],
        // Swipe to delete
        ['--on-danger', '--danger-text'],
        // Selected chips
        ['--bg', '--text'],
        // "Password reset" on Login
        ['--success-text', '--success-tint'],
        // Tab bar: the other tabs, the open tab
        ['--text-2', '--tabbar-bg'],
        ['--accent-text', '--tabbar-bg'],
      ];
      const low = pairs
        .map(([text, on]) => ({ text, on, ratio: contrast(token(text), token(on)) }))
        .filter(({ ratio }) => !(ratio >= 4.5))
        .map((pair) => ({ ...pair, ratio: Math.round(pair.ratio * 100) / 100 }));
      expect(low).toEqual(AWAITING_DECISION[theme]);
    });
  }
});
