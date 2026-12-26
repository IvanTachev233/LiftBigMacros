import { TestBed } from '@angular/core/testing';
import { ThemeService } from '../../core/theme.service';
import { AppearancePage } from './appearance.page';

describe('AppearancePage', () => {
  function create() {
    const fixture = TestBed.createComponent(AppearancePage);
    fixture.detectChanges();
    return fixture;
  }
  const radios = (fixture: ReturnType<typeof create>) =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLInputElement>('input[type="radio"]'));

  it('offers Dark, Light and System, with the current theme selected', () => {
    const fixture = create();
    expect(radios(fixture).map((radio) => radio.closest('label')!.textContent!.trim())).toEqual([
      'Dark',
      'Light',
      'System',
    ]);
    expect(radios(fixture).map(({ checked }) => checked)).toEqual([true, false, false]);
  });

  it('applies the theme that is picked', () => {
    const theme = TestBed.inject(ThemeService);
    const set = spyOn(theme, 'set').and.callFake((setting) => theme.setting.set(setting));
    const fixture = create();
    radios(fixture)[1].click();
    fixture.detectChanges();
    expect(set).toHaveBeenCalledOnceWith('light');
    expect((fixture.nativeElement as HTMLElement).querySelector('.chosen')!.textContent).toContain('Light');
  });
});
