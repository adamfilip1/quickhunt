# Hunt and Shoot

Rychlá 3D hra do prohlížeče pro partu na Discordu: jeden je zvíře, ostatní na něj míří z hnízd. Nic se neinstaluje.

**Hrát:** <https://huntandshoot.eu>

1. Jeden klikne na **Play with friends** a pošle ostatním odkaz (**Copy link**).
2. Ostatní odkaz otevřou, napíšou jméno a kliknou na **Join**.
3. Kdo lobby založil, nastaví, kolik lidí se schovává najednou (1 až 5) a kolik střílí (1 až 10), zapne nebo vypne boty a spustí hru.

Volná místa obsadí boti. Když je lidí víc, střílí všichni, kdo zrovna nejsou zvíře, takže nikdo nečeká. Schovává-li se jich víc, kolo končí
s posledním z nich a koho trefí dřív, ten se dívá na ostatní.

Hlasitost je vpravo nahoře: `M` vypne zvuk, `−` a `+` ho ztlumí a zesílí.

Puškohled je pravé tlačítko myši (na touchpadu `C`), kolečko přibližuje, Shift zadrží dech, levé tlačítko střílí. `R` přejde do dalšího
volného hnízda, `F` a `G` použijí vychytávky z augmentů. **Mezerník** dělá to, co si každý vybere před prvním kolem: molotov, flashbang,
sonar, pes, espresso nebo klidná ruka. Po půl minutě vidí puškohledy teplo, po třech čtvrtinách honu se střílí broky (u malých zvířat dřív).

Hlava, oko a srdce (hned za přední nohou) zabíjejí na jednu ránu. Noha zvíře na chvíli zpomalí, ocas a uši mu neudělají nic. Hroch je
neprůstřelný až na oči, uši, břicho a zadek, želvě kulky odráží krunýř. Nad zvířetem, které sedm vteřin sedí na místě, začnou kroužit vrány.

**Mikrofon** musí mít zapnutý každý, kdo může být zvíře: v lobby stačí jednou něco říct. Kdo žádný nemá, dá **I have none** a jeho zvíře se pak
ozývá samo, a dost často. Pravidlo jde v lobby vypnout.

Když se dva střelci pohádají o zásah a jdou do gulagu, ostatní si klávesami `1` a `2` **vsadí** body na jednoho z nich. Kdo se trefí, dostane
dvojnásobek. Sází se jen body toho zápasu.

Na konci se nejdřív rozdají tituly (každý za 60 bodů, takže se pořadí ještě může otočit), pak se odkrývají místa odspodu a nakonec se
rozhodne mezi posledními dvěma. Vítěz dostane **korunu** a nosí ji i v dalším zápase, jeho zvíře taky. Kdo ho s ní složí, má 100 bodů navíc.

### Zbrojnice

Za každý zápas jsou žaludy: jeden za deset bodů, víc za dobré místo a za tituly (sám proti botům polovina). Kupuje se za ně:

- **Zbraně.** Dědova puška je zdarma. *Double Trouble* je dvojka: dvě rány hned po sobě a pak dlouhé nabíjení. *Cluck-47* je živá slepice
  s puškohledem: hlavu drží v klidu, ať děláš cokoli, ale po každé ráně panikaří. Je jen za peníze, proti botům se dá vyzkoušet zdarma.
- **Úpravy.** 26 věcí na šesti místech (hlaveň, puškohled, nabíjení, pažba, zespodu, přívěsek). Každá je na zbrani vidět, něco přidá a něco
  za to vezme. Na každé místo se vejde jedna, lobby je umí vypnout.
- **Vzhledy** zbraní a revolveru v gulagu, **střely**, které v záběru za kulkou letí místo kulky, a **klobouky**. Legendární *The Universe* stojí
  25 000 žaludů.

Co má kdo koupené, je uložené v jeho prohlížeči. Přihlašování (věci na každém počítači) a platby kartou jsou připravené, ale vypnuté:
jak je zapnout, je v [`supabase/README.md`](supabase/README.md).

Seznam věcí a ceny: `src/shop/items.js`. Zbraně a úpravy jsou modely v `src/sniper/` a `src/toys/`, vzhledy shader v `src/shop/skins.js`, obrázky
věcí jsou v `assets/shop/`.

## Jak to funguje

Stránka je složka obyčejných souborů na GitHub Pages, nic se nesestavuje. Hráči se spojují přímo mezi sebou (WebRTC), najdou se
přes veřejná místa setkání a jeden z prohlížečů dělá rozhodčího. Kdyby někomu přímé spojení nešlo, dá se přidat vlastní server:
postup je v [`server/README.md`](server/README.md), jeho adresa pak patří do `<meta name="game-server" content="wss://...">` v `index.html`.

Na vlastním počítači: `npm install --prefix server && node server/server.js`, pak <http://localhost:8080>.

## Statistiky

Návštěvy a odehrané hry počítá [GoatCounter](https://huntandshoot.goatcounter.com), bez cookies, jmen a kódů místností. Co se počítá, je
v `src/core/stats.js`, jak se to posílá, je v `src/core/count.js`. Na jiné adrese než huntandshoot.eu je měření vypnuté.

- `huntandshoot.eu/?ja` označí prohlížeč jako můj: vše z něj se počítá zvlášť pod `moje`. `?cizi` to zase vypne.
- `huntandshoot.eu/?ref=tiktok` je odkaz pro jedno místo: ve statistikách je vidět, kolik lidí odtud přišlo.

### Zvířata: komu přidat a komu ubrat

<https://huntandshoot.eu/zvirata> ukazuje, kolik které zvíře vydrží, když ho hraje člověk, jak často přežije celý hon a jak často si ho lidi
vezmou. **Co jsem hrál já** jsou kola uložená přímo v prohlížeči, ve kterém se hraje, **Všechny hry** se berou z GoatCounteru (tam musí být
zapnuté *Allow adding visitor counts on your website*). Po každé úpravě síly zvířat zvedni `BALANCE` v `src/animals/species.js` o jedničku,
čísla pak začnou znovu od nuly.

## Kde co je

`src/core/config.js` čísla a pravidla, `src/animals/species.js` zvířata, jejich schopnosti a hit zóny, `src/core/augments.js` augmenty,
`src/core/kits.js` schopnosti střelců na mezerník, `src/core/bets.js` sázky, `src/core/show.js` závěrečné vyhlášení, `src/shop/` zbrojnice,
`src/world/` les, `src/sniper/` puška a kamera za kulkou, `src/gulag/` hádka a duel, `src/net/` spojení hráčů.

Autoři použitých modelů, textur a zvuků jsou v [`CREDITS.md`](CREDITS.md).
