-- Hunt and Shoot: accounts and the armory. Paste all of this into the SQL editor of the Supabase project and run it. Safe to run again after an update.
-- Nobody writes into the tables directly: players may only call the functions named shop_*, and shop_paid / shop_refunded only the payment webhook (service role).

-- price: acorns, or nothing when a thing is only for sale for money. bundle: part of "everything" (the legendary ones are not)
create table if not exists public.items (key text primary key, kind text not null, price int check (price > 0), bundle boolean not null default true);
create table if not exists public.packs (id text primary key, items text[] not null, later boolean not null default false, stripe_price text);
create table if not exists public.players (
  id uuid primary key references auth.users (id) on delete cascade,
  acorns int not null default 150 check (acorns >= 0),
  worn jsonb not null default '["","","",[],""]',
  everything boolean not null default false,        -- bought the pack that includes whatever comes later
  imported boolean not null default false,
  played int not null default 0, won int not null default 0, best int not null default 0,
  day date not null default current_date, today int not null default 0, last_match timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.owned (player uuid not null references public.players (id) on delete cascade, item text not null, how text not null default 'acorns', at timestamptz not null default now(), primary key (player, item));
create table if not exists public.matches (player uuid not null references public.players (id) on delete cascade, key text not null, got int not null, at timestamptz not null default now(), primary key (player, key));
create table if not exists public.orders (id text primary key, player uuid references public.players (id) on delete set null, pack text not null, amount int, currency text, payment text, state text not null default 'paid', at timestamptz not null default now());
create index if not exists orders_payment on public.orders (payment);

alter table public.items enable row level security; alter table public.packs enable row level security; alter table public.players enable row level security;
alter table public.owned enable row level security; alter table public.matches enable row level security; alter table public.orders enable row level security;
revoke all on public.items, public.packs, public.players, public.owned, public.matches, public.orders from anon, authenticated;

insert into public.items (key, kind, price, bundle) values
  ('gun:double', 'gun', 700, true),
  ('gun:cluck', 'gun', null, true),
  ('hat:party', 'hat', 90, true),
  ('hat:egg', 'hat', 120, true),
  ('hat:cone', 'hat', 140, true),
  ('hat:plunger', 'hat', 140, true),
  ('hat:pot', 'hat', 160, true),
  ('hat:propeller', 'hat', 240, true),
  ('hat:chef', 'hat', 240, true),
  ('hat:duck', 'hat', 280, true),
  ('hat:cheese', 'hat', 280, true),
  ('hat:viking', 'hat', 320, true),
  ('hat:lampshade', 'hat', 320, true),
  ('hat:sombrero', 'hat', 340, true),
  ('hat:cactus', 'hat', 460, true),
  ('hat:cake', 'hat', 520, true),
  ('hat:unicorn', 'hat', 560, true),
  ('hat:mirrorball', 'hat', 640, true),
  ('skin:cow', 'skin', 160, true),
  ('skin:caution', 'skin', 160, true),
  ('skin:cheese', 'skin', 200, true),
  ('skin:tiles', 'skin', 200, true),
  ('skin:leopard', 'skin', 280, true),
  ('skin:sofa', 'skin', 320, true),
  ('skin:gingerbread', 'skin', 340, true),
  ('skin:pizza', 'skin', 360, true),
  ('skin:jumper', 'skin', 360, true),
  ('skin:melon', 'skin', 360, true),
  ('skin:porcelain', 'skin', 540, true),
  ('skin:glitter', 'skin', 600, true),
  ('skin:gold', 'skin', 900, true),
  ('skin:universe', 'skin', 25000, false),
  ('shot:carrot', 'shot', 120, true),
  ('shot:baguette', 'shot', 140, true),
  ('shot:banana', 'shot', 140, true),
  ('shot:paper', 'shot', 160, true),
  ('shot:hotdog', 'shot', 220, true),
  ('shot:fish', 'shot', 260, true),
  ('shot:plane', 'shot', 260, true),
  ('shot:duck', 'shot', 300, true),
  ('shot:plunger', 'shot', 300, true),
  ('shot:gnome', 'shot', 480, true),
  ('part:horn', 'part', 320, true),
  ('part:roll', 'part', 220, true),
  ('part:cone', 'part', 260, true),
  ('part:plunger', 'part', 360, true),
  ('part:whisk', 'part', 340, true),
  ('part:trumpet', 'part', 280, true),
  ('part:cuckoo', 'part', 320, true),
  ('part:duck', 'part', 360, true),
  ('part:umbrella', 'part', 240, true),
  ('part:grease', 'part', 320, true),
  ('part:powder', 'part', 360, true),
  ('part:mill', 'part', 280, true),
  ('part:reel', 'part', 340, true),
  ('part:headhunter', 'part', 380, true),
  ('part:pillow', 'part', 300, true),
  ('part:seat', 'part', 260, true),
  ('part:teddy', 'part', 240, true),
  ('part:sandbag', 'part', 360, true),
  ('part:trolley', 'part', 260, true),
  ('part:chainsaw', 'part', 420, true),
  ('part:flamingo', 'part', 240, true),
  ('part:sneakers', 'part', 240, true),
  ('part:horseshoe', 'part', 260, true),
  ('part:dice', 'part', 300, true),
  ('part:sausages', 'part', 300, true),
  ('part:fish', 'part', 280, true)
on conflict (key) do update set kind = excluded.kind, price = excluded.price, bundle = excluded.bundle;
insert into public.packs (id, items, later) values
  ('cluck', array['gun:cluck'], false),
  ('parts', array['part:horn','part:roll','part:cone','part:plunger','part:whisk','part:trumpet','part:cuckoo','part:duck','part:umbrella','part:grease','part:powder','part:mill','part:reel','part:headhunter','part:pillow','part:seat','part:teddy','part:sandbag','part:trolley','part:chainsaw','part:flamingo','part:sneakers','part:horseshoe','part:dice','part:sausages','part:fish'], false),
  ('guns', array['skin:cow','skin:caution','skin:cheese','skin:tiles','skin:leopard','skin:sofa','skin:gingerbread','skin:pizza','skin:jumper','skin:melon','skin:porcelain','skin:glitter','skin:gold','shot:carrot','shot:baguette','shot:banana','shot:paper','shot:hotdog','shot:fish','shot:plane','shot:duck','shot:plunger','shot:gnome'], false),
  ('hats', array['hat:party','hat:egg','hat:cone','hat:plunger','hat:pot','hat:propeller','hat:chef','hat:duck','hat:cheese','hat:viking','hat:lampshade','hat:sombrero','hat:cactus','hat:cake','hat:unicorn','hat:mirrorball'], false),
  ('all', array['gun:double','gun:cluck','hat:party','hat:egg','hat:cone','hat:plunger','hat:pot','hat:propeller','hat:chef','hat:duck','hat:cheese','hat:viking','hat:lampshade','hat:sombrero','hat:cactus','hat:cake','hat:unicorn','hat:mirrorball','skin:cow','skin:caution','skin:cheese','skin:tiles','skin:leopard','skin:sofa','skin:gingerbread','skin:pizza','skin:jumper','skin:melon','skin:porcelain','skin:glitter','skin:gold','shot:carrot','shot:baguette','shot:banana','shot:paper','shot:hotdog','shot:fish','shot:plane','shot:duck','shot:plunger','shot:gnome','part:horn','part:roll','part:cone','part:plunger','part:whisk','part:trumpet','part:cuckoo','part:duck','part:umbrella','part:grease','part:powder','part:mill','part:reel','part:headhunter','part:pillow','part:seat','part:teddy','part:sandbag','part:trolley','part:chainsaw','part:flamingo','part:sneakers','part:horseshoe','part:dice','part:sausages','part:fish'], true),
  ('universe', array['skin:universe'], false)
on conflict (id) do update set items = excluded.items, later = excluded.later;

/** What an account looks like from the game. */
create or replace function public.shop_view(who uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('acorns', p.acorns, 'on', p.worn, 'played', p.played, 'won', p.won, 'best', p.best, 'imported', p.imported, 'got',
    coalesce((select jsonb_agg(k order by k) from (select o.item as k from public.owned o where o.player = p.id union select i.key from public.items i where p.everything and i.bundle) q), '[]'::jsonb))
  from public.players p where p.id = who $$;

/** Who am I? Makes the account on the first call. */
create or replace function public.shop_me() returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); begin
  if me is null then raise exception 'not signed in'; end if;
  insert into public.players (id) values (me) on conflict do nothing; return public.shop_view(me);
end $$;

/** What somebody had in their browser before they signed in. Once, and not more than a diligent month is worth. */
create or replace function public.shop_import(stuff jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); left_ int := 6000; k text; c int; begin
  perform public.shop_me(); if (select p.imported from public.players p where p.id = me for update) then return public.shop_view(me); end if;
  for k in select value from jsonb_array_elements_text(case when jsonb_typeof(stuff -> 'got') = 'array' then stuff -> 'got' else '[]'::jsonb end) limit 200 loop
    select i.price into c from public.items i where i.key = k; if c is null or c > left_ then continue; end if;
    insert into public.owned (player, item, how) values (me, k, 'import') on conflict do nothing; if found then left_ := left_ - c; end if;
  end loop;
  c := case when (stuff ->> 'acorns') ~ '^[0-9]{1,6}$' then (stuff ->> 'acorns')::int else 0 end;
  update public.players p set imported = true, acorns = greatest(p.acorns, least(c, left_, 3000)) where p.id = me; return public.shop_view(me);
end $$;

/** Acorns for a thing: ok, poor, have, cash (only for money) or unknown. */
create or replace function public.shop_buy(thing text) returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); it public.items; c int; have int; begin
  perform public.shop_me(); select * into it from public.items i where i.key = thing; if it.key is null then return 'unknown'; end if; c := it.price;
  select p.acorns into have from public.players p where p.id = me for update;
  if exists (select 1 from public.owned o where o.player = me and o.item = thing) or (it.bundle and (select p.everything from public.players p where p.id = me)) then return 'have'; end if; if c is null then return 'cash'; end if;
  if have < c then return 'poor'; end if; update public.players p set acorns = p.acorns - c where p.id = me; insert into public.owned (player, item) values (me, thing); return 'ok';
