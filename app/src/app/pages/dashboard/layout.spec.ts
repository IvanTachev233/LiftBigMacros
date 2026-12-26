import {
  CARD_SETS,
  CardGroup,
  addCard,
  canMove,
  cardTitle,
  defaultLayout,
  isSameLayout,
  layoutOf,
  moveCard,
  moveGroup,
  putAt,
  putLast,
  removeCard,
} from './layout';

/** "insights a b | habits | …" */
const text = (groups: CardGroup[]) => groups.map(({ id, cards }) => [id, ...cards].join(' ')).join(' | ');
const small = (): CardGroup[] => [
  { id: 'insights', cards: ['expenditure', 'weight-trend'] },
  { id: 'habits', cards: ['weigh-ins'] },
  { id: 'nutrition', cards: [] },
  { id: 'body', cards: ['scale-weight'] },
];

describe('The order of the Dashboard', () => {
  it('is the default until one is saved', () => {
    expect(layoutOf(null)).toEqual(defaultLayout());
    expect(layoutOf(small())).toEqual(small());
  });

  it('leaves out a card this app does not know, and has every group', () => {
    const saved = [
      { id: 'body', cards: ['steps', 'scale-weight'] },
      { id: 'sleep', cards: ['naps'] },
    ];
    expect(text(layoutOf(saved))).toBe('body scale-weight | insights | habits | nutrition');
  });

  it('takes a card out, and puts one in at the end of its own group', () => {
    const without = removeCard(small(), 'expenditure');
    expect(text(without)).toBe('insights weight-trend | habits weigh-ins | nutrition | body scale-weight');
    expect(text(addCard(without, 'expenditure'))).toContain('insights weight-trend expenditure |');
    expect(text(addCard(without, 'ironMg'))).toContain('| nutrition ironMg |');
    expect(text(addCard(without, 'steps'))).toBe(text(without));
  });

  it('puts a card in the place of another, in its group or a different one', () => {
    expect(text(putAt(small(), 'weight-trend', 'expenditure'))).toContain('insights weight-trend expenditure |');
    expect(text(putAt(small(), 'expenditure', 'weight-trend'))).toContain('insights weight-trend expenditure |');
    expect(text(putAt(small(), 'expenditure', 'weigh-ins'))).toBe(
      'insights weight-trend | habits expenditure weigh-ins | nutrition | body scale-weight',
    );
    expect(text(putLast(small(), 'weigh-ins', 'nutrition'))).toContain('| habits | nutrition weigh-ins |');
  });

  it('moves a card one place, over the end of its group too', () => {
    let groups = moveCard(small(), 'expenditure', 1);
    expect(text(groups)).toContain('insights weight-trend expenditure |');
    groups = moveCard(groups, 'expenditure', 1);
    expect(text(groups)).toContain('| habits expenditure weigh-ins |');
    groups = moveCard(moveCard(groups, 'expenditure', 1), 'expenditure', 1);
    expect(text(groups)).toContain('| habits weigh-ins | nutrition expenditure |');
    groups = moveCard(groups, 'expenditure', -1);
    expect(text(groups)).toContain('| habits weigh-ins expenditure | nutrition |');
  });

  it('goes no further than the first and the last place', () => {
    expect(text(moveCard(small(), 'expenditure', -1))).toBe(text(small()));
    expect(text(moveCard(small(), 'scale-weight', 1))).toBe(text(small()));
    expect(canMove(small(), 'expenditure')).toEqual({ up: false, down: true });
    expect(canMove(small(), 'scale-weight')).toEqual({ up: true, down: false });
    expect(canMove(small(), 'weigh-ins')).toEqual({ up: true, down: true });
  });

  it('moves a whole group', () => {
    const ids = (groups: CardGroup[]) => groups.map(({ id }) => id);
    expect(ids(moveGroup(small(), 'body', -1))).toEqual(['insights', 'habits', 'body', 'nutrition']);
    expect(ids(moveGroup(small(), 'insights', 3))).toEqual(['habits', 'nutrition', 'body', 'insights']);
    expect(ids(moveGroup(small(), 'insights', -1))).toEqual(ids(small()));
  });

  it('can tell a changed order from the same one', () => {
    expect(isSameLayout(small(), small())).toBeTrue();
    expect(isSameLayout(small(), moveCard(small(), 'expenditure', 1))).toBeFalse();
    expect(isSameLayout(small(), moveGroup(small(), 'body', -1))).toBeFalse();
  });

  it('has a name for each card, each in one set only', () => {
    const ids = CARD_SETS.reduce<string[]>((all, { cards }) => [...all, ...cards.map(({ id }) => id)], []);
    expect(new Set(ids).size).toBe(ids.length);
    // 7 of its own, macros, calories, 3 macros and the 51 nutrients
    expect(ids.length).toBe(63);
    expect(cardTitle('saturatedFatG')).toBe('Saturated fat');
    for (const { cards } of defaultLayout()) for (const card of cards) expect(cardTitle(card)).not.toBe('');
  });
});
