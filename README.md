# Tournois TT – Classement du club

PWA (application web installable) **en français** pour gérer les tournois de tennis de table d'un club et le classement de ses joueurs, sur le modèle du circuit WTT : chaque groupe correspond à un niveau de tournoi, et les points dépendent de la place finale.

- **Pensée pour le téléphone**, utilisable d'une main en salle : gros boutons, mode sombre par défaut.
- **100 % hors ligne** : les données restent sur l'appareil de l'administrateur (IndexedDB).
- **Consultation par les joueurs** sans compte, via un lien public ou un QR code (publication facultative).

Application en ligne : <https://alaneo974.github.io/classement-tournoi-tt/>

---

## Fonctionnalités

| Domaine | Ce que fait l'application |
| --- | --- |
| Club et groupes | Création du club, groupes ordonnés du plus fort au plus faible (Smash > Finals > Champions > Star Contender…), barème par groupe, détection des chevauchements avec correction automatique |
| Joueurs | Ajout, modification, suppression (archivage s'il a un historique), import CSV, plusieurs groupes par joueur, action « Changer de groupe » avec confirmation |
| Tournois | 4 formats, matchs au meilleur des 3/5/7 manches (par phase), nombre de tables, tirage serpentin ou aléatoire, modification manuelle du tirage |
| Conduite | File d'annonce « Table X : A vs B », saisie du score en un appui, détail des manches facultatif, annulation, forfaits/abandons, correction de score |
| Classements | Général du club et par groupe, saisons (report ou remise à zéro), fiche joueur avec historique et courbe d'évolution |
| Export | Impression / PDF des feuilles de poules, du tableau et des classements ; classement en image (WhatsApp) ; sauvegarde/restauration JSON |
| Joueurs | Vue en lecture seule : classements, tournois, fiches, accessible par lien ou QR code |

## Installation et lancement

Prérequis : [Node.js](https://nodejs.org/) 20.19 ou plus récent.

```bash
npm install
npm run dev        # serveur de développement : http://localhost:5173/classement-tournoi-tt/
npm test           # tests unitaires (Vitest)
npm run lint       # ESLint
npm run typecheck  # vérification TypeScript
npm run build      # build de production dans dist/
npm run preview    # sert le build de production
```

Pour servir l'application à la racine d'un domaine plutôt que sous `/classement-tournoi-tt/`, définissez `BASE_PATH=/` au moment du build.

### Installer sur Android

Ouvrez l'application dans Chrome, puis menu ⋮ → **Installer l'application** (ou « Ajouter à l'écran d'accueil »). Elle se lance ensuite en plein écran et fonctionne sans connexion.

## Premiers pas

1. **Accueil** : créez le club (une saison est créée automatiquement).
2. **Groupes** : « Créer les groupes types » ou créez vos groupes, ordonnez-les (▲▼) et réglez leur barème.
3. **Joueurs** : ajoutez-les un par un ou importez un CSV (`Nom;Prénom;Groupes;Licence`, plusieurs groupes séparés par `|`).
4. **Tournois → + Tournoi** : choisissez le groupe, les participants (« Tout sélectionner »), le format et les réglages, puis « Créer et faire le tirage ».
5. Conduisez le tournoi depuis l'onglet **Matchs**, puis **Classement → Clôturer** pour attribuer les points.
6. **Réglages** : sauvegardez régulièrement vos données, et publiez les classements pour les joueurs.

## Règles métier

### Barème et points

- Chaque groupe a un **coefficient** et une **plage de points** : le 1er reçoit `max × coef`, le dernier `min × coef`.
- Entre les deux, la répartition suit une courbe **dégressive façon WTT** (chaque fois que la place double, on garde environ 60 % de l'écart) ou **linéaire** (au choix).
- **Le dernier d'un groupe plus fort gagne toujours plus que le premier du groupe suivant** : les plages effectives de deux groupes consécutifs ne doivent pas se chevaucher. L'application le vérifie à chaque modification et propose une correction automatique (le groupe plus faible est abaissé juste en dessous, en gardant ses proportions).
- **Ex æquo** (élimination directe simple : perdants d'un même tour) : tous reçoivent la **moyenne arrondie** des points des places couvertes (ex. perdants de quarts = moyenne des places 5 à 8).
- Un joueur **forfait avant d'avoir joué le moindre match** ne reçoit aucun point.
- Les points sont figés à la **clôture** du tournoi ; un tournoi peut être rouvert pour correction.

### Classements et saisons

- Les points s'additionnent sur la saison. **Classement général** = tous les groupes cumulés ; **classement par groupe** = tournois de ce groupe.
- **Égalité de points = ex æquo**, sans départage (rangs 1, 2, 2, 4…).
- Nouvelle saison : la précédente est archivée et reste consultable ; option « Remettre les points à zéro » (sinon les points sont reportés).

### Formats de tournoi

1. **Poules seules** : classement final par place en poule (tous les 1ers, puis les 2es…), les joueurs de même place étant départagés entre poules par leurs résultats (ratio de victoires, de manches, de points, puis tête de série).
2. **Tableau seul à classement intégral** : chaque perdant continue dans un tableau de classement ; chaque joueur obtient une place unique.
3. **Poules + tableau à classement intégral** : les qualifiés (1, 2, 3 par poule ou tous) entrent dans le tableau ; les non-qualifiés sont classés ensuite selon leur place en poule.
4. **Élimination directe simple** (option) : pas de matchs de classement, les perdants d'un même tour sont ex æquo.

### Répartition en poules

- Poules de **3 à 6** joueurs, tailles équilibrées (écart ≤ 1), en **préférant 3-4 joueurs**, puis le moins de poules possible (plus de matchs par joueur). Exemples : 7 → 4+3, 11 → 4+4+3, 17 → 4+4+3+3+3, 12 → 4+4+4. Le nombre de poules peut être imposé.
- **Tirage en serpentin** selon le classement du groupe (par défaut quand un classement existe), sinon aléatoire. Les têtes de série sont réparties dans des poules différentes. Les joueurs peuvent ensuite être échangés entre poules.

### Départage en poule

1. Nombre de victoires
2. Différence de manches
3. Différence de points (si le détail des manches est saisi pour tous les matchs concernés)
4. Confrontation directe entre les ex æquo (victoires, manches puis points entre eux), appliquée de nouveau aux sous-groupes
5. Égalité parfaite persistante : **match de barrage** (2 joueurs) ou, en dernier recours, **tirage au sort** proposé à l'administrateur. Pour 3 joueurs en cycle parfait, saisir le détail des points suffit en général à départager.

### Tableaux, barrages et exemptions

- Placement standard des têtes de série (1 et 2 dans des moitiés opposées…). Après des poules : les 1ers sont les premières têtes de série, et deux joueurs d'une même poule ne se rencontrent pas au premier tour (dans la mesure du possible).
- Nombre de joueurs non puissance de 2 : l'application compare le nombre de **barrages** (matchs préliminaires entre les têtes de série les plus basses, typiquement 2es contre 3es de poule) et le nombre d'**exemptions**. Les barrages sont privilégiés s'ils ne sont pas plus nombreux ; sinon les exemptions vont aux **meilleures têtes de série**. Le choix peut être forcé.
- Classement intégral : places 3-4, 5-8, 9-16… sont toutes jouées.

### Forfaits, absences et corrections

- **Absent avant le début** (ex. 17e joueur absent) : « Absent » dans l'onglet Joueurs, le tirage est refait.
- **Forfait / abandon en cours** : les matchs restants du joueur sont perdus par forfait avec le **score standard** (manches gagnées par l'adversaire, 11-0 à chaque manche) ; ses matchs déjà joués sont conservés.
- **Correction d'un score** : les tours suivants sont recalculés ; si des matchs déjà joués en dépendent, l'application les liste et demande confirmation avant de les annuler.

### File d'annonce des matchs

L'application remplit toutes les tables libres en parallèle, n'appelle jamais un joueur déjà sur une table, évite qu'un joueur qui vient de finir rejoue aussitôt (s'il existe une alternative), fait avancer en priorité les joueurs qui ont le plus de matchs restants, puis les tours du tableau dans l'ordre.

## Consultation par les joueurs (publication)

L'administration fonctionne sans Internet. Pour partager les classements :

1. Sur GitHub : *Settings → Developer settings → Personal access tokens → Tokens (classic)*, créez un jeton avec **uniquement le droit `gist`**.
2. Dans l'application : **Réglages → Publication**, collez le jeton (il reste sur l'appareil), puis **Publier**.
3. Partagez le **lien** ou le **QR code** affiché. Republiez après chaque tournoi (le lien ne change pas).

L'instantané publié (Gist GitHub secret, non listé) contient le nom du club, les groupes, les noms des joueurs, les tournois et leurs résultats — **sans numéro de licence**. Les joueurs le consultent en lecture seule, sans compte ; la dernière version consultée reste disponible hors ligne.

Variante sans GitHub : un instantané JSON hébergé n'importe où en HTTPS peut être lu via `…/#/public?url=https://…`. La publication est isolée derrière l'interface `PublishProvider` (`src/publish/`), facile à remplacer (Supabase, etc.).

## Architecture

```
src/
├── engine/      Moteur de tournoi en TypeScript pur (aucune dépendance à l'interface)
│   ├── pools.ts       répartition, serpentin, ordre des matchs, départage
│   ├── bracket.ts     tableaux intégraux / élimination simple, barrages, exemptions
│   ├── tournament.ts  état complet calculé à partir des résultats, forfaits, corrections
│   ├── scheduler.ts   file d'annonce des matchs par table
│   ├── points.ts      barèmes, courbes, validation des chevauchements
│   └── award.ts       attribution des points en fin de tournoi
├── domain/      Types métier, classements, import CSV, instantané public
├── data/        Stockage IndexedDB (Dexie), sauvegarde/restauration
├── publish/     Publication (interface + GitHub Gist)
├── pages/       Écrans (accueil, groupes, joueurs, tournois, classements, réglages, vue publique, impression)
└── ui/          Composants d'interface
```

Principe du moteur : l'état d'un tournoi (`TournamentData`) ne contient que des **faits** (participants, tirage, scores saisis, forfaits, tirages au sort). Tout le reste — classements de poule, qui joue qui dans le tableau, matchs invalidés, classement final — est **recalculé** par `computeView()`. Corriger un score recalcule donc automatiquement la suite du tournoi.

Stack : TypeScript, React 19, Vite, vite-plugin-pwa (Workbox), Dexie (IndexedDB), Tailwind CSS 4, Vitest, ESLint.

## Tests

```bash
npm test
```

Les tests couvrent notamment : répartition en poules et serpentin pour **3 à 32 joueurs**, départage, structure des tableaux (places uniques de 1 à n, ex æquo cohérents), barrages et exemptions, **simulation de tournois complets de 3 à 32 joueurs pour chaque format** (chaque joueur obtient une place finale cohérente), forfaits en cours de tournoi, corrections de score, file d'annonce (tables, aucun joueur appelé deux fois), calcul des points et validation des plages, classements, import CSV, sauvegarde/restauration.

## Intégration continue et déploiement

- `.github/workflows/ci.yml` : lint, vérification des types, tests et build à chaque push et pull request.
- `.github/workflows/deploy.yml` : déploiement sur **GitHub Pages** à chaque push sur `main`.
- Flux Git : `main` stable, une branche par fonctionnalité, commits au format Conventional Commits, pull requests fusionnées vers `main`.
