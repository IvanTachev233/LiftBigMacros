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

  it('has Log, Trends, Library and Profile, in that order', () => {
    const tabs = Array.from(create().querySelectorAll('ion-tab-bar ion-tab-button')).map((b) => ({
      tab: b.getAttribute('tab'),
      icon: b.querySelector('ion-icon')?.getAttribute('name'),
      label: b.textContent?.trim(),
    }));
    expect(tabs).toEqual([
      { tab: 'log', icon: 'journal-outline', label: 'Log' },
      { tab: 'trends', icon: 'trending-up-outline', label: 'Trends' },
      { tab: 'library', icon: 'library-outline', label: 'Library' },
      { tab: 'profile', icon: 'person-outline', label: 'Profile' },
    ]);
  });

  it('keeps the tab bar at the bottom, with no floating button', () => {
    const el = create();
    expect(el.querySelector('ion-tab-bar')?.getAttribute('slot')).toBe('bottom');
    expect(el.querySelector('ion-fab, ion-fab-button')).toBeNull();
  });
});
