# Quick Hunt

Rychlá 3D hra do prohlížeče pro partu na Discordu: jeden je zvíře, ostatní na něj míří z hnízd. Nic se neinstaluje.

**Hrát:** <https://adamfilip1.github.io/quickhunt/>

1. Jeden klikne na **Play with friends** a pošle ostatním odkaz (**Copy link**).
2. Ostatní odkaz otevřou, napíšou jméno a kliknou na **Join**.
3. Kdo lobby založil, spustí hru. Volná hnízda doplní boti.

Puškohled je pravé tlačítko myši nebo mezerník, kolečko přibližuje, Shift zadrží dech, levé tlačítko střílí.

## Jak to funguje

Stránka je složka obyčejných souborů na GitHub Pages, nic se nesestavuje. Hráči se spojují přímo mezi sebou (WebRTC), najdou se
přes veřejná místa setkání a jeden z prohlížečů dělá rozhodčího. Kdyby někomu přímé spojení nešlo, dá se přidat vlastní server:
postup je v [`server/README.md`](server/README.md), jeho adresa pak patří do `<meta name="game-server" content="wss://...">` v `index.html`.

Na vlastním počítači: `npm install --prefix server && node server/server.js`, pak <http://localhost:8080>.

## Kde co je

`src/core/config.js` čísla a pravidla, `src/animals/species.js` zvířata a schopnosti, `src/core/augments.js` augmenty,
`src/world/` les, `src/sniper/` puška a kamera za kulkou, `src/gulag/` hádka a duel, `src/net/` spojení hráčů.

Autoři použitých modelů, textur a zvuků jsou v [`CREDITS.md`](CREDITS.md).
