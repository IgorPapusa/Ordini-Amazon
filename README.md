# Ordini Amazon — card per Home Assistant

Registro degli ordini Amazon (recensioni e rimborsi) con wizard a 11 passi, riepilogo, conto alla rovescia e popup di caricamento foto. I dati restano sul server Home Assistant.

## Contenuto

- `custom_components/ordini_amazon/` — integrazione Python con le API `lista`, `salva`, `elimina`, `impostazioni`. Dati in `/config/ordini_amazon/`.
- `www/ordini_amazon/ordini-card.js` — card Lovelace, tipo `igor-ordini-card`.

## Installazione

1. In HACS aggiungi questo repository come **Integrazione** (repository personalizzato).
2. Installa "Ordini Amazon" e riavvia Home Assistant.
3. Copia `www/ordini_amazon/ordini-card.js` in `/config/www/ordini_amazon/`.
4. Aggiungi la risorsa: `/local/ordini_amazon/ordini-card.js?v=1` (tipo: modulo JavaScript).
5. Aggiungi la card: `type: custom:igor-ordini-card`.

## Aggiornamenti

Con repository privato serve un token GitHub personale nelle impostazioni di HACS. Ogni nuova versione è un tag (es. `v1.0.1`); aumenta anche `?v=N` nella risorsa per forzare il ricaricamento della card.

## Impostazioni

- Da recensire: giorni di calendario (default 6).
- Attesa rimborso: giorni lavorativi (default 7).
