import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { LoginPage } from '../app/pages/login/login.page';
import { ProfilePage } from '../app/pages/profile/profile.page';
import { TabsPage } from '../app/pages/tabs/tabs.page';

/** Every style rule on the page, those inside @media and the like included */
function styleRules(): CSSStyleRule[] {
  const found: CSSStyleRule[] = [];
  const visit = (rules: CSSRuleList) =>
    Array.from(rules).forEach((rule) => {
      if (rule instanceof CSSStyleRule) found.push(rule);
      if ('cssRules' in rule) visit((rule as CSSGroupingRule).cssRules);
    });
  Array.from(document.styleSheets).forEach((sheet) => visit(sheet.cssRules));
  return found;
}

/** Relative luminance (WCAG 2) of a #rrggbb colour */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/**
 * Pairs below the spec's 4.5:1 that wait for Ivan's decision, as measured.
 * LiftBig's light placeholder is copied unchanged and misses there too. A new
 * value fails the test: then update or remove the exception.
 */
const AWAITING_DECISION = {
  dark: [],
  light: [{ text: '--placeholder', on: '--surface-input', ratio: 4.43 }],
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
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideRouter([])] });
    pages = [TabsPage, ProfilePage, LoginPage].map((page) => TestBed.createComponent<unknown>(page));
  });

  afterEach(() => {
    root.removeAttribute('data-theme');
    root.classList.remove('ion-palette-dark');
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

    it(`${theme}: text on the tabs and account screens has a contrast of at least 4.5:1, bar the known exceptions`, () => {
      use(theme);
      const pairs: [text: string, on: string][] = [
        ['--text', '--bg'],
        ['--text', '--surface'],
        ['--text', '--surface-input'],
        ['--placeholder', '--surface-input'],
        ['--text-soft', '--bg'],
        ['--text-2', '--bg'],
        ['--accent-text', '--bg'],
        ['--danger-text', '--bg'],
        ['--danger-text', '--surface'],
        ['--on-accent', '--accent'],
        // "Password reset" on Login
        ['--success-text', '--success-tint'],
        // Tab bar: the other tabs, the open tab
        ['--text-3', '--tabbar-bg'],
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
