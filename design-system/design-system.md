# Track Finance — Design System

App de gestion financière personnelle. Ton : registre papier, précis, calme. Pas de "dashboard fintech générique".

## Direction artistique

Registre comptable moderne : fond papier chaud, encre sombre, une seule couleur d'accent forte (bleu cobalt). Les montants sont la matière première — typographie éditoriale, chiffres tabulaires.

À éviter (règles `frontend-design`) : dark + accent vert acide, cream + terracotta, big number + gradient par défaut, labels en all-caps, numéros 01/02/03 décoratifs.

## Couleurs (3 couches : primitive → sémantique → composant)

### Primitives

| Token | Valeur | Usage |
|---|---|---|
| `paper` | `#F4F1EA` | fond principal |
| `surface` | `#FCFAF5` | cartes, panneaux |
| `ink` | `#191D1A` | texte principal, encre |
| `ink-soft` | `#5C625C` | texte secondaire |
| `ink-faint` | `#8A908A` | placeholders, hints |
| `line` | `#E3DECF` | bordures, séparateurs |
| `cobalt` | `#2545D4` | accent principal (liens, focus, actions primaires) |
| `cobalt-deep` | `#1B32A8` | hover/actif |
| `moss` | `#1E6B4F` | revenus, épargne (vert profond, pas néon) |
| `clay` | `#C2492B` | dépenses, alertes (terracotta mat) |
| `ochre` | `#B07A1E` | imprévus, attention |
| `plum` | `#6B4FA0` | projets |

### Sémantique

- `--color-bg` → paper · `--color-fg` → ink · `--color-muted` → ink-soft
- `--color-accent` → cobalt · `--color-income` → moss · `--color-expense` → clay
- `--color-savings` → ochre · `--color-project` → plum

## Typographie

- **Display** : `Clash Display` (Fontshare, licence libre) — titres de pages, montants hero, chiffres clés. Graisses 500–700.
- **Corps** : `General Sans` (Fontshare) — UI, formulaires, labels. Graisses 400–600.
- Chiffres : `font-variant-numeric: tabular-nums` partout où des montants s'alignent.
- Échelle : 12 / 14 / 16 / 20 / 28 / 40 / 56 px. Line-height 1.5 corps, 1.05 display.
- Jamais d'all-caps pour les labels. Titres en phrase ("Revenus de la semaine", pas "REVENUS").

## Espacement / formes

- Base 4px. Espacements : 4, 8, 12, 16, 24, 32, 48, 64.
- Radius : `10px` cartes, `8px` inputs/boutons, `999px` badges/pastilles.
- Ombres : très discrètes (`0 1px 2px rgba(25,29,26,.06)`), pas de glassmorphism.

## Composants

- **Cartes** : surface + border `line` + radius 10, pas d'ombre portée forte.
- **Montants** : Clash Display, alignés droite dans les listes, signe coloré (+ moss / − clay).
- **Enveloppes budgétaires** : barres de progression fines (6px), couleur par enveloppe.
- **Boutons** : primaire = cobalt plein ; secondaire = outline ink ; destructif = clay outline.
- **Formulaires** : label visible au-dessus (jamais placeholder-only), erreur près du champ.
- **Charts** : palette sémantique, gridlines `line`, pas de 3D, tooltips au hover.

## Motion (skill apple-design)

- Feedback instantané au pointer-down (`:active` scale 0.98, 100ms).
- Transitions 150–250ms ease-out ; pas d'animation décorative au scroll.
- `prefers-reduced-motion` respecté.

## Icônes

Iconify uniquement (`@iconify/react`), style `lucide` ou `material-symbols`, stroke 1.5–2px, tailles 18/20/24px. Jamais d'emoji comme icône.
