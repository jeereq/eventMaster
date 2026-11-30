# Tests sur le terrain avant le premier concert

Ces vérifications se font à la main, avec de vrais téléphones, sur l'environnement de test puis sur le lieu.

## Scénario 5 : téléphone d'entrée de gamme en 3G

Matériel : un Android d'entrée de gamme (2 Go de mémoire), une carte SIM locale, Chrome à jour.

Préparation : un événement de test avec un plan de 15 000 sièges et 15 000 billets. Lancez `seed.ts` avec `LOADTEST_SEAT_TABLES=1500` (1 500 rangs de 10 sièges).

| Étape | Mesure | Objectif |
| --- | --- | --- |
| Ouvrir la fiche publique de l'événement | Temps avant que le bouton d'achat soit visible | Moins de 5 s |
| Choisir une zone puis un siège | Temps entre le choix de la zone et l'affichage des sièges | Moins de 3 s |
| Faire défiler et zoomer sur le plan | Fluidité | Pas de blocage de plus de 1 s |
| Protocole : chercher un nom dans 15 000 billets | Temps avant les résultats | Moins de 1 s après la fin de la frappe |
| Protocole : préparer le mode hors connexion | Temps de téléchargement de la liste | Moins de 30 s |

Pour simuler la 3G sur un ordinateur : Chrome, outils de développement, onglet Réseau, profil « Slow 3G » ou « Fast 3G ».

## Réseau mobile sur le lieu

À faire une semaine avant l'événement, à l'heure prévue d'ouverture des portes si possible.

1. Avec un téléphone par opérateur (Vodacom, Orange, Airtel, Africell), mesurez le débit à chaque porte (application de test de débit).
2. Ouvrez le protocole de l'événement de test et scannez 20 badges à chaque porte. Notez le temps de réponse.
3. Coupez les données mobiles, scannez 10 badges, puis réactivez-les. Vérifiez que « entrées à envoyer » retombe à zéro.
4. Notez les portes où le réseau est faible : leurs agents doivent préparer le mode hors connexion avant l'ouverture.

**Plan B si le réseau est saturé** : chaque agent appuie sur « Préparer le hors connexion » au plus tard une heure avant l'ouverture, et garde la page ouverte sans la recharger. Les entrées partent dès le retour du réseau. Les doublons entre portes s'affichent en alerte à la synchronisation.

## Agents d'accueil

Pour 20 000 personnes, prévoyez 14 à 16 agents (une file pour 1 300 à 1 400 personnes environ), plus 2 superviseurs.

À répéter avec chaque agent, sur l'événement de test :

1. Se connecter et ouvrir l'onglet Protocole de l'événement.
2. Appuyer sur « Préparer le hors connexion » et vérifier le nombre d'invités affiché.
3. Ouvrir le scanner et laisser cochée « Valider l'arrivée dès la lecture du badge ».
4. Scanner un badge valide : l'écran affiche « Arrivée confirmée ».
5. Scanner le même badge une deuxième fois : alerte sonore et vibration, refuser l'entrée.
6. Scanner un badge d'un invité sans confirmation : entrée bloquée, l'orienter vers son lien.
7. Couper le réseau, scanner, rallumer : l'entrée part toute seule.

Gardez une batterie externe par agent : la caméra et l'écran allumés vident un téléphone en 3 à 4 heures.
