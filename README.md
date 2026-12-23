# Hunt and Shoot

Rychlá 3D hra do prohlížeče pro partu na Discordu: jeden je zvíře, ostatní na něj míří z hnízd. Nic se neinstaluje.

**Hrát:** <https://huntandshoot.eu>

1. Jeden klikne na **Play with friends** a pošle ostatním odkaz (**Copy link**).
2. Ostatní odkaz otevřou, napíšou jméno a kliknou na **Join**.
3. Kdo lobby založil, nastaví počet střelců, zapne nebo vypne boty a spustí hru.

Hlasitost je vpravo nahoře: `M` vypne zvuk, `−` a `+` ho ztlumí a zesílí.

Puškohled je pravé tlačítko myši nebo mezerník, kolečko přibližuje, Shift zadrží dech, levé tlačítko střílí. `R` přejde do dalšího
volného hnízda, `F` a `G` použijí vychytávky z augmentů. Po půl minutě vidí puškohledy teplo, po třech čtvrtinách honu se střílí broky.

## Jak to funguje

Stránka je složka obyčejných souborů na GitHub Pages, nic se nesestavuje. Hráči se spojují přímo mezi sebou (WebRTC), najdou se
přes veřejná místa setkání a jeden z prohlížečů dělá rozhodčího. Kdyby někomu přímé spojení nešlo, dá se přidat vlastní server:
postup je v [`server/README.md`](server/README.md), jeho adresa pak patří do `<meta name="game-server" content="wss://...">` v `index.html`.

Na vlastním počítači: `npm install --prefix server && node server/server.js`, pak <http://localhost:8080>.

## Kde co je

`src/core/config.js` čísla a pravidla, `src/animals/species.js` zvířata a schopnosti, `src/core/augments.js` augmenty,
`src/world/` les, `src/sniper/` puška a kamera za kulkou, `src/gulag/` hádka a duel, `src/net/` spojení hráčů.

Autoři použitých modelů, textur a zvuků jsou v [`CREDITS.md`](CREDITS.md).
