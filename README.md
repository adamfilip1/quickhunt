# Fair Game

Webová hra pro partu: jeden je zvíře, ostatní na něj z hnízd míří. Složka je hotová hra, nic se nesestavuje.

## Zahrát si s klukama hned (z tvého počítače)

Potřebuješ Node 20 nebo novější.

```sh
cd fair-game
npm install --prefix server          # jen poprvé
node server/server.js                # hra běží na http://localhost:8080
```

Ve druhém okně terminálu pustíš tunel, ať se dostanou dovnitř i ostatní. Účet není potřeba:

```sh
brew install cloudflared             # jen poprvé (Windows: winget install Cloudflare.cloudflared)
cloudflared tunnel --url http://localhost:8080
```

Vypíše se adresa `https://....trycloudflare.com`. Otevři ji, dej **Play with friends** a odkaz i s kódem na konci
(`#abcd`) pošli na Discord. Platí, dokud tunel běží.

## Stálá adresa

* **GitHub Pages:** nahraj obsah složky do repozitáře (`index.html` nahoře) a zapni Pages, vlastní doména se přidá stejně jako u
  každého jiného webu. Hráči se spojí přímo mezi sebou, bez serveru.
* **Netlify:** přetáhni celou složku na <https://app.netlify.com/drop>. Spojení funguje stejně jako na GitHub Pages.
* **Render nebo Railway:** spolehlivější, protože přes server projde i přísná síť. Postup je v `server/README.md`.

## Co se hodí vědět

* Puškohled: pravé tlačítko myši nebo mezerník (klepnutím zapneš a vypneš, pravé jde i držet). Kolečko přibližuje, Shift zadrží
  dech, levé tlačítko střílí.
* Mikrofon funguje jen na adrese s `https://` nebo na `localhost`.
* Grafika se volí sama podle počítače, ručně se dá změnit v **Settings**.
* Hráčů může být 2 až 11. Když jich je málo, doplní se boti, aby na zvíře mířili vždycky aspoň tři.
* Autoři použitých věcí jsou v `CREDITS.md`. Zvířata a zvuky z hry 0 A.D. mají licenci CC BY-SA 3.0, takže jejich uvedení nech být.

## Kde co je

`src/core/config.js` čísla a pravidla, `src/animals/species.js` zvířata a schopnosti, `src/core/augments.js` augmenty,
`src/world/` les, `src/sniper/` puška a kamera za kulkou, `src/gulag/` hádka a duel, `src/net/` spojení hráčů.
