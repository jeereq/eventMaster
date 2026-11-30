# Tests de charge : grands événements

Avant de vendre un pass de 15 000 places, on rejoue un concert complet sur une base de test remplie de données fictives. Les scripts n'ont besoin que de Node 22 : aucun outil supplémentaire.

**Ne jamais lancer ces scripts contre la production.** Le script de préparation refuse une base dont le nom ne contient pas `test`, `staging` ou `loadtest`.

## Critères de réussite

| # | Scénario | Simulation | Critère de réussite | Script |
| --- | --- | --- | --- | --- |
| 1 | Ouverture de billetterie | 2 000 acheteurs simultanés, 15 000 billets sur 3 zones | Aucune survente, globale ou par zone. 95 % des commandes créées en moins de 2 s | `01-ouverture-billetterie.mjs` |
| 2 | Places attribuées | 500 acheteurs choisissent leurs sièges dans la même minute | Aucune place perdue ni attribuée deux fois | `02-places-attribuees.mjs` |
| 3 | Entrée | 12 agents, 200 scans par minute pendant 45 min | Réponse en moins de 1 s. Aucun agent bloqué. Chaque double scan détecté | `03-entree.mjs` |
| 4 | Réseau coupé | 4 agents hors ligne pendant 10 min | Synchronisation sans perte, doublons signalés | `04-reseau-coupe.mjs` |
| 5 | Téléphone d'entrée de gamme | Plan de 15 000 sièges, liste de 15 000 billets, en 3G | Choix de place en moins de 3 s, recherche en moins de 1 s | Manuel, voir [TERRAIN.md](TERRAIN.md) |

## Préparer l'environnement de test

1. Une base PostgreSQL de test (par exemple `eventmaster_loadtest`), avec le schéma à jour.
2. Le backend démarré sur cette base, avec les limites de requêtes relevées : tous les acheteurs simulés partent de la même adresse IP.

```bash
export DATABASE_URL=postgresql://…/eventmaster_loadtest
export JWT_SECRET=…                      # le même que le backend testé
export RATE_LIMIT_MAX=1000000
export AUTHENTICATED_RATE_LIMIT_MAX=1000000
cd backend && npm run build && node dist/index.js
```

3. Les données fictives : une organisation, 12 agents, 2 000 acheteurs, et 4 événements (un par scénario).

```bash
cd backend && npx ts-node --transpile-only scripts/loadtest/seed.ts
```

Le script écrit les identifiants et les jetons de connexion dans `loadtests/.data/run.json` (ignoré par git, valable 12 h). Réglages possibles : `LOADTEST_BUYERS`, `LOADTEST_TICKETS`, `LOADTEST_SEAT_TABLES`, `LOADTEST_ENTRY_GUESTS`, `LOADTEST_AGENTS`.

## Lancer les scénarios

```bash
cd loadtests
export LOADTEST_API=https://api-staging.exemple/api   # http://localhost:5001/api par défaut
node 01-ouverture-billetterie.mjs
node 02-places-attribuees.mjs
node 03-entree.mjs                                    # LOADTEST_MINUTES=45 par défaut
node 04-reseau-coupe.mjs
cd ../backend && npx ts-node --transpile-only scripts/loadtest/verify.ts
```

Chaque script affiche ses temps de réponse (p50, p95, max), puis chaque critère avec OK ou ÉCHEC. `verify.ts` contrôle la base : aucune survente, un billet par place vendue, aucun siège en double, aucune place perdue sur le plan.

Pour rejouer un scénario, relancez `seed.ts` : il crée de nouveaux événements à chaque fois.

## Régler la file d'attente

La file laisse passer `SALES_QUEUE_BURST` acheteurs d'un coup (60 par défaut), puis `SALES_QUEUE_RATE_PER_MINUTE` par minute (900 par défaut). Elle doit avancer moins vite que le serveur ne crée de commandes. Si le scénario 1 dépasse 2 s au p95 sur le serveur de production, baissez ces deux valeurs ; s'il reste très en dessous, vous pouvez les monter.

`SALES_EVENT_CONCURRENCY` (4 par défaut) borne le nombre de commandes d'un même grand événement traitées en même temps ; les autres attendent en mémoire sans occuper de connexion à la base.

## Premier passage (30 novembre 2026, base locale)

Le premier passage a trouvé quatre défauts, tous corrigés dans la même livraison :

- **Billets perdus** : sous forte charge, 3 266 places étaient comptées comme vendues sans que les billets soient émis. Le pool de connexions se vidait et les transactions expiraient.
- **Erreurs serveur** : 7 348 commandes ont échoué en erreur 500 pour la même raison.
- **Sièges vendus deux fois** : deux acheteurs pouvaient payer le même siège (118 sièges en double sur 255). La réservation du siège se fait désormais sous le même verrou que la commande.
- **Alertes en rafale** : chaque billet envoyait une alerte à chaque gérant. Pour un grand événement, l'organisateur reçoit maintenant un récapitulatif toutes les 10 minutes.

Après correction, sur une seule machine (serveur, base et acheteurs simulés) :

| Scénario | Résultat |
| --- | --- |
| 1. Ouverture | 0 survente, 0 erreur serveur, p95 1,7 s |
| 2. Places | 435 sièges vendus, 0 doublon, 0 place perdue |
| 3. Entrée (5 min) | p95 117 ms, 53 doubles scans détectés sur 53 |
| 4. Réseau coupé | 1 200 entrées sur 1 200, 40 doublons signalés sur 40 |

Le scénario 3 n'a tourné que 5 minutes : la durée complète de 45 minutes reste à jouer sur l'environnement de test, ainsi que tous les scénarios sur un serveur comparable à la production.
