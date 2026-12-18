# Tournois TT – Classement du club

PWA (application web installable) **en français** pour gérer les tournois de tennis de table d'un club et le classement de ses joueurs, sur le modèle du circuit WTT : les groupes du club sont séparés des niveaux de tournoi (Smash, Champions…), et les points dépendent du niveau du tournoi et de la place finale.

- **Pensée pour le téléphone**, utilisable d'une main en salle : gros boutons, mode sombre par défaut.
- **100 % hors ligne** : les données restent sur l'appareil de l'administrateur (IndexedDB).
- **Consultation par les joueurs** sans compte, via un lien public ou un QR code (publication facultative).

Application en ligne : <https://alaneo974.github.io/classement-tournoi-tt/>

---

## Fonctionnalités

| Domaine | Ce que fait l'application |
| --- | --- |
| Club et groupes | Création du club, groupes ordonnés du plus fort au plus faible : un nom et des joueurs (recherche ou création d'un joueur directement dans le groupe) |
| Niveaux de tournoi | Les 5 niveaux WTT de base (Smash 2048 → 256, Champions 1024 → 128, Star Contender 512 → 64, Contender 256 → 32, Feeder 128 → 16 pts) et des niveaux personnalisés (nom, points max et min, dégressif WTT ou linéaire) |
| Joueurs | Ajout, modification, suppression (archivage s'il a un historique), import CSV, plusieurs groupes par joueur, action « Changer de groupe » avec confirmation, joueurs en double (mêmes prénom et nom) signalés, avec résolution : fusion des fiches (groupes, tournois et points réunis) ou noms différents |
| Tournois | 4 formats, **formule calculée selon le temps disponible** (nombre de matchs, barrages ou non, longueur des matchs de 1 set à 4 sets gagnants), poules au meilleur des 3/5/7 manches, tableaux au vainqueur seul, nombre de tables, tirage serpentin ou aléatoire, modification manuelle des poules et des tableaux, matchs amicaux pour les joueurs en attente |
| Conduite | File d'annonce « Table X : A vs B », saisie du score en un appui, détail des manches facultatif, annulation, forfaits/abandons, correction de score |
| Classements | Général du club et par groupe, saisons (saison suivante avec les mêmes joueurs, report ou remise à zéro des points, réinitialisation), fiche joueur avec historique et courbe d'évolution |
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
2. **Groupes** : créez vos groupes, ordonnez-les (▲▼) et ajoutez-y vos joueurs (recherche ; un nom inconnu crée le joueur). **Niveaux** : les 5 niveaux WTT sont créés avec le club ; ajoutez au besoin des niveaux personnalisés.
3. **Joueurs** : ajoutez-les un par un ou importez un CSV (`Nom;Prénom;Groupes;Licence`, plusieurs groupes séparés par `|`).
4. **Tournois → + Tournoi** : choisissez le ou les groupes, le niveau du tournoi et un coefficient (1 par défaut), les participants (« Tout sélectionner », ou la recherche : un joueur ajouté ou créé ainsi rejoint les groupes du tournoi), le format et les réglages, puis « Créer et faire le tirage ».
5. Conduisez le tournoi depuis l'onglet **Matchs**, puis **Classement → Clôturer** pour attribuer les points.
6. **Réglages** : sauvegardez régulièrement vos données, et publiez les classements pour les joueurs.

## Règles métier

### Barème et points

- Chaque **niveau de tournoi** a une **plage de points** ; chaque tournoi a un **coefficient** (1 par défaut) : le 1er reçoit `max × coef`, le dernier `min × coef`.
- Entre les deux, la répartition suit une courbe **dégressive façon WTT** (chaque fois que la place double, on garde environ 60 % de l'écart) ou **linéaire** (au choix).
- **Ex æquo** (élimination directe simple : perdants d'un même tour) : tous reçoivent la **moyenne arrondie** des points des places couvertes (ex. perdants de quarts = moyenne des places 5 à 8).
- Un joueur **forfait avant d'avoir joué le moindre match** ne reçoit aucun point.
- Les points sont attribués à la **clôture** du tournoi. Un tournoi clôturé reste **entièrement modifiable** (scores, forfaits, nom, date, groupes, niveau, coefficient) : ses points sont recalculés à chaque correction. Si un score est effacé et que le classement n'est plus complet, le tournoi repasse « en cours ».

### Classements et saisons

- Les points s'additionnent sur la saison. **Classement général** = tous les groupes cumulés ; **classement par groupe** = tournois de ce groupe (pour un tournoi de plusieurs groupes, seuls les joueurs du groupe y comptent).
- **Égalité de points = ex æquo**, sans départage (rangs 1, 2, 2, 4…).
- **Saison suivante** (bouton en bas de la page Saisons) : la précédente est archivée et reste consultable ; joueurs et groupes sont conservés ; option « Remettre les points à zéro » (sinon les points sont reportés).
- **Remettre les points à zéro** (saison en cours) : tout le monde repart de 0 ; les tournois déjà joués restent consultables mais ne comptent plus.
- **Réinitialiser la saison** : supprime les tournois de la saison en cours et remet les points à zéro (joueurs et groupes conservés).

### Formats de tournoi

1. **Poules seules** : classement final par place en poule (tous les 1ers, puis les 2es…), les joueurs de même place étant départagés entre poules par leurs résultats (ratio de victoires, de manches, de points, puis tête de série).
2. **Tableau seul à classement intégral** : chaque perdant continue dans un tableau de classement ; chaque joueur obtient une place unique.
3. **Poules + tableau à formule calculée** (format par défaut) : poules, **barrages croisés** (option), puis **partie haute** et **partie basse** à classement intégral, calculés selon le temps disponible (détails ci-dessous). Chaque joueur obtient une place unique de 1 à N.
4. **Élimination directe simple** (option du tableau seul) : pas de matchs de classement, les perdants d'un même tour sont ex æquo.

> Les tournois « poules + tableau » créés avant ces règles (« n qualifiés par poule », puis « 4 poules et barrages selon la taille de poule ») restent affichés et calculés avec leur règle d'origine.

### Poules + tableau : formule calculée

À la création, l'organisateur indique le **temps disponible**, coche ou non **« Avec barrages »**, et règle le nombre de tables. On compte **4 min par set** (niveau amateur). Le programme essaie toutes les configurations et retient, dans cet ordre :

1. le tournoi **tient dans le temps** ;
2. **tout le monde joue le même nombre de matchs, à un près** : seuls les barragistes jouent un match de plus, les autres exactement le même nombre ;
3. **au moins 4 matchs** par joueur ;
4. des **matchs plus longs vers la fin** (si possible 3 sets gagnants au dernier tour) ;
5. le plus de matchs **nouveaux** (les revanches de poule comptent moins), puis les matchs les plus longs.

Configurations essayées :

- **Poules** : 2 poules ou plus de 3 à 6 joueurs, ou une poule unique jusqu'à 8 joueurs.
- **Sortie de poule** : sans barrage, les rangs 1 à k de chaque poule vont dans la **partie haute**, les autres dans la **partie basse** (ou tout le monde dans un même tableau) ; avec barrages, les rangs 1 à k sont qualifiés d'office et les rangs k+1 et k+2 jouent un **barrage croisé** entre poules (gagnant en haut, perdant en bas).
- **Forme de chaque partie** : poule unique, tableau à classement intégral, ou **« d tours de tableau puis poules »** (chaque tour coupe le groupe en deux : vainqueurs en haut, perdants en bas ; les groupes restants jouent une poule). Avec 4 joueurs en haut et 4 en bas, par exemple, les deux parties ont la même forme, et chacun joue le même nombre de matchs.
- **Longueur des matchs** par tour, **progressive** : 1 set, 2, 3 ou 4 sets gagnants au maximum, en ne montant que **d'un cran au plus d'un tour à l'autre** (jamais 1 set puis directement 4 sets gagnants). Poules au plus en 3 sets gagnants, 4 sets gagnants seulement au dernier tour. Exemple avec 8 joueurs : poules en 1 set, puis 2 sets gagnants, puis 3 sets gagnants au dernier tour.

**Estimation de la durée** : un match dure en moyenne `sets joués × 4 min + 2 min` (annonce, échauffement), avec 1 ; 2,4 ; 3,8 ; 5,2 sets joués en moyenne pour 1 à 4 sets gagnants entre joueurs de niveau proche. Les matchs d'un même tour se jouent en parallèle sur les tables ; 10 % de marge s'ajoutent.

La page de création affiche la formule retenue (poules, barrages, parties haute et basse, matchs par joueur, longueur des matchs, durée estimée) et propose d'**autres formules** qui respectent les mêmes règles. Si rien ne tient dans le temps, l'application le signale et propose la formule la plus courte. Si un joueur est déclaré absent avant le début, la formule est recalculée.

### Répartition en poules

- **Poules + tableau : priorité à 4 poules.** Règle paramétrable (`defaultPoolCount`, cible 4, tailles 3 à 6) : on vise 4 poules, on divise par 2 s'il y a trop peu de joueurs, on multiplie par 2 s'il y en a trop.

  | Joueurs (N) | Poules | Remarque |
  |---|---|---|
  | 3 à 5 | 1 | poule unique : son classement est le classement final |
  | 6 à 11 | 2 | |
  | 12 à 24 | 4 | cible par défaut |
  | 25 à 48 | 8 | |
  | 49 à 96 | 16 | |

- Poules **équilibrées** (écart ≤ 1, tailles mixtes 3/4, 4/5 ou 5/6 acceptées). Les **plus grandes poules sont les dernières** dans l'ordre des têtes de série : les meilleures têtes de série jouent un peu moins de matchs. Exemple : 18 joueurs → 4 + 4 + 5 + 5.
- Le nombre de poules peut être **forcé** à la création (tailles de 3 à 6), y compris un nombre impair.
- **Poules seules** : poules de 3 à 6 en préférant 3-4 joueurs, puis le moins de poules possible.
- **Tirage en serpentin** selon le classement général de la saison (par défaut quand un classement existe), sinon aléatoire (ou sur option). Modification manuelle : **échange** de deux joueurs ou **déplacement** d'un joueur dans une autre poule ; une composition hors règle (taille hors 3-6, écart de plus de 1) est acceptée avec un avertissement.

### Poules + tableau : qualification et barrages

La règle s'applique **poule par poule**, selon sa taille :

| Taille de la poule | Qualifiés d'office (tableau supérieur) | Barrage (H, L) | Partie basse directe |
|---|---|---|---|
| 3 ou 4 | 1er | 2e et 3e | 4e |
| 5 ou 6 | 1er et 2e | 3e et 4e | 5e et 6e |

- Chaque poule fournit **exactement 2 barragistes** : P poules → **P barrages**. Les qualifiés d'office et les relégués directs **jouent un match de moins** que les barragistes (affiché dans l'application).
- **Barrages croisés** : les poules sont classées par force de leurs têtes de série (poule A = la plus forte). H = barragiste du haut, L = du bas.
  - Nombre pair : H(i) contre L(P+1-i) et H(P+1-i) contre L(i). À 4 poules : **H1-L4, H4-L1, H2-L3, H3-L2**.
  - Nombre impair (forcé) : miroir sur les poules extérieures tant qu'il en reste plus de 3, puis rotation sur les 3 centrales a, b, c : H_a-L_c, H_b-L_a, H_c-L_b.
  - Deux joueurs d'une même poule ne se rencontrent **jamais** en barrage. Un barrage est connu dès que ses deux poules sont terminées et entre dans la file d'annonce.
- Gagnant → **tableau supérieur** ; perdant → **partie basse**.

### Tableau supérieur

- **Placement fixe** : 1ers de poule (de la poule la plus forte à la plus faible), puis 2es, puis gagnants de barrage. Chaque place est connue **dès la fin de sa poule** (ou de son barrage) : un match du tableau démarre dès que ses deux joueurs sont connus, sans attendre les autres poules. Places **1 à N_sup**, classement intégral. (Les tournois créés avant décembre 2026 gardent l'ancien placement selon les résultats comparés entre poules.)
- **Déplacer des joueurs** (onglet Tableaux) : on échange deux joueurs d'un même tableau tant que leur match de tableau n'a pas commencé.
- Taille non puissance de 2 : l'application compare tours préliminaires et exemptions et retient la structure qui fait jouer **le moins de matchs**. Les exemptions vont aux **meilleurs qualifiés d'office** ; un **gagnant de barrage n'a jamais d'exemption** (il vient de jouer). Exemple : 2 poules de 4 + 2 poules de 5 → 10 joueurs : les 6 qualifiés d'office attendent, les 4 gagnants de barrage jouent 2 matchs préliminaires.
- Premier tour sans duel entre joueurs d'une même poule autant que possible.

### Partie basse (M joueurs : perdants de barrage + relégués directs)

| M | Forme |
|---|---|
| 0-1 | rien à jouer |
| 2 | un match |
| 3 à 6 | **poule unique** (jamais un tableau), départage officiel puis match de départage ou tirage au sort |
| 7 et plus | **tableau inférieur** à classement intégral (exemptions réservées aux relégués directs) |

Les places de la partie basse commencent à **N_sup + 1**. Exemple : 12 joueurs, 4 poules de 3 → 8 en haut, 4 en bas qui jouent une poule. Les **revanches** de poule sont acceptées dans la partie basse.

### Départage en poule

1. Nombre de victoires
2. Différence de manches
3. Différence de points (si le détail des manches est saisi pour tous les matchs concernés)
4. Confrontation directe entre les ex æquo (victoires, manches puis points entre eux), appliquée de nouveau aux sous-groupes
5. Égalité parfaite persistante : le gérant **choisit le classement** lui-même, ou fait jouer un **match de départage** (2 joueurs), ou un **tirage au sort**. Un classement ne reste jamais ex æquo.

Option du tournoi « **Saisir les points des manches en poule** » : la saisie d'un match de poule s'ouvre directement sur le détail (11-8, 11-7, 16-14…), pour départager aux points.

### Tableaux, tours préliminaires et exemptions (tableau seul)

- Placement standard des têtes de série (1 et 2 dans des moitiés opposées…).
- Nombre de joueurs non puissance de 2 : l'application compare le nombre de **tours préliminaires** (entre les têtes de série les plus basses) et le nombre d'**exemptions**. Les préliminaires sont privilégiés s'ils ne sont pas plus nombreux ; sinon les exemptions vont aux **meilleures têtes de série**. Le choix peut être forcé.
- Classement intégral : places 3-4, 5-8, 9-16… sont toutes jouées.
- **Groupes de classement de 3 à 6 joueurs joués en poule** (tous les tableaux intégraux) : par exemple les 4 perdants des quarts jouent une poule « places 5 à 8 » (3 matchs chacun au lieu de 2). Un groupe de 2 joue un match (3e place…).
- **Saisie** : dans les tableaux, barrages et matchs de départage, on indique seulement **le vainqueur**. Le nombre de manches (3, 5 ou 7) ne se règle que pour les poules, y compris les poules de classement.

### Forfaits, absences et corrections

- **Absent avant le début** (ex. 17e joueur absent) : « Absent » dans l'onglet Joueurs, le tirage est refait.
- **Forfait / abandon en cours** : les matchs restants du joueur sont perdus par forfait avec le **score standard** (manches gagnées par l'adversaire, 11-0 à chaque manche) ; ses matchs déjà joués sont conservés.
- **Correction d'un score** : les phases suivantes sont recalculées (poule → barrages → tableaux / poule inférieure) ; si des matchs déjà joués en dépendent, l'application les liste et demande confirmation avant de les annuler.
- Les forfaits sont gérés dans toutes les phases, y compris barrages et poule inférieure.

### File d'annonce des matchs

L'application remplit toutes les tables libres en parallèle, n'appelle jamais un joueur déjà sur une table, évite qu'un joueur qui vient de finir rejoue aussitôt (s'il existe une alternative), fait passer les **barrages** en premier (ils débloquent les deux tableaux), puis les joueurs qui ont le plus de matchs restants, puis les tours des tableaux dans l'ordre. Un match est proposé **dès que ses deux joueurs sont libres**, même si d'autres matchs du tour précédent sont en cours.

**Matchs amicaux** : quand une table reste libre, l'application propose des amicaux entre joueurs en attente (ceux qui attendent depuis le plus longtemps), **toujours entre deux joueurs qui ne se sont pas encore rencontrés** (ni en match officiel, ni en amical) et qui n'ont pas de match officiel à jouer ensemble : l'amical sert à changer d'adversaire. Ils ne comptent pour rien et ne bloquent jamais un match officiel : si un joueur en amical est appelé, l'annonce l'indique et propose « Arrêter l'amical et lancer » (le vainqueur au score acquis est noté pour information).

### Formule conseillée

| Joueurs | Formule conseillée |
|---|---|
| 2 | un match |
| 3 et plus | poules + tableau à formule calculée (poule unique, poule puis matchs de classement, ou poules, barrages et tableaux, selon le temps) |

Le tableau seul n'est conseillé que pour 8, 16 ou 32 joueurs : sinon l'application prévient si un joueur ne jouerait qu'un seul match (ex. 9 joueurs).

### Impression / PDF

Feuilles de poules (avec le rappel de la qualification de chaque poule), barrages, tableaux (supérieur, puis tableau inférieur ou poule inférieure) et classement.

## Consultation par les joueurs (publication)

L'administration fonctionne sans Internet. Pour partager les classements :

1. Sur GitHub : *Settings → Developer settings → Personal access tokens → Tokens (classic)*, créez un jeton avec **uniquement le droit `gist`**.
2. Dans l'application : **Réglages → Publication**, collez le jeton (il reste sur l'appareil), puis **Publier**.
3. Partagez le **lien** ou le **QR code** affiché. Republiez après chaque tournoi (le lien ne change pas).

L'instantané publié (Gist GitHub secret, non listé) contient le nom du club, les groupes, les niveaux, les noms des joueurs, les tournois et leurs résultats — **sans numéro de licence**. Les joueurs le consultent en lecture seule, sans compte ; la dernière version consultée reste disponible hors ligne.

Variante sans GitHub : un instantané JSON hébergé n'importe où en HTTPS peut être lu via `…/#/public?url=https://…`. La publication est isolée derrière l'interface `PublishProvider` (`src/publish/`), facile à remplacer (Supabase, etc.).

## Architecture

```
src/
├── engine/      Moteur de tournoi en TypeScript pur (aucune dépendance à l'interface)
│   ├── pools.ts       règle du nombre de poules, répartition, serpentin, ordre des matchs, départage
│   ├── barrages.ts    qualification selon la taille de poule, barrages croisés, structure haut / bas
│   ├── formula.ts     formule calculée : temps disponible, égalité du nombre de matchs, longueur des matchs
│   ├── bracket.ts     tableaux intégraux / élimination simple, tours préliminaires, exemptions
│   ├── tournament.ts  état complet calculé à partir des résultats, forfaits, corrections
│   ├── scheduler.ts   file d'annonce des matchs par table
│   ├── points.ts      barèmes, courbes, validation
│   └── award.ts       attribution des points en fin de tournoi
├── domain/      Types métier, classements, import CSV, instantané public
├── data/        Stockage IndexedDB (Dexie), sauvegarde/restauration
├── publish/     Publication (interface + GitHub Gist)
├── pages/       Écrans (accueil, groupes, niveaux, joueurs, tournois, classements, réglages, vue publique, impression)
└── ui/          Composants d'interface
```

Principe du moteur : l'état d'un tournoi (`TournamentData`) ne contient que des **faits** (participants, tirage, scores saisis, forfaits, tirages au sort). Tout le reste — classements de poule, qui joue qui dans le tableau, matchs invalidés, classement final — est **recalculé** par `computeView()`. Corriger un score recalcule donc automatiquement la suite du tournoi.

Stack : TypeScript, React 19, Vite, vite-plugin-pwa (Workbox), Dexie (IndexedDB), Tailwind CSS 4, Vitest, ESLint.

## Tests

```bash
npm test
```

Les tests couvrent notamment : **formule calculée** (simulation complète de 3 à 40 joueurs avec et sans barrages pour plusieurs durées : places 1 à N, nombre de matchs par joueur conforme à la formule, longueur des matchs croissante, recalcul si un joueur est absent), matchs amicaux entre joueurs qui ne se sont pas rencontrés, format poules + tableau pour **chaque N de 3 à 48 et un échantillon jusqu'à 96** (nombre de poules, qualifiés d'office, barrages sans duel intra-poule pour 2 à 16 poules, tailles des tableaux, places uniques de 1 à N, aucune exemption pour un gagnant de barrage), poules mixtes, nombre impair de poules forcé, poule et tableau inférieurs, forfaits en poule / barrage / tableau / poule inférieure, corrections avec recalcul, répartition en poules et serpentin, départage, structure des tableaux (places uniques de 1 à n, ex æquo cohérents), barrages et exemptions, **simulation de tournois complets de 3 à 32 joueurs pour chaque format** (chaque joueur obtient une place finale cohérente), forfaits en cours de tournoi, corrections de score, file d'annonce (tables, aucun joueur appelé deux fois), calcul des points et validation des plages, classements, import CSV, sauvegarde/restauration.

## Intégration continue et déploiement

- `.github/workflows/ci.yml` : lint, vérification des types, tests et build à chaque push et pull request.
- `.github/workflows/deploy.yml` : déploiement sur **GitHub Pages** à chaque push sur `main`.
- Flux Git : `main` stable, une branche par fonctionnalité, commits au format Conventional Commits, pull requests fusionnées vers `main`.
