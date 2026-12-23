const ADDRESS = /[\w.%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi;
// Names reserved for documentation and tests (RFC 2606)
const RESERVED =
  /@(?:.+\.)?(?:example\.(?:com|net|org)|test|example|invalid)$/i;
// Connection strings and other URLs: what stands before their @ is a login
const URLS = /\b[a-z][a-z0-9+.-]*:\/\/[^\s'"`<>]*/gi;
// Image names such as icon@2x.png
const IMAGE = /@\d+x\.[a-z]+$/i;

/** The email addresses in a text that may belong to someone. */
export function personalAddressesIn(text: string): string[] {
  const found = text.replace(URLS, ' ').match(ADDRESS) ?? [];
  return found.filter(
    (address) => !RESERVED.test(address) && !IMAGE.test(address),
  );
}
