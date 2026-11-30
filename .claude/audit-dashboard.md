# Audit du dashboard : simplification

Audit du code en lecture seule, branche `ux/simplification-interfaces`, le 20/11/2026. Aucun fichier de l'application n'a été modifié.
Légende : **E** = essentiel, **S** = secondaire, **D** = doublon, **B** = bruit. Chemins relatifs à `frontend/src/`.
Rien n'a été vérifié dans le navigateur. J'ai relu moi-même dans le code les constats marqués ✔.

---

## 1. Cadre : menu, en-têtes, mobile (`app/dashboard/layout.tsx`)

| Élément | Classe | Détail |
|---|---|---|
| Menu SUPER_ADMIN | trop long | 22 entrées, dont 7 en Facturation |
| Menu Organisateur B2B / défaut / prestataire / B2C | trop long | 18 à 19 entrées |
| « Mon compte » dans le menu (l.217) **et** dans le pied profil (l.1272-1281) | D ✔ | `data-tour="nav-profile"` est présent deux fois dans le DOM (l.1281, 1379) |
| « Forfait » dans le menu **et** « Changer » sur la carte organisation | D | |
| Bouton ☰ de l'en-tête mobile **et** onglet « Plus » de la barre du bas | D | Les deux ouvrent le même panneau |
| Invitation à installer l'app, en en-tête **et** en barre | D | |
| Mention sous le logo, cartes « Toute la plateforme » / « Rôle global » | B | |
| Panneau mobile : sous-titre, et description sur 2 lignes sous chaque entrée | B | |
| Barre du bas mobile | E | 5 éléments au plus, conforme |
| Visite guidée | à risque | L'ordre est codé en dur dans `lib/buildNavProductTour.ts` et ne suit pas le menu. `config/productTours.ts` est vide (déprécié) |

## 2. Accueils

**Super Admin, `AdminOpsHome`**
- Les 6 tuiles répètent les badges de compteurs du menu (**D**).
- « Approuver » et « Marquer payée » sont des boutons pleins sur chaque ligne : il y a donc N boutons pleins.

**Console Super Admin / Commercial, `app/dashboard/page.tsx`**
- Analyses : **9 sous-onglets** sur une ligne ✔ (l.294).
- Les 4 cartes de statistiques du commercial sont répétées sur tous les onglets.
- Il y a des micro-intitulés en capitales (l.3643, l.3659).
- Les branches `?tab=events|guests` sont probablement mortes pour le Super Admin, qui est redirigé vers `/admin/*`. C'est une supposition.

**Organisateur / prestataire, `OrganizerDashboardHome`**
- **8 à 10 onglets** sur une ligne ✔ (l.465-620), aux libellés longs (« Événements & Billetterie »).
- Ces onglets doublent presque tous des entrées du menu : Forfait, Devis, Réservations, Explorer, Statistiques, Équipe, Événements.
- Le bandeau « Renouveler » double Forfait.
- Bruit : sous-légendes d'indicateurs, encarts en dégradé (l.2010, 2742, 3229), « Faites évoluer votre organisation ».

## 3. Événements (`app/dashboard/events/`)

- **Onglets de la fiche** : 5 onglets plus un menu « Plus ». Conforme, à garder.
- **Liste** : une carte s'ouvre de 3 façons (clic sur la carte, ListRowAction, « Gérer ») → **D**.
- **Invités > Liste**
  - 2 boutons pleins : « Ajouter » et « Inviter (n) ».
  - Le bandeau de 4 chiffres reprend la Vue d'ensemble et la pastille d'onglet (**D**).
  - La fiche invité s'ouvre de 3 façons, et chaque carte porte 4 icônes.
  - Le statut RSVP est affiché deux fois en grille.
  - La zone de filtres est dense : recherche, 3 listes, filtres avancés, Réinitialiser, bascule de vue.
- **Invitation** : chaque carte a un bouton plein « Envoyer les invitations ».
- **Plan de table**
  - Actions en double ✔ :
    - « Ajouter une Table » (l.2060) et « Nouvelle table » (l.1218) ;
    - « Sauvegarder le Plan » (l.2075) et « Enregistrer » ;
    - deux imports depuis la salle ;
    - « Gérer tarifs » et « Gérer les zones » ;
    - « Répartir » présent 3 fois.
  - 2 boutons pleins.
  - L'aide 3D est répétée 3 fois, et la légende utilise des émojis.
