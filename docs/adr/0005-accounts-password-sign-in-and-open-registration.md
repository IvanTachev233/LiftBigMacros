# 0005. Accounts: password sign-in and open registration

- **Status:** Accepted (Ivan, 2026-12-24, with the changes listed under "Changed and added by Ivan on 2026-12-24"; the first decisions are his, of 2026-12-23)
- **Date:** 2026-12-23
- **Changes:** the "Accounts" line of [0001](0001-product-repository-hosting-and-accounts.md) and Ivan's answers Q1 and Q16 in `docs/macros-plan.md` § 2. The rest of 0001 stands.

## Context

ADR 0001 gave Macros its own accounts "with LiftBig's mechanism, a code by email", open only to addresses on an allow-list. The first build read that as sign-in by a mailed code with no password.

That was a misreading of LiftBig. There a user registers with an email address and a password and logs in with the password. A mailed code is used for two things only: confirming the address once after registering, and resetting a forgotten password. The invitation that looks like a code sign-in belongs to a coach inviting a client, which Macros doesn't have.

Ivan, 2026-12-23: users register with an email address and a password and log in with the password; the code-only sign-in goes; anyone can register, because people track their macros on their own and need no invitation.

## Options considered

### Option A — A mailed code as the only credential, with an allow-list

- Pros: no password to store; nobody outside the list can make an account.
- Cons: every sign-in waits for an email; not how LiftBig works, so its screens and code can't be copied as they are; each new person needs a change to a secret.

### Option B — LiftBig's mechanism as it is: password, a code to confirm the address and to reset, open registration

- Pros: the same screens and behaviour as LiftBig; logging in doesn't depend on mail arriving; nobody has to be added by hand.
- Cons: password hashes to protect; anyone on the internet can make an account, so the consent and privacy texts are needed before production opens; login can be guessed at.

### Option C — Option B, but registration limited to an allow-list

- Pros: LiftBig's mechanism without the public; the texts can wait until a second person joins.
- Cons: people can't simply register, which is what Ivan wants.

## Decision

Option B.

- **Register:** an email address and a password. The account is made unverified and a six-digit code is mailed to the address. Entering the code confirms the address and signs the user in.
- **Log in:** email address and password. An unconfirmed account with the right password is sent a new code and taken to the confirmation step.
- **Forgotten password:** a code mailed to a confirmed address lets the user set a new password. Doing so signs the account out on every device.
- **Who can register:** anyone. There is no allow-list and `SIGNUP_ALLOWLIST` is gone.
- **Sessions:** unchanged from 0001: short access tokens and a refresh token that rotates, as in LiftBig.
- **Codes:** LiftBig's rules: valid 15 minutes, five tries a code, one request a minute and five an hour.
- **Limits** (Ivan, 2026-12-23: "add the limits"; he confirmed the numbers on 2026-12-24): five wrong passwords in a row lock an account's login for 15 minutes, and 15 wrong code entries in 24 hours, counted per account and kind of code across codes, stop that kind of code for the account until the 24 hours have passed.
- **Passwords:** stored only as a bcrypt hash. At least six characters, as in LiftBig.

Changed and added by Ivan on 2026-12-24, when he accepted this record. Each is built in the task named and is not in the code before it. M2h, M2i, M2j and M2l were built the same day, so the lines under Consequences on six characters, accounts that never expire and changing a password describe the code before them:

- **Passwords** (task M2h): at least 8 characters, with an uppercase letter, a lowercase letter, a digit and one other character. This replaces the six-character minimum.
- **Unconfirmed accounts** (task M2i): an account whose address isn't confirmed within 24 hours is removed, so the address can be registered again. That ends both the block on an address someone else registered first and the confirmation mails without end.
- **Changing a password while signed in** (task M2j) is built.
- **Mail** (task M2k): the mail settings are filled in and mails go to Mailtrap, so a code is read in an inbox and no longer in the log.
- **Production stays closed by a registration switch** (task M2l), off in production until the consent and privacy texts exist.
- **Accepted as they are:** that registering and a locked login show whether an address has an account; and that the limits count per account, so someone who knows an address can keep its login locked. A limit per network address is added before production opens.
- **Confirmed:** Claude's three additions below, the screens' differences from LiftBig's, and the message texts.

Left out of LiftBig's mechanism: roles, coaches, clients and invites; the name field; the Terms and Privacy acceptance and the consents at registration, because Macros has no such texts yet (see Consequences).

Claude's additions, not in LiftBig (confirmed by Ivan, 2026-12-24):

- A password longer than 72 bytes is refused, because bcrypt would silently ignore what comes after.
- Logging in with an unknown address takes as long as with a known one, so the answer time doesn't show whether an address has an account.
- Logging in with a password over 72 bytes is refused like a wrong one.

## Consequences

- **Production must not be opened to the public yet.** Q1 said the consent and privacy texts are written before the second user. With open registration the second user can be anyone, so explicit consent for health-related data, a privacy policy, terms and a record of processing are needed before the production address is shared, and registration then has to record the acceptance as LiftBig's does. Until that is built, registration is switched off in production (Ivan, 2026-12-24).
- Registering tells the caller whether an address already has an account ("Email already exists"), as in LiftBig. So, more quietly, do the forgotten-password request, which takes longer for a confirmed account, and the two code routes, which answer an existing account differently from an unknown address.
- Someone can register an address that isn't theirs. Its owner then can't register or reset, anyone can have five confirmation mails an hour sent to it, and the unconfirmed account never expires.
- Both limits count per account, so anyone who knows an address can keep its login locked, and can use up its 15 daily code entries so that "Forgot password" is blocked for up to 24 hours. Sessions that are already signed in keep working. A limit per network address would reduce this and isn't built. A locked answer also shows that the address has an account.
- Guessing is now bounded: at most 5 passwords per 15 minutes on one account, and 15 code entries a day against a million values. The six-character minimum, as in LiftBig, still stands.
- Changing a password while signed in is not built; a user who wants a new one uses "Forgot password".
- The allow-list no longer exists, so its addresses are no longer a secret to set in hosting (the runbook and task Hd are changed to match).
- The spec's "Not in the MVP" list no longer includes public sign-up.
