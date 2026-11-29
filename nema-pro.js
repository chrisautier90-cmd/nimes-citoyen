(() => {
  'use strict';

  // ===========================================================================
  // 0. MONITEUR D'ERREURS RUNTIME & PERSISTANCE ADMIN (NÉMA SUPPORT PRO)
  // ===========================================================================
  const ADMIN_STORAGE_KEY = 'nimes_admin_pro_v1';
  const REPO_URL = 'https://github.com/chrisautier90-cmd/nimes-citoyen';
  const PUBLIC_URL = 'https://chrisautier90-cmd.github.io/nimes-citoyen/';

  const runtimeErrors = [];
  window.addEventListener('error', (event) => {
    runtimeErrors.unshift({
      time: new Date().toLocaleTimeString('fr-FR'),
      type: 'JS Error',
      message: event.message || 'Erreur inconnue',
      source: event.filename ? `${event.filename.split('/').pop()}:${event.lineno}` : 'inline'
    });
    if (runtimeErrors.length > 25) runtimeErrors.pop();
  });
  window.addEventListener('unhandledrejection', (event) => {
    runtimeErrors.unshift({
      time: new Date().toLocaleTimeString('fr-FR'),
      type: 'Promise Rejection',
      message: String(event.reason || 'Promesse rejetée'),
      source: 'async'
    });
    if (runtimeErrors.length > 25) runtimeErrors.pop();
  });

  function loadAdminStore() {
    const embedded = window.__NIMES_EMBEDDED_CONFIG__ || null;
    try {
      const raw = localStorage.getItem(ADMIN_STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    return embedded ? structuredClone(embedded) : {
      pin: '30000',
      announcement: null, // { level: 'info'|'warn'|'urgent', text: '...' }
      brandTitle: '',
      brandSubtitle: '',
      accentColor: '',
      budgetCapOverride: null,
      customPosts: [],
      removedPostIds: [],
      postStatusOverrides: {},
      customEvents: [],
      customDirectory: [],
      auditLog: [],
      snapshots: [],
      llmConfig: { enabled: false, endpoint: '', model: '', apiKey: '' }
    };
  }

  let adminStore = loadAdminStore();
  let adminUnlocked = false;
  let adminActiveTab = 'chat'; // 'chat' | 'diag' | 'studio'
  let lastDiagnostic = null;

  const adminChatMessages = [
    {
      id: 'adm0',
      role: 'ai',
      text: 'Bonjour ! Je suis **Néma Support Pro**, votre copilote technique & éditorial pour administrer **Nîmes en Commun**.\n\nJe peux **en direct depuis ce tchat** :\n• **Diagnostiquer & réparer** les problèmes techniques (mobile, accessibilité, liens, erreurs JS) ;\n• **Modifier le contenu** (publier une annonce officielle, ajouter/valider/supprimer un projet, ajuster le budget, changer le titre ou la couleur) ;\n• **Annuler toute action** grâce aux *Snapshots* automatiques ;\n• **Exporter `index.html` mis à jour** et vous guider pas-à-pas pour publier sur GitHub Pages.',
      actions: [
        { label: '🩺 Lancer un diagnostic', fn: "runAdminQuickCmd('diagnostic')" },
        { label: '📢 Publier une annonce', fn: "prefillAdminPrompt('Annonce : Vigilance chaleur — les parcs municipaux restent ouverts jusqu’à 22h30 ce soir.')" },
        { label: '🚀 Guide mise en ligne', fn: "runAdminQuickCmd('deployer')" }
      ]
    }
  ];

  function saveAdminStore() {
    try {
      localStorage.setItem(ADMIN_STORAGE_KEY, JSON.stringify(adminStore));
    } catch (e) {}
  }

  function recordAudit(action, detail) {
    adminStore.auditLog = adminStore.auditLog || [];
    adminStore.auditLog.unshift({
      time: new Date().toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }),
      action,
      detail
    });
    if (adminStore.auditLog.length > 40) adminStore.auditLog.pop();
    saveAdminStore();
  }

  function createSnapshot(reason) {
    adminStore.snapshots = adminStore.snapshots || [];
    const copy = {
      time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      reason,
      data: {
        announcement: adminStore.announcement,
        brandTitle: adminStore.brandTitle,
        brandSubtitle: adminStore.brandSubtitle,
        accentColor: adminStore.accentColor,
        budgetCapOverride: adminStore.budgetCapOverride,
        customPosts: structuredClone(adminStore.customPosts || []),
        removedPostIds: [...(adminStore.removedPostIds || [])],
        postStatusOverrides: structuredClone(adminStore.postStatusOverrides || []),
        customEvents: structuredClone(adminStore.customEvents || []),
        customDirectory: structuredClone(adminStore.customDirectory || [])
      }
    };
    adminStore.snapshots.unshift(copy);
    if (adminStore.snapshots.length > 15) adminStore.snapshots.pop();
    saveAdminStore();
  }

  function restoreSnapshot(index) {
    const snap = (adminStore.snapshots || [])[index];
    if (!snap) return false;
    Object.assign(adminStore, structuredClone(snap.data));
    recordAudit('Restauration Snapshot', `Retour à « ${snap.reason} » (${snap.time})`);
    applyAdminOverridesToApp();
    if (typeof render === 'function') render();
    renderAdminOverlay();
    if (typeof showToast === 'function') showToast(`↺ Restauré : ${snap.reason}`);
    return true;
  }

  // Appliquer les personnalisations Admin sur l'application vivante
  const BASE_POSTS = structuredClone(state.posts);
  const BASE_EVENTS = structuredClone(state.events);
  const BASE_DIRECTORY = structuredClone(CITY_DIRECTORY);
  const BASE_BUDGET_CAP = state.budgetCap;

  function applyAdminOverridesToApp() {
    // 1. Titre, sous-titre & couleur principale
    const h1 = document.querySelector('#appShell header h1');
    const sub = document.querySelector('#appShell header p');
    if (h1) h1.textContent = adminStore.brandTitle || 'Nîmes en Commun';
    if (sub) sub.textContent = adminStore.brandSubtitle || 'Nîmes · 39 communes';
    if (adminStore.accentColor) {
      document.documentElement.style.setProperty('--nimes-red', adminStore.accentColor);
      const header = document.querySelector('#appShell header');
      if (header) header.style.background = `linear-gradient(155deg, ${adminStore.accentColor} 0%, #1C1917 130%)`;
    } else {
      document.documentElement.style.setProperty('--nimes-red', '#C41E3A');
      const header = document.querySelector('#appShell header');
      if (header) header.style.background = '';
    }

    // 2. Plafond budget
    state.budgetCap = adminStore.budgetCapOverride ? Number(adminStore.budgetCapOverride) : BASE_BUDGET_CAP;

    // 3. Projets (base + personnalisés - supprimés + statuts)
    const removed = new Set(adminStore.removedPostIds || []);
    const overrides = adminStore.postStatusOverrides || {};
    const mergedPosts = [
      ...(adminStore.customPosts || []),
      ...BASE_POSTS
    ].filter(p => !removed.has(p.id)).map(p => {
      const ov = overrides[p.id];
      return ov ? { ...p, ...ov } : { ...p };
    });
    state.posts = mergedPosts;

    // 4. Rencontres Maire
    state.events = [...(adminStore.customEvents || []), ...BASE_EVENTS];

    // 5. Annuaire Ma Ville
    CITY_DIRECTORY.length = 0;
    [...(adminStore.customDirectory || []), ...BASE_DIRECTORY].forEach(item => CITY_DIRECTORY.push(item));

    // 6. Bandeau d'annonce officielle
    renderAdminAnnouncementBanner();
  }

  function renderAdminAnnouncementBanner() {
    const banner = document.getElementById('adminAlertBanner');
    if (!banner) return;
    const ann = adminStore.announcement;
    if (!ann || !ann.text) {
      banner.classList.add('hidden');
      banner.innerHTML = '';
      return;
    }
    const palette = {
      urgent: 'bg-[#C41E3A] text-white',
      warn: 'bg-[#FEF3C7] text-[#78350F] border-b border-[#F59E0B]',
      info: 'bg-[#EDF3F9] text-[#1D3E63] border-b border-[#BFDBFE]'
    }[ann.level || 'info'];
    const icon = ann.level === 'urgent' ? '🚨' : ann.level === 'warn' ? '⚠️' : '📢';
    banner.className = `shrink-0 px-3.5 py-2 text-xs font-semibold flex items-center justify-between gap-2 animate-fade ${palette}`;
    banner.innerHTML = `
      <div class="flex items-center gap-2 min-w-0">
        <span aria-hidden="true">${icon}</span>
        <span class="leading-snug">${escapeHtml(ann.text)}</span>
      </div>
      <button type="button" onclick="dismissAnnouncementLocally()" aria-label="Masquer l'annonce" class="px-2 py-0.5 rounded-lg bg-black/10 text-[11px] font-bold shrink-0 cursor-pointer">✕</button>
    `;
  }

  window.dismissAnnouncementLocally = function () {
    const banner = document.getElementById('adminAlertBanner');
    if (banner) banner.classList.add('hidden');
  };

  // ===========================================================================
  // 1. NÉMA CITOYENNE 2.0 — GUIDE COMPLET DE L'APPLI + CONNAISSANCES FIABLES
  // ===========================================================================
  function normalizeFr(str) {
    return String(str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/['’\-.,!?;:()]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  const APP_GUIDE_KB = [
    {
      id: 'app_overview',
      badge: 'ℹ️ Guide de l’application',
      keywords: ['comment fonctionne', 'comment marche', 'mode d emploi', 'guide', 'utiliser', 'a quoi sert', 'aide appli', 'fonctionnement', 'onglets', 'menu', 'presentation', 'decouvrir'],
      title: 'Comment fonctionne Nîmes en Commun ?',
      answer: 'L’application est organisée en **6 onglets en bas de l’écran** :\n• **Quartiers** : consulter les projets par secteur, voter (*Soutenir* / *Améliorer*) et débattre.\n• **Ma Ville** : annuaire officiel clair (sorties, sport, écoles, associations, bus Tango, ALABRI, *Je Participe*).\n• **Proposer** : déposer votre idée en 5 étapes guidées (avec correction d’orthographe et estimation du budget par Néma).\n• **Budget** : voter votre panier de **1,5 M€**, répartir vos **100 € d’impôts** et suivre les chantiers.\n• **Maire** : réserver une rencontre (en salle ou vidéo) et voter les questions prioritaires.\n• **Accès** : participer sans smartphone (procuration vocale, téléphone fixe, bulletin papier).\n\nEn haut de **chaque page**, le dépliant **♿ Confort & Accessibilité** permet d’agrandir le texte, d’activer le contraste fort ou la lecture vocale.',
      actions: [
        { label: '🎬 Lancer la Démo (6 étapes)', fn: 'closeAiDrawer(); startDemoTour();' },
        { label: '♿ Ouvrir Accessibilité', fn: 'closeAiDrawer(); toggleA11yDrawer(true);' }
      ]
    },
    {
      id: 'app_quartiers',
      badge: 'ℹ️ Guide de l’application',
      keywords: ['onglet quartiers', 'filtrer', 'alerte', 'alertes', 'soutenir', 'ameliorer', 'consensus', 'bac a sable', 'debat', 'commenter', 'cloche'],
      title: 'Onglet Quartiers, Consensus & Alertes sur-mesure',
      answer: 'Dans **Quartiers** :\n1. Choisissez votre secteur (Écusson, Pissevin, Gambetta, Garrigue, Costières ou communes de l’Agglo).\n2. Cliquez sur **Filtres** pour trier par domaine ou sur **🔔 Mes alertes** (ou la cloche en haut à droite) pour ne voir que ce qui concerne votre quartier.\n3. Sur chaque projet, la barre affiche le **Consensus** (soutiens / améliorations) au lieu d’un simple "like" polarisant. Cliquez sur **Détails & débat →** pour lire le coût, l’entretien, l’impact écologique et proposer une amélioration (que Néma peut corriger).',
      actions: [
        { label: '📍 Aller dans Quartiers', fn: "aiNav('feed')" },
        { label: '🔔 Régler mes alertes', fn: 'closeAiDrawer(); openAlertsModal();' }
      ]
    },
    {
      id: 'app_proposer',
      badge: 'ℹ️ Guide de l’application',
      keywords: ['proposer', 'deposer une idee', 'studio', 'maturite', '80%', 'creer un projet', 'soumettre', 'publier une idee', 'anti idees en l air'],
      title: 'Comment proposer une idée (Studio d’Idées)',
      answer: 'L’onglet **Proposer** vous guide en **5 étapes simples** pour transformer une envie en projet crédible :\n1. **Constat** : titre, quartier, domaine et description (cliquez sur **✨ Corriger orthographe** si besoin).\n2. **Intérêt général** : qui en profite + confirmation d’accès public.\n3. **Budget & IA** : cliquez sur **✨ Estimer mon budget avec Néma** pour obtenir automatiquement une fourchette de coût, la compétence (Ville / Agglo) et la faisabilité.\n4. **Impact & entretien** : bénéfice écologique, entretien et points de vigilance.\n5. **Publier** : dès que la maturité atteint **80 %**, votre projet entre en *Bac à sable 14 jours* et alerte votre quartier.',
      actions: [
        { label: '➕ Ouvrir le Studio d’Idées', fn: "aiNav('studio')" },
        { label: '💶 Tester l’estimateur ici', fn: "aiQuickAction('estimer')" }
      ]
    },
    {
      id: 'app_budget',
      badge: 'ℹ️ Guide de l’application',
      keywords: ['budget participatif', 'panier', '1 5 m', 'voter budget', 'scelle', 'recu', 'chantier', 'chantiers', '100 euros', '100€', 'impots', 'impot', 'simulateur', 'curseurs'],
      title: 'Onglet Budget : Voter 1,5 M€, Mes 100 € d’impôts & Chantiers',
      answer: 'L’onglet **Budget** comprend 3 sous-onglets en haut :\n• **Voter (1,5 M€)** : composez votre panier de projets citoyens sans dépasser le plafond, puis cliquez sur **Valider mes choix** pour obtenir un reçu scellé.\n• **Mes 100 €** : déplacez les curseurs pour dire comment vous répartiriez **100 € d’impôts locaux** (écoles, climat, mobilité, culture…) et comparez avec le budget réel et la moyenne des Nîmois.\n• **Chantiers** : suivez l’avancement réel en % des projets déjà votés.',
      actions: [
        { label: '🗳️ Voter le panier 1,5 M€', fn: "aiNav('budget', 'vote')" },
        { label: '💶 Répartir mes 100 €', fn: "aiNav('budget', '100euros')" },
        { label: '🏗️ Voir les chantiers', fn: "aiNav('budget', 'suivi')" }
      ]
    },
    {
      id: 'app_maire',
      badge: 'ℹ️ Guide de l’application',
      keywords: ['rencontrer le maire', 'onglet maire', 'elus', 'reunion publique', 'reserver', 'salle', 'visio', 'video', 'questions prioritaires', 'engagements'],
      title: 'Onglet Maire : Rencontres, Questions & Engagements',
      answer: 'Dans l’onglet **Maire**, vous pouvez :\n• **Réserver une place** en salle ou en direct vidéo pour les rencontres de quartier avec le Maire et Nîmes Métropole.\n• **Voter (▲)** pour les questions citoyennes prioritaires ou poser la vôtre (avec correcteur ✨ Néma) : les plus votées sont traitées en début de séance.\n• **Vérifier le suivi des engagements** pris lors des séances précédentes (*Acté*, *En cours*, *Pilote prêt*).',
      actions: [
        { label: '📅 Ouvrir l’onglet Maire', fn: "aiNav('events')" }
      ]
    },
    {
      id: 'app_a11y',
      badge: 'ℹ️ Guide de l’application',
      keywords: ['malvoyant', 'vieux', 'senior', 'seniors', 'police', 'gros texte', 'agrandir', 'taille', 'contraste', 'non voyant', 'aveugle', 'voix', 'lire la page', 'depliant', 'accessibilite'],
      title: 'Confort de lecture : Malvoyants, Seniors & Synthèse vocale',
      answer: 'En haut de **toutes les pages**, cliquez sur le bandeau **♿ Confort & Accessibilité** pour déplier les réglages :\n• **Taille d’écriture** : **Aa Normal**, **Aa+ Grand** ou **Aa++ Très grand** (mémorisé automatiquement).\n• **Contraste fort** : texte noir pur sur fond blanc avec bordures nettes.\n• **Lecture vocale** : activez **🔊 Voix auto** ou cliquez sur **▶ Lire cette page** pour écouter le contenu à voix haute.\n• **Vocaux (🎙️ / 🎧)** : dictez vos questions ou testez la traduction de messages vocaux (arabe, espagnol, anglais, français oral).',
      actions: [
        { label: '♿ Ouvrir le dépliant en haut', fn: 'closeAiDrawer(); toggleA11yDrawer(true);' },
        { label: 'Aa++ Passer en Très grand', fn: "setFontSize('xlarge', false)" },
        { label: '🔊 Activer la voix', fn: 'toggleAutoVoice()' }
      ]
    },
    {
      id: 'app_offline',
      badge: 'ℹ️ Guide de l’application',
      keywords: ['sans smartphone', 'telephone fixe', 'allo nimes', '0 800', 'procuration', 'proche', 'bulletin papier', 'omr', 'magazine', 'fracture numerique'],
      title: 'Participer sans smartphone (3 solutions gratuites)',
      answer: 'Dans l’onglet **Accès**, 3 dispositifs inclusifs évitent toute fracture numérique sans surcharger les agents :\n1. **Procuration simplifiée** : aidez jusqu’à 2 proches avec leur *Code Foyer* et une confirmation vocale automatique sur leur téléphone fixe.\n2. **Allô Nîmes Citoyen (`0 800 30 30 30`)** : serveur vocal gratuit piloté par Néma pour voter (touche 1), réserver une rencontre (touche 2) ou dicter une idée (touche 3).\n3. **Bulletin auto-scanné (OMR)** : encart papier détachable du magazine municipal déposé en urnes (Halles, pharmacies, Carré d’Art).',
      actions: [
        { label: '☎️ Ouvrir l’onglet Accès', fn: "aiNav('inclusion')" }
      ]
    },
    {
      id: 'app_install_share',
      badge: 'ℹ️ Guide de l’application',
      keywords: ['installer', 'ecran d accueil', 'iphone', 'android', 'application mobile', 'partager', 'lien public', 'qr', 'raccourci'],
      title: 'Installer sur téléphone & Partager le lien public',
      answer: 'L’application fonctionne directement dans votre navigateur sans téléchargement obligatoire.\n\n**Pour l’ajouter comme une vraie icône sur votre téléphone :**\n• **iPhone (Safari)** : touchez l’icône **Partager** (carré avec flèche vers le haut) → **Sur l’écran d’accueil** → **Ajouter**.\n• **Android (Chrome)** : touchez le menu **⋮** en haut à droite → **Ajouter à l’écran d’accueil**.\n\n**Lien public officiel :** https://chrisautier90-cmd.github.io/nimes-citoyen/',
      actions: [
        { label: '🔗 Copier / Partager le lien', fn: 'sharePublicAppLink()' }
      ]
    },
    {
      id: 'app_privacy',
      badge: 'ℹ️ Guide de l’application',
      keywords: ['rgpd', 'donnees personnelles', 'vie privee', 'securite', 'cookie', 'cookies', 'traceur', 'sauvegarde', 'effacer', 'reinitialiser'],
      title: 'Vie privée, RGPD & stockage de vos données',
      answer: 'Cette version web fonctionne **sans aucun cookie publicitaire ni traceur**.\n• Vos préférences (taille d’écriture, contraste, réglages admin) sont enregistrées **uniquement en local** dans votre navigateur (`localStorage`).\n• Aucune donnée personnelle n’est envoyée à un tiers à votre insu.\n• En cas de déploiement municipal officiel, un cadre RGPD complet (hébergement SecNumCloud en France, droit d’accès/suppression CNIL) s’applique.',
      sources: [
        { label: 'CNIL — Vos droits RGPD', url: 'https://www.cnil.fr/fr/les-droits-pour-maitriser-vos-donnees-personnelles' }
      ]
    },
    {
      id: 'app_admin_help',
      badge: 'ℹ️ Administration & Support',
      keywords: ['admin', 'administrateur', 'support pro', 'nemo support', 'bug', 'probleme technique', 'modifier le site', 'mettre a jour', 'diagnostic'],
      title: 'Accès Support Admin (Néma Support Pro)',
      answer: 'L’espace **Néma Support Pro** est dédié aux administrateurs pour :\n• Modifier le contenu en direct par tchat (annonces, projets, budget, titre/couleurs) ;\n• Lancer un **diagnostic technique automatisé** (mobile, accessibilité, erreurs JS, liens) et corriger les anomalies ;\n• Exporter `index.html` mis à jour et suivre la marche à suivre de publication GitHub Pages.\n\n*(Code PIN démo par défaut : `30000`)*',
      actions: [
        { label: '🛠️ Ouvrir Néma Support Pro', fn: 'closeAiDrawer(); openAdminOverlay();' }
      ]
    }
  ];

  const EXTENDED_LOCAL_KB = [
    {
      id: 'urgences',
      badge: '✓ Numéros officiels',
      keywords: ['urgence', 'urgences', 'samu', 'pompier', 'pompiers', 'police', '15', '17', '18', '112', '114', '3919', '3114', 'secours', 'numero utile', 'numeros utiles', 'police municipale'],
      title: 'Numéros d’urgence & sécurité à Nîmes',
      answer: '• **15** : SAMU (urgence médicale)\n• **18** : Sapeurs-pompiers (incendie, accident)\n• **17** : Police secours\n• **112** : Numéro d’urgence européen\n• **114** : Urgences par SMS/visio (personnes sourdes ou malentendantes)\n• **3919** : Violences Femmes Info (anonyme, 24h/24)\n• **3114** : Prévention du suicide (24h/24)\n• **Police Municipale de Nîmes** : joignable via le standard de la Ville sur `nimes.fr` (pour les urgences immédiates, composez le **17**).',
      sources: [
        { label: 'Service-Public — Urgences', url: 'https://www.service-public.fr/particuliers/vosdroits/F33954' },
        { label: 'Ville de Nîmes', url: 'https://www.nimes.fr/accueil' }
      ]
    },
    {
      id: 'sante_chu',
      badge: '✓ Source officielle',
      keywords: ['sante', 'hopital', 'chu', 'caremeau', 'medecin', 'pharmacie', 'garde', 'canicule', 'soins'],
      title: 'Santé, CHU Carémeau & Pharmacies de garde',
      answer: '• **CHU de Nîmes (Hôpital Universitaire Carémeau)** : Place du Professeur Robert Debré — desservi par les lignes Tango (notamment T2 et T5).\n• **Pharmacie de garde** : consultez le service officiel **3237** (ou `3237.fr`) la nuit, le dimanche et les jours fériés.\n• **Médecin de garde (soirs/week-ends)** : appelez le **15** avant de vous déplacer aux urgences pour être orienté vers une maison médicale de garde.\n• **Registre Canicule (seniors / personnes isolées)** : inscription gratuite auprès du **CCAS de Nîmes**.',
      sources: [
        { label: 'CHU de Nîmes', url: 'https://www.chu-nimes.fr/' },
        { label: 'Pharmacies de garde (3237)', url: 'https://www.3237.fr/' }
      ]
    },
    {
      id: 'solidarite_ccas',
      badge: '✓ Source officielle',
      keywords: ['ccas', 'aide sociale', 'logement social', 'hlm', 'mdph', 'handicap', 'apa', 'senior', 'retraite', 'precarite', 'alimentation', 'emploi', 'france travail', 'mission locale'],
      title: 'Solidarité, CCAS, Logement, Handicap & Emploi',
      answer: '• **CCAS de Nîmes** : accompagnement social, aides d’urgence, registre canicule et services aux seniors.\n• **Logement social** : demande unique en ligne sur `demande-logement-social.gouv.fr`.\n• **Handicap (MDPH du Gard)** : dossiers AAH, PCH, carte mobilité inclusion (CMI) auprès du Département du Gard.\n• **Emploi & Jeunes (16–25 ans)** : **France Travail** et **Mission Locale Jeunes Nîmes Métropole**.',
      sources: [
        { label: 'Ville de Nîmes — Solidarité', url: 'https://www.nimes.fr/accueil' },
        { label: 'Demande Logement Social', url: 'https://www.demande-logement-social.gouv.fr/' },
        { label: 'Département du Gard', url: 'https://www.gard.fr/' }
      ]
    },
    {
      id: 'elections_demarches',
      badge: '✓ Source officielle',
      keywords: ['voter', 'election', 'elections', 'liste electorale', 'listes electorales', 'procuration election', 'cni', 'carte identite', 'passeport', 'etat civil', 'naissance', 'mariage', 'pacs', 'recensement'],
      title: 'Élections, Carte d’identité, Passeport & État civil',
      answer: '• **Listes électorales** : vérifiez votre inscription ou inscrivez-vous en ligne sur `service-public.fr` (ou en mairie avec pièce d’identité + justificatif de domicile).\n• **Procuration électorale officielle** : démarrez-la sur `maprocuration.gouv.fr` puis validez-la en commissariat, gendarmerie ou avec l’Identité Numérique certifiée.\n• **CNI & Passeport** : faites votre pré-demande gratuite sur `ants.gouv.fr` puis prenez rendez-vous à l’Hôtel de Ville ou dans une mairie annexe de Nîmes.',
      sources: [
        { label: 'Service-Public — Élections', url: 'https://www.service-public.fr/particuliers/vosdroits/N47' },
        { label: 'ANTS — CNI / Passeport', url: 'https://passeport.ants.gouv.fr/' },
        { label: 'MaProcuration', url: 'https://www.maprocuration.gouv.fr/' }
      ]
    },
    {
      id: 'urbanisme_abf',
      badge: '✓ Source officielle',
      keywords: ['plu', 'urbanisme', 'permis de construire', 'declaration prealable', 'travaux', 'abf', 'secteur sauvegarde', 'batiments de france', 'facade', 'patrimoine'],
      title: 'Urbanisme, Travaux, PLU & Secteur sauvegardé (ABF)',
      answer: '• **Autorisations d’urbanisme** (déclaration préalable, permis de construire) : dépôt dématérialisé ou au service urbanisme de la Ville de Nîmes selon les règles du **PLU**.\n• **Centre historique (Écusson) & abords des monuments (Arènes, Maison Carrée)** : tout projet modifiant l’aspect extérieur nécessite l’avis de l’**Architecte des Bâtiments de France (ABF)** (matériaux compatibles, dispositifs réversibles sans perçage).',
      sources: [
        { label: 'Service-Public — Urbanisme', url: 'https://www.service-public.fr/particuliers/vosdroits/N319' },
        { label: 'Ville de Nîmes', url: 'https://www.nimes.fr/accueil' }
      ]
    },
    {
      id: 'inondations_meteo',
      badge: '✓ Source officielle',
      keywords: ['inondation', 'inondations', 'cevenol', 'episode cevenol', 'vigicrues', 'meteo', 'alerte meteo', 'pluie', 'cadereau', 'cadereaux', 'alabri'],
      title: 'Épisodes cévenols, Vigilance & Dispositif ALABRI',
      answer: '• **En cas de fortes pluies (épisode cévenol)** : ne prenez pas votre voiture, ne descendez pas dans les sous-sols/parkings souterrains, montez à l’étage et suivez **Météo-France** & **Vigicrues**.\n• **Prévention logement (ALABRI — Nîmes Métropole)** : diagnostic gratuit de vulnérabilité inondation et aides publiques pouvant aller jusqu’à **80 %** pour installer batardeaux, clapets anti-retour ou pièces refuges.',
      sources: [
        { label: 'Vigilance Météo-France', url: 'https://vigilance.meteofrance.fr/fr/gard' },
        { label: 'Vigicrues', url: 'https://www.vigicrues.gouv.fr/' },
        { label: 'Nîmes Métropole — Eau', url: 'https://www.nimes-metropole.fr/plan-du-site' }
      ]
    },
    {
      id: 'contre_pouvoirs_cada',
      badge: '✓ Source officielle',
      keywords: ['cada', 'document administratif', 'transparence', 'defenseur des droits', 'conseil municipal', 'seance publique', 'petition', 'interpellation', 'contre pouvoirs', 'contre pouvoir', 'controle citoyen', 'tirage au sort'],
      title: 'Contre-pouvoirs citoyens, Transparence & Recours',
      answer: 'Plusieurs leviers légaux garantissent le contrôle citoyen à l’échelle locale :\n• **Séances du Conseil municipal** : elles sont **publiques** et les délibérations/budgets doivent être publiés.\n• **Droit d’accès aux documents administratifs (CADA)** : tout citoyen peut demander un contrat, un budget ou un rapport public auprès de la mairie ; en cas de refus, la **CADA** peut être saisie gratuitement.\n• **Droit de pétition locale** (art. L.1112-16 du CGCT) : les électeurs peuvent demander l’inscription d’une question relevant de la compétence communale à l’ordre du jour du conseil.\n• **Défenseur des droits** : recours gratuit en cas de litige avec un service public ou de discrimination.',
      sources: [
        { label: 'CADA — Accès documents', url: 'https://www.cada.fr/' },
        { label: 'Défenseur des droits', url: 'https://www.defenseurdesdroits.fr/' },
        { label: 'Vie-publique — Démocratie locale', url: 'https://www.vie-publique.fr/fiches/20183-comment-les-citoyens-peuvent-ils-participer-la-democratie-locale' }
      ]
    },
    {
      id: 'mobilite_gares',
      badge: '✓ Source officielle',
      keywords: ['gare', 'sncf', 'ter', 'lio', 'pont du gard', 'parking', 'stationnement', 'tango', 'bus', 'trambus', 'velo', 'nemovelo'],
      title: 'Transports Tango, Vélos, Parkings relais & Gares SNCF',
      answer: '• **Réseau Tango (Nîmes Métropole)** : lignes Tram’bus T1 à T5 (reliant notamment Vaunage, CHU Carémeau, Gare et Caissargues), bus de quartier et location **VéloTango / NemoVélo**.\n• **Trains & Régional (liO Occitanie)** : **Gare Nîmes-Centre** (TER + TGV centre-ville) et **Gare TGV Nîmes Pont-du-Gard** (reliée par navette TER).\n• **Parkings relais (P+R)** : stationnez en périphérie et rejoignez l’Écusson en Tram’bus.',
      sources: [
        { label: 'Réseau Tango', url: 'https://www.tangobus.fr/' },
        { label: 'liO Trains Occitanie', url: 'https://www.lio-occitanie.fr/' }
      ],
      actions: [
        { label: '🚌 Voir Agglo dans Ma Ville', fn: "aiNav('maville', 'agglo')" }
      ]
    }
  ];

  function scoreKnowledgeEntry(normQuery, tokens, entry) {
    let score = 0;
    const normTitle = normalizeFr(entry.title || '');
    (entry.keywords || []).forEach((kw) => {
      const nkw = normalizeFr(kw);
      if (!nkw) return;
      if (normQuery.includes(nkw)) {
        score += nkw.includes(' ') ? 12 : 7;
      } else {
        const kwTokens = nkw.split(' ').filter(t => t.length >= 3);
        kwTokens.forEach((kt) => {
          if (tokens.includes(kt)) score += 3;
        });
      }
    });
    tokens.forEach((t) => {
      if (t.length >= 4 && normTitle.includes(t)) score += 2;
    });
    return score;
  }

  function tryDirectCitizenCommand(normQuery) {
    if (/(tres grand|grossi|agrandi|plus gros|gros texte|grosse police|malvoyant)/.test(normQuery) && !normQuery.includes('comment')) {
      const target = normQuery.includes('tres') || normQuery.includes('malvoyant') ? 'xlarge' : 'large';
      setFontSize(target, false);
      return {
        badge: '⚡ Action exécutée',
        text: `C’est fait ! J’ai activé le mode **${target === 'xlarge' ? 'Très grand texte (Aa++)' : 'Grand texte (Aa+)'}**. Vous pouvez ajuster ou revenir en normal à tout moment dans le dépliant **♿ Confort & Accessibilité** en haut de l’écran.`,
        actions: [
          { label: '👁️ Activer aussi Contraste fort', fn: 'toggleHighContrast()' },
          { label: 'Aa Revenir en Normal', fn: "setFontSize('normal', false)" }
        ]
      };
    }
    if (/(active|mets|mettre).*(contraste)/.test(normQuery)) {
      setHighContrast(true, false);
      return {
        badge: '⚡ Action exécutée',
        text: 'Le mode **Contraste fort** est maintenant activé pour une lecture optimale.',
        actions: [{ label: 'Désactiver le contraste', fn: 'toggleHighContrast()' }]
      };
    }
    if (/^(lis|lire)\s+(la\s+)?page/.test(normQuery)) {
      closeAiDrawer();
      readCurrentPageAloud();
      return {
        badge: '⚡ Action exécutée',
        text: 'Je lance la lecture vocale de la page affichée.'
      };
    }
    if (/^(ouvre|aller|va|affiche).*(100|impot)/.test(normQuery)) {
      aiNav('budget', '100euros');
      return { badge: '⚡ Action exécutée', text: 'J’ouvre le simulateur **Mes 100 € d’impôts**.' };
    }
    if (/^(ouvre|aller|va|affiche).*(admin|support pro)/.test(normQuery)) {
      closeAiDrawer();
      openAdminOverlay();
      return { badge: '⚡ Action exécutée', text: 'Ouverture de **Néma Support Pro (Admin)**.' };
    }
    if (/^(lance|demarre).*(demo|visite)/.test(normQuery)) {
      closeAiDrawer();
      startDemoTour();
      return { badge: '⚡ Action exécutée', text: 'Visite guidée lancée !' };
    }
    return null;
  }

  async function tryOptionalExternalLlm(userText, mode) {
    const cfg = adminStore.llmConfig;
    if (!cfg || !cfg.enabled || !cfg.endpoint || !cfg.apiKey) return null;
    try {
      const sysPrompt = mode === 'admin'
        ? 'Tu es Néma Support Pro, ingénieur support senior pour l’application citoyenne Nîmes en Commun. Réponds en français, de manière claire, fiable, structurée et actionnable.'
        : 'Tu es Néma, assistante citoyenne fiable pour la ville de Nîmes et Nîmes Métropole. Réponds en français de façon concise, neutre, vérifiable et bienveillante.';
      const res = await fetch(cfg.endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${cfg.apiKey}`
        },
        body: JSON.stringify({
          model: cfg.model || 'gpt-4o-mini',
          messages: [
            { role: 'system', content: sysPrompt },
            { role: 'user', content: userText }
          ],
          temperature: 0.3
        })
      });
      if (!res.ok) return null;
      const data = await res.json();
      const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      return content ? String(content).trim() : null;
    } catch (e) {
      return null;
    }
  }

  window.sharePublicAppLink = async function () {
    const shareData = {
      title: 'Nîmes en Commun — Plateforme Citoyenne & IA Néma',
      text: 'Découvrez Nîmes en Commun : projets de quartier, budget 100 € d’impôts et IA Néma.',
      url: PUBLIC_URL
    };
    try {
      if (navigator.share) {
        await navigator.share(shareData);
        return;
      }
    } catch (e) {}
    try {
      await navigator.clipboard.writeText(PUBLIC_URL);
      showToast('🔗 Lien public copié dans le presse-papiers !');
    } catch (e) {
      showToast(`Lien : ${PUBLIC_URL}`);
    }
  };

  // Remplacer proprement aiQuickAction, handleAiQuery et renderAiMessages par la version 2.0
  window.aiQuickAction = function (type) {
    if (type === 'guide') {
      handleAiQuery('Comment fonctionne l’application Nîmes en Commun ?');
    } else if (type === 'urgences') {
      handleAiQuery('Quels sont les numéros d’urgence et de santé à Nîmes ?');
    } else if (type === 'corriger') {
      document.getElementById('aiInput').value = 'Corrige : je voudrai des arbre et des ban pres de la gar par ce quil fais tro cho lete a nimes';
      document.getElementById('aiInput').focus();
      showToast('Exemple prêt : cliquez sur OK !');
    } else if (type === 'estimer') {
      handleAiQuery('Estime le budget et la faisabilité : installer une fontaine d’eau potable, 5 arbres et des bancs ombragés dans l’Écusson');
    } else if (type === 'sorties') {
      handleAiQuery('Quelles sorties, concerts ou activités sportives faire à Nîmes ?');
    } else if (type === 'constitution') {
      handleAiQuery('Quels sont les contre-pouvoirs citoyens, la Constitution et mes droits ?');
    } else if (type === 'ecoles') {
      handleAiQuery('Où trouver les infos sur les écoles, cantines et associations à Nîmes ?');
    }
  };

  window.handleAiQuery = async function (userText, skipUserBubble) {
    if (!skipUserBubble) state.aiMessages.push({ id: 'u' + Date.now(), role: 'user', text: userText });
    const norm = normalizeFr(userText);
    const tokens = norm.split(' ').filter(t => t.length >= 2);
    const low = userText.toLowerCase();
    let reply = { id: 'a' + Date.now(), role: 'ai', badge: '✨ Néma IA', text: '', sources: [], actions: [] };

    // 1. Commandes directes exécutables
    const cmdHit = tryDirectCitizenCommand(norm);
    if (cmdHit) {
      reply.badge = cmdHit.badge;
      reply.text = cmdHit.text;
      reply.actions = cmdHit.actions || [];
    } else {
      // 2. Estimation budget & faisabilité
      const wantsEstimate = /(estime|estimation|combien coute|faisabilit|bareme|cout d un|prix d un)/.test(norm);
      const explicitFix = /^(corrige|corriges|corriger|orthographe|reformule)\s*:?\s*/i.test(userText);
      const stripped = userText.replace(/^(corrige|corriges|corriger|orthographe|reformule)\s*:?\s*/i, '').trim();
      const check = correctFrenchText(stripped || userText);

      if (wantsEstimate) {
        const cleanIdea = userText.replace(/.*?(estime[rz]?|faisabilité|combien coûte|combien coute)[^:]*:?\s*/i, '').trim() || userText;
        const est = estimateBudgetAndFeasibility(cleanIdea, cleanIdea, '', norm.includes('ecusson') ? 'ecusson' : 'all');
        const lines = est.breakdown.map(b => `• ${b.label} : **${formatEuro(b.cost)}**`).join('\n');
        const checksTxt = est.checks.map(c => `• ${c}`).join('\n');
        const safeIdea = cleanIdea.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        reply.badge = '💶 Estimation indicative';
        reply.text = `**Estimation indicative Néma (Barème municipal)**\n\n💶 **Fourchette estimée :** ${est.rangeLabel} (soit ~${formatEuro(est.estimatedTotal)})\n✅ **Faisabilité indicative :** ${est.feasibility.level}\n🏛️ **Compétence probable :** ${est.competence}\n\n**Détail indicatif :**\n${lines}\n\n**Points de vigilance à vérifier :**\n${checksTxt}\n\n*À titre indicatif : l’instruction et le chiffrage définitifs reviennent aux services techniques.*`;
        reply.actions = [{ label: '➕ Appliquer dans le Studio d’Idées', fn: `aiApplyEstimateToStudio('${safeIdea}')` }];
      } else if (explicitFix || (check.changes.length >= 2 && !low.includes('?') && norm.length > 20 && !/(comment|ou |quel|quoi|pourquoi|quand)/.test(norm))) {
        const safeArg = check.corrected.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        reply.badge = '✍️ Correction orthographique';
        reply.text = `Voici votre texte corrigé :\n\n« **${check.corrected}** »\n\nCorrections : ${check.changes.length ? check.changes.join(' · ') : 'Aucune faute détectée !'}`;
        reply.actions = [{ label: '✨ Copier dans le Studio d’Idées', fn: `aiCopyToStudio('${safeArg}')` }];
      } else {
        // 3. Recherche pondérée dans TOUTES les bases vérifiées (Guide Appli + Local Nîmes + Civique + Annuaire)
        const allKb = [
          ...APP_GUIDE_KB,
          ...EXTENDED_LOCAL_KB,
          ...CIVIC_KB.map(e => ({ ...e, badge: '✓ Source officielle' }))
        ];
        const scored = allKb
          .map(entry => ({ entry, score: scoreKnowledgeEntry(norm, tokens, entry) }))
          .filter(x => x.score >= 5)
          .sort((a, b) => b.score - a.score);

        const dirHit = findDirectoryMatches(low);

        if (scored.length > 0 && (scored[0].score >= 7 || !dirHit.cat)) {
          const best = scored[0].entry;
          reply.badge = best.badge || '✓ Information fiable';
          reply.text = `**${best.title}**\n\n${best.answer}`;
          reply.sources = best.sources || [];
          reply.actions = best.actions || [];
          if (scored.length > 1 && scored[1].score >= 6) {
            const secondTitle = scored[1].entry.title.replace(/'/g, "\\'");
            reply.actions = [
              ...reply.actions,
              { label: `Voir aussi : ${scored[1].entry.title.slice(0, 28)}…`, fn: `handleAiQuery('${secondTitle}')` }
            ];
          }
        } else if (dirHit.cat) {
          const catObj = CITY_CATEGORIES.find(c => c.key === dirHit.cat);
          reply.badge = '✓ Annuaire Ma Ville';
          reply.text = `Informations trouvées dans **Ma Ville (${catObj.label})** :\n\n` + dirHit.items.slice(0, 3).map(i => `• **${i.title}** — ${i.desc}`).join('\n');
          reply.sources = dirHit.items.slice(0, 2).map(i => ({ label: i.sourceLabel, url: i.url }));
          reply.actions = [{ label: `${catObj.icon} Ouvrir « ${catObj.label} »`, fn: `aiNav('maville', '${dirHit.cat}')` }];
        } else {
          // 4. Option IA connectée si configurée par l'admin
          const llmReply = await tryOptionalExternalLlm(userText, 'citizen');
          if (llmReply) {
            reply.badge = '🌐 IA Connectée (Option Admin)';
            reply.text = llmReply;
          } else {
            reply.badge = 'ℹ️ Guide & Aide Néma';
            reply.text = `Je n’ai pas de fiche officielle exacte sur cette formulation précise — par souci de **fiabilité**, je préfère ne pas inventer de réponse.\n\nVoici ce sur quoi je peux vous aider immédiatement :`;
            reply.actions = [
              { label: '❓ Mode d’emploi appli', fn: "aiQuickAction('guide')" },
              { label: '🆘 Urgences & Santé', fn: "aiQuickAction('urgences')" },
              { label: '💶 Estimer une idée', fn: "aiQuickAction('estimer')" },
              { label: '⚖️ Droits & Contre-pouvoirs', fn: "aiQuickAction('constitution')" },
              { label: '🏛️ Explorer Ma Ville', fn: "aiNav('maville')" }
            ];
          }
        }
      }
    }

    state.aiMessages.push(reply);
    renderAiMessages();
    if (state.autoVoice) speakText(reply.text);
  };

  window.renderAiMessages = function () {
    const box = document.getElementById('aiMessages');
    if (!box) return;
    box.innerHTML = state.aiMessages.map(m => {
      const formatted = escapeHtml(m.text)
        .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.*?)\*/g, '<em>$1</em>')
        .replace(/`(.*?)`/g, '<code class="px-1 py-0.5 rounded bg-[#F6F2EA] font-mono text-[11px]">$1</code>')
        .replace(/\n/g, '<br/>');
      if (m.role === 'user') {
        return `<div class="flex justify-end"><div class="max-w-[88%] bg-[#1C1917] text-white px-3 py-2 rounded-2xl rounded-br-sm leading-relaxed">${formatted}</div></div>`;
      }
      const badgeTxt = m.badge || '✨ Néma IA';
      return `
        <div class="flex justify-start">
          <div class="max-w-[95%] bg-white border border-[#E4DCCE] text-[#1C1917] px-3 py-2.5 rounded-2xl rounded-bl-sm space-y-2 shadow-sm">
            <div class="flex items-center justify-between gap-2 border-b border-[#F2ECE2] pb-1">
              <span class="text-[10px] font-bold uppercase text-[#1D3E63]">${escapeHtml(badgeTxt)}</span>
              <button onclick="speakAiMessageById('${m.id}')" class="px-2 py-0.5 rounded-md bg-[#F6F2EA] text-[10px] font-bold cursor-pointer">🔊 Écouter</button>
            </div>
            <div class="leading-relaxed">${formatted}</div>
            ${m.sources && m.sources.length ? `<div class="pt-1 border-t border-[#F2ECE2] flex flex-wrap items-center gap-1 text-[10px]"><span class="font-bold text-[#57534E]">Sources :</span>${m.sources.map(s => `<a href="${s.url}" target="_blank" rel="noopener noreferrer" class="px-2 py-0.5 rounded-full bg-[#EEF7F1] text-[#1F5E3B] font-semibold hover:underline">${s.label} ↗</a>`).join('')}</div>` : ''}
            ${m.actions && m.actions.length ? `<div class="flex flex-wrap gap-1.5 pt-0.5">${m.actions.map(a => `<button onclick="${a.fn}" class="px-2.5 py-1.5 rounded-lg bg-[#EDF3F9] hover:bg-[#DCE9F7] text-[#1D3E63] text-[11px] font-bold cursor-pointer">${a.label}</button>`).join('')}</div>` : ''}
          </div>
        </div>
      `;
    }).join('');
    box.scrollTop = box.scrollHeight;
  };

  // Enrichir le message d'accueil initial de Néma
  if (state.aiMessages && state.aiMessages[0] && state.aiMessages[0].id === 'm0') {
    state.aiMessages[0].badge = '✨ Néma IA · Guide & Renseignements';
    state.aiMessages[0].text = 'Bonjour ! Je suis **Néma**, l’assistante IA de **Nîmes en Commun**.\n\nJe réponds avec fiabilité à toutes vos questions :\n• **Fonctionnement de l’appli** (onglets, votes, 100 € d’impôts, alertes, accessibilité, sans smartphone) ;\n• **Vie pratique à Nîmes** (urgences, santé, écoles, sorties, bus Tango, démarches, inondations ALABRI) ;\n• **Budget & orthographe** (estimer le coût d’une idée, corriger un texte) ;\n• **Droits, Constitution & contre-pouvoirs** avec sources officielles.\n\n*Astuce : vous pouvez aussi me donner un ordre direct, comme « Agrandis le texte » ou « Lis la page ».*';
    state.aiMessages[0].actions = [
      { label: '❓ Mode d’emploi appli', fn: "aiQuickAction('guide')" },
      { label: '💶 Estimer une idée', fn: "aiQuickAction('estimer')" },
      { label: '🆘 Urgences & Santé', fn: "aiQuickAction('urgences')" }
    ];
  }

  // ===========================================================================
  // 2. NÉMA SUPPORT PRO — MOTEUR DE DIAGNOSTIC & AUTO-RÉPARATION RÉEL
  // ===========================================================================
  function runFullTechnicalDiagnostic() {
    const checks = [];
    const shell = document.getElementById('appShell');
    const nav = document.querySelector('.bottom-nav');
    const fab = document.querySelector('.ai-fab');
    const scrollEl = document.getElementById('appScroll');

    // 1. Erreurs JS runtime
    checks.push({
      id: 'js_errors',
      title: 'Santé JavaScript (Erreurs runtime)',
      status: runtimeErrors.length === 0 ? 'ok' : 'error',
      detail: runtimeErrors.length === 0
        ? '0 erreur JavaScript détectée pendant cette session.'
        : `${runtimeErrors.length} erreur(s) capturée(s) : ${runtimeErrors[0].message}`,
      fixable: runtimeErrors.length > 0,
      guide: 'Ouvrez la console développeur (F12) ou videz le cache local après correction.'
    });

    // 2. Visibilité barre d'onglets mobile
    let navOk = true;
    let navMsg = 'Barre de 6 onglets visible et correctement ancrée.';
    if (nav) {
      const nr = nav.getBoundingClientRect();
      if (nr.height < 40 || nr.bottom > window.innerHeight + 4) {
        navOk = false;
        navMsg = `Onglets partiellement hors écran (bottom: ${Math.round(nr.bottom)}px > viewport: ${window.innerHeight}px).`;
      } else {
        navMsg = `6 onglets visibles (hauteur ${Math.round(nr.height)}px, marge basse OK).`;
      }
    }
    checks.push({
      id: 'mobile_nav',
      title: 'Visibilité des onglets (Mobile & Desktop)',
      status: navOk ? 'ok' : 'error',
      detail: navMsg,
      fixable: !navOk,
      guide: 'Vérifier que .app-shell utilise height: 100dvh et .bottom-nav est en flex-shrink: 0.'
    });

    // 3. Position bouton flottant Néma IA
    let fabOk = true;
    let fabMsg = 'Bouton Néma IA surélevé et dégagé.';
    if (fab && nav) {
      const fr = fab.getBoundingClientRect();
      const nr = nav.getBoundingClientRect();
      const gap = Math.round(nr.top - fr.bottom);
      if (gap < 10) {
        fabOk = false;
        fabMsg = `Bouton Néma trop proche des onglets (écart : ${gap}px).`;
      } else {
        fabMsg = `Bouton Néma dégagé de ${gap}px au-dessus des onglets (hauteur ${Math.round(fr.height)}px).`;
      }
    }
    checks.push({
      id: 'fab_clearance',
      title: 'Accessibilité tactile du bouton Néma IA',
      status: fabOk ? 'ok' : 'warn',
      detail: fabMsg,
      fixable: !fabOk,
      guide: 'Augmenter bottom sur .ai-fab ou la variable --nav-height.'
    });

    // 4. Débordement horizontal (overflow-x)
    const hasOverflow = scrollEl && (scrollEl.scrollWidth > scrollEl.clientWidth + 4);
    checks.push({
      id: 'overflow_x',
      title: 'Mise en page responsive (Débordement horizontal)',
      status: hasOverflow ? 'warn' : 'ok',
      detail: hasOverflow
        ? `Débordement horizontal détecté (${scrollEl.scrollWidth}px > ${scrollEl.clientWidth}px).`
        : `Aucun débordement horizontal (${scrollEl ? scrollEl.clientWidth : 0}px).`,
      fixable: Boolean(hasOverflow),
      guide: 'Ajouter min-w-0 / overflow-x-hidden sur les conteneurs flex.'
    });

    // 5. Accessibilité RGAA / WCAG (Zoom viewport, lang, dépliant)
    const vpMeta = document.querySelector('meta[name="viewport"]');
    const blocksZoom = vpMeta && /maximum-scale\s*=\s*1(\.0)?|user-scalable\s*=\s*no/i.test(vpMeta.content || '');
    const hasLang = document.documentElement.lang === 'fr';
    const hasA11yBar = Boolean(document.getElementById('a11yBar'));
    checks.push({
      id: 'a11y_rgaa',
      title: 'Accessibilité RGAA (Zoom, Langue, Malvoyants)',
      status: (!blocksZoom && hasLang && hasA11yBar) ? 'ok' : 'warn',
      detail: (!blocksZoom && hasLang && hasA11yBar)
        ? `Zoom natif autorisé, lang="fr", dépliant permanent actif (taille actuelle : ${state.fontSizeLevel}).`
        : 'Paramètre viewport ou dépliant accessibilité à corriger.',
      fixable: blocksZoom || !hasLang,
      guide: 'Ne jamais bloquer le zoom (maximum-scale=1.0 interdit) et conserver lang="fr".'
    });

    // 6. Sécurité des liens externes
    const extLinks = Array.from(document.querySelectorAll('a[target="_blank"]'));
    const unsafeLinks = extLinks.filter(a => !(a.rel || '').includes('noopener'));
    checks.push({
      id: 'link_security',
      title: 'Sécurité des liens externes',
      status: unsafeLinks.length === 0 ? 'ok' : 'warn',
      detail: unsafeLinks.length === 0
        ? `${extLinks.length} lien(s) externe(s) sécurisé(s) (rel="noopener").`
        : `${unsafeLinks.length} lien(s) externe(s) sans rel="noopener".`,
      fixable: unsafeLinks.length > 0,
      guide: 'Ajouter rel="noopener noreferrer" sur tous les liens target="_blank".'
    });

    // 7. Intégrité des données & localStorage
    let storageBytes = 0;
    let storageOk = true;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        storageBytes += (k.length + (localStorage.getItem(k) || '').length) * 2;
      }
    } catch (e) { storageOk = false; }
    const taxTotal = typeof getUserTaxTotal === 'function' ? getUserTaxTotal() : 100;
    const dataIssues = [];
    if (!storageOk) dataIssues.push('localStorage indisponible');
    if (taxTotal !== 100) dataIssues.push(`Simulateur 100 € actuellement à ${taxTotal} €`);
    if (state.posts.length === 0) dataIssues.push('Aucun projet actif');
    checks.push({
      id: 'data_integrity',
      title: 'Intégrité des données & Stockage local',
      status: dataIssues.length === 0 ? 'ok' : 'warn',
      detail: dataIssues.length === 0
        ? `${state.posts.length} projets, ${CITY_DIRECTORY.length} fiches Ma Ville, stockage ${(storageBytes / 1024).toFixed(1)} Ko.`
        : dataIssues.join(' · '),
      fixable: dataIssues.length > 0,
      guide: 'Rééquilibrer le simulateur 100 € ou restaurer les données par défaut.'
    });

    // 8. Capacités navigateur (Voix, Partage)
    const hasTTS = 'speechSynthesis' in window;
    const hasSTT = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
    checks.push({
      id: 'browser_caps',
      title: 'Capacités navigateur (Voix & Partage)',
      status: hasTTS ? 'ok' : 'warn',
      detail: `Synthèse vocale : ${hasTTS ? 'OK' : 'Indisponible'} · Dictée micro : ${hasSTT ? 'OK' : 'Repli simulateur 🎧'} · DOM : ${document.querySelectorAll('*').length} nœuds.`,
      fixable: false,
      guide: 'Utiliser Chrome, Safari ou Edge récent pour la dictée vocale native.'
    });

    const penalties = checks.reduce((sum, c) => sum + (c.status === 'error' ? 22 : c.status === 'warn' ? 9 : 0), 0);
    const score = Math.max(0, 100 - penalties);
    lastDiagnostic = {
      time: new Date().toLocaleTimeString('fr-FR'),
      score,
      checks,
      fixableCount: checks.filter(c => c.fixable).length
    };
    return lastDiagnostic;
  }

  function autoFixDiagnosticIssues() {
    const fixed = [];
    // Fix unsafe links
    const unsafe = Array.from(document.querySelectorAll('a[target="_blank"]')).filter(a => !(a.rel || '').includes('noopener'));
    if (unsafe.length > 0) {
      unsafe.forEach(a => { a.rel = 'noopener noreferrer'; });
      fixed.push(`${unsafe.length} lien(s) sécurisé(s)`);
    }
    // Fix viewport zoom
    const vp = document.querySelector('meta[name="viewport"]');
    if (vp && /maximum-scale|user-scalable/i.test(vp.content || '')) {
      vp.content = 'width=device-width, initial-scale=1.0, viewport-fit=cover';
      fixed.push('Zoom mobile réautorisé');
    }
    // Fix lang
    if (document.documentElement.lang !== 'fr') {
      document.documentElement.lang = 'fr';
      fixed.push('Attribut lang="fr" restauré');
    }
    // Fix overflow-x
    const scrollEl = document.getElementById('appScroll');
    if (scrollEl && scrollEl.scrollWidth > scrollEl.clientWidth + 4) {
      scrollEl.style.overflowX = 'hidden';
      fixed.push('Débordement horizontal verrouillé');
    }
    // Fix FAB clearance
    const fab = document.querySelector('.ai-fab');
    const nav = document.querySelector('.bottom-nav');
    if (fab && nav) {
      const gap = nav.getBoundingClientRect().top - fab.getBoundingClientRect().bottom;
      if (gap < 10) {
        fab.style.bottom = `calc(${Math.round(nav.getBoundingClientRect().height) + 24}px + env(safe-area-inset-bottom, 0px))`;
        fixed.push('Bouton Néma IA remonté au-dessus des onglets');
      }
    }
    // Fix 100€ total
    if (typeof getUserTaxTotal === 'function' && getUserTaxTotal() !== 100 && typeof autoBalanceTax100 === 'function') {
      autoBalanceTax100();
      fixed.push('Simulateur 100 € rééquilibré');
    }
    // Clear handled runtime error counter
    if (runtimeErrors.length > 0) {
      runtimeErrors.length = 0;
      fixed.push('Journal d’erreurs acquitté');
    }
    if (fixed.length > 0) {
      recordAudit('Auto-réparation technique', fixed.join(' · '));
    }
    const diag = runFullTechnicalDiagnostic();
    renderAdminOverlay();
    return { fixed, diag };
  }

  // ===========================================================================
  // 3. EXPORT AUTONOME (JSON + INDEX.HTML PRÊT POUR GITHUB PAGES)
  // ===========================================================================
  function downloadTextFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportAdminConfigJson() {
    const safeConfig = structuredClone(adminStore);
    // Ne jamais exporter la clé API secrète par accident
    if (safeConfig.llmConfig) safeConfig.llmConfig.apiKey = '';
    downloadTextFile(`nimes-citoyen-config-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(safeConfig, null, 2), 'application/json');
    recordAudit('Export JSON', 'Configuration complète sauvegardée (sans clé API).');
    showToast('💾 Configuration JSON téléchargée !');
  }

  async function exportReadyHtmlForGithub() {
    try {
      const res = await fetch('./index.html', { cache: 'no-store' });
      if (!res.ok) throw new Error('Lecture index.html impossible');
      let html = await res.text();
      const publicConfig = structuredClone(adminStore);
      publicConfig.llmConfig = { enabled: false, endpoint: '', model: '', apiKey: '' };
      publicConfig.snapshots = [];
      const marker = '<!-- NIMES_EMBEDDED_CONFIG -->';
      const payload = `${marker}<script>window.__NIMES_EMBEDDED_CONFIG__ = ${JSON.stringify(publicConfig).replace(/<\//g, '<\\/')};</script>`;
      if (html.includes(marker)) {
        html = html.replace(/<!-- NIMES_EMBEDDED_CONFIG --><script>window\.__NIMES_EMBEDDED_CONFIG__ = .*?;<\/script>/, payload);
      } else {
        html = html.replace('<script src="./nema-pro.js"></script>', `${payload}\n  <script src="./nema-pro.js"></script>`);
      }
      downloadTextFile('index.html', html, 'text/html;charset=utf-8');
      recordAudit('Export index.html', 'Fichier prêt à pousser sur GitHub Pages généré.');
      showToast('📦 index.html mis à jour téléchargé !');
    } catch (e) {
      exportAdminConfigJson();
      showToast('Export HTML indisponible hors-ligne : configuration JSON téléchargée.');
    }
  }

  // ===========================================================================
  // 4. CERVEAU TCHAT COPILOTE « NÉMA SUPPORT PRO » (COMMANDES NATURELLES)
  // ===========================================================================
  function findQuarterKeyFromText(normText) {
    const found = QUARTERS.find(q => normText.includes(normalizeFr(q.key)) || normText.includes(normalizeFr(q.short.split('/')[0])));
    return found ? found.key : 'ecusson';
  }

  async function handleAdminChatQuery(rawInput) {
    const text = String(rawInput || '').trim();
    if (!text) return;
    adminChatMessages.push({ id: 'au' + Date.now(), role: 'user', text });
    const norm = normalizeFr(text);
    const reply = { id: 'aa' + Date.now(), role: 'ai', text: '', actions: [] };

    // 1. Diagnostic complet
    if (/(diagnostic|audit|bug|bugs|probleme|problemes|verifier|sante|check|erreur|erreurs|log|logs)/.test(norm) && !/(corrige|repare|fix)/.test(norm)) {
      const diag = runFullTechnicalDiagnostic();
      const summaryLines = diag.checks.map(c => `${c.status === 'ok' ? '✅' : c.status === 'warn' ? '⚠️' : '❌'} **${c.title}** — ${c.detail}`).join('\n');
      reply.text = `**Diagnostic technique en direct (${diag.time}) — Score : ${diag.score}/100**\n\n${summaryLines}\n\n${diag.fixableCount > 0 ? `🔧 **${diag.fixableCount} point(s) réparable(s) automatiquement.**` : '✨ Tous les voyants critiques sont au vert !'}`;
      reply.actions = [
        ...(diag.fixableCount > 0 ? [{ label: '🔧 Tout corriger automatiquement', fn: "runAdminQuickCmd('autofix')" }] : []),
        { label: '🩺 Ouvrir l’onglet Diagnostic', fn: "setAdminTab('diag')" }
      ];
    }
    // 2. Auto-réparation
    else if (/(autofix|corrige|repare|reparer|fix|resoudre)/.test(norm)) {
      const { fixed, diag } = autoFixDiagnosticIssues();
      reply.text = fixed.length > 0
        ? `🔧 **Auto-réparation terminée !** Score actuel : **${diag.score}/100**\n\nCorrectifs appliqués :\n${fixed.map(f => `• ${f}`).join('\n')}\n\n*Pour pérenniser dans le dépôt, exportez \`index.html\` ou suivez le guide de déploiement.*`
        : `✅ Aucune anomalie auto-réparable détectée — score de santé : **${diag.score}/100**.`;
      reply.actions = [
        { label: '📦 Exporter index.html', fn: 'exportReadyHtmlForGithub()' },
        { label: '🚀 Guide GitHub Pages', fn: "runAdminQuickCmd('deployer')" }
      ];
    }
    // 3. Publier ou retirer une annonce officielle
    else if (/^(supprime|efface|retire|enleve).*(annonce|bandeau|alerte)/.test(norm)) {
      createSnapshot('Avant suppression annonce');
      adminStore.announcement = null;
      recordAudit('Annonce retirée', 'Bandeau municipal masqué.');
      applyAdminOverridesToApp();
      reply.text = '✅ Le bandeau d’annonce officielle a été retiré immédiatement.';
      reply.actions = [{ label: '↺ Annuler', fn: 'restoreSnapshot(0)' }];
    } else if (/^(annonce|alerte|bandeau|publie une annonce|publier une annonce)\s*:?\s*/i.test(text)) {
      const msg = text.replace(/^(annonce|alerte|bandeau|publie une annonce|publier une annonce)\s*:?\s*/i, '').trim();
      if (!msg) {
        reply.text = 'Précisez le message après `Annonce :`, par exemple :\n`Annonce : Réunion publique ce jeudi à 18h30 à l’Hôtel de Ville.`';
      } else {
        createSnapshot('Avant publication annonce');
        const level = /(urgent|inondation|cevenol|danger|vigilance rouge|fermeture)/.test(norm) ? 'urgent' : /(vigilance|chaleur|canicule|travaux|attention)/.test(norm) ? 'warn' : 'info';
        adminStore.announcement = { level, text: msg };
        recordAudit('Annonce publiée', `[${level.toUpperCase()}] ${msg}`);
        applyAdminOverridesToApp();
        reply.text = `📢 **Annonce publiée en direct en haut de l’application !**\nNiveau détecté : **${level.toUpperCase()}**\nMessage : « ${msg} »`;
        reply.actions = [
          { label: '🗑️ Retirer l’annonce', fn: "runAdminQuickCmd('supprimer annonce')" },
          { label: '📦 Exporter index.html', fn: 'exportReadyHtmlForGithub()' }
        ];
      }
    }
    // 4. Ajouter un projet en direct
    else if (/^(ajoute|ajouter|creer|nouveau)\s+(un\s+)?projet\s*:?\s*/i.test(text)) {
      const rawBody = text.replace(/^(ajoute|ajouter|creer|nouveau)\s+(un\s+)?projet\s*:?\s*/i, '').trim();
      const parts = rawBody.split('|').map(s => s.trim()).filter(Boolean);
      const title = parts[0] || 'Nouveau projet citoyen nîmois';
      const qKey = parts[1] ? findQuarterKeyFromText(normalizeFr(parts[1])) : findQuarterKeyFromText(norm);
      const est = estimateBudgetAndFeasibility(title, title, 'Eau & Fraîcheur', qKey);
      const cost = parts[2] || formatEuro(est.estimatedTotal);
      createSnapshot(`Avant ajout projet "${title.slice(0, 28)}"`);
      const newPost = {
        id: Date.now(),
        type: 'Publié par Admin',
        author: 'Équipe Nîmes en Commun',
        territoryKey: qKey,
        theme: 'Eau & Fraîcheur',
        competence: est.competence,
        title,
        summary: parts[3] || `Projet ajouté via Néma Support Pro. Faisabilité indicative : ${est.feasibility.level}.`,
        cost,
        maintenance: 'Entretien services municipaux / partenaires locaux.',
        livingImpact: 'Évaluation écologique intégrée.',
        risks: est.checks[0] || 'Validation technique en cours.',
        beneficiaries: ['Habitants du quartier'],
        support: 1,
        nuance: 0,
        block: 0,
        userVote: null,
        threshold: 100,
        comments: []
      };
      adminStore.customPosts = adminStore.customPosts || [];
      adminStore.customPosts.unshift(newPost);
      recordAudit('Projet ajouté', `${title} (${getQuarter(qKey).short} · ${cost})`);
      applyAdminOverridesToApp();
      render();
      reply.text = `✅ **Projet ajouté en direct dans Quartiers !**\n• **Titre :** ${title}\n• **Secteur :** ${getQuarter(qKey).short}\n• **Budget estimé :** ${cost}\n\nUn point de restauration (Snapshot) a été créé automatiquement.`;
      reply.actions = [
        { label: '👀 Voir dans Quartiers', fn: "closeAdminOverlay(); switchTab('feed');" },
        { label: '↺ Annuler', fn: 'restoreSnapshot(0)' }
      ];
    }
    // 5. Valider / supprimer un projet par #id ou numéro
    else if (/^(valide|valider|recevable)\s+projet\s*#?(\d+)/i.test(text)) {
      const m = text.match(/#?(\d+)/);
      const id = Number(m[1]);
      const target = state.posts.find(p => p.id === id);
      if (!target) {
        reply.text = `Je n’ai pas trouvé le projet #${id}. IDs disponibles : ${state.posts.map(p => `#${p.id}`).join(', ')}.`;
      } else {
        createSnapshot(`Avant validation projet #${id}`);
        adminStore.postStatusOverrides = adminStore.postStatusOverrides || {};
        adminStore.postStatusOverrides[id] = { type: 'Avis technique : Recevable ✓' };
        recordAudit('Projet validé', `#${id} — ${target.title}`);
        applyAdminOverridesToApp();
        render();
        reply.text = `✅ Le projet **#${id} (${target.title})** est désormais marqué **Avis technique : Recevable ✓**.`;
        reply.actions = [{ label: '↺ Annuler', fn: 'restoreSnapshot(0)' }];
      }
    } else if (/^(supprime|supprimer|efface)\s+projet\s*#?(\d+)/i.test(text)) {
      const m = text.match(/#?(\d+)/);
      const id = Number(m[1]);
      const target = state.posts.find(p => p.id === id);
      if (!target) {
        reply.text = `Projet #${id} introuvable. Projets actifs : ${state.posts.map(p => `#${p.id}`).join(', ')}.`;
      } else {
        createSnapshot(`Avant suppression projet #${id}`);
        adminStore.removedPostIds = adminStore.removedPostIds || [];
        if (!adminStore.removedPostIds.includes(id)) adminStore.removedPostIds.push(id);
        recordAudit('Projet retiré', `#${id} — ${target.title}`);
        applyAdminOverridesToApp();
        render();
        reply.text = `🗑️ Le projet **#${id} (${target.title})** a été retiré du fil public.`;
        reply.actions = [{ label: '↺ Restaurer ce projet', fn: 'restoreSnapshot(0)' }];
      }
    }
    // 6. Modifier plafond budget
    else if (/(budget|plafond).*\d{4,}/.test(norm)) {
      const numMatch = text.replace(/\s/g, '').match(/(\d{4,})/);
      if (numMatch) {
        const val = Number(numMatch[1]);
        createSnapshot(`Avant changement budget (${formatEuro(state.budgetCap)})`);
        adminStore.budgetCapOverride = val;
        recordAudit('Plafond Budget modifié', `${formatEuro(val)}`);
        applyAdminOverridesToApp();
        render();
        reply.text = `💶 **Plafond du Budget Participatif mis à jour : ${formatEuro(val)}** !`;
        reply.actions = [
          { label: '👀 Voir onglet Budget', fn: "closeAdminOverlay(); switchTab('budget');" },
          { label: '↺ Annuler', fn: 'restoreSnapshot(0)' }
        ];
      }
    }
    // 7. Modifier titre ou couleur principale
    else if (/^titre\s*:\s*/i.test(text)) {
      const newTitle = text.replace(/^titre\s*:\s*/i, '').trim();
      createSnapshot('Avant changement de titre');
      adminStore.brandTitle = newTitle;
      recordAudit('Titre modifié', newTitle);
      applyAdminOverridesToApp();
      reply.text = `✅ Titre principal mis à jour en **« ${newTitle} »**.`;
      reply.actions = [{ label: '↺ Annuler', fn: 'restoreSnapshot(0)' }];
    } else if (/^couleur\s*:\s*/i.test(text)) {
      const cRaw = text.replace(/^couleur\s*:\s*/i, '').trim().toLowerCase();
      const map = { rouge: '#C41E3A', bleu: '#1D3E63', vert: '#1F5E3B', ocre: '#B97E1F', noir: '#1C1917' };
      const hex = map[cRaw] || (/^#[0-9a-f]{6}$/i.test(cRaw) ? cRaw : null);
      if (!hex) {
        reply.text = 'Précisez une couleur valide (`rouge`, `bleu`, `vert`, `ocre` ou code hex ex. `#1D3E63`).';
      } else {
        createSnapshot('Avant changement couleur');
        adminStore.accentColor = hex;
        recordAudit('Couleur modifiée', hex);
        applyAdminOverridesToApp();
        reply.text = `🎨 Couleur principale appliquée : **${hex}**.`;
        reply.actions = [{ label: '↺ Annuler', fn: 'restoreSnapshot(0)' }];
      }
    }
    // 8. Annuler / Undo
    else if (/^(annule|annuler|undo|retour arriere|restaurer)/.test(norm)) {
      if ((adminStore.snapshots || []).length > 0) {
        const reason = adminStore.snapshots[0].reason;
        restoreSnapshot(0);
        reply.text = `↺ **Retour arrière effectué !** L’application a été restaurée à l’état *« ${reason} »*.`;
      } else {
        reply.text = 'Aucun point de restauration (Snapshot) disponible pour le moment.';
      }
    }
    // 9. Guide déploiement GitHub Pages & autonomie complète
    else if (/(deployer|deploiement|github|publier|mise a jour|mettre a jour|marche a suivre|hebergement)/.test(norm)) {
      reply.text = `**Marche à suivre — Publier vos modifications pour tous les Nîmois (GitHub Pages)**\n\n1. Effectuez vos changements ici (par tchat ou dans l’onglet **Studio**).\n2. Cliquez sur **📦 Exporter \`index.html\`** ci-dessous : le fichier téléchargé embarque automatiquement toutes vos mises à jour.\n3. Ouvrez votre dépôt GitHub **\`chrisautier90-cmd/nimes-citoyen\`** → **Add file → Upload files**, déposez le nouveau \`index.html\` et cliquez sur **Commit changes**.\n4. GitHub Pages redéploie automatiquement le site public en ~20 secondes sur :\n${PUBLIC_URL}`;
      reply.actions = [
        { label: '📦 Exporter index.html', fn: 'exportReadyHtmlForGithub()' },
        { label: '💾 Exporter JSON', fn: 'exportAdminConfigJson()' },
        { label: '🔗 Ouvrir le dépôt GitHub', fn: `window.open('${REPO_URL}', '_blank', 'noopener,noreferrer')` }
      ];
    }
    // 10. Export direct
    else if (/(exporter|export|sauvegarder|telecharger)/.test(norm)) {
      reply.text = 'Choisissez le format d’export souhaité :\n• **\`index.html\` prêt à publier** : à déposer directement sur GitHub Pages.\n• **Configuration JSON** : sauvegarde légère pour archive ou import ultérieur.';
      reply.actions = [
        { label: '📦 Télécharger index.html', fn: 'exportReadyHtmlForGithub()' },
        { label: '💾 Télécharger JSON', fn: 'exportAdminConfigJson()' }
      ];
    }
    // 11. Test malvoyant / accessibilité
    else if (/(tester malvoyant|test accessibilite|simuler malvoyant)/.test(norm)) {
      setFontSize('xlarge', false);
      setHighContrast(true, false);
      const diag = runFullTechnicalDiagnostic();
      reply.text = `👁️ **Test Malvoyant activé (\`Aa++\` + Contraste fort)**.\nScore de santé dans ce mode : **${diag.score}/100**. Fermez le panneau Admin pour inspecter le rendu, ou rétablissez l’affichage standard ci-dessous.`;
      reply.actions = [
        { label: '👀 Inspecter l’appli', fn: 'closeAdminOverlay()' },
        { label: '↺ Rétablir affichage normal', fn: "setFontSize('normal', false); setHighContrast(false, false);" }
      ];
    }
    // 12. Aide commandes admin
    else if (/(aide|help|commandes|que peux tu faire|quoi faire)/.test(norm)) {
      reply.text = `**Commandes directes de Néma Support Pro :**\n• \`diagnostic\` — Audit complet (mobile, onglets, Néma FAB, RGAA, liens, logs)\n• \`autofix\` — Réparation automatique des anomalies détectées\n• \`Annonce : Votre message\` — Publier un bandeau officiel en haut de l’appli\n• \`Supprimer annonce\` — Retirer le bandeau\n• \`Ajouter projet : Titre | Quartier | Coût\` — Publier un nouveau projet\n• \`Valider projet #1\` / \`Supprimer projet #3\` — Modérer les projets\n• \`Budget 2000000\` — Modifier le plafond du budget participatif\n• \`Titre : Nouveau nom\` / \`Couleur : bleu\` — Personnaliser l’en-tête\n• \`Annuler\` — Restaurer le dernier Snapshot\n• \`Déployer\` / \`Exporter\` — Télécharger \`index.html\` & guide GitHub Pages`;
    }
    // 13. Fallback LLM externe optionnel ou réponse guidée
    else {
      const llmReply = await tryOptionalExternalLlm(text, 'admin');
      if (llmReply) {
        reply.text = `🌐 **Copilote IA Connecté :**\n\n${llmReply}`;
      } else {
        reply.text = `Je suis prêt à agir ! Essayez une commande directe ou utilisez un bouton ci-dessous :\n• \`diagnostic\` · \`autofix\` · \`Annonce : ...\` · \`Ajouter projet : ...\` · \`Budget 2000000\` · \`Déployer\`\n\n*(Vous pouvez aussi brancher une clé API IA optionnelle dans l’onglet **📦 Studio** pour des réponses génératives libres.)*`;
        reply.actions = [
          { label: '🩺 Diagnostic complet', fn: "runAdminQuickCmd('diagnostic')" },
          { label: '📋 Liste des commandes', fn: "runAdminQuickCmd('aide')" },
          { label: '📦 Ouvrir le Studio', fn: "setAdminTab('studio')" }
        ];
      }
    }

    adminChatMessages.push(reply);
    renderAdminOverlay();
  }

  // ===========================================================================
  // 5. INTERFACE PROFESSIONNELLE « NÉMA SUPPORT PRO » (#adminOverlay)
  // ===========================================================================
  window.openAdminOverlay = function () {
    const ov = document.getElementById('adminOverlay');
    if (!ov) return;
    ov.classList.remove('hidden');
    if (adminUnlocked && !lastDiagnostic) runFullTechnicalDiagnostic();
    renderAdminOverlay();
  };

  window.closeAdminOverlay = function () {
    const ov = document.getElementById('adminOverlay');
    if (ov) ov.classList.add('hidden');
  };

  window.unlockAdminWithPin = function (e) {
    if (e) e.preventDefault();
    const inp = document.getElementById('adminPinInput');
    const entered = inp ? inp.value.trim() : '';
    if (entered === (adminStore.pin || '30000')) {
      adminUnlocked = true;
      runFullTechnicalDiagnostic();
      renderAdminOverlay();
      showToast('🛠️ Néma Support Pro déverrouillé !');
    } else {
      showToast('❌ Code PIN incorrect (code démo : 30000).');
    }
  };

  window.unlockAdminDemo = function () {
    adminUnlocked = true;
    runFullTechnicalDiagnostic();
    renderAdminOverlay();
    showToast('🛠️ Espace Support Pro ouvert (mode démo).');
  };

  window.lockAdminOverlay = function () {
    adminUnlocked = false;
    closeAdminOverlay();
    showToast('🔒 Espace Admin verrouillé.');
  };

  window.setAdminTab = function (tab) {
    adminActiveTab = tab;
    if (tab === 'diag') runFullTechnicalDiagnostic();
    renderAdminOverlay();
  };

  window.runAdminQuickCmd = function (cmd) {
    adminActiveTab = 'chat';
    handleAdminChatQuery(cmd);
  };

  window.prefillAdminPrompt = function (txt) {
    adminActiveTab = 'chat';
    renderAdminOverlay();
    setTimeout(() => {
      const inp = document.getElementById('adminChatInput');
      if (inp) { inp.value = txt; inp.focus(); }
    }, 30);
  };

  window.sendAdminChatForm = function (e) {
    e.preventDefault();
    const inp = document.getElementById('adminChatInput');
    if (!inp || !inp.value.trim()) return;
    const val = inp.value.trim();
    inp.value = '';
    handleAdminChatQuery(val);
  };

  window.adminStudioPublishAnnouncement = function (e) {
    e.preventDefault();
    const level = document.getElementById('admAnnLevel').value;
    const text = document.getElementById('admAnnText').value.trim();
    if (!text) return;
    createSnapshot('Avant publication annonce');
    adminStore.announcement = { level, text };
    recordAudit('Annonce publiée', `[${level}] ${text}`);
    applyAdminOverridesToApp();
    renderAdminOverlay();
    showToast('📢 Annonce publiée en haut de l’appli !');
  };

  window.adminStudioClearAnnouncement = function () {
    createSnapshot('Avant suppression annonce');
    adminStore.announcement = null;
    recordAudit('Annonce retirée', 'Bandeau supprimé');
    applyAdminOverridesToApp();
    renderAdminOverlay();
    showToast('Annonce retirée.');
  };

  window.adminStudioSaveSettings = function (e) {
    e.preventDefault();
    createSnapshot('Avant réglages généraux');
    adminStore.brandTitle = document.getElementById('admBrandTitle').value.trim();
    adminStore.budgetCapOverride = Number(document.getElementById('admBudgetCap').value) || BASE_BUDGET_CAP;
    const newPin = document.getElementById('admPinNew').value.trim();
    if (newPin.length >= 4) adminStore.pin = newPin;
    recordAudit('Réglages mis à jour', `Titre: ${adminStore.brandTitle || 'Défaut'} · Budget: ${formatEuro(adminStore.budgetCapOverride)}`);
    applyAdminOverridesToApp();
    render();
    renderAdminOverlay();
    showToast('✅ Réglages appliqués en direct !');
  };

  window.adminStudioSaveLlm = function (e) {
    e.preventDefault();
    adminStore.llmConfig = {
      enabled: document.getElementById('admLlmEnabled').checked,
      endpoint: document.getElementById('admLlmEndpoint').value.trim(),
      model: document.getElementById('admLlmModel').value.trim(),
      apiKey: document.getElementById('admLlmKey').value.trim()
    };
    saveAdminStore();
    recordAudit('Connecteur IA', adminStore.llmConfig.enabled ? `Activé (${adminStore.llmConfig.model || 'défaut'})` : 'Désactivé (100 % local)');
    renderAdminOverlay();
    showToast('⚙️ Configuration IA enregistrée localement.');
  };

  window.adminImportConfigJson = function (input) {
    const file = input.files && input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        createSnapshot('Avant import JSON');
        adminStore = { ...adminStore, ...parsed };
        saveAdminStore();
        applyAdminOverridesToApp();
        render();
        renderAdminOverlay();
        showToast('✅ Configuration importée et appliquée !');
      } catch (err) {
        showToast('❌ Fichier JSON invalide.');
      }
    };
    reader.readAsText(file);
  };

  window.adminFactoryReset = function () {
    localStorage.removeItem(ADMIN_STORAGE_KEY);
    adminStore = loadAdminStore();
    applyAdminOverridesToApp();
    render();
    renderAdminOverlay();
    showToast('↺ Application rétablie à la version d’origine.');
  };

  window.restoreSnapshot = restoreSnapshot;
  window.exportAdminConfigJson = exportAdminConfigJson;
  window.exportReadyHtmlForGithub = exportReadyHtmlForGithub;
  window.runAdminDiagRefresh = function () { runFullTechnicalDiagnostic(); renderAdminOverlay(); showToast('🩺 Diagnostic actualisé.'); };
  window.runAdminAutoFixClick = function () { const r = autoFixDiagnosticIssues(); showToast(r.fixed.length ? `🔧 ${r.fixed.length} correctif(s) appliqué(s) !` : '✅ Tout est déjà sain !'); };

  function renderAdminOverlay() {
    const box = document.getElementById('adminDialog');
    if (!box) return;

    if (!adminUnlocked) {
      box.innerHTML = `
        <div class="px-4 py-3.5 text-white flex items-center justify-between gap-2 shrink-0" style="background: linear-gradient(135deg, #0F172A 0%, #1E293B 100%);">
          <div class="flex items-center gap-2.5">
            <div class="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-base">🛠️</div>
            <div>
              <div class="font-roman font-bold text-sm">Néma Support Pro · Admin</div>
              <div class="text-[10px] text-slate-300">Copilote Technique, Diagnostic &amp; Édition</div>
            </div>
          </div>
          <button type="button" onclick="closeAdminOverlay()" aria-label="Fermer" class="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold cursor-pointer">✕</button>
        </div>
        <div class="p-5 flex-1 overflow-y-auto flex flex-col justify-center space-y-4 text-xs">
          <div class="card-nimes p-4 space-y-3">
            <div class="flex items-center gap-2">
              <span class="px-2 py-0.5 rounded-full bg-slate-900 text-emerald-300 text-[10px] font-bold">ACCÈS PROTÉGÉ</span>
            </div>
            <h3 class="font-roman text-base font-bold text-[#1C1917]">Déverrouiller Néma Support Pro</h3>
            <p class="text-[#57534E]">Pilotez l’application par tchat : audit technique en temps réel, auto-réparation, mises à jour de contenu, snapshots et export prêt pour GitHub Pages.</p>
            <form onsubmit="unlockAdminWithPin(event)" class="space-y-2.5">
              <label class="block font-bold text-[#1C1917]">Code PIN Administrateur <span class="font-normal text-[#57534E]">(démo : 30000)</span></label>
              <input id="adminPinInput" type="password" inputmode="numeric" value="30000" required class="w-full bg-[#FAF8F4] border border-[#D8CEBE] rounded-xl px-3.5 py-2.5 text-sm font-mono tracking-widest outline-none focus:border-slate-900" />
              <div class="grid grid-cols-2 gap-2">
                <button type="submit" class="py-2.5 rounded-xl bg-slate-900 text-white font-bold cursor-pointer">🔓 Déverrouiller</button>
                <button type="button" onclick="unlockAdminDemo()" class="py-2.5 rounded-xl bg-emerald-700 text-white font-bold cursor-pointer">⚡ Accès Démo</button>
              </div>
            </form>
          </div>
        </div>
      `;
      return;
    }

    const diag = lastDiagnostic || runFullTechnicalDiagnostic();
    const scoreBadgeColor = diag.score >= 90 ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40' : diag.score >= 70 ? 'bg-amber-500/20 text-amber-200 border-amber-400/40' : 'bg-red-500/20 text-red-200 border-red-400/40';

    let tabBody = '';
    if (adminActiveTab === 'chat') {
      const msgsHtml = adminChatMessages.map(m => {
        const formatted = escapeHtml(m.text)
          .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
          .replace(/\*(.*?)\*/g, '<em>$1</em>')
          .replace(/`(.*?)`/g, '<code class="px-1 py-0.5 rounded bg-slate-100 text-slate-800 font-mono text-[11px]">$1</code>')
          .replace(/\n/g, '<br/>');
        if (m.role === 'user') {
          return `<div class="flex justify-end"><div class="max-w-[88%] bg-slate-900 text-white px-3 py-2 rounded-2xl rounded-br-sm leading-relaxed">${formatted}</div></div>`;
        }
        return `
          <div class="flex justify-start">
            <div class="max-w-[96%] bg-white border border-slate-200 text-slate-900 px-3 py-2.5 rounded-2xl rounded-bl-sm space-y-2 shadow-sm">
              <div class="text-[10px] font-extrabold uppercase text-emerald-700 border-b border-slate-100 pb-1">🛠️ Néma Support Pro</div>
              <div class="leading-relaxed">${formatted}</div>
              ${m.actions && m.actions.length ? `<div class="flex flex-wrap gap-1.5 pt-0.5">${m.actions.map(a => `<button type="button" onclick="${a.fn}" class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-900 text-[11px] font-bold cursor-pointer">${a.label}</button>`).join('')}</div>` : ''}
            </div>
          </div>
        `;
      }).join('');

      tabBody = `
        <div class="px-3 py-2 bg-white border-b border-slate-200 flex gap-1.5 overflow-x-auto pill-scroll shrink-0">
          <button type="button" onclick="runAdminQuickCmd('diagnostic')" class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 whitespace-nowrap cursor-pointer">🩺 Diagnostic</button>
          <button type="button" onclick="runAdminQuickCmd('autofix')" class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap cursor-pointer">🔧 Auto-réparer</button>
          <button type="button" onclick="prefillAdminPrompt('Annonce : ')" class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-50 text-blue-800 border border-blue-200 whitespace-nowrap cursor-pointer">📢 Annonce</button>
          <button type="button" onclick="prefillAdminPrompt('Ajouter projet : Nouveau parc ombragé | Pissevin | 60 000 €')" class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-50 text-rose-800 border border-rose-200 whitespace-nowrap cursor-pointer">➕ Ajouter projet</button>
          <button type="button" onclick="runAdminQuickCmd('deployer')" class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-800 border border-slate-300 whitespace-nowrap cursor-pointer">🚀 Déployer</button>
          <button type="button" onclick="runAdminQuickCmd('aide')" class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-800 border border-slate-300 whitespace-nowrap cursor-pointer">📋 Commandes</button>
        </div>
        <div id="adminMessagesBox" class="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs bg-slate-50">${msgsHtml}</div>
        <form onsubmit="sendAdminChatForm(event)" class="p-2.5 bg-white border-t border-slate-200 flex gap-1.5 shrink-0">
          <input id="adminChatInput" type="text" required placeholder="Ex : diagnostic, Annonce : ..., Budget 2000000, Ajouter projet : ..." class="flex-1 min-w-0 bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-slate-900" />
          <button type="submit" class="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold shrink-0 cursor-pointer">Envoyer</button>
        </form>
      `;
    } else if (adminActiveTab === 'diag') {
      tabBody = `
        <div class="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs bg-slate-50">
          <div class="bg-slate-900 text-white rounded-2xl p-4 flex items-center justify-between gap-3">
            <div>
              <div class="text-[10px] uppercase font-bold text-emerald-300">Audit Temps Réel · ${diag.time}</div>
              <div class="font-roman text-xl font-bold mt-0.5">Score Santé : ${diag.score} / 100</div>
              <div class="text-[11px] text-slate-300 mt-0.5">${diag.fixableCount ? `${diag.fixableCount} point(s) corrigeable(s) en 1 clic` : 'Aucune anomalie critique'}</div>
            </div>
            <div class="flex flex-col gap-1.5 shrink-0">
              <button type="button" onclick="runAdminDiagRefresh()" class="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white font-bold cursor-pointer">🔄 Rescanner</button>
              <button type="button" onclick="runAdminAutoFixClick()" class="px-3 py-1.5 rounded-xl bg-emerald-500 text-slate-950 font-extrabold cursor-pointer">🔧 Auto-Fix</button>
            </div>
          </div>

          <div class="space-y-2">
            ${diag.checks.map(c => `
              <div class="bg-white border border-slate-200 rounded-xl p-3 space-y-1">
                <div class="flex items-center justify-between gap-2">
                  <span class="font-bold text-slate-900">${c.status === 'ok' ? '✅' : c.status === 'warn' ? '⚠️' : '❌'} ${c.title}</span>
                  <span class="text-[10px] font-bold px-2 py-0.5 rounded-full ${c.status === 'ok' ? 'bg-emerald-50 text-emerald-700' : c.status === 'warn' ? 'bg-amber-50 text-amber-800' : 'bg-red-50 text-red-700'}">${c.status.toUpperCase()}</span>
                </div>
                <p class="text-slate-600">${c.detail}</p>
                ${c.status !== 'ok' ? `<p class="text-[11px] text-slate-800 bg-slate-50 p-2 rounded-lg border border-slate-200"><strong>Marche à suivre :</strong> ${c.guide}</p>` : ''}
              </div>
            `).join('')}
          </div>

          <div class="bg-white border border-slate-200 rounded-xl p-3 space-y-2">
            <div class="flex items-center justify-between">
              <span class="font-bold text-slate-900">Console Erreurs Runtime (${runtimeErrors.length})</span>
              <button type="button" onclick="runAdminQuickCmd('tester malvoyant')" class="px-2.5 py-1 rounded-lg bg-slate-100 font-bold cursor-pointer">👁️ Tester Aa++</button>
            </div>
            ${runtimeErrors.length ? runtimeErrors.map(er => `<div class="text-[11px] font-mono bg-red-50 text-red-800 p-2 rounded-lg">${er.time} [${er.type}] ${escapeHtml(er.message)} (${escapeHtml(er.source)})</div>`).join('') : '<p class="text-slate-500 italic">Aucune erreur JavaScript capturée.</p>'}
          </div>
        </div>
      `;
    } else {
      tabBody = `
        <div class="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs bg-slate-50">
          <!-- Annonce municipale -->
          <form onsubmit="adminStudioPublishAnnouncement(event)" class="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5">
            <div class="font-bold text-slate-900">📢 Annonce officielle en haut de l’appli</div>
            <div class="flex gap-2">
              <select id="admAnnLevel" class="bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-2 text-xs">
                <option value="info" ${adminStore.announcement && adminStore.announcement.level === 'info' ? 'selected' : ''}>ℹ️ Info</option>
                <option value="warn" ${adminStore.announcement && adminStore.announcement.level === 'warn' ? 'selected' : ''}>⚠️ Vigilance</option>
                <option value="urgent" ${adminStore.announcement && adminStore.announcement.level === 'urgent' ? 'selected' : ''}>🚨 Alerte</option>
              </select>
              <input id="admAnnText" type="text" value="${escapeHtml(adminStore.announcement ? adminStore.announcement.text : '')}" placeholder="Message affiché sur toutes les pages..." class="flex-1 bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs" />
            </div>
            <div class="flex gap-2">
              <button type="submit" class="flex-1 py-2 rounded-xl bg-slate-900 text-white font-bold cursor-pointer">Publier</button>
              ${adminStore.announcement ? '<button type="button" onclick="adminStudioClearAnnouncement()" class="px-3 py-2 rounded-xl bg-red-50 text-red-700 font-bold cursor-pointer">Retirer</button>' : ''}
            </div>
          </form>

          <!-- Réglages rapides -->
          <form onsubmit="adminStudioSaveSettings(event)" class="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5">
            <div class="font-bold text-slate-900">⚙️ Identité, Budget &amp; Sécurité</div>
            <div class="grid grid-cols-2 gap-2">
              <div><label class="block text-[11px] font-semibold mb-1">Titre de l’appli</label><input id="admBrandTitle" type="text" value="${escapeHtml(adminStore.brandTitle || 'Nîmes en Commun')}" class="w-full bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-2 text-xs" /></div>
              <div><label class="block text-[11px] font-semibold mb-1">Plafond Budget (€)</label><input id="admBudgetCap" type="number" min="100000" step="50000" value="${state.budgetCap}" class="w-full bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-2 text-xs" /></div>
            </div>
            <div><label class="block text-[11px] font-semibold mb-1">Nouveau code PIN Admin (optionnel)</label><input id="admPinNew" type="password" placeholder="Laisser vide pour conserver l’actuel" class="w-full bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-2 text-xs" /></div>
            <button type="submit" class="w-full py-2 rounded-xl bg-emerald-700 text-white font-bold cursor-pointer">Appliquer les réglages</button>
          </form>

          <!-- Publication autonome & Sauvegardes -->
          <div class="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5">
            <div class="font-bold text-slate-900">📦 Déploiement Autonome &amp; Sauvegarde</div>
            <p class="text-[11px] text-slate-600">Exportez <code>index.html</code> avec vos modifications intégrées, puis déposez-le sur GitHub pour publier pour tous les citoyens.</p>
            <div class="grid grid-cols-2 gap-2">
              <button type="button" onclick="exportReadyHtmlForGithub()" class="py-2 px-2.5 rounded-xl bg-slate-900 text-white font-bold cursor-pointer">📦 Exporter index.html</button>
              <button type="button" onclick="exportAdminConfigJson()" class="py-2 px-2.5 rounded-xl bg-slate-100 text-slate-900 font-bold cursor-pointer">💾 Exporter JSON</button>
            </div>
            <div class="flex flex-wrap gap-2 items-center justify-between pt-1">
              <label class="px-3 py-1.5 rounded-lg bg-blue-50 text-blue-800 font-bold cursor-pointer">📥 Importer JSON<input type="file" accept=".json" onchange="adminImportConfigJson(this)" class="hidden" /></label>
              <a href="${REPO_URL}" target="_blank" rel="noopener noreferrer" class="text-[11px] font-bold text-emerald-700 hover:underline">Ouvrir GitHub ↗</a>
              <button type="button" onclick="adminFactoryReset()" class="text-[11px] font-bold text-red-700 hover:underline cursor-pointer">↺ Reset usine</button>
            </div>
          </div>

          <!-- Snapshots & Audit Log -->
          <div class="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2">
            <div class="font-bold text-slate-900">🕒 Snapshots (Retour arrière) &amp; Journal d’audit</div>
            ${(adminStore.snapshots || []).length ? adminStore.snapshots.slice(0, 4).map((s, idx) => `<div class="flex items-center justify-between gap-2 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200"><span class="truncate">${s.time} · ${escapeHtml(s.reason)}</span><button type="button" onclick="restoreSnapshot(${idx})" class="px-2 py-0.5 rounded bg-slate-900 text-white text-[10px] font-bold shrink-0 cursor-pointer">↺ Restaurer</button></div>`).join('') : '<p class="text-slate-500 italic">Les sauvegardes automatiques apparaîtront avant chaque modification.</p>'}
            ${(adminStore.auditLog || []).length ? `<div class="pt-1 border-t border-slate-100 space-y-1">${adminStore.auditLog.slice(0, 5).map(l => `<div class="text-[11px] text-slate-600"><strong>${l.time}</strong> · ${escapeHtml(l.action)} — ${escapeHtml(l.detail)}</div>`).join('')}</div>` : ''}
          </div>

          <!-- Connecteur IA externe optionnel (BYOK) -->
          <form onsubmit="adminStudioSaveLlm(event)" class="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2">
            <div class="font-bold text-slate-900">🌐 Connecteur IA Externe (Optionnel · Souverain)</div>
            <p class="text-[11px] text-slate-600">Par défaut Néma fonctionne 100 % sans clé API. Vous pouvez brancher une API compatible OpenAI / Mistral / Ollama (clé gardée uniquement sur cet appareil).</p>
            <label class="flex items-center gap-2 font-semibold"><input id="admLlmEnabled" type="checkbox" ${adminStore.llmConfig && adminStore.llmConfig.enabled ? 'checked' : ''} /> Activer le mode IA connectée</label>
            <input id="admLlmEndpoint" type="url" value="${escapeHtml(adminStore.llmConfig ? adminStore.llmConfig.endpoint : '')}" placeholder="https://api.mistral.ai/v1/chat/completions" class="w-full bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-2 text-xs" />
            <div class="grid grid-cols-2 gap-2">
              <input id="admLlmModel" type="text" value="${escapeHtml(adminStore.llmConfig ? adminStore.llmConfig.model : '')}" placeholder="Modèle (ex: mistral-small)" class="w-full bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-2 text-xs" />
              <input id="admLlmKey" type="password" value="${escapeHtml(adminStore.llmConfig ? adminStore.llmConfig.apiKey : '')}" placeholder="Clé API (locale)" class="w-full bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-2 text-xs" />
            </div>
            <button type="submit" class="w-full py-2 rounded-xl bg-slate-800 text-white font-bold cursor-pointer">Enregistrer connecteur</button>
          </form>
        </div>
      `;
    }

    box.innerHTML = `
      <div class="px-3.5 py-3 text-white flex items-center justify-between gap-2 shrink-0" style="background: linear-gradient(135deg, #0F172A 0%, #1E293B 100%);">
        <div class="flex items-center gap-2 min-w-0">
          <div class="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-base shrink-0">🛠️</div>
          <div class="min-w-0">
            <div class="font-roman font-bold text-sm leading-tight truncate">Néma Support Pro</div>
            <div class="text-[10px] text-slate-300 truncate">Copilote Admin · Auto-Fix · Déploiement</div>
          </div>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <span class="px-2 py-0.5 rounded-full border text-[10px] font-extrabold ${scoreBadgeColor}">${diag.score}/100</span>
          <button type="button" onclick="lockAdminOverlay()" title="Verrouiller" class="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-xs cursor-pointer">🔒</button>
          <button type="button" onclick="closeAdminOverlay()" aria-label="Fermer" class="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold cursor-pointer">✕</button>
        </div>
      </div>
      <div class="grid grid-cols-3 gap-1 p-1.5 bg-slate-900 shrink-0">
        <button type="button" onclick="setAdminTab('chat')" class="py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${adminActiveTab === 'chat' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:bg-white/10'}">💬 Copilote</button>
        <button type="button" onclick="setAdminTab('diag')" class="py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${adminActiveTab === 'diag' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:bg-white/10'}">🩺 Diagnostic</button>
        <button type="button" onclick="setAdminTab('studio')" class="py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${adminActiveTab === 'studio' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:bg-white/10'}">📦 Studio</button>
      </div>
      ${tabBody}
    `;

    const msgBox = document.getElementById('adminMessagesBox');
    if (msgBox) msgBox.scrollTop = msgBox.scrollHeight;
  }

  // Initialisation au démarrage
  const ovEl = document.getElementById('adminOverlay');
  if (ovEl) {
    ovEl.addEventListener('click', (e) => {
      if (e.target.id === 'adminOverlay') closeAdminOverlay();
    });
  }

  applyAdminOverridesToApp();
  if (typeof render === 'function') render();
})();