end $$;

/** Remember what is on. Things nobody owns are taken off by the game when it reads this. */
create or replace function public.shop_wear(w jsonb) returns void language plpgsql security definer set search_path = '' as $$
begin perform public.shop_me(); if jsonb_typeof(w) = 'array' and length(w::text) < 500 then update public.players p set worn = w where p.id = auth.uid(); end if; end $$;

/** A match is over. The same sum as wages() in src/shop/items.js, but with limits: the browser that reports it could say anything. */
create or replace function public.shop_finish(k text, points int, place int, players int, titles int, people int) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); p public.players; pay int; prize int; n int; begin
  perform public.shop_me(); select * into p from public.players q where q.id = me for update; if k is null or length(k) > 40 or exists (select 1 from public.matches m where m.player = me and m.key = k) then return public.shop_view(me); end if;
  if p.day <> current_date then p.today := 0; end if; if p.last_match > now() - interval '45 seconds' then return public.shop_view(me); end if;
  points := least(greatest(coalesce(points, 0), 0), 4000); players := least(greatest(coalesce(players, 0), 0), 20); titles := least(greatest(coalesce(titles, 0), 0), 4); n := coalesce(people, 0);
  prize := case when players < 2 then 0 when place = 0 then 50 when place = 1 and players > 2 then 30 when place = 2 and players > 3 then 15 else 0 end;
  pay := round((round(points / 10.0) + prize + titles * 8 + 10) * (case when n > 1 then 1 else 0.5 end)); pay := least(pay, greatest(0, 2500 - p.today));
  insert into public.matches (player, key, got) values (me, k, pay); delete from public.matches m where m.player = me and m.at < now() - interval '30 days';
  update public.players q set acorns = q.acorns + pay, played = q.played + 1, won = q.won + (case when place = 0 and players > 1 then 1 else 0 end), best = greatest(q.best, points), day = current_date, today = p.today + pay, last_match = now() where q.id = me; return public.shop_view(me);
