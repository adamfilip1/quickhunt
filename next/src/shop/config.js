// Accounts and the till. Empty: both are switched off, the armory lives in the browser only and nothing here is ever contacted.
// Both values are meant to be public (Supabase, Project Settings, API keys: project URL and publishable key). Secrets never belong in this file: they are kept in Supabase.
export const CLOUD = {
  url: '',                    // https://abcdefgh.supabase.co
  key: '',                    // sb_publishable_...
  providers: ['discord'],     // which sign-in buttons there are: discord, google, twitch ... (each has to be switched on in Supabase first)
  till: false,                // true: the packs from packs.js can be bought with a card
};