- **Équipe** : le rôle est affiché deux fois. Le bruit vient du titre et du sous-titre.
- **Fil d'actualité** : les compteurs apparaissent à la fois dans le bandeau et dans les sous-onglets. « Actualiser » est en double avec le menu ⋯ de la fiche.
- **Jour J**
  - Le lien « Tâches » double l'onglet.
  - 2 boutons pleins.
  - Le libellé « ou saisir un nom » ne correspond pas à ce que le champ attend (une URL, un ID ou un code).

## 4. Salles, modèles, catalogue, offres, réalisations

**Modèles, liste**
- Deux PlanLimitCallout peuvent s'afficher en même temps.
- Bandeau d'aide « Nuance des vues ».
- Phrases d'aide sous les onglets.
- L'aperçu s'ouvre de 3 façons.
- « Préselectionner » et « Utiliser ce modèle » se confondent.
- Dans la Bibliothèque, un bouton plein par carte.
- Suppression par `confirm()` natif.

**Modèles, studio**
- 2 boutons pleins : « Enregistrer » et « Créer une carte ».
- « Effacer le brouillon local » n'a pas de confirmation.

**Salles**
- « Modifier » est un bouton plein sur chaque carte.
- Le staff est accessible à 3 endroits.
- La publication sur la marketplace existe à 2 endroits : modale séparée et onglet de la modale d'édition.

**Éditeur de plan (RoomLayoutEditor)**
- Jusqu'à **8 menus « Ajouter »**.
- Micro-intitulés en capitales.
- Le panneau en `absolute` peut être coupé en mode agrandi (`overflow-hidden`). Non vérifié.

**Catalogue**
- Simulateur : 3 niveaux d'onglets imbriqués.
- Les studios Invitations et Plans 3D doublent Modèles et Salles.
- Les filtres de Favoris sont une seconde implémentation de ceux d'Explorer.

**Marketplace « Mes offres »**
- 2 liens de navigation présentés comme des onglets (Devis, Réservations). Leur cible diffère de celle de la page Salles (`?tab=bookings` ici, `?role=vendor` là-bas).
- Onglets du formulaire numérotés « 1. 2. 3. ».
- Suppression par `confirm()`.

**Réalisations**
- L'état vide affiche un bouton plein en double avec celui de l'en-tête.
- « Découvrir » montre aussi mes réalisations.

## 5. Facturation, commercial, compte

- **Forfait et Factures** : l'aperçu des factures sur Forfait double la page Factures, et les deux ont chacune une entrée de menu.
- **Guide utilisateur** : la route redirige vers l'accueil et lance la visite, mais l'entrée de menu existe toujours.
- **Commercial et org-commercial** : environ 90 % de code copié. Libellés en capitales, bandeau plein plus le bouton plein « Nouvelle organisation ».
- **Billets**
  - « Mes billets » : 6 pastilles de filtre pleines.
  - Jusqu'à 2 boutons pleins par billet.
  - Libellés « Pass 1/2/3 ».
  - Quantité et montant affichés deux fois.
  - Vue Organisation : 6 contrôles sur une ligne.
- **Notifications** : 6 filtres de famille plus « Non lues ». La famille est répétée sur chaque ligne. 3 mini-cartes d'état.
- **Profil**
  - 3 boutons pleins.
  - « Retirer la photo » et « Réinitialiser les couleurs » n'ont pas de confirmation.
- **Équipe**
  - Le sous-titre des rôles double la modale.
  - Sous-textes d'indicateurs.
  - Encart Commission toujours déplié, avec un texte « 30 % / 20 % » codé en dur.
- **Statistiques**
  - Badge « 100% ».
  - Export CSV en bouton plein.
  - 6 cartes affichées.
- **Journal d'activité** : sobre, rien à faire.

## 6. Administration (`app/dashboard/admin/`)

- **Catalogue** : **9 onglets** ✔ (l.522-532). Une barre de 6 raccourcis d'indicateurs double ces onglets. « Bloquer » est en bouton danger plein sur chaque fiche. « Marquer payée » est plein et sans confirmation.
- **Invités et Événements** :
  - 6 contrôles de filtre sur une ligne ;
  - icône Eye en double avec le clic sur la carte ;
  - 4 icônes par carte d'événement ;
  - suppression par `confirm()`.
