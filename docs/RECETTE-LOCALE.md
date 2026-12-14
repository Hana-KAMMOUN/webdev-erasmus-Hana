# Recette locale ClubEvents avant push

Ouvrir [le port privé 3001 sur Sign In](https://literate-space-guacamole-5vxqvjxwx9c7q79-3001.app.github.dev/login) depuis le Codespace connecté. Dans **Ports**, la visibilité doit être **Private**. Cette instance utilise uniquement PostgreSQL à `127.0.0.1:5432`, base `clubevents_tp4_organizer`. Le lanceur ignore `DATABASE_URL`. Après un redémarrage ou une modification de vues ou de CSS, relancer depuis la racine avec `node --env-file-if-exists=.env scripts/recette-local.cjs serve`. Le serveur charge les vues et leur CSS au démarrage.

Cocher chaque résultat après l’avoir observé. Pour un échec, noter le parcours, le compte, l’URL, la largeur, le statut HTTP et le texte visible. Masquer cookies, jetons CSRF, mots de passe et paramètres OAuth dans les captures.

| Compte | Rôle et usage |
| --- | --- |
| `member@club.test` | Membre A, mot de passe de démonstration membre |
| `recette.member2@club.test` | Membre B, même mot de passe de démonstration membre |
| `organizer@club.test` | Organisateur A et propriétaire des événements de recette, mot de passe de démonstration organisateur |
| `recette.organizer2@club.test` | Organisateur B, même mot de passe de démonstration organisateur |

Utiliser deux profils de navigateur indépendants, ou un profil normal et une fenêtre privée. Plusieurs fenêtres privées d’un même profil partagent généralement la même session. Les deux profils doivent pouvoir ouvrir le port privé.

| ID | Événement préfixé `[RECETTE-3001]` | Début UTC initial | État initial |
| --- | --- | --- | --- |
| 2 | Atelier (3 places) | 21 décembre 2026, 16 h 14 | 3 libres |
| 3 | Dernière place | 28 décembre 2026, 16 h 14 | 1 libre |
| 4 | Complet | 4 janvier 2027, 16 h 14 | 0 libre, membre B inscrit |
| 5 | Passé | 7 décembre 2026, 16 h 14 | 2 places, absent des événements à venir |

Les IDs du tableau correspondent à cette préparation. Si le jeu est recréé après nettoyage, relever les nouveaux IDs avec `node --env-file-if-exists=.env scripts/recette-local.cjs fixtures`. Cette commande prépare uniquement les lignes dédiées et redonne une date future aux fixtures qui en ont besoin. Elle conserve les inscriptions existantes. Les événements et comptes antérieurs restent disponibles. Pour chaque création manuelle, commencer le titre par `[RECETTE-3001] UI` et relever l’ID dans la réponse du POST.

## 1. Session et rôles

- [ ] Sans session applicative, ouvrir `/events`, `/my-registrations` et `/organizer`. Chaque page redirige vers `/login`. `GET /api/events` et `GET /api/auth/me` répondent 401. Un POST d’inscription sans session répond aussi 401.
- [ ] Soumettre un mauvais mot de passe pour le membre A. Le formulaire reste ouvert et affiche « Invalid email or password ». Se connecter avec le mot de passe configuré. Recharger `/events`, puis naviguer vers **My Registrations**. La session persiste et `/api/auth/me` répond `{"role":"member"}`.
- [ ] Comme membre, vérifier l’absence du lien **Organizer** sur les deux pages. Ouvrir directement `/organizer` et `/api/organizer/events`. Attendre 403. Vérifier également un POST de création avec son propre jeton CSRF. Attendre 403.
- [ ] Cliquer **Sign Out**, puis rouvrir `/events`. Attendre la redirection et un 401 sur l’API. Se connecter comme organisateur A. Le lien **Organizer** s’affiche dans les deux menus et ouvre le tableau de bord. `/api/auth/me` répond `{"role":"organizer"}`.

## 2. Liste, inscription et annulation

- [ ] Comme membre A, vérifier l’ordre chronologique, le titre, la date locale, le lieu et les places. L’événement 5 reste absent. L’événement 4 affiche zéro place et son bouton **Sign up** est absent.
- [ ] S’inscrire à l’atelier 2. Vérifier le 201 dans Network, « Registration confirmed », le passage de 3 à 2 places et la carte dans **My Registrations**. Conserver l’ID d’inscription du POST.
- [ ] Retenter sur l’atelier 2 pendant qu’il reste des places. Attendre 409 « You are already registered » et aucun changement du décompte.
- [ ] Comme membre B, vérifier l’absence de l’inscription A dans **My Registrations**. Tenter son annulation avec la session et le jeton propres à B. Attendre 403. Revenir à A et confirmer la présence de sa carte.
- [ ] Comme A, annuler l’inscription avec **Cancel Registration**. Attendre 204, le message de confirmation, la disparition de la carte et le retour à 3 places. Répéter la requête d’annulation avec le même ID. Attendre 404 sans effet supplémentaire.
- [ ] Avec deux inscriptions temporaires, annuler la première, attendre que la carte restante s’affiche et vérifier que « Registration cancelled. » reste visible. Annuler la dernière et vérifier que la confirmation reste lisible au-dessus de l’état vide et du lien **Browse events**. Avec un lecteur d’écran, vérifier l’annonce et l’absence de déplacement du focus vers le message.
- [ ] Avec le mini-outil HTTP ci-dessous, tenter l’inscription à l’événement complet 4 et au passé 5. Attendre respectivement 409 « This event is full » et 409 « Registration is closed because this event has already started. ». Tester un ID numérique constaté absent pour le 404. Vérifier qu’un POST connecté sans jeton CSRF répond 403.
- [ ] Dans les deux profils, s’inscrire presque simultanément à la dernière place de l’événement 3, ou lancer le même POST depuis les deux consoles. Attendre un 201 et un 409. Vérifier zéro place et une seule inscription visible, puis annuler côté gagnant.

### Mini-outil HTTP pour les cas sans bouton

À saisir dans DevTools **Console**, sur l’origine privée 3001. Utiliser uniquement les IDs de recette. Les sessions restent dans le navigateur et le code n’affiche aucun jeton.

```js
async function essai(method, path, data, csrf = true) {
  const headers = {};
  if (csrf) {
    const result = await fetch('/api/csrf-token');
    headers['x-csrf-token'] = (await result.json()).csrfToken;
  }
  if (data) headers['content-type'] = 'application/json';
  const response = await fetch(path, {
    method, headers, body: data ? JSON.stringify(data) : undefined
  });
  console.log(response.status, await response.text());
}
```

Par exemple `await essai('POST', '/api/events/5/registrations')` et `await essai('DELETE', '/api/registrations/' + id)` après avoir attribué à `id` l’identifiant relevé. Utiliser `await essai('POST', '/api/events/2/registrations', undefined, false)` pour l’essai sans CSRF. Lire les réponses sur place.

## 3. Organisateur et propriété

- [ ] Comme organisateur B, ouvrir **Organizer**. Tant que B n’a créé aucun événement, **My events** invite à utiliser le formulaire. Les événements d’A n’apparaissent pas. Avec l’outil HTTP, tenter `GET /api/organizer/events/2/attendees` et un PATCH sur `/api/organizer/events/2` avec un corps valide. Attendre 403 pour les deux. Réutiliser les champs `title`, `description`, `location`, `start_time` en ISO et `capacity` entière.
- [ ] Comme A, créer un événement `[RECETTE-3001] UI Atelier`, avec un début futur, un lieu et une capacité de 3. Attendre 201, « Event saved. » et une carte visible sans rechargement. Relever son ID. Vérifier que **Attendees** signale qu’il n’y a aucun inscrit.
- [ ] Cliquer **Edit**, vérifier les valeurs reprises, modifier le titre en gardant le préfixe et sauvegarder. Attendre 200 et la carte actualisée. Faire une seconde modification puis **Cancel editing**. Vérifier que la modification abandonnée n’est pas sauvegardée.
- [ ] Effacer une valeur obligatoire ou saisir une capacité non entière. Vérifier le blocage natif du formulaire. Saisir une date passée valide au format du champ. Attendre 422, une erreur lisible et l’édition toujours ouverte. Vérifier que la valeur sauvegardée reste présente après **Cancel editing** puis **Edit**. Au besoin, vérifier côté API les titres ou lieux vides et les capacités nulles ou décimales.
- [ ] Inscrire A et B, en tant que membres, à l’atelier 2. Comme organisateur A, ouvrir **Attendees** et retrouver les deux comptes. Tenter de réduire la capacité de 3 à 1. Attendre 409 et une capacité persistante de 3. Annuler les inscriptions avec leurs comptes propriétaires.

## 4. Gemini

Le client Gemini est activé sur 3001. La vérification de configuration établit sa présence. La disponibilité réelle du modèle et le retour de Gemini restent à tester avec un texte fictif, sans données personnelles.

- [ ] Comme organisateur A, noter le nombre de cartes. Avec le réseau ralenti, demander une suggestion pour « Atelier fictif de réparation de vélos pour débutants ». Vérifier « Generating suggestion... », le bouton de suggestion désactivé pendant l’attente, les champs du formulaire encore utilisables, puis le rétablissement du bouton.
- [ ] En cas de succès, vérifier le titre et le résumé éditables. Modifier les deux à la main. Vérifier qu’aucune carte n’est créée et qu’aucun POST de création n’est parti. Quitter le brouillon ou sauvegarder explicitement avec un titre `[RECETTE-3001] UI` et noter l’ID.
- [ ] Tester un champ de suggestion vide. Le message demande une description et l’entrée reçoit le focus. La limite du champ est de 1 000 caractères.
- [ ] Pour simuler une panne sans changer de clé, saisir un titre et un résumé manuels, puis bloquer uniquement `/api/organizer/suggestion` avec DevTools. Vérifier le message de repli, les valeurs conservées et le formulaire encore utilisable. Débloquer l’URL. Les cas fournisseur sans clé, réponse invalide et délai d’attente relèvent des tests automatisés avec doublures ou d’un essai fournisseur distinct.

## 5. Google sur le port déjà autorisé

Le callback configuré pointe sur `https://literate-space-guacamole-5vxqvjxwx9c7q79-3000.app.github.dev/api/auth/google/callback`. Sur 3001, **Sign in with Google** revient à Sign In avec le message d’indisponibilité. Commencer et finir sur le même port pour garder la session OAuth. Aucun paramètre externe ne doit changer.

- [ ] Vérifier le message d’indisponibilité sur 3001. Pour l’essai réel, vérifier que le port 3000 est privé. Si aucun service ne l’occupe, lancer `node --env-file-if-exists=.env scripts/recette-local.cjs serve-google` dans un second terminal. Cette commande garde la même base jetable et refuse un callback incompatible. Si un service est déjà présent, confirmer d’abord sa base et son environnement.
- [ ] Ouvrir [Sign In sur le port 3000](https://literate-space-guacamole-5vxqvjxwx9c7q79-3000.app.github.dev/login) dans un profil sans session applicative. Cliquer **Sign in with Google**, utiliser le compte Google de test autorisé et vérifier l’arrivée sur Events. Refaire un passage après déconnexion pour retrouver le même compte. En cas de refus Google, relever le motif sans modifier la console OAuth.
- [ ] Si un compte local existe déjà dans la base jetable avec l’adresse vérifiée du compte Google de test, relever ses inscriptions avant le premier lien et vérifier leur conservation. Sinon, laisser ce contrôle au test automatisé de liaison. Un nouveau compte Google de test est créé comme membre. Ne relever ni identité réelle ni URL complète du callback dans la checklist.

## 6. États et interface

- [ ] Dans **Upcoming Events**, **My Registrations** et **Organizer**, ralentir le réseau avec cache désactivé. Observer le texte de chargement, puis les cartes. Bloquer séparément le GET de la page (`/api/events`, `/api/events?scope=mine` ou `/api/organizer/events`). Constater une erreur lisible et **Retry**. Débloquer puis cliquer **Retry** et vérifier la récupération sans rechargement.
- [ ] Vérifier l’état vide réel de **My Registrations** après annulation des seules inscriptions de recette du membre A, si son compte ne possède pas d’autres inscriptions. Vérifier l’état vide réel de l’organisateur B. Pour l’état vide **Upcoming Events** sans toucher aux données, simuler `[]` avec **Local Overrides** sur la réponse du GET. Vérifier « No upcoming events. » puis désactiver l’override. Un JSON invalide simulé doit déclencher l’erreur avec **Retry**.
- [ ] Tester 380, 768 et 1280 px. Vérifier absence de débordement horizontal, lisibilité des cartes, boutons utilisables et **My events** au-dessus de **Create event**. Vérifier que **My events** défile lorsque nécessaire. Contrôler le contraste du texte et les cibles des commandes selon [UI.md](UI.md).
- [ ] Au clavier uniquement, faire connexion, inscription, annulation et déconnexion. Utiliser Tab, Shift+Tab et Entrée/Espace. Vérifier le focus visible, les libellés, l’ordre du formulaire, l’accès à la liste défilante, **Edit**, **Attendees**, **Cancel editing** et **Retry**.
- [ ] Avec DevTools **Performance**, enregistrer un rechargement lent et un Retry. Comparer la position du formulaire Organizer avant et après le chargement. Relever les déplacements éventuels et le délai de feedback. Élaguer les captures des valeurs sensibles. Retirer toutes les règles de blocage et overrides à la fin.

## 7. MCP, dans un terminal distinct

Utiliser `node --env-file-if-exists=.env scripts/recette-local.cjs mcp` depuis la racine. Le lanceur utilise la base locale dédiée et le même secret applicatif que 3001. Il délègue au gestionnaire MCP réel. La commande habituelle `npm run --silent mcp` sans ce lanceur suit la configuration de base standard du projet.

- [ ] Sans jeton, envoyer `{"jsonrpc":"2.0","id":1,"method":"tools/list"}`. Vérifier les quatre outils ClubEvents et les outils de cours. Essayer `upcoming_events` avec `{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"upcoming_events","arguments":{}}}`. Attendre `isError: true` et « Authentication required ». Vérifier qu’un outil de cours reste utilisable.
- [ ] Dans un terminal privé, charger le cookie signé `connect.sid` de la session 3001 via `read -rs CLUBEVENTS_MCP_SESSION; export CLUBEVENTS_MCP_SESSION`, coller sa valeur depuis DevTools Application > Cookies puis Entrée. Ne pas afficher la valeur ni la transmettre dans les arguments. Relancer le lanceur MCP. Vérifier `upcoming_events` et `my_registrations` par comparaison avec le navigateur.
- [ ] Appeler `register` avec `{"eventId":2}`, puis `my_registrations`. Relever l’ID retourné et constater une place de moins. Tester un doublon, l’événement complet 4 et le passé 5, qui doivent rendre des erreurs. Utiliser `cancel_registration` avec `{"registrationId":ID}` pour sa propre inscription, puis retenter et vérifier l’erreur d’absence.
- [ ] Dans un second processus avec la session du membre B, tenter d’annuler une inscription appartenant à A et confirmer le refus. Dans la session A, se déconnecter depuis le navigateur puis rappeler un outil dans le même processus. Attendre « Authentication required ». Un faux jeton doit aussi être refusé. Fermer les processus et exécuter `unset CLUBEVENTS_MCP_SESSION` dans chaque terminal.

## 8. Nettoyage après les essais

- [ ] Annuler sur 3001 les inscriptions ajoutées pendant les essais, depuis leurs comptes propriétaires. Conserver l’inscription initiale du membre B à l’événement 4 jusqu’à la fin des tests de capacité.
- [ ] Faire l’inventaire dans la seule base `clubevents_tp4_organizer` des quatre fixtures `recette-3001-normal`, `recette-3001-last`, `recette-3001-full`, `recette-3001-past` et des créations UI dont les IDs ont été relevés. Vérifier préfixe, propriétaire et inscriptions avant toute suppression. Préserver notamment l’événement antérieur ID 1.
- [ ] Après validation de cet inventaire, supprimer uniquement les événements temporaires confirmés par ID et préfixe dans une transaction locale. Contrôler les lignes avec `RETURNING id, title` avant `COMMIT`. Les inscriptions qui restent attachées à ces événements sont supprimées avec eux. En cas de résultat inattendu, faire `ROLLBACK`.
- [ ] Après déconnexion et vérification d’absence de dépendances hors recette, supprimer seulement les deux alias `recette.member2@club.test` et `recette.organizer2@club.test`. Si Google a créé un compte local de test, vérifier son identité et ses dépendances avant toute suppression. Un compte préexistant qui a été lié reste à conserver.
- [ ] Recharger la liste et vérifier la conservation des lignes qui précédaient la recette. Vérifier que les règles DevTools et variables temporaires MCP sont désactivées. Arrêter le serveur optionnel du port 3000 s’il a été lancé pour cet essai.

## Sources et preuves

Inventaire établi à partir de [SPEC.md](../SPEC.md), [la couche HTTP](../src/app.js), [les écrans](../src/views/), [le script Organizer](../public/assets/organizer.js), [les services](../src/services/) et [le serveur MCP](../mcp-server/server.js). Les tests d’intégration utilisent la base locale de test et leurs propres fixtures. La suite simule les réponses Google, Gemini et certains états DOM, et couvre les permissions MCP. Les tests manuels ci-dessus restent à renseigner.

| Contrôle automatisé | Résultat |
| --- | --- |
| Suite Node sur `clubevents_test` | 42 réussites, 0 échec |
| Couverture services | 100 % des lignes, branches et fonctions |
| Couverture globale | 92,93 % des lignes, 87,08 % des branches, 92,79 % des fonctions |
| Conformité MCP avec lancement Node direct | 12/12 |
| Lanceur MCP de recette sans jeton | Les outils sont listés et `upcoming_events` est refusé |
| HTTP sur 3001, base jetable | Vues et assets comparés aux fichiers actuels. Lien présent pour l’organisateur, absent pour le membre. Accès direct Organizer refusé au membre avec 403. |
