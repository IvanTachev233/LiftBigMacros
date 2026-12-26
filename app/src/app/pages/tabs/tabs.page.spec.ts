import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TabsPage } from './tabs.page';

describe('TabsPage', () => {
  function create(): HTMLElement {
    TestBed.configureTestingModule({ imports: [TabsPage], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(TabsPage);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it('has Dashboard, Log, Library, Plan and More, in that order', () => {
    const tabs = Array.from(create().querySelectorAll('ion-tab-bar ion-tab-button')).map((b) => ({
      tab: b.getAttribute('tab'),
      icon: b.querySelector('ion-icon')?.getAttribute('name'),
      label: b.textContent?.trim(),
    }));
    expect(tabs).toEqual([
      { tab: 'dashboard', icon: 'dashboard-tab', label: 'Dashboard' },
      { tab: 'log', icon: 'log-tab', label: 'Log' },
      { tab: 'library', icon: 'library-tab', label: 'Library' },
      { tab: 'plan', icon: 'plan-tab', label: 'Plan' },
      { tab: 'more', icon: 'more-tab', label: 'More' },
    ]);
  });

  it('keeps the tab bar at the bottom, with no floating button', () => {
    const el = create();
    expect(el.querySelector('ion-tab-bar')?.getAttribute('slot')).toBe('bottom');
    expect(el.querySelector('ion-fab, ion-fab-button')).toBeNull();
  });
});
