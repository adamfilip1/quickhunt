// Why there is no connection, as a short code and as a sentence that can be shown to the player as it is.

export const REASONS = {
  // the hosted page
  not_available: 'Playing together on this page needs a Claude account that the page was shared with. Sign in to Claude, or play against bots.',
  not_granted: 'Playing together on this page needs a Claude account that the page was shared with. Sign in to Claude, or play against bots.',
  not_permitted: 'Your account cannot join rooms on this page.',
  revoked: 'Your access to this page changed, so the match was disconnected.',
  capability_disabled: 'Playing together is switched off for this page right now.',
  capability_removed: 'Playing together is switched off for this page.',
  limit_reached: 'There are too many rooms on this page right now. Try again in a minute.',
  upstream_error: 'The room did not answer. Try again in a moment.',
  // the game server
  no_server: 'The game server does not answer.',
  waking: 'Waking up the server. This can take a minute.',
  bad: 'The server did not understand this version of the game. Reload the page.',
  // directly between browsers
  no_webrtc: 'This browser does not allow direct connections between players.',
  no_library: 'The file for direct connections could not be loaded.',
  no_relay: 'No meeting point could be reached. Check the internet connection, or a firewall is in the way.',
  // everywhere
  full: 'This room is full.',
  taken: 'Another group is already using this code. Pick a different one.',
  version: 'Somebody here has a different version of the game. Everybody should reload the page.',
  replaced: 'The game was opened again in another tab, so this one was disconnected.',
  lost: 'The connection was lost.',
  offline: 'You are offline.',
  timeout: 'There was no answer in time.',
  solo: 'Playing alone against bots.',
  left: 'You left the room.',
};

/** An error with a code from the list above and a readable message. */
export class NetError extends Error {
  constructor(reason, detail) { super(detail || REASONS[reason] || REASONS.lost); this.name = 'NetError'; this.reason = reason; }
}