end $$;

/** Delete my account and everything that belongs to it. Paid orders stay as a number without a name. */
create or replace function public.shop_forget() returns void language plpgsql security definer set search_path = '' as $$
begin if auth.uid() is null then raise exception 'not signed in'; end if; delete from auth.users u where u.id = auth.uid(); end $$;

/** A payment has arrived (webhook only). The same one twice changes nothing. */
create or replace function public.shop_paid(session text, who uuid, which text, amount int, currency text, payment text) returns text language plpgsql security definer set search_path = '' as $$
declare q public.packs; begin
  select * into q from public.packs x where x.id = which; if q.id is null then return 'unknown pack'; end if; if not exists (select 1 from auth.users u where u.id = who) then return 'unknown player'; end if;
  insert into public.players (id) values (who) on conflict do nothing; insert into public.orders (id, player, pack, amount, currency, payment) values (session, who, which, amount, currency, payment) on conflict (id) do nothing; if not found then return 'seen'; end if;
  insert into public.owned (player, item, how) select who, k, 'card' from unnest(q.items) k on conflict (player, item) do nothing; if q.later then update public.players p set everything = true where p.id = who; end if; return 'ok';
end $$;

/** The money went back, so do the things that were bought with it (unless another order still pays for them). */
create or replace function public.shop_refunded(pay text) returns text language plpgsql security definer set search_path = '' as $$
declare o public.orders; begin
  select * into o from public.orders x where x.payment = pay for update; if o.id is null then return 'unknown'; end if; if o.state = 'refunded' then return 'seen'; end if; update public.orders x set state = 'refunded' where x.id = o.id;
  delete from public.owned w where w.player = o.player and w.how = 'card' and not exists (select 1 from public.orders y join public.packs q on q.id = y.pack where y.player = o.player and y.state = 'paid' and w.item = any (q.items));
  update public.players p set everything = exists (select 1 from public.orders y join public.packs q on q.id = y.pack where y.player = p.id and y.state = 'paid' and q.later) where p.id = o.player; return 'ok';
end $$;

revoke all on all functions in schema public from public, anon, authenticated;
grant execute on function public.shop_me(), public.shop_import(jsonb), public.shop_buy(text), public.shop_wear(jsonb), public.shop_finish(text, int, int, int, int, int), public.shop_forget() to authenticated;
grant execute on function public.shop_paid(text, uuid, text, int, text, text), public.shop_refunded(text) to service_role; grant select on public.packs to service_role;
