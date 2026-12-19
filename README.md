# 🧭 Lifeboard

**Lifeboard** est un tableau de bord personnel, 100 % statique, qui regroupe plusieurs petits outils du quotidien : finances de couple, suivi du temps de travail, préparation de voyage, notation de ses relations…

Le site est hébergé sur **GitHub Pages** : [echecsetmaths.github.io](https://echecsetmaths.github.io)

---

## ✨ Fonctionnalités

| Outil                                                    | Description                                                                                                                                                                  | Stockage des données            |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| 💰 **Finances** (`Finances/finances.html`)               | Budget 2026 de couple : dépenses et revenus par mois, graphiques, équilibrage Madame / Monsieur (cumul des mois non réglés), ajout de dépenses, marquage des mois « réglés » | Google Sheets (API Sheets v4)   |
| ⏱️ **Progression de la journée** (`ProgressionJournee/`) | Pourcentage d'avancement de la journée et de la semaine de travail, horaires personnalisables, favicon et titre d'onglet mis à jour en direct                                | `localStorage`                  |
| ⭐ **Notations relationnelles** (`Social/notation.html`) | Évaluation de son entourage (Physique, Feeling, Impact sur ma vie), catégories Amis / Famille / Collègues, moyennes, histogramme de distribution, thème clair / sombre       | `localStorage`                  |
| 🔐 **Authentification** (`Auth/`)                        | Inscription et connexion par email / mot de passe                                                                                                                            | Supabase Auth + table `User`    |
| 🧾 **Anciennes finances** (`Finances/old-finances.*`)    | Première version : liste de transactions avec ajout / suppression                                                                                                            | Supabase (table `Transactions`) |

Le menu d'accueil (`index.html`, `menu.html`) propose aussi des tuiles vers des outils de voyage (budget, sac, quête Troyes-Reims) ; voir [Points d'attention](#-points-dattention).

---

## 🗂️ Structure du projet

```
echecsetmaths.github.io/
├── index.html / index.css / index.js   # Accueil (rail + tuiles pastel)
├── menu.html                           # Ancienne version du menu (thème sombre / clair)
├── const.js                            # URL et clé publique Supabase
├── Auth/
│   ├── login.html
│   └── login.js                        # Inscription / connexion Supabase
├── Finances/
│   ├── finances.html / .css / .js      # Version actuelle (Google Sheets)
│   └── old-finances.*                  # Ancienne version (Supabase)
├── ProgressionJournee/
│   └── ProgressionJournee.html         # Page autonome (HTML + CSS + JS)
├── Social/
│   └── notation.html                   # Page autonome
└── Ressources/                         # Maquettes de design (non utilisées en production)
    ├── base.html
    ├── bento.html
    └── rail.html
```

---

## 🛠️ Stack technique

- **Front** : HTML, CSS et JavaScript vanilla, sans framework ni étape de build
- **Graphiques** : SVG générés à la main en JavaScript
- **Backend** :
  - [Supabase](https://supabase.com) (authentification + base de données), chargé via `esm.sh`
  - [Google Sheets API v4](https://developers.google.com/sheets/api) et Google Identity Services pour la page Finances
- **Hébergement** : GitHub Pages

---

## 🚀 Lancer le projet en local

Les pages utilisent des modules ES (`type="module"`) : il faut les servir via un serveur HTTP, pas en double-cliquant sur les fichiers.

```bash
# Avec Python
python3 -m http.server 8000

# ou avec Node
npx serve .
```

Puis ouvre [http://localhost:8000](http://localhost:8000).

---

## ⚙️ Configuration

### Supabase

Dans `const.js` :

```js
const supabaseUrl = "https://<ton-projet>.supabase.co";
const supabaseKey = "<ta-clé-publishable>";
```

Tables attendues :

| Table          | Colonnes utilisées                                                     |
| -------------- | ---------------------------------------------------------------------- |
| `User`         | `id` (= id Supabase Auth), `nom`, `prenom`, `role` (`USER` ou `ADMIN`) |
| `Transactions` | `id`, `date`, `description`, `montant`, identifiant de l'utilisateur   |

> La clé _publishable_ est faite pour être publique, mais **seules des règles RLS (Row Level Security) strictes protègent tes données**. Active-les sur chaque table.

### Google Sheets (page Finances)

Dans `Finances/finances.js`, renseigne :

- `CLIENT_ID` : identifiant OAuth Google
- `API_KEY` : clé d'API Google
- `SPREADSHEET_ID` : identifiant du Google Sheet
- `ONGLET` : nom de l'onglet (par défaut `2026`)

Le tableur doit contenir, en colonne A, les libellés `Revenu`, `Total unitaire`, `Total commun`, `Théorique`, `Equilibrage` et `Reglé ?`, puis deux colonnes par mois (Madame / Monsieur), de `A1` à `Y34`. Un mois est considéré comme **réglé** quand l'une de ses cellules de la ligne `Reglé ?` a un fond vert.

---

## 🗺️ Pistes d'évolution

- Finaliser les outils Voyage (budget, sac gamifié avec médailles, roadbook Troyes-Reims)
- Unifier la navigation (rail latéral) sur toutes les pages
- Mutualiser les styles et le thème clair / sombre
- Synchroniser les notations et la progression avec Supabase plutôt que `localStorage`

---

## 👤 Auteur

Fait avec ❤️ par **EchecsEtMaths**.
