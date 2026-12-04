# Pythagorasverkstan

Geometri för åk 7–9: rätvinkliga trianglar och Pythagoras sats, satsens omvändning, avstånd på kartan,
vardagsproblem och likformighet. Ren HTML, CSS och JavaScript utan byggsteg och utan paket.
Byggd på Skolappars startmall "stationer" (`core.js` är motorn, innehållet ligger i `app.js`).

## Stationerna
1. **Kvadraterna** – dra kateterna och bygg en triangel där kvadraten på hypotenusan får en given area.
   "Varför stämmer det?" visar ett bevis: fyra likadana trianglar som skjuts runt i en kvadrat med
   sidan a + b – den vita ytan är först c², sedan a² + b².
2. **Saknad sida** – en rätvinklig triangel i slumpad vinkel och spegling: räkna ut hypotenusan eller
   en katet (heltal, sedan en decimal). Sifferknappar på skärmen.
3. **Rätvinklig?** – dra kort med tre sidlängder till "Rätvinklig" eller "Inte rätvinklig". Nära
   missar (10, 11, 15) och snickarens 60-80-100.
4. **Kartan** – dra hörnet så att fågelvägen blir hypotenusa, räkna kateterna i rutor och avståndet i
   meter med kartans skala (1:2 000–1:25 000).
5. **Stege och skärm** – dra stegens fot till rätt avstånd och räkna höjden; tv- och mobilskärmar i
   tum, drakar, genvägar över parken, planer och banor.
6. **Skuggorna** – förstora den lilla skuggtriangeln med ett reglage tills den passar på den stora,
   och räkna ut höjden med skalfaktorn.
7. **Quiz** – åtta frågor ur en bank med 26.

Efter ett fel kommer en ledtråd (ofta riktad mot felet: "du lade ihop sidorna", "det är x²"), efter
två fel hela uträkningen. Stjärnor ges för rätt på första försöket.

## Lgr22 (matematik, åk 7–9)
- **MA.7-9.3.3** Geometriska satser och formler samt argumentation för deras giltighet.
- **MA.7-9.3.5** Likformighet och kongruens.
- **MA.7-9.3.4** Skala vid förminskning och förstoring av två- och tredimensionella objekt.
- **MA.7-9.6.3** Enkla matematiska modeller och hur de kan användas i olika situationer.

Samma lista finns i `curriculum.json` och på skärmen "För läraren".

## Speldata
`window.skolappar?.event(...)`: `round_start` och `level` (stationens nummer 1–7) när en omgång
börjar, `hint` vid ett fel eller när beviset öppnas, `round_done` med procent, `sound_off`.
Inget annat lämnar enheten; stjärnor sparas i `localStorage`.
