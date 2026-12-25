import { TestBed } from '@angular/core/testing';
import { TrendsPage } from './trends/trends.page';

describe('Tabs still to be built', () => {
  for (const [page, title, line] of [
    [TrendsPage, 'Trends', 'Your weight and energy expenditure over time will be here.'],
  ] as const) {
    it(`${title}: its title as a large title, and one line on what will be there`, () => {
      const fixture = TestBed.createComponent<unknown>(page);
      fixture.detectChanges();
      const el: HTMLElement = fixture.nativeElement;
      const text = (selector: string) => el.querySelector(selector)?.textContent?.trim();
      expect(text('app-tab-header ion-title')).toBe(title);
      expect(text('ion-content.screen-tab app-large-title ion-title')).toBe(title);
      expect(text('ion-content p')).toBe(line);
    });
  }
});
