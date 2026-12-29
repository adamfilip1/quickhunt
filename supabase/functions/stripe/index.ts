// Edge function "stripe": Stripe calls it when somebody has paid or got the money back. Switch "Verify JWT" OFF for this one: Stripe signs its messages in its own way.
// Secrets: STRIPE_WEBHOOK (signing secret of the webhook, whsec_...). Events: checkout.session.completed, checkout.session.async_payment_succeeded, charge.refunded.
const env = (k) => Deno.env.get(k) || '', hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
/** Is this really from Stripe, and not older than five minutes? */
async function genuine(body, header, secret) {
  const parts = (header || '').split(',').map((p) => p.trim().split('=')), t = parts.find((p) => p[0] === 't')?.[1], sigs = parts.filter((p) => p[0] === 'v1').map((p) => p[1]); if (!secret || !t || !sigs.length || Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), want = hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${body}`)));
  return sigs.some((s) => { if (s.length !== want.length) return false; let d = 0; for (let i = 0; i < s.length; i++) d |= s.charCodeAt(i) ^ want.charCodeAt(i); return d === 0; });
}
const rpc = async (name, args) => { const key = env('SUPABASE_SERVICE_ROLE_KEY'), r = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, body: JSON.stringify(args) }); if (!r.ok) throw new Error(`${name} ${r.status} ${await r.text()}`); return r.json(); };

Deno.serve(async (req) => {
  const body = await req.text(); if (!(await genuine(body, req.headers.get('Stripe-Signature'), env('STRIPE_WEBHOOK')))) return new Response('not from Stripe', { status: 400 });
  const e = JSON.parse(body), o = e.data?.object || {}; let done = 'ignored';
  try {
    if ((e.type === 'checkout.session.completed' && o.payment_status === 'paid') || e.type === 'checkout.session.async_payment_succeeded') done = await rpc('shop_paid', { session: o.id, who: o.metadata?.player || o.client_reference_id, which: o.metadata?.pack || '', amount: o.amount_total ?? null, currency: o.currency ?? null, payment: o.payment_intent ?? null });
    else if (e.type === 'charge.refunded' && o.refunded && o.payment_intent) done = await rpc('shop_refunded', { pay: o.payment_intent });
  } catch (x) { console.error(String(x)); return new Response('try again', { status: 500 }); } // Stripe repeats it later
  return new Response(JSON.stringify({ done }), { headers: { 'Content-Type': 'application/json' } });
});
