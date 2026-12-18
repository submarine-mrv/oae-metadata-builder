// Kept in memory only, so a reload starts at log in again.
let chosen = false;

/** Records that this visitor chose to continue without an account. */
export function chooseGuest() {
  chosen = true;
}

export function forgetGuest() {
  chosen = false;
}

export function hasChosenGuest(): boolean {
  return chosen;
}