- **Paiements** : 2 bandeaux d'indicateurs, plus un tableau « par source » qui répète les mêmes totaux. Le libellé « Voir le détail » double la ligne cliquable.
- **Dons**
  - Sous-titres d'indicateurs décoratifs.
  - Barres en dégradé, numéros de rang 1-2-3, légende à points.
  - Onglets aux libellés longs.
  - État `transactions` mort.
  - Mise en page différente du reste (fil d'Ariane).
- **Jetons IA** : 16 cartes en 4 groupes, avec des indicateurs répétés. Le rapport IA est long et la marge y figure deux fois.
- **Versements**
  - Carte « Payeur » descriptive.
  - Long paragraphe d'aide.
  - Micro-intitulé en capitales.
  - « Verser via FlexPay » plein sur chaque ligne.
  - La case « Activé » change un réglage de la plateforme immédiatement, sans confirmation.

---

## Bugs repérés en passant (hors simplification, à traiter à part)

1. `admin/payments` l.210 : la synchronisation de `?kind` ignore `donation`.
2. Invités : « Effacer les filtres » de l'état vide ne remet à zéro que 3 filtres sur 6.
3. `EventStaffPanel` : « Retirer » supprime directement, sans confirmation ✔ (l.82-84, l.173).
4. `TeamManagement` : le texte « 30 % … 20 % » peut contredire les valeurs saisies.
5. Jour J : le libellé « ou saisir un nom » ne correspond pas au champ.
6. Admin Catalogue › Commissions : « Marquer payée » n'a pas de confirmation.
7. Admin Versements : la case « Activé » n'a pas de confirmation.

---

## Proposition, en 3 lots

### Lot A : sans toucher la navigation et sans rien retirer de fonctionnel
- Supprimer le bruit relevé plus haut : sous-titres, bandeaux d'aide, mentions sous le logo, micro-intitulés en capitales, numéros d'index, dégradés, émojis, phrases sous les onglets, aides 3D répétées.
- **Un seul bouton plein par écran**. Les autres passent en secondaire : lignes AdminOpsHome, cartes Salles et Bibliothèque, Invitation, Plan de table, Jour J, Profil, Statistiques, Versements, Marquer payée, onglets actifs pleins.
- **Menu « ⋯ » en portail sur les cartes** : Modèles, Salles, Offres, Invités, Événements admin, Billets. Les actions y sont déplacées, pas supprimées. On garde une seule façon d'ouvrir le détail (le clic sur la carte).
- **Fusion des actions en double dans le Plan de table** : une seule pour ajouter une table, une pour sauvegarder, une pour importer, une pour gérer les zones, une pour répartir.
- **Filtres** : au-delà de 2 ou 3 contrôles visibles, le reste passe dans la modale ou la zone « Filtres avancés » existante (admin Invités et Événements, Billets, Notifications, Invités d'un événement).
- **Repliables** : checklist de démarrage, encart Commission de l'équipe, rapport IA, tableau « par source » des paiements, ligne des capacités du forfait.
- **Confirmations** : remplacer les `confirm()` natifs par le `ConfirmDialog` existant. C'est la même confirmation, présentée autrement.

### Lot B : navigation (l'URL et les anciens liens restent valides)
- **Plus de 5 onglets sur une ligne → menu « Plus »** :
  - accueil organisateur (8 à 10 onglets) ;
  - admin Catalogue (9) ;
  - Analyses Super Admin (9) ;
  - groupes « Ajouter » de l'éditeur de plan (8).
  - Les valeurs `?tab=` / `?section=` actuelles continuent d'ouvrir le bon onglet.
- **Menu latéral** :
  - retirer l'entrée « Mon compte », le pied profil suffit (on garde un seul `nav-profile`) ;
  - regrouper Paiements, Versements, Dons et Jetons IA du Super Admin.
- **Mobile** : retirer le ☰ de l'en-tête et garder « Plus ».
- **Factures** : intégrer Factures dans Forfait (`/billing?tab=invoices`). `/dashboard/invoices` redirige vers cette adresse.
- **Liens en double** : retirer les liens Devis/Réservations présentés comme onglets dans Mes offres, et le bouton croisé devis ↔ réservations.
- **Visite guidée** : l'aligner sur le nouvel ordre du menu.

### Lot C : suppressions (accord explicite requis, point par point)
- Bandeaux de chiffres en double : Invités, Invitation, compteurs du fil, 2e bandeau des Paiements, tuiles AdminOpsHome qui doublent les badges du menu.
- Barre de raccourcis d'indicateurs de l'admin Catalogue.
- Modale séparée « Publication Marketplace » des salles : l'onglet de la modale d'édition reste.
- Studios Invitations et Plans 3D du Simulateur, qui doublent Modèles et Salles.
- Entrée de menu « Guide utilisateur » : la visite serait lancée depuis le menu du compte.
- Code mort : branches `events`/`guests` de `page.tsx`, `productTours.ts`, état `transactions` des Dons.

**Écarté** : enregistrer le profil et les couleurs avec un seul bouton. Cela changerait le comportement (deux appels API derrière un même bouton).
