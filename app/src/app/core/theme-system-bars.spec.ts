import { TestBed } from '@angular/core/testing';
import { SystemBarsStyle, SystemBarsStyleOptions } from '@capacitor/core';
import { SYSTEM_BARS } from './native';
import { THEME_KEY, ThemeService } from './theme.service';

// Apart from theme.service.spec.ts, which is LiftBig's unchanged
describe('ThemeService and the phone’s system bars', () => {
  const root = document.documentElement;
  let setStyle: jasmine.Spy<(options: SystemBarsStyleOptions) => Promise<void>>;
  let osChangesTo: (dark: boolean) => void;

  const start = (bars: { setStyle: typeof setStyle } | null) => {
    TestBed.configureTestingModule({ providers: [{ provide: SYSTEM_BARS, useValue: bars }] });
    const service = TestBed.inject(ThemeService);
    service.init();
    return service;
  };
  const lastStyle = () => setStyle.calls.mostRecent().args[0];

  beforeEach(() => {
    localStorage.removeItem(THEME_KEY);
    setStyle = jasmine.createSpy('setStyle').and.resolveTo();
    let prefersDark = true;
    let changed: () => void = () => undefined;
    spyOn(window, 'matchMedia').and.returnValue({
      get matches() {
        return prefersDark;
      },
      addEventListener: (_type: string, fn: () => void) => (changed = fn),
    } as unknown as MediaQueryList);
    osChangesTo = (dark) => {
      prefersDark = dark;
      changed();
    };
  });

  afterEach(() => {
    localStorage.removeItem(THEME_KEY);
    root.removeAttribute('data-theme');
    root.classList.remove('ion-palette-dark');
  });

  it('light text on both bars in the dark theme', () => {
    start({ setStyle });
    // No `bar`, so the navigation buttons follow too
    expect(lastStyle()).toEqual({ style: SystemBarsStyle.Dark });
  });

  it('dark text on both bars in the light theme, from the start and when chosen', () => {
    localStorage.setItem(THEME_KEY, 'light');
    const service = start({ setStyle });
    expect(lastStyle()).toEqual({ style: SystemBarsStyle.Light });

    service.set('dark');
    expect(lastStyle()).toEqual({ style: SystemBarsStyle.Dark });
    service.set('light');
    expect(lastStyle()).toEqual({ style: SystemBarsStyle.Light });
  });

  it('follows the phone in system mode', () => {
    localStorage.setItem(THEME_KEY, 'system');
    start({ setStyle });
    expect(lastStyle()).toEqual({ style: SystemBarsStyle.Dark });
    osChangesTo(false);
    expect(lastStyle()).toEqual({ style: SystemBarsStyle.Light });
  });

  it('light text in the light theme too where the page doesn’t reach under the bars', () => {
    const userAgent = spyOnProperty(navigator, 'userAgent').and.returnValue('Chrome/139.0.0.0 Mobile Safari/537.36');
    const service = start({ setStyle });
    service.set('light');
    expect(lastStyle()).toEqual({ style: SystemBarsStyle.Dark });

    userAgent.and.returnValue('Chrome/140.0.0.0 Mobile Safari/537.36');
    service.set('light');
    expect(lastStyle()).toEqual({ style: SystemBarsStyle.Light });

    // An iPhone's names no Chrome
    userAgent.and.returnValue('Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Mobile/15E148');
    service.set('light');
    expect(lastStyle()).toEqual({ style: SystemBarsStyle.Light });
  });

  it('a bar that can’t be styled leaves the theme working', async () => {
    setStyle.and.rejectWith(new Error('no bars'));
    start({ setStyle }).set('light');
    await Promise.resolve();
    expect(setStyle).toHaveBeenCalled();
    expect(root.getAttribute('data-theme')).toBe('light');
  });

  it('a browser has no bars to style, and the theme applies as before', () => {
    start(null).set('light');
    expect(root.getAttribute('data-theme')).toBe('light');
  });
});
