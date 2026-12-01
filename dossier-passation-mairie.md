# Dossier Complet — Prise en Main, Questions Anticipées & Passation Autonome Mairie

> **Plateforme :** Nîmes en Commun & Néma IA (v6.0)  
> **Objectif :** Permettre à n’importe quel élu, agent municipal ou citoyen de prendre l’outil en main en moins de 10 minutes, répondre à toutes les questions techniques/juridiques, et réaliser une **passation 100 % autonome** afin que l’application ne soit **plus du tout reliée au compte du créateur**.

---

## 1. Guide de prise en main rapide (zéro jargon)

### Côté Habitants (2 minutes)
L’application s’ouvre sur n’importe quel téléphone ou ordinateur (sans passage obligatoire par l’App Store / Play Store) :
1. **Quartiers (Accueil) :**
   - En haut, le bandeau repliable **🌡️ Canicule, Cévenole & Entraide** donne accès en 1 tap aux îlots frais, à l’état des cadereaux / aides ALABRI, à **🤝 Aider un senior** et **🙋 Besoin d’un coup de pouce**.
   - Chaque projet dispose de **🏛️ Avant/Après →** (curseur visuel) et **🤝 Équipage** (rejoindre les volontaires en 1 clic).
   - Le bouton **🔔 Mes alertes** permet d’activer les **notifications Push sur demande** par quartier et par thème (canicule, travaux/eau, cantines, suivi signalements).
2. **Ma Ville :** Menus des cantines scolaires de la semaine, actualités/agenda et annuaire complet des services.
3. **Proposer :** Switch simple **💡 Idée Citoyenne** (estimation chiffrée par Néma) ou **⚡ Signalement 15s** (motif + GPS + photo, texte facultatif, routage automatique Ville/Agglo et suivi *Reçu → Programmé → Résolu*).
4. **Budget :** Vote participatif avec reçu scellé + simulateur pédagogique *Mes 100 € d’impôts* + suivi des chantiers.
5. **Maire :** Inscription aux rencontres de proximité et questions prioritaires.
6. **Accès :** **Code Foyer** (voter pour un proche sans smartphone), Allô Vocal `0 800`, Bulletin papier OMR, options **♿ Confort & Accessibilité** (`Aa++`, contraste fort, lecture audio) et **⚖️ Kit RGPD / RGAA 4.1**.
7. **Bouton flottant ✨ Néma :** disponible sur toutes les pages pour poser n’importe quelle question (écrite ou vocale 🎙️) et être guidé en 1 clic.

### Côté Agents Municipaux & Élus — Néma Support Pro (10 minutes)
Accès via **Accès → 🛠️ Néma Support Pro** (ou dans le dépliant **♿ Confort** en haut). PIN de démonstration : `30000` *(à changer immédiatement lors de la passation)*.

| Onglet | Ce que l’agent fait en 1 clic |
|---|---|
| **💬 Tchat Copilote** | Piloter en français naturel : publier une annonce, activer la vigilance canicule/cévenole, ajouter un projet, lancer un diagnostic ou interroger la base locale. |
| **📊 Cockpit du Maire** | Voir les indicateurs clés, le thermomètre par quartier, faire avancer le statut des signalements (*Reçu → Programmé → Résolu*), exporter en CSV, envoyer une **alerte Push ciblée** et imprimer le **Rapport Hebdo du Maire (PDF)**. |
| **🧾 Barèmes (Privé)** | Importer des factures fournisseurs (CSV/JSON) dans un coffre confidentiel pour calibrer les estimations sans jamais exposer les factures aux citoyens. |
| **🩺 Diagnostic & Base Locale** | Audit santé sur 100, **🔧 Auto-Fix** en 1 clic, Console erreurs JS, et **🗄️ Base Locale de Secours Hors-Ligne** (recensement hebdomadaire automatique des pannes courantes pour fonctionner même sans Internet). |
| **📦 Studio & Passation** | Mettre à jour les **menus des cantines**, choisir l’**IA française souveraine (Mistral AI)** ou le relais cloud, brancher la **base partagée UE**, gérer les rôles, restaurer un **Snapshot** et exporter le **Kit de Passation**. |

---

## 2. Toutes les questions pièges anticipées (Maire, DGS, DSI, DPO, Opposition)

### « Et si l’IA dit une bêtise ou invente une réponse ? »
- Néma est cadré par un prompt strict qui privilégie les **données officielles** et la **redirection 1 clic** vers `service-public.fr`, `nimes.fr`, `ameli.fr`, `sante.fr`, `ivg.gouv.fr`, etc.
- Un bouton **👎 Chercher plus loin** sur chaque réponse enregistre immédiatement la question dans Néma Support Pro pour amélioration continue.

### « Est-ce conforme au RGPD et au AI Act ? Qu’en pense notre DPO ? »
- **0 cookie publicitaire, 0 traceur tiers, 0 revente de données.**
- **Option IA 100 % française souveraine :** l’application bascule en 1 clic sur **Mistral AI** (société française, serveurs en Europe) via le relais universel inclus.
- Hébergement de la base partagée en **France / UE** (OVHcloud, Scaleway ou Supabase Paris), purge automatique à 12 mois, et droits citoyens intégrés (export & suppression des données en 1 clic dans *Accès → ⚖️ RGPD*).

