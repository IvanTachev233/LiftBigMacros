import { TestBed } from '@angular/core/testing';
import { LibraryPage } from './library/library.page';
import { LogPage } from './log/log.page';
import { TrendsPage } from './trends/trends.page';

describe('Tabs still to be built', () => {
  for (const [page, title, line] of [
    [LogPage, 'Log', 'What you eat each day will be here.'],
    [TrendsPage, 'Trends', 'Your weight and energy expenditure over time will be here.'],
    [LibraryPage, 'Library', 'Your own foods and recipes will be here.'],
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
