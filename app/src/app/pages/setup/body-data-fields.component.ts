import { NgTemplateOutlet } from '@angular/common';
import { Component, ElementRef, OnInit, computed, inject, input, signal } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { BodyData } from '../../core/body-data.service';
import { focusField } from '../../shared/focus-field';
import { ChipGroupComponent } from '../../shared/ui/chip-group.component';
import { ACTIVITY_LEVELS, BodyDataForm, Problems, SEXES, formOf, readForm } from './body-data-form';

const FIELDS: (keyof BodyData)[] = ['sex', 'yearOfBirth', 'heightCm', 'activityLevel'];

/** The four fields of body data, for the setup screen and for changing it in More */
@Component({
  selector: 'app-body-data-fields',
  templateUrl: './body-data-fields.component.html',
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 18px;
    }

    // As the label of an input
    .field-label {
      color: var(--text);
      font-size: var(--fs-caption);
    }

    p.text-secondary {
      margin: 4px 0 8px;
    }

    // As high before a level is chosen, so that nothing below it moves
    p.means {
      min-height: 18px;
      margin: 8px 0 0;
    }
  `,
  standalone: true,
  imports: [IonicModule, NgTemplateOutlet, ChipGroupComponent],
})
export class BodyDataFieldsComponent implements OnInit {
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** What to start with; without it the fields are empty */
  readonly bodyData = input<BodyData | null>();

  protected readonly sexes = SEXES;
  protected readonly activityLevels = ACTIVITY_LEVELS;
  protected readonly form = signal<BodyDataForm>(formOf(null));
  protected readonly means = computed(
    () => ACTIVITY_LEVELS.find(({ value }) => value === this.form().activityLevel)?.means ?? '',
  );

  /** Whether all four can be saved as they are */
  readonly valid = computed(() => !!readForm(this.form()).data);

  /** The fields that were left or tried to save, whose problems are shown */
  private left = signal<ReadonlySet<keyof BodyData>>(new Set());
  /** The field being typed in: 19 may become 1990 */
  protected readonly typing = signal<keyof BodyData | null>(null);
  protected readonly problems = computed(() => {
    const { problems } = readForm(this.form());
    const shown: Problems = {};
    for (const field of this.left()) {
      if (field !== this.typing()) shown[field] = problems[field];
    }
    return shown;
  });

  ngOnInit() {
    this.form.set(formOf(this.bodyData()));
  }

  /** The body data as typed; null when something is wrong, which is then shown */
  read(): BodyData | null {
    const { data, problems } = readForm(this.form());
    this.typing.set(null);
    this.left.set(new Set(FIELDS));
    const wrong = FIELDS.find((field) => problems[field]);
    if (wrong) this.focus(wrong);
    return data;
  }

  protected set(field: keyof BodyData, value: string | null) {
    this.form.update((form) => ({ ...form, [field]: value }));
  }

  protected leave(field: keyof BodyData) {
    this.typing.set(null);
    this.left.update((left) => new Set(left).add(field));
  }

  private focus(field: keyof BodyData) {
    const { nativeElement } = this.host;
    const input = nativeElement.querySelector<HTMLIonInputElement>(`ion-input[name="${field}"]`);
    if (input) void focusField(input);
    else nativeElement.querySelector<HTMLElement>(`.${field === 'sex' ? 'sex' : 'activity-level'} [tabindex="0"]`)?.focus();
  }
}
