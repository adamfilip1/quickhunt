// Edge function "buy": a signed-in player wants a pack. Answers with the address of a Stripe page where it can be paid.
// Secrets: STRIPE_KEY (secret key of the Stripe account), SITE (https://huntandshoot.eu). SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are there by themselves.
const env = (k) => Deno.env.get(k) || '', SITE = env('SITE') || 'https://huntandshoot.eu';
const cors = { 'Access-Control-Allow-Origin': SITE, 'Access-Control-Allow-Headers': 'authorization, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin' };
const say = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors }); if (req.method !== 'POST') return say(405, { error: 'POST only' });
  const url = env('SUPABASE_URL'), service = env('SUPABASE_SERVICE_ROLE_KEY'), token = (req.headers.get('Authorization') || '').replace(/^Bearer /, ''); if (!token) return say(401, { error: 'sign in first' });
  const who = await fetch(url + '/auth/v1/user', { headers: { apikey: service, Authorization: 'Bearer ' + token } }); if (!who.ok) return say(401, { error: 'sign in first' }); const user = await who.json();
  let pack = ''; try { pack = String((await req.json()).pack || ''); } catch { /* nothing readable in it */ } if (!/^[a-z]{2,12}$/.test(pack)) return say(400, { error: 'which pack?' });
  const rows = await (await fetch(`${url}/rest/v1/packs?id=eq.${pack}&select=stripe_price`, { headers: { apikey: service, Authorization: 'Bearer ' + service } })).json(), price = Array.isArray(rows) && rows[0]?.stripe_price; if (!price) return say(404, { error: 'this pack is not for sale' });
  // Managed Payments: Stripe is the seller towards the player and takes care of VAT, receipts, withdrawal and refunds
  const form = new URLSearchParams({ mode: 'payment', 'line_items[0][price]': price, 'line_items[0][quantity]': '1', 'managed_payments[enabled]': 'true', client_reference_id: user.id, 'metadata[player]': user.id, 'metadata[pack]': pack, success_url: SITE + '/?paid=1', cancel_url: SITE + '/?paid=0' }); if (user.email) form.set('customer_email', user.email);
  const r = await fetch('https://api.stripe.com/v1/checkout/sessions', { method: 'POST', headers: { Authorization: 'Bearer ' + env('STRIPE_KEY'), 'Stripe-Version': '2025-03-31.basil', 'Content-Type': 'application/x-www-form-urlencoded' }, body: form }), s = await r.json(); if (!r.ok || !s.url) { console.error('stripe', r.status, s?.error?.message); return say(502, { error: 'the till is closed' }); }
  return say(200, { url: s.url });
});
