// How a typed text is matched to names, by the trigrams (three letters in a row)
// they share: a misspelt word shares most of them with the right one. Every word
// has to be like one of the name's, in any order. With the text matched as a
// whole, "hilltop milk" would find everything by Hilltop as well as its milk.

/** How alike two words have to be, from 0 to 1 (draft — Ivan to confirm) */
const LIKE_ENOUGH = 0.5;
// Of three letters the first two alone are half, so that "cho" would find every
// cheese and chicken (draft — Ivan to confirm)
const THREE_LETTERS_LIKE_ENOUGH = 0.6;

const enoughFor = (word: string) =>
  word.length === 3 ? THREE_LETTERS_LIKE_ENOUGH : LIKE_ENOUGH;

// More than a name has. Those after them are left out of the search
// (draft — Ivan to confirm)
const MAX_WORDS = 10;

const ACCENTS = '[\\u0300-\\u036f]';

/**
 * The words of a typed text, without accents and without the signs around them:
 * trigrams take no notice of either, so they don't make a word longer
 */
export function wordsOf(text: string): string[] {
  const words = text
    .normalize('NFD')
    .replace(new RegExp(ACCENTS, 'g'), '')
    // Postgres can't take a zero byte
    .replaceAll('\0', ' ')
    .split(/\s+/)
    .map((word) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter((word) => word !== '');
  return [...new Set(words)].slice(0, MAX_WORDS);
}

/** The same for a text in SQL. Capitals make no difference to trigrams. */
export const withoutAccents = (sql: string) =>
  `regexp_replace(normalize(${sql}, NFD), '${ACCENTS}', '', 'g')`;

/**
 * The condition for names that match `words`, and their order, best first. The
 * words are the parameters from `first` on.
 *
 * @param plainName the name in SQL; that of a product has an index on it, without
 * accents
 */
export function matchSql(
  plainName: string,
  words: readonly string[],
  first: number,
): { where: string; orderBy: string } {
  const name = withoutAccents(plainName);
  const threshold = thresholdFor(words);
  const typed = words.map((_, at) => `$${first + at}::text`);
  const howAlike = typed.map((word) => `word_similarity(${word}, ${name})`);
  const where = typed.flatMap((word, at) => {
    const enough = enoughFor(words[at]);
    // By the index, and then what the one threshold for all words let through
    return enough > threshold
      ? [`${word} <% ${name}`, `${howAlike[at]} >= ${enough}`]
      : [`${word} <% ${name}`];
  });
  return {
    where: where.join(' AND '),
    // Of names that match as well, the one with the least besides: the shortest,
    // as similarity() is slow for the tens of thousands a common word finds
    orderBy: `${howAlike.join(' + ')} DESC, length(${plainName})`,
  };
}

/** What `<%` has to go by for `words`, the least that one of them needs */
export const thresholdFor = (words: readonly string[]) =>
  Math.min(...words.map(enoughFor));
