# Ordini Amazon

Integrazione e card per Home Assistant per registrare gli ordini Amazon (recensioni, rimborsi, stati, profili Amazon e PayPal).

## Installazione

1. Copia `custom_components/ordini_amazon/` in `/config/custom_components/ordini_amazon/` (oppure installala da HACS come repository personalizzato).
2. Riavvia Home Assistant.
3. Copia `card/ordini-card.js` in `/config/www/ordini_amazon/ordini-card.js`.
4. Aggiungi la risorsa in Impostazioni → Dashboard → Risorse: `/local/ordini_amazon/ordini-card.js` (tipo: modulo JavaScript).
5. Aggiungi la card di tipo `custom:igor-ordini-card` con il titolo che preferisci.

## Versione

Card 1.0.83. Il numero di versione nel `manifest.json` deve coincidere con il tag del release.
