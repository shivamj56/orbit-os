// Signing in to Orbit's cloud (phone/SPEC.md, "From anywhere"): the ways this phone offers, in the order it gives them
// (an iPhone puts Apple's first, as Apple asks), the words for them, and whether the cloud is there at all.
//
// The words are whole sentences for each way, never a name put into one: in many languages the name changes the rest.
import type { Account, Phone, SignInWay, TvState } from "./bridge";
import { t } from "./i18n";

/** The button's title. */
export const continueWith = (way: SignInWay) => (way === "apple" ? t("Continue with Apple") : t("Continue with Google"));

/** The button while that way's sheet comes up: on the remote's screens, and on Orbit Setup's (which show a spinner). */
export const openingLine = (way: SignInWay) => (way === "apple" ? t("Opening Apple…") : t("Opening Google…"));
export const opening = (way: SignInWay) => (way === "apple" ? t("Opening Apple") : t("Opening Google"));

/** Said when the sheet closed without a word of its own. */
export const signInFailed = (way: SignInWay) => (way === "apple" ? t("Apple sign-in did not finish.") : t("Google sign-in did not finish."));

/**
 * Whether accounts, the TV's link from anywhere and Drive backups can work at all: not in a build of the app without the
 * cloud, nor, signed out, on a phone that offers no way to sign in. Without it nothing offers a button that can only fail.
 */
export const cloudOn = (account: Pick<Account, "available" | "signedIn">, phone: Pick<Phone, "signIn">) =>
  account.available && (account.signedIn || phone.signIn.length > 0);

/**
 * Whether use from anywhere may be offered: the TV is linked to this account already, or says that it can be ("link" among
 * what it can do; `tv` is its state, or what it last said while it does not answer). Orbit Home knows Orbit's cloud project
 * only where its theme names it; on any other TV no link code ever shows, and a phone that told people to look for one would
 * send them after nothing.
 */
export const reaches = (account: Pick<Account, "tvLinked">, tv?: Pick<TvState, "can"> | null) =>
  account.tvLinked || !!tv?.can?.includes("link");

/**
 * Backups of an account that signed in with Apple go to a Google Drive the person picks in Google's own sheet the first
 * time, not to the account's own: the words say "a Google Drive you choose". Signed out, they do on a phone that offers
 * Apple's sign-in.
 */
export const driveIsChosen = (account: Pick<Account, "signedIn" | "provider">, phone: Pick<Phone, "signIn">) =>
  account.signedIn ? account.provider === "apple" : phone.signIn.includes("apple");
