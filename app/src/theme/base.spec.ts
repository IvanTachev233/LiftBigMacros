import { Component, importProvidersFrom } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { IonicModule } from '@ionic/angular';
import { BottomSheetComponent } from '../app/shared/ui/bottom-sheet.component';
import { ChipGroupComponent } from '../app/shared/ui/chip-group.component';

@Component({
  template: `
    <ion-button class="btn-primary main">Save</ion-button>
    <ion-button class="btn-primary off" [disabled]="true">Save</ion-button>
    <ion-button class="btn-secondary second">Try again</ion-button>
    <ion-button class="btn-text text" fill="clear">New food</ion-button>
    <ion-input class="input-field" label="Email" labelPlacement="stacked"></ion-input>
    <ion-searchbar class="search-field"></ion-searchbar>
    <ion-segment value="a">
      <ion-segment-button value="a"><ion-label>Foods</ion-label></ion-segment-button>
      <ion-segment-button value="b"><ion-label>Recipes</ion-label></ion-segment-button>
    </ion-segment>
    <app-chip-group label="Unit" [options]="[{ value: 'g', label: 'Grams' }, { value: 'x', label: 'Bowl' }]" value="g" />
    <div class="surface-card">12 g</div>
    <app-bottom-sheet title="Add weigh-in" primaryLabel="Save" />
  `,
  standalone: true,
  imports: [IonicModule, ChipGroupComponent, BottomSheetComponent],
})
class PartsComponent {}

/** The sizes and colours of the shared parts, by the design handover */
describe('The base of the design', () => {
  let fixture: ComponentFixture<PartsComponent>;
  const root = document.documentElement;
  const el = (selector: string) => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector)!;
  const height = (selector: string) => Math.round(el(selector).getBoundingClientRect().height);
  /** As the browser writes the colour of a token */
  const colour = (token: string) => {
    const probe = document.createElement('i');
    probe.style.color = `var(${token})`;
    document.body.append(probe);
    const value = getComputedStyle(probe).color;
    probe.remove();
    return value;
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [importProvidersFrom(IonicModule.forRoot())] });
    fixture = TestBed.createComponent(PartsComponent);
    // On screen, whatever the test page has above it
    Object.assign(fixture.nativeElement.style, { position: 'fixed', inset: '0', overflow: 'auto', zIndex: '99999' });
    fixture.detectChanges();
    const parts = 'ion-button, ion-input, ion-searchbar, ion-segment, ion-segment-button';
    while (Array.from(document.querySelectorAll(parts)).some((part) => !part.classList.contains('hydrated'))) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
  });

  it('has main buttons, second buttons and fields 52 px high', () => {
    expect(height('.main')).toBe(52);
    expect(height('.second')).toBe(52);
    expect(height('ion-input .native-wrapper')).toBe(52);
    expect(height('ion-searchbar')).toBe(52);
  });

  it('has touch targets of at least 48 px', () => {
    expect(height('.text')).toBeGreaterThanOrEqual(48);
    expect(height('.sheet-close')).toBe(48);
    expect(el('.sheet-close').getBoundingClientRect().width).toBe(48);
    expect(height('.chip')).toBe(38);
    for (const part of ['.chip', 'ion-segment-button']) {
      el(part).scrollIntoView({ block: 'center' });
      const { height: high, top, left, width } = el(part).getBoundingClientRect();
      const spare = (48 - high) / 2;
      for (const y of [top - spare + 0.5, top + high + spare - 0.5]) {
        expect(document.elementFromPoint(left + width / 2, y)?.closest(part)).toBe(el(part));
      }
    }
  });

  it('shows a main button that is off in its own colour, not faded', () => {
    const off = getComputedStyle(el('.off'));
    expect(off.opacity).toBe('1');
    expect(off.getPropertyValue('--background').trim()).toBe(
      getComputedStyle(root).getPropertyValue('--accent-off').trim(),
    );
  });

  it('fills what is selected with the text colour, never with orange', () => {
    const [selected, other] = Array.from(fixture.nativeElement.querySelectorAll('.chip') as NodeListOf<HTMLElement>);
    expect(getComputedStyle(selected).backgroundColor).toBe(colour('--text'));
    expect(getComputedStyle(selected).color).toBe(colour('--bg'));
    expect(getComputedStyle(other).borderColor).toBe(colour('--chip-line'));
  });

  it("writes in the phone's own font, with figures of equal width", () => {
    expect(getComputedStyle(root).getPropertyValue('--font-ui')).toContain('system-ui');
    for (const part of ['.surface-card', '.chip', '.sheet-title']) {
      expect(getComputedStyle(el(part)).fontFamily).toContain('system-ui');
    }
    expect(getComputedStyle(el('.surface-card')).fontVariantNumeric).toBe('tabular-nums');
    const rules = Array.from(document.styleSheets).map((sheet) => Array.from(sheet.cssRules));
    expect(rules.some((sheet) => sheet.some((rule) => rule instanceof CSSFontFaceRule))).toBeFalse();
  });

  it('rounds cards by 18 px and fields by 14 px', () => {
    expect(getComputedStyle(el('.surface-card')).borderRadius).toBe('18px');
    expect(getComputedStyle(el('ion-input .native-wrapper')).borderRadius).toBe('14px');
  });
});