### « Que se passe-t-il si Internet tombe ou si le relais IA est en panne ? »
- **Côté citoyens :** Néma bascule silencieusement sur son moteur local de secours (guides officiels + redirections directes 1 clic).
- **Côté mairie (Néma Support Pro) :** bascule automatique en **📡 Mode Local Hors-Ligne** s’appuyant sur sa **base de données technique mise à jour chaque semaine** (diagnostic, Auto-Fix, Snapshots et procédures de dépannage restent 100 % opérationnels).

### « Combien ça coûte vraiment après l’achat ? Y a-t-il un abonnement caché ? »
- **Aucun abonnement éditeur obligatoire.**
- La commune paie directement ses propres comptes techniques à prix coûtant :
  - Hébergement statique (serveur mairie ou GitHub/Cloudflare Pages) : **0 €**
  - Relais Cloudflare Worker (100 000 requêtes/jour) : **0 €** (ou 5 $/mois au-delà)
  - Consommation IA (Mistral AI France ou Gemini) : **~0 à 30 €/mois** selon le trafic réel
  - Base partagée souveraine UE (Supabase / PocketBase sur Scaleway/OVH) : **~10 à 25 €/mois**
- **Total réel de fonctionnement : ~20 à 55 €/mois** (contre 1 500 à 5 000 €/mois chez les éditeurs SaaS classiques).

### « Que deviennent nos factures fournisseurs utilisées pour les estimations ? »
- Elles restent dans le **coffre privé** de la mairie. Elles ne sont **jamais** affichées aux habitants et sont **automatiquement purgées** lors de tout export public `index.html`. Seuls des barèmes moyens anonymisés sont utilisés.

### « Et les personnes âgées ou sans smartphone ? »
- **Code Foyer** (un proche aide à voter, validé par appel vocal sans passage en mairie), **Allô Vocal 0 800**, **Bulletin papier auto-scanné (OMR)**, texte **Aa++**, **Contraste fort** et **lecture vocale** intégrée sur toutes les pages.

### « Peut-on personnaliser l’application pour une autre ville ou un changement de mandat ? »
- Oui : nom de la commune, budget, quartiers, menus cantines, annonces, couleurs et e-mail des services techniques sont modifiables en quelques minutes dans **📦 Studio**, sans toucher au code.

---

## 3. Procédure de Passation Totale (Détacher 100 % du compte créateur)

Suivez ces **6 étapes** lors de la livraison officielle afin que la Mairie soit **seule propriétaire et administratrice**, sans aucun lien résiduel avec le compte personnel du créateur.

### Étape 1 — Transférer le code source vers la Mairie
- **Option A (GitHub Mairie) :** Créer un compte GitHub officiel de la commune (ex. `ville-de-nimes`) puis transférer ou cloner le dépôt (`index.html`, `nema-pro.js`, `presentation-maire.html`, `dossier-passation-mairie.md`) et activer GitHub Pages (ou le nom de domaine `citoyen.mairie.fr`).
- **Option B (Serveur propre de la Mairie / OVH / Scaleway) :** Déposer simplement les fichiers statiques dans le dossier web HTTPS de la commune (aucune installation PHP/Java requise).

### Étape 2 — Créer le relais IA propre à la Mairie (3 minutes)
1. La DSI de la mairie crée son propre compte **Cloudflare** (ou déploie la fonction sur son propre serveur Node.js/OVH).
2. Dans **Néma Support Pro → 📦 Studio**, cliquer sur **📋 Copier Proxy Universel** et déployer le Worker sur le compte de la mairie (ex. `https://nema.mairie-nom.workers.dev`).
3. La mairie crée sa propre clé API :
   - **Option 100 % France (recommandée DPO) :** compte sur https://console.mistral.ai → créer une clé et l’ajouter en **Secret** `MISTRAL_API_KEY` dans le Worker de la mairie.
   - **Option Google Gemini + Google Search :** compte sur https://aistudio.google.com/apikey → ajouter en **Secret** `NEMA_API_KEY`.

### Étape 3 — Brancher le relais & l’e-mail officiels de la Mairie
1. Dans `nema-pro.js` (ligne `DEFAULT_PUBLIC_PROXY_URL`), remplacer l’URL de démonstration par l’URL du Worker de la Mairie (ex. `https://nema.mairie-nom.workers.dev`).
2. Dans **📦 Studio → Identité Commune**, renseigner :
   - Le nom officiel de l’application,
   - L’adresse e-mail des services techniques (ex. `services-techniques@mairie.fr`),
   - Un **nouveau code PIN Admin confidentiel** (remplaçant `30000`).

### Étape 4 — Brancher la base partagée souveraine UE (optionnel mais recommandé en production)
1. La DSI ouvre un projet sur **Supabase (région Paris / Francfort)** ou **PocketBase (OVHcloud / Scaleway France)**.
2. Renseigner l’URL et la clé publique Anon dans **📦 Studio → ☁️ Base Partagée Temps Réel (UE)** puis cliquer sur **⚡ Tester**.

### Étape 5 — Générer le Kit de Passation & Exporter
1. Cliquer sur **🔑 Kit Passation Mairie** (archive de conformité JSON).
2. Cliquer sur **📦 Exporter index.html** pour produire le fichier de production propre.

### Étape 6 — Coupure définitive des accès du créateur
1. Le créateur supprime son Worker Cloudflare de démonstration (ou révoque sa clé de test).
2. La mairie vérifie que l’application tourne 100 % sur son domaine, son relais IA et sa clé secrète.
3. Signature du **PV de recette & cession de droits / licence** : la commune est désormais **100 % souveraine et autonome**.
