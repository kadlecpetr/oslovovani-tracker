# Oslovování – tracker

Jednoduchý interní mini-CRM pro sledování oslovování podnikatelů. Čistě statická aplikace (HTML + CSS + vanilla JS), bez buildu, bez serveru a bez externích závislostí – funguje offline.

## Spuštění

```
python3 -m http.server 8000
```
a otevřít `http://localhost:8000/`. Na GitHub Pages stačí nasadit obsah složky (všechny cesty jsou relativní).

## Funkce

- Kontakty (firma, IČO, kontakt, role, e-mail, telefon, web, obor, město, zdroj, poznámka, štítky).
- Pipeline Nový → Osloveno → Odpověděl → Schůzka → Nabídka → Vyhráno / Prohráno / Nezájem; tabulka i kanban (včetně přetahování).
- Historie oslovení (datum, kanál, směr, záznam, výsledek); odchozí záznam u „Nový“ posune stav na „Osloveno“.
- Follow-upy s přehledem „Dnes a po termínu“ na panelu.
- Dashboard: počty podle stavů, oslovení týden/měsíc, míra odpovědí, konverze, grafy (SVG).
- Hledání, filtry, řazení; šablony zpráv s proměnnými `{jmeno}`, `{firma}` a kopírováním.
- Import/export CSV (UTF-8 s BOM, středník) a JSON záloha; import ukáže náhled a detekuje duplicity (e-mail, IČO).

## Data

Ukládají se do `localStorage` klíče `oslovovani-tracker/data` (verze schématu `schema: 1`). **Jsou jen v tomto prohlížeči** – zálohujte exportem JSON. CSV neobsahuje historii oslovení, JSON ano. Ukázková data se načítají jen tlačítkem a mají štítek „ukázka“.

## Soubory

`index.html`, `styles.css`, `app.js`. Uživatelská data se vykreslují přes `textContent` (žádné `innerHTML`).
