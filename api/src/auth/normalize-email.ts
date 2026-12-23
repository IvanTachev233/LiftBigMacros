/** The form an address is stored and looked up in. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
