import { foodValue } from '../../core/nutrients';
import { fakeEntry, fakeRecipeEntry } from '../log/log.testing';
import { listOf, sourcesOf } from './sources';

const iron = foodValue('ironMg')!;

describe('Where a nutrient came from', () => {
  it('adds up the same food, the most first', () => {
    const { sources, without } = sourcesOf(
      [
        fakeEntry({ id: '1', name: 'Oats', nutrients: { ironMg: 1 } }),
        fakeEntry({ id: '2', name: 'Lentils', nutrients: { ironMg: 6 } }),
        fakeEntry({ id: '3', name: 'Oats', nutrients: { ironMg: 1 } }),
      ],
      iron,
    );
    expect(sources).toEqual([
      { name: 'Lentils', amount: 6, percent: 75 },
      { name: 'Oats', amount: 2, percent: 25 },
    ]);
    expect(without).toEqual([]);
  });

  it('names the foods without a value once, and leaves out those with 0', () => {
    const { sources, without } = sourcesOf(
      [
        fakeEntry({ id: '1', name: 'Oats' }),
        fakeEntry({ id: '2', name: 'Oats' }),
        fakeEntry({ id: '3', name: 'Water', nutrients: { ironMg: 0 } }),
      ],
      iron,
    );
    expect(sources).toEqual([]);
    expect(without).toEqual(['Oats']);
  });

  it('says that a part of a recipe has no value', () => {
    const { sources, without } = sourcesOf(
      [fakeRecipeEntry({ nutrients: { ironMg: 3 }, incompleteNutrients: ['ironMg'] })],
      iron,
    );
    expect(sources).toEqual([{ name: 'Stew', amount: 3, percent: 100 }]);
    expect(without).toEqual(['part of Stew']);
  });

  it('knows the calories and macros of every food', () => {
    const { sources } = sourcesOf([fakeEntry({ kcal: 555 })], foodValue('kcal')!);
    expect(sources).toEqual([{ name: 'Oats', amount: 555, percent: 100 }]);
  });

  it('writes names as a list', () => {
    expect(listOf([])).toBe('');
    expect(listOf(['Bread'])).toBe('Bread');
    expect(listOf(['Bread', 'Soup'])).toBe('Bread and Soup');
    expect(listOf(['Bread', 'Soup', 'Cake'])).toBe('Bread, Soup and Cake');
  });
});
