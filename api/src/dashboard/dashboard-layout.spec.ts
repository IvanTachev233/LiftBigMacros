import { isLayout } from './dashboard-layout';

const layout = (cards: Record<string, unknown[]> = {}) =>
  ['insights', 'habits', 'nutrition', 'body'].map((id) => ({
    id,
    cards: cards[id] ?? [],
  }));

describe('A Dashboard layout', () => {
  it('has its groups in any order, with any card in any of them', () => {
    expect(isLayout(layout())).toBe(true);
    expect(
      isLayout(
        layout({
          body: ['expenditure', 'ironMg'],
          habits: ['kcal', 'macros'],
        }).reverse(),
      ),
    ).toBe(true);
  });

  it.each([
    ['not a list', 'insights'],
    ['nothing', undefined],
    ['a group too few', layout().slice(1)],
    ['a group twice', [...layout().slice(1), layout()[1]]],
    ['a group too many', [...layout(), { id: 'insights', cards: [] }]],
    ['an unknown group', [...layout().slice(1), { id: 'sleep', cards: [] }]],
    ['a group without cards', [...layout().slice(1), { id: 'insights' }]],
    ['something else in a group', layout().map((g) => ({ ...g, name: 'x' }))],
    ['a null for a group', [...layout().slice(1), null]],
    ['a card twice', layout({ body: ['macros'], habits: ['macros'] })],
    ['an unknown card', layout({ body: ['steps'] })],
    ['a card that is no text', layout({ body: [1] })],
  ])('is not one with %s', (_, value) => {
    expect(isLayout(value)).toBe(false);
  });
});
