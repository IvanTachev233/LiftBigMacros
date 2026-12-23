import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { personalAddressesIn } from '../../test/email-addresses';

const ROOT = join(__dirname, '../../..');

// Files come from git: the committed ones, and new ones git doesn't ignore.
// Without a checkout (a Docker build, a source archive) there is nothing to be
// committed from, and the check is skipped.
const inCheckout = existsSync(join(ROOT, '.git'));
const itInCheckout = inCheckout ? it : it.skip;

// The repository is public, so tests and examples use made-up addresses
describe('email addresses in the repository', () => {
  itInCheckout(
    'has none in any committable file (needs a git checkout)',
    () => {
      const files = execFileSync(
        'git',
        ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
        { cwd: ROOT, encoding: 'utf8' },
      )
        .split('\0')
        // The lock file names the authors of packages
        .filter((name) => name && !name.endsWith('package-lock.json'))
        .filter((name) => existsSync(join(ROOT, name)));
      expect(files).toContain('api/src/auth/no-addresses.spec.ts');

      // Only the file names: this output can be public too
      const found = files.filter(
        (name) =>
          personalAddressesIn(readFileSync(join(ROOT, name), 'utf8')).length >
          0,
      );
      expect(found).toEqual([]);
    },
  );
});

describe('personalAddressesIn', () => {
  // Put together here, so that this file holds no address itself
  const at = (name: string, domain: string) => `${name}@${domain}`;

  it('finds addresses anywhere in a text', () => {
    const one = at('some.one+tag', 'mail.co.uk');
    const two = at('two', 'provider.com');
    expect(personalAddressesIn(`LIST=${one},${two}\n<${one}>`)).toEqual([
      one,
      two,
      one,
    ]);
  });

  it('allows the domains reserved for examples and tests', () => {
    for (const domain of ['example.com', 'mail.example.org', 'macros.test']) {
      expect(personalAddressesIn(at('lifter', domain))).toEqual([]);
    }
    const lookalike = at('lifter', 'notexample.com');
    expect(personalAddressesIn(lookalike)).toEqual([lookalike]);
  });

  it('ignores connection strings, package versions and image names', () => {
    expect(
      personalAddressesIn(
        'postgresql://app:secret@db.provider.com/macros typescript@5.9.3 icon@2x.png',
      ),
    ).toEqual([]);
  });
});
