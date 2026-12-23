# Entité Timer

Minuteur d'entraînement par intervalles (maison et salle), publié sur `timer.entite.co`.
PWA 100 % statique, sans serveur ni compte : Vite, TypeScript, Tailwind CSS, aucune dépendance à l'exécution.

Cette application est autonome : elle a son propre `package.json` et ne partage rien avec le site Astro à la racine du dépôt.

## Développement

Node 22.18 ou plus récent.

```sh
cd apps/timer
npm install
npm run dev       # serveur local (sans service worker)
npm test          # tests du moteur et de l'import / export
npm run build     # vérification des types, puis dist/ avec sw.js
npm run preview   # sert dist/ pour tester le mode hors ligne
```

## Déploiement sur Vercel

1. Vercel, **Add New > Project** : importer ce dépôt une seconde fois, dans un projet distinct du site principal.
2. **Root Directory** : `apps/timer`. Le reste est lu dans `vercel.json`.
3. Déployer, puis **Settings > Domains** : ajouter `timer.entite.co`.
4. Chez le gestionnaire DNS de `entite.co`, créer l'enregistrement CNAME `timer` avec la valeur affichée par Vercel.

Le HTTPS est indispensable (service worker, écran allumé, code Admin) ; Vercel le fournit automatiquement.

Installation sur iPhone : ouvrir le site dans Safari, puis Partager > Sur l'écran d'accueil. L'ouvrir une première fois avec du réseau avant de l'utiliser hors ligne.

## Fonctionnement

- **Séance** : préparation, puis les blocs travail / repos répétés à chaque tour, puis retour au calme. Le repos qui suit le dernier tour est omis.
- **Temps** : calculé sur l'horloge et non sur un compteur. Si la page est suspendue, elle se recale à son retour, mais aucun bip ne sonne pendant la suspension.
- **Son sur iPhone** : le commutateur silencieux coupe les bips. L'option « Sonner même en mode silencieux » contourne cela, mais met en pause la musique des autres applications.
- **Écran allumé** : l'état réel est affiché pendant la séance. Le mode économie d'énergie peut le refuser.
- **Mises à jour** : une nouvelle version se télécharge en arrière-plan et n'est appliquée que lorsque l'utilisateur touche « Recharger ».

## Données et code Admin

Programmes, réglages et dernière séance sont dans le `localStorage` du navigateur, sur l'appareil uniquement. L'export JSON (écran Admin) sert de sauvegarde ; il ne contient pas le code.

Le code Admin évite les modifications accidentelles. **Ce n'est pas une protection de sécurité** : il est vérifié côté client et peut être retiré par quiconque accède au navigateur.

Code oublié : dans la console du navigateur, `localStorage.removeItem('entite-timer:pin')`. Sans console, effacer les données du site, ce qui supprime aussi les programmes.

## Structure

| Fichier | Rôle |
| --- | --- |
| `src/engine.ts` | Déroulé et minuterie, sans DOM |
| `src/presets.ts` | Modèle, programme par défaut, validation, import / export |
| `src/main.ts`, `src/admin.ts` | Interface du minuteur, interface d'administration |
| `src/audio.ts`, `src/voice.ts`, `src/wakelock.ts` | Bips, annonces vocales, écran allumé |
| `src/storage.ts`, `src/pin.ts` | Persistance, code Admin |
| `sw/sw.js`, `vite.config.ts` | Service worker, complété au build avec la liste des fichiers |
