# Účty a platby kartou

Bez téhle složky hra běží úplně stejně: zbrojnice si věci pamatuje v prohlížeči. Kdo chce **přihlašování** (věci jsou na každém počítači)
a **platby kartou**, projde tyhle kroky. Přihlašování funguje i bez plateb, platby bez přihlašování ne.

Účty a hesla zakládáš a zadáváš sám. Do souborů ve hře patří jen dvě veřejné hodnoty, nikdy žádné tajemství.

## 1. Přihlašování (asi 15 minut, zdarma)

1. Na <https://supabase.com> založ projekt (region Frankfurt). Zdarma stačí, ale projekt se po týdnu, kdy se nikdo nepřihlásí, uspí a musí se
   v administraci probudit.
2. **SQL Editor**: vlož celý soubor [`schema.sql`](schema.sql) a spusť ho. Po každé změně cen nebo věcí ve hře ho spusť znovu, nic nesmaže.
3. Na <https://discord.com/developers/applications> založ aplikaci. V **OAuth2** přidej redirect `https://TVUJ-PROJEKT.supabase.co/auth/v1/callback`
   a zkopíruj Client ID a Client Secret.
4. V Supabase **Authentication, Sign In / Providers, Discord**: zapni a vlož obě hodnoty.
5. V Supabase **Authentication, URL Configuration**: Site URL `https://huntandshoot.eu`, do Redirect URLs přidej `https://huntandshoot.eu/`.
6. V Supabase **Project Settings, API Keys** zkopíruj adresu projektu a *publishable key* do `src/shop/config.js` (`url` a `key`). Hotovo.

Google, Twitch a další se přidají stejně, do `providers` v tomtéž souboru pak patří jejich název.

## 2. Platby kartou

Prodávají se balíčky věcí (`src/shop/packs.js`), ne žaludy. Žaludy jdou jen vyhrát: na herní měnu za peníze má EU zvláštní pravidla, na měnu,
která se koupit nedá, ne. Jen za peníze je jediná věc: zbraň Cluck-47. Všechno ostatní jde i vyhrát.

| `id` v databázi | Co v tom je | Cena ve hře |
| --- | --- | --- |
| `cluck` | zbraň Cluck-47 (jen za peníze) | 4,99 € |
| `parts` | všech 26 úprav | 3,99 € |
| `guns` | obyčejné skiny a střely | 4,99 € |
| `hats` | klobouky | 3,99 € |
| `all` | všechno kromě The Universe, i to, co přibude | 12,99 € |
| `universe` | legendární skin The Universe (nebo 25 000 žaludů) | 49,99 € |

Cenu na tlačítku píše `src/shop/packs.js`, účtovanou cenu určuje Stripe. Musí být stejné.

1. Na <https://stripe.com> založ účet (ptá se na podnikání, takže je potřeba IČO) a v nastavení zapni **Managed Payments**: prodejcem vůči hráči
   je pak Stripe a řeší DPH, doklady, odstoupení od smlouvy i vracení peněz.
2. V **Product catalog** vytvoř šest produktů podle tabulky nahoře. Kategorie musí být označená *Eligible for Managed Payments* (videohry).
   Cena je jednorázová a ať obsahuje daň.
3. Ceny (`price_...`) zapiš v Supabase do SQL Editoru:
   `update public.packs set stripe_price = 'price_...' where id = 'cluck';` a stejně pro ostatní řádky tabulky. Co cenu nemá, to se neprodává.
4. V Supabase **Edge Functions** vytvoř dvě funkce a vlož do nich soubory: `buy` ([`functions/buy/index.ts`](functions/buy/index.ts)) a `stripe`
   ([`functions/stripe/index.ts`](functions/stripe/index.ts)). U funkce `stripe` vypni **Verify JWT**.
5. Ve Stripe **Webhooks** přidej adresu `https://TVUJ-PROJEKT.supabase.co/functions/v1/stripe` s událostmi `checkout.session.completed`,
   `checkout.session.async_payment_succeeded` a `charge.refunded`.
6. V Supabase **Edge Functions, Secrets** ulož `STRIPE_KEY` (tajný klíč ze Stripe), `STRIPE_WEBHOOK` (podpisový klíč webhooku) a `SITE` (`https://huntandshoot.eu`).
7. V `src/shop/config.js` nastav `till: true`. Nejdřív všechno zkus v testovacím režimu Stripe kartou 4242 4242 4242 4242.

Před spuštěním musí být na webu zásady ochrany osobních údajů (Supabase drží e-mail a jméno z Discordu) a obchodní podmínky se jménem a IČO.
Daně prober s účetní.

## Jak se to chová

- Všechno kontroluje databáze: hráč smí jen volat funkce `shop_*`, do tabulek nevidí. Výplata za zápas má denní strop, aby se nevyplatilo podvádět.
- Při prvním přihlášení se do účtu jednou přenese, co má hráč v prohlížeči.
- Když jsou peníze vrácené, balíček zmizí, co si hráč vyhrál, zůstane.
- *Delete my account* ve hře smaže účet i věci.
- Když je Supabase uspané nebo nedostupné, hra jede dál, jen se nedá nakupovat.
