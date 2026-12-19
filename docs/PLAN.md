# Blikjes – plan

App om bij te houden wat welke werknemer pakt (blikjes, snacks, enz.), zodat er later afgerekend kan worden.

## Uitgangspunten

| Onderwerp | Keuze |
|---|---|
| Gebruiker | Alleen de beheerder (één persoon) registreert alles |
| Apparaat | Telefoon (mobiel eerst, grote knoppen) |
| Omvang | Ongeveer 20 werknemers |
| Betalen | Niet direct; openstaande bedragen worden bijgehouden en later als betaald gemarkeerd |
| Datum | Elke registratie krijgt een datum; standaard vandaag, maar die is aan te passen (ook achteraf invoeren) |
| Producten | Zelf toe te voegen en aan te passen |
| Voorraad | Niet nodig |

## Functies

### 1. Registreren
- Werknemer kiezen → product(en) kiezen → aantal (standaard 1) → datum (standaard vandaag) → opslaan.
- Meerdere producten tegelijk op één persoon kunnen zetten.
- Doel: een registratie in een paar tikken.

### 2. Geschiedenis / corrigeren
- Lijst van alle registraties, nieuwste eerst.
- Filteren op werknemer, product en periode.
- Registratie wijzigen of verwijderen.

### 3. Openstaand saldo en betalingen
- Per werknemer: totaal openstaand bedrag.
- Betaling vastleggen (bedrag + datum), of "alles tot datum X betaald" markeren.
- Overzicht van wat iemand heeft gepakt sinds de laatste betaling.

### 4. Overzichten
- Per werknemer per periode (bijv. per maand): wat gepakt, hoeveel, totaalbedrag.
- Totaaloverzicht van iedereen voor een gekozen periode.
- Export naar CSV/Excel.

### 5. Beheer
- **Werknemers:** toevoegen, naam wijzigen, op inactief zetten (niet verwijderen, zodat de geschiedenis bewaard blijft).
- **Producten:** toevoegen, naam en prijs wijzigen, op inactief zetten.

## Gegevensmodel

```
Werknemer   : id, naam, actief
Product     : id, naam, prijs, actief
Registratie : id, werknemer_id, product_id, aantal, prijs_op_moment, datum, aangemaakt_op
Betaling    : id, werknemer_id, bedrag, datum, opmerking
```

- `prijs_op_moment`: bij elke registratie wordt de prijs van dat moment opgeslagen, zodat een latere prijswijziging oude registraties niet verandert.
- Openstaand saldo = som(aantal × prijs_op_moment) − som(betalingen).

## Schermen

1. **Registreren** (startscherm): raster met werknemers → raster met producten → aantal/datum → opslaan.
2. **Saldo's:** lijst van werknemers met hun openstaand bedrag; tik voor details en "betaling vastleggen".
3. **Geschiedenis:** registraties met filters, wijzigen/verwijderen.
4. **Overzicht:** periode kiezen → totalen per werknemer → exporteren.
5. **Beheer:** werknemers en producten.

Navigatie: tabbalk onderin (Registreren · Saldo's · Geschiedenis · Meer).

## Techniek (voorstel)

- **Web-app (PWA)** die je op je telefoon aan het beginscherm toevoegt en die als gewone app werkt, ook offline.
- **Opslag:** eerst lokaal op de telefoon, met een knop voor back-up maken/terugzetten (bestand).
  - Later eventueel uit te breiden met online opslag, zodat gegevens niet verloren gaan bij verlies van de telefoon en je ook op een pc kunt kijken.

## Aandachtspunten

- **Back-ups:** bij alleen lokale opslag regelmatig een back-up maken.
- **Privacy (AVG):** het gaat om persoonsgegevens; alleen naam en verbruik opslaan en afspreken hoe lang het bewaard wordt.

## Later mogelijk

- Online opslag / synchronisatie
- Betaalverzoek per persoon versturen
- Statistieken (populairste product, verbruik per maand)
- Favoriete producten per werknemer bovenaan
