import { TestBed } from '@angular/core/testing';
import { NATIVE_APP } from '../../core/native';
import { AboutPage } from './about.page';

describe('AboutPage', () => {
  async function create(native: unknown = null) {
    TestBed.configureTestingModule({ providers: [{ provide: NATIVE_APP, useValue: native }] });
    const fixture = TestBed.createComponent(AboutPage);
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    return (selector: string) => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector);
  }

  it('has the version of the installed app', async () => {
    const el = await create({ getInfo: async () => ({ version: '1.2' }) });
    expect(el('.app')!.textContent!.replace(/\s+/g, ' ').trim()).toBe('LiftBig Macros Version 1.2');
  });

  it('has none in a browser, or when the phone does not say', async () => {
    const el = await create();
    expect(el('.app')!.textContent!.trim()).toBe('LiftBig Macros');
    TestBed.resetTestingModule();
    const failed = await create({ getInfo: () => Promise.reject(new Error('no')) });
    expect(failed('.app')!.textContent!.trim()).toBe('LiftBig Macros');
  });

  it('credits Open Food Facts and links to its licences and to the tool that takes its data over', async () => {
    const credit = (await create())('.food-data')!;
    expect(credit.textContent!.replace(/\s+/g, ' ')).toContain(
      'Contains data from Open Food Facts, available under the Open Database License.',
    );
    expect(Array.from(credit.querySelectorAll('a'), (a) => a.getAttribute('href'))).toEqual([
      'https://world.openfoodfacts.org',
      'https://opendatacommons.org/licenses/odbl/1-0/',
      'https://opendatacommons.org/licenses/dbcl/1-0/',
      'https://github.com/IvanTachev233/LiftBigMacros/tree/main/api/src/products',
      'https://world.openfoodfacts.org',
    ]);
    expect(Array.from(credit.querySelectorAll('a')).every((a) => a.target === '_blank')).toBeTrue();
  });
});
