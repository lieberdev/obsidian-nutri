# Nutri Scanner for Obsidian

Scan supermarket product barcodes

## Commands

- **Scan product barcode**
- **Look up barcode manually**
- **Recalculate nutrition totals in current note**

## Table example

This is what you get after scanning a barcode:

| Product               |    Grams |      kcal | Protein (g) | Carbs (g) | Sugar (g) |   Fat (g) | Fiber (g) |  Salt (g) |
| --------------------- | -------: | --------: | ----------: | --------: | --------: | --------: | --------: | --------: |
| Peanut Butter Crunchy |      340 |      2074 |        84.7 |      41.5 |      21.8 |     168.3 |       0.0 |      3.47 |
| **Total**             | **1700** | **10370** |   **423.5** | **207.5** | **109.0** | **841.5** |   **0.0** | **17.35** |

## Requests

This plugin only makes network requests when you scan or submit a barcode:

- **Open Food Facts** (`https://world.openfoodfacts.org/api/v2/product/{barcode}.json`): sends only the scanned barcode to retrieve public product nutrition data.

No vault contents, note titles, or personal information are ever transmitted.

## Development

```bash
npm install
npm run build
npm run lint
npm test
```
