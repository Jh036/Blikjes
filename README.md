# Blikjes

Web-app voor de telefoon om bij te houden wat welke werknemer pakt (blikjes, snacks, enz.) en wat er nog betaald moet worden.

## Functies
- **Registreren:** werknemer kiezen → producten aantikken → opslaan. De datum is aan te passen, dus achteraf invoeren kan ook.
- **Saldo's:** openstaand bedrag per werknemer, betalingen vastleggen.
- **Geschiedenis:** alle registraties, met filters; wijzigen en verwijderen.
- **Overzicht:** totalen per periode, per werknemer en per product; export naar CSV (Excel).
- **Beheer:** werknemers en producten toevoegen, wijzigen of op inactief zetten.
- **Back-up:** gegevens opslaan als bestand en terugzetten.

## Opslag
De app werkt op twee manieren:
- **Als Claude-pagina (artifact):** de gegevens staan in de online database van de pagina, in het Claude-account van de eigenaar. Alleen de eigenaar kan ze lezen en wijzigen.
- **Als losse web-app** (bijv. GitHub Pages): de gegevens staan alleen in de browser van de telefoon. Maak dan regelmatig een back-up.

## Lokaal starten
```
python3 -m http.server 8000
```
Open daarna http://localhost:8000.

## Bestanden
- `index.html`, `styles.css`, `app.js` – de app
- `sw.js`, `manifest.webmanifest`, `icons/` – installeren als app en offline werken
- `docs/PLAN.md` – het ontwerp
