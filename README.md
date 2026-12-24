# Track Finance

Application web de gestion financière personnelle en **FCFA (XOF)**.  
Elle permet de suivre ses revenus, dépenses, enveloppes budgétaires, épargne, projets et rapports au quotidien comme à la semaine, au mois ou à l'année.

## Aperçu fonctionnel

- **Accueil** : synthèse du jour (reçu, dépensé, budget journalier conseillé), totaux de la semaine, graphique *14 jours / 6 semaines*, état des enveloppes, courbe d'épargne et progression des projets.
- **Opérations** : gestion complète (ajout, édition, suppression) des revenus, dépenses (`realisee` ou `prevue`) et transferts. Filtres par type et par période, regroupement par jour avec solde net quotidien, libellés personnalisés et export CSV.
- **Budget** : enveloppes typées (`quotidien`, `transport`, `imprevus`, `epargne`, `projet`, `autre`), répartition des revenus avec contrôle du solde restant, et transferts entre enveloppes.
- **Épargne** : suivi cumulé des enveloppes de type `epargne`, évolution sur 12 semaines et alimentation depuis le solde libre ou une autre enveloppe.
- **Projets** : objectifs d'achat avec montant cible, échéance, icône, couleur et historique de contributions datées.
- **Rapports** : indicateurs et graphiques par période (*7 jours*, *Ce mois*, *3 mois*, *Cette année*, *Tout*) et par granularité (*Jour*, *Hebdo*, *Mensuel*, *Annuel*), export CSV, sauvegarde et restauration JSON.

## Architecture

Application frontend SPA sans backend custom : le navigateur communique directement avec **Neon Postgres** via la Data API et **Neon Auth**.

- **Authentification** : client `@neondatabase/neon-js` avec `BetterAuthReactAdapter` (`src/lib/neon.ts`). Les sessions sont gérées par Neon Auth (`db.auth.useSession()`, `signIn.email`, `signUp.email`, `signOut`).
- **Isolation des données** : toutes les tables appliquent du Row-Level Security (RLS) Postgres basé sur `auth.user_id() = user_id` (`sql/schema.sql`).
- **État & cache** : TanStack Query gère le cache réseau ; un snapshot `localStorage` cloisonné par utilisateur assure un affichage immédiat et un repli hors-ligne (`src/lib/cache.ts`).

## Modèle et règles métier

- L'**affectation** d'un revenu à une enveloppe n'est pas une dépense : elle répartit le budget disponible.
- Seules les dépenses au statut `realisee` débitent une enveloppe ; les dépenses `prevue` restent indicatives.
- Les **transferts** déplacent du budget entre enveloppes sans fausser les totaux de revenus ni de dépenses.
- L'**épargne cumulée** agrège uniquement les enveloppes de type `epargne`, toutes périodes confondues.
- Les montants sont exprimés en **entiers FCFA strictement positifs**.
- Les calculs de dates utilisent la date locale pour le suivi quotidien et des bornes UTC lundi–dimanche pour la semaine.

## Stack technique

| Couche | Technologies |
| --- | --- |
| Interface | React 19, TypeScript, Tailwind CSS v4, Iconify |
| Visualisation | Recharts |
| Routing & état | React Router v7, TanStack Query, Sonner |
| Données & auth | Neon Postgres, Data API (`@neondatabase/neon-js`), Neon Auth (Better Auth) |
| Outillage | Vite 6, Vercel (`vercel.json` pour le rewrite SPA) |

## Structure du dépôt

```text
sql/
  schema.sql             Schéma Postgres, index et politiques RLS
src/
  App.tsx                Routage, garde d'authentification et création des enveloppes par défaut
  index.css              Tokens Tailwind v4 et styles globaux
  components/
    Layout.tsx           Navigation desktop (sidebar) et mobile (header + bottom bar)
    TransactionForm.tsx  Formulaire modal de création/édition (revenu, dépense)
    ui.tsx               Primitives UI réutilisables (Card, Stat, Modal, Button, etc.)
  hooks/
    useFinance.ts        Session auth et chargement/rafraîchissement des données
  lib/
    cache.ts             Snapshot localStorage par utilisateur
    csv.ts               Sérialisation et téléchargement CSV / JSON
    finance.ts           Logique métier (soldes, résumé quotidien/hebdo, séries graphiques)
    format.ts            Formatage FCFA, dates locales et libellés de période
    neon.ts              Initialisation du client Neon (Data API + Auth)
    repository.ts        Accès CRUD Neon Postgres et import/export JSON
    types.ts             Types TypeScript du domaine
  pages/
    Accueil.tsx          Tableau de bord quotidien et hebdomadaire
    Auth.tsx             Connexion et inscription
    Budget.tsx           Enveloppes, répartitions et transferts
    Epargne.tsx          Suivi et alimentation des enveloppes d'épargne
    Operations.tsx       Historique filtrable, groupé par jour
    Projets.tsx          Objectifs et contributions datées
    Rapports.tsx         Analyses multi-granularités et sauvegardes
    Setup.tsx            Écran affiché si l'environnement Neon n'est pas configuré
    NotFound.tsx         Page 404
```

## Variables d'environnement

Le projet attend deux variables (voir `.env.example`) :

```env
VITE_NEON_DATA_API_URL=
VITE_NEON_AUTH_URL=
```

## Scripts

```bash
npm install     # Installe les dépendances
npm run dev     # Serveur de développement Vite
npm run build   # Vérification TypeScript + build de production
npm run preview # Prévisualisation du build local
```

## Licence

Projet privé - tous droits réservés.
