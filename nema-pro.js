(() => {
  'use strict';

  // ===========================================================================
  // 0. MONITEUR D'ERREURS RUNTIME & PERSISTANCE ADMIN (NÉMA SUPPORT PRO)
  // ===========================================================================
  const ADMIN_STORAGE_KEY = 'nimes_admin_pro_v1';
  const REPO_URL = 'https://github.com/chrisautier90-cmd/nimes-citoyen';
  const PUBLIC_URL = 'https://chrisautier90-cmd.github.io/nimes-citoyen/';
  const DEFAULT_PUBLIC_PROXY_URL = 'https://nema-ia.chrisautier90.workers.dev';
  const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
  const GEMINI_MODEL_CASCADE = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.5-flash'];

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

  function getDefaultPublicLlmConfig() {
    return {
      enabled: true,
      provider: 'proxy',
      endpoint: DEFAULT_PUBLIC_PROXY_URL,
      model: DEFAULT_GEMINI_MODEL,
      apiKey: ''
    };
  }

  function loadAdminStore() {
    const embedded = window.__NIMES_EMBEDDED_CONFIG__ || null;
    try {
      const raw = localStorage.getItem(ADMIN_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        // Migration automatique vers le relais public Gemini pour tous les visiteurs déjà venus
        if (!parsed.llmConfig || (!parsed.llmConfig.enabled && !parsed.llmConfig.apiKey && !parsed.llmConfig.endpoint && !parsed.llmConfig.userDisabled)) {
          parsed.llmConfig = getDefaultPublicLlmConfig();
        } else if (parsed.llmConfig.provider === 'proxy' && parsed.llmConfig.model === 'gemini-2.5-flash') {
          parsed.llmConfig.model = DEFAULT_GEMINI_MODEL;
        }
        return parsed;
      }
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
      invoiceHistory: [], // Coffre privé Admin UNIQUEMENT (jamais exposé aux citoyens)
      calibratedBareme: {}, // Barèmes agrégés & anonymisés uniquement
      auditLog: [],
      snapshots: [],
      llmConfig: getDefaultPublicLlmConfig()
    };
  }

  const OFFLINE_SUPPORT_DB_KEY = 'nimes_support_offline_db_v1';
  let adminStore = loadAdminStore();
  let adminUnlocked = false;
  let adminActiveTab = 'chat'; // 'chat' | 'baremes' | 'diag' | 'studio'
  let lastDiagnostic = null;
  let adminOfflineSimMode = false;
  let adminOfflineSyncInProgress = false;

  window.addEventListener('online', () => {
    if (typeof syncNemaEngineBadge === 'function') syncNemaEngineBadge();
    if (adminUnlocked && typeof renderAdminOverlay === 'function') renderAdminOverlay();
  });
  window.addEventListener('offline', () => {
    if (typeof syncNemaEngineBadge === 'function') syncNemaEngineBadge();
    if (adminUnlocked && typeof renderAdminOverlay === 'function') renderAdminOverlay();
  });

  const adminChatMessages = [
    {
      id: 'adm0',
      role: 'ai',
      text: 'Bonjour ! Je suis **Néma Support Pro**, votre copilote technique & éditorial pour administrer **Nîmes en Commun**.\n\nJe peux **en direct depuis ce tchat** :\n• **Intégrer des factures fournisseurs** (en coffre confidentiel) pour calibrer les barèmes d’estimation au plus juste — **sans jamais afficher les factures aux citoyens** ;\n• **Diagnostiquer & réparer** les problèmes techniques (mobile, accessibilité, liens, erreurs JS) ;\n• **Modifier le contenu** (annonces, projets, budget, titre/couleurs) avec retour arrière *Snapshot* ;\n• **Exporter `index.html` mis à jour** (100 % anonymisé) pour GitHub Pages.',
      actions: [
        { label: '🧾 Calibrer avec des factures', fn: "setAdminTab('baremes')" },
        { label: '🩺 Lancer un diagnostic', fn: "runAdminQuickCmd('diagnostic')" },
        { label: '📢 Publier une annonce', fn: "prefillAdminPrompt('Annonce : Vigilance chaleur — les parcs municipaux restent ouverts jusqu’à 22h30 ce soir.')" }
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
        postStatusOverrides: structuredClone(adminStore.postStatusOverrides || {}),
        customEvents: structuredClone(adminStore.customEvents || []),
        customDirectory: structuredClone(adminStore.customDirectory || []),
        invoiceHistory: structuredClone(adminStore.invoiceHistory || []),
        calibratedBareme: structuredClone(adminStore.calibratedBareme || {})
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

    // 6. Étalonnage confidentiel des barèmes budgétaires (factures -> moyennes anonymisées)
    applyCalibratedBaremeToRuntime();

    // 7. Bandeau d'annonce officielle
    renderAdminAnnouncementBanner();
  }

  // ===========================================================================
  // 0b. COFFRE PRIVÉ FACTURES FOURNISSEURS & ÉTALONNAGE ANONYMISÉ DES BARÈMES
  //     (Les factures ne sont JAMAIS affichées aux citoyens ni exportées dans index.html)
  // ===========================================================================
  const BAREME_CAT_KEYS = [
    'fontaine', 'banc', 'arbre', 'ombriere', 'velo',
    'transport', 'local', 'jeux', 'inondation', 'compost'
  ];
  const BAREME_SHORT_LABELS = {
    fontaine: 'Fontaine / Point fraîcheur',
    banc: 'Mobilier urbain / Bancs',
    arbre: 'Arbres / Micro-forêt',
    ombriere: 'Ombrières / Voiles',
    velo: 'Aménagement cyclable',
    transport: 'Mobilité / Navette / Arrêt',
    local: 'Local partagé / Communs',
    jeux: 'Aire de jeux / Sport',
    inondation: 'Anti-ruissellement / Eau',
    compost: 'Compostage / Tri'
  };
  const BASE_BAREME_SNAPSHOT = (typeof BUDGET_BAREME !== 'undefined' ? BUDGET_BAREME : []).map((b, idx) => ({
    idx,
    key: BAREME_CAT_KEYS[idx] || `cat_${idx}`,
    shortLabel: BAREME_SHORT_LABELS[BAREME_CAT_KEYS[idx]] || b.label,
    baseCost: b.unitCost,
    keywords: [...(b.keywords || [])],
    comp: b.comp
  }));

  const CURRENT_CALIBRATION_YEAR = 2026;
  const BTP_INFLATION_RATE = 0.025; // +2,5 % / an d'actualisation indicielle BTP/TP

  function detectBaremeCategory(rawText) {
    const norm = String(rawText || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    for (const item of BASE_BAREME_SNAPSHOT) {
      if (norm.includes(item.key)) return item.key;
      if (item.keywords.some(kw => norm.includes(kw.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')))) {
        return item.key;
      }
    }
    return 'arbre';
  }

  function recomputeCalibratedBareme() {
    const invoices = adminStore.invoiceHistory || [];
    const nextCalibrated = {};

    // Conserver un barème calibré embarqué si l'historique privé a été volontairement purgé (ex. version publique)
    if (invoices.length === 0 && adminStore.calibratedBareme && Object.keys(adminStore.calibratedBareme).length > 0) {
      return adminStore.calibratedBareme;
    }

    BASE_BAREME_SNAPSHOT.forEach((cat) => {
      const catInvoices = invoices.filter(inv => inv.category === cat.key && !inv.excluded && Number(inv.amount) > 0);
      if (catInvoices.length === 0) return;

      let weightedSum = 0;
      let totalWeight = 0;
      let outlierCount = 0;

      catInvoices.forEach((inv) => {
        const qty = Math.max(1, Number(inv.qty) || 1);
        const rawUnit = Number(inv.amount) / qty;
        const year = Math.min(CURRENT_CALIBRATION_YEAR, Math.max(2018, Number(inv.year) || CURRENT_CALIBRATION_YEAR));
        const ageYears = Math.max(0, CURRENT_CALIBRATION_YEAR - year);
        // Actualisation inflation BTP vers 2026
        const adjustedUnit = rawUnit * Math.pow(1 + BTP_INFLATION_RATE, ageYears);
        // Pondération temporelle (factures récentes prioritaires)
        let weight = 1 / (1 + ageYears * 0.35);

        // Détection automatique d'anomalie / chantier atypique
        const ratio = adjustedUnit / cat.baseCost;
        const isOutlier = ratio > 2.5 || ratio < 0.3;
        inv.isOutlier = isOutlier;
        inv.adjustedUnit = Math.round(adjustedUnit);
        if (isOutlier) {
          outlierCount++;
          weight *= 0.35; // Atténuation automatique sans supprimer la donnée
        }

        weightedSum += adjustedUnit * weight;
        totalWeight += weight;
      });

      const realWeightedAvg = totalWeight > 0 ? weightedSum / totalWeight : cat.baseCost;
      // Lissage doux s'il n'y a qu'1 facture (70 % réel / 30 % référence), 100 % réel dès 2 factures
      const blended = catInvoices.length === 1
        ? (realWeightedAvg * 0.7 + cat.baseCost * 0.3)
        : realWeightedAvg;
      const calibratedCost = Math.max(1000, Math.round(blended / 100) * 100);
      const deltaPct = Math.round(((calibratedCost - cat.baseCost) / cat.baseCost) * 100);
      const confidence = catInvoices.length >= 3 ? 'Haute précision' : 'Calibré';
      const marginPct = catInvoices.length >= 3 ? 0.08 : 0.11;

      // Données STRICTEMENT AGRÉGÉES & ANONYMISÉES (aucun fournisseur ni facture individuelle)
      nextCalibrated[cat.key] = {
        calibratedCost,
        deltaPct,
        confidence,
        marginPct,
        sampleTier: catInvoices.length >= 3 ? '3+' : String(catInvoices.length),
        hasOutliers: outlierCount > 0
      };
    });

    adminStore.calibratedBareme = nextCalibrated;
    saveAdminStore();
    return nextCalibrated;
  }

  function applyCalibratedBaremeToRuntime() {
    if (typeof BUDGET_BAREME === 'undefined') return;
    const cal = recomputeCalibratedBareme();
    BASE_BAREME_SNAPSHOT.forEach((cat) => {
      const c = cal[cat.key];
      BUDGET_BAREME[cat.idx].unitCost = c ? c.calibratedCost : cat.baseCost;
      BUDGET_BAREME[cat.idx]._calibrated = Boolean(c);
      BUDGET_BAREME[cat.idx]._marginPct = c ? c.marginPct : 0.15;
      BUDGET_BAREME[cat.idx]._confidence = c ? c.confidence : 'Standard';
    });
  }

  function addSupplierInvoice(payload, silent) {
    const amount = Number(String(payload.amount || '').replace(/[^\d.,]/g, '').replace(',', '.'));
    if (!amount || amount <= 0) return { ok: false, error: 'Montant invalide.' };
    const category = payload.category && BAREME_SHORT_LABELS[payload.category]
      ? payload.category
      : detectBaremeCategory(`${payload.label || ''} ${payload.category || ''}`);
    const year = Math.min(CURRENT_CALIBRATION_YEAR, Math.max(2018, Number(payload.year) || CURRENT_CALIBRATION_YEAR));
    const qty = Math.max(1, Number(payload.qty) || 1);
    const inv = {
      id: 'inv-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
      category,
      label: String(payload.label || BAREME_SHORT_LABELS[category]).trim().slice(0, 80),
      supplier: String(payload.supplier || 'Fournisseur confidentiel').trim().slice(0, 50),
      amount: Math.round(amount),
      qty,
      year,
      excluded: false,
      isOutlier: false,
      addedAt: new Date().toLocaleDateString('fr-FR')
    };
    if (!silent) createSnapshot(`Avant ajout facture (${BAREME_SHORT_LABELS[category]})`);
    adminStore.invoiceHistory = adminStore.invoiceHistory || [];
    adminStore.invoiceHistory.unshift(inv);
    applyCalibratedBaremeToRuntime();
    // Journal d'audit sans exposer le nom du fournisseur en clair
    recordAudit('Facture intégrée (confidentiel)', `Catégorie ${BAREME_SHORT_LABELS[category]} (${year}) → barème recalibré`);
    const cal = adminStore.calibratedBareme[category];
    return { ok: true, inv, cal };
  }

  // Référentiel de dernier recours (hors barème/historique) :
  // Toujours calé sur le MEILLEUR RAPPORT QUALITÉ-PRIX DURABLE (ni low-cost jetable, ni luxe)
  // avec priorité systématique aux matériaux écologiques & locaux lorsqu'ils existent.
  const ECO_MARKET_BENCHMARKS = [
    {
      keywords: ['boite a livres', 'boîte à livres', 'boite a lire', 'kiosque a livres', 'micro bibliotheque'],
      label: 'Boîte à livres citoyenne (bois local PEFC/FSC, toiture zinc/tuile durable)',
      lowCost: 650, qualityPriceCost: 1800, premiumCost: 4200,
      ecoMaterials: 'Châtaignier ou pin certifié PEFC/FSC non traité chimiquement, quincaillerie inox recyclé, lasure biosourcée sans COV.',
      comp: 'Ville de Nîmes',
      check: 'Vérifier la visibilité piétonne, la protection contre la pluie et un habitant référent.'
    },
    {
      keywords: ['eclairage', 'éclairage', 'lampadaire', 'led', 'lumiere', 'lumière', 'reverbere', 'réverbère'],
      label: 'Éclairage public LED solaire à détection (trame noire biodiversité)',
      lowCost: 1400, qualityPriceCost: 3400, premiumCost: 7500,
      ecoMaterials: 'Mât aluminium recyclé, LED ambrée < 2700K respectueuse de la faune nocturne, panneau solaire + batterie LiFePO4 longue durée.',
      comp: 'Ville de Nîmes',
      check: 'Adapter la température de couleur pour préserver la biodiversité nocturne (trame noire).'
    },
    {
      keywords: ['panneau solaire', 'photovoltaique', 'photovoltaïque', 'solaire', 'autoconsommation'],
      label: 'Installation photovoltaïque / autoconsommation (toiture ou petite ombrière ~9 kWc)',
      lowCost: 14000, qualityPriceCost: 24000, premiumCost: 45000,
      ecoMaterials: 'Panneaux bas-carbone (bilan carbone certifié < 550 kg CO₂/kWc), structure aluminium/acier recyclé, filière recyclage SOREN.',
      comp: 'Ville de Nîmes + Nîmes Métropole',
      check: 'Consulter le cadastre solaire de Nîmes Métropole et la capacité de raccordement Enedis.'
    },
    {
      keywords: ['toilette', 'toilettes', 'sanitaire', 'sanitaires', 'wc'],
      label: 'Sanitaire public écologique PMR (toilettes sèches ou basse conso autonome)',
      lowCost: 16000, qualityPriceCost: 38000, premiumCost: 85000,
      ecoMaterials: 'Ossature bois français certifié PEFC, séparation/compostage ou chasse hydro-économe, éclairage solaire autonome.',
      comp: 'Ville de Nîmes',
      check: 'Prévoir la filière d’entretien/vidange et l’accessibilité PMR complète.'
    },
    {
      keywords: ['serre', 'potager', 'jardin partage', 'jardin partagé', 'verger', 'permaculture', 'ruche'],
      label: 'Jardin partagé / verger urbain ou serre pédagogique équipée',
      lowCost: 4500, qualityPriceCost: 14500, premiumCost: 35000,
      ecoMaterials: 'Bois non traité local (douglas/châtaignier), récupérateur d’eau de pluie, paillage broyat végétal communal, essences rustiques méditerranéennes.',
      comp: 'Ville de Nîmes',
      check: 'Analyse de sol préalable, point d’eau et convention avec un collectif d’habitants.'
    },
    {
      keywords: ['toiture vegetalis', 'toit vegetal', 'mur vegetal', 'facade vegetalis'],
      label: 'Végétalisation de façade ou toiture extensive adaptée au climat gardois',
      lowCost: 9000, qualityPriceCost: 24000, premiumCost: 58000,
      ecoMaterials: 'Substrat minéral léger recyclé (pouzzolane/brique concassée), plantes succulentes méditerranéennes sobres en eau, câbles inox.',
      comp: 'Ville de Nîmes',
      check: 'Étude de portance structurelle et choix d’espèces résistantes à la sécheresse estivale.'
    },
    {
      keywords: ['abri velo', 'abri vélo', 'arceau', 'arceaux', 'consigne velo', 'parking velo'],
      label: 'Abri vélos sécurisé (10–16 places) bois local & acier recyclé',
      lowCost: 5500, qualityPriceCost: 16500, premiumCost: 38000,
      ecoMaterials: 'Structure acier galvanisé recyclé + bardage bois PEFC local, toiture prête pour végétalisation ou micro-solaire.',
      comp: 'Nîmes Métropole',
      check: 'Implanter près d’un arrêt Tango, d’une école ou d’un équipement public.'
    },
    {
      keywords: ['nichoir', 'hotel a insectes', 'hôtel à insectes', 'biodiversite', 'biodiversité', 'mare', 'refuge lpo'],
      label: 'Aménagement biodiversité (nichoirs, haies sèches, mare ou corridor écologique)',
      lowCost: 1500, qualityPriceCost: 5500, premiumCost: 15000,
      ecoMaterials: 'Bois brut non traité issu de coupes locales, pierre sèche gardoise, essences locales labellisées Végétal Local.',
      comp: 'Ville de Nîmes',
      check: 'Associer une association naturaliste locale (ex. LPO / Garrigue) et les écoles voisines.'
    },
    {
      keywords: ['cinema', 'cinéma', 'scene', 'scène', 'kiosque', 'theatre', 'théâtre', 'concert', 'sonorisation'],
      label: 'Kiosque culturel / scène acoustique de quartier ou équipement plein air',
      lowCost: 12000, qualityPriceCost: 36000, premiumCost: 90000,
      ecoMaterials: 'Charpente bois certifié PEFC/FSC local, fondations légères réversibles (pieux vissés sans béton lourd), LED basse conso.',
      comp: 'Ville de Nîmes',
      check: 'Respect de la réglementation acoustique riverains et accessibilité PMR.'
    },
    {
      keywords: ['passage pieton', 'passage piéton', 'ralentisseur', 'dos d ane', 'dos d’âne', 'zone 30', 'securisation ecole', 'rue scolaire'],
      label: 'Sécurisation piétonne / rue scolaire apaisée (signalétique + aménagements)',
      lowCost: 8000, qualityPriceCost: 26000, premiumCost: 65000,
      ecoMaterials: 'Peinture routière biosourcée sans solvants, revêtement clair anti-chaleur (fort albédo), potelets bois/acier recyclé, bacs plantés.',
      comp: 'Ville de Nîmes',
      check: 'Validation voirie, accès pompiers/secours et concertation avec les parents d’élèves.'
    },
    {
      keywords: ['borne de recharge', 'recharge electrique', 'borne electrique', 'autopartage'],
      label: 'Point de recharge véhicule électrique ou station d’autopartage',
      lowCost: 9000, qualityPriceCost: 21000, premiumCost: 48000,
      ecoMaterials: 'Borne fabriquée en Europe réparable (pièces détachées garanties 10 ans), alimentation électricité renouvelable certifiée.',
      comp: 'Nîmes Métropole',
      check: 'Coordination avec le syndicat d’énergie (SMEG / Révéo) et puissance réseau disponible.'
    }
  ];

  function extractIdeaQuantity(text) {
    const m = String(text || '').match(/\b([2-9]|1[0-5])\s+(bo[îi]tes?|lampadaires?|arceaux?|bancs?|fontaines?|toilettes?|sanitaires?|nichoirs?|abris?|bornes?|passages?)/i);
    return m ? Number(m[1]) : 1;
  }

  function buildEcoPriceSearchLinks(cleanIdea) {
    const q = encodeURIComponent(`${cleanIdea} prix fourniture pose collectivité matériaux écologiques`);
    return [
      { label: 'Recherche prix & éco-matériaux', url: `https://www.google.com/search?q=${q}` },
      { label: 'ADEME — Achats durables', url: 'https://agirpourlatransition.ademe.fr/collectivites/' },
      { label: 'UGAP — Référentiel public', url: 'https://www.ugap.fr/' }
    ];
  }

  // Référentiel grands travaux & équipements lourds (évite toute sous-estimation absurde même en mode hors-ligne)
  const HEAVY_INFRA_BENCHMARKS = [
    {
      keywords: ['telepherique', 'téléphérique', 'cable urbain', 'tramway', 'ligne de tram', 'metro', 'métro'],
      label: 'Infrastructure de transport lourd (études, génie civil, stations, matériel roulant)',
      optimisticCost: 14000000,
      optimalCost: 22000000,
      maintenanceRate: 0.04,
      comp: 'Nîmes Métropole (+ Région / État)',
      timeframe: 'Pluriannuel (4 à 7 ans)',
      ecoMaterials: 'Énergie électrique décarbonée, pylônes acier recyclé, stations bois-béton bas-carbone, désimperméabilisation des parvis.',
      breakdownRatios: [
        { label: 'Études préalables, concertation, DUP & maîtrise d’œuvre (12%)', ratio: 0.12 },
        { label: 'Génie civil, foncier, dévoiement réseaux & VRD lourds (34%)', ratio: 0.34 },
        { label: 'Stations, ouvrages d’art & équipements électromécaniques (28%)', ratio: 0.28 },
        { label: 'Matériel roulant / cabines & systèmes de sécurité (16%)', ratio: 0.16 },
        { label: 'Aléas travaux & révision des prix (10%)', ratio: 0.10 }
      ],
      checks: [
        'Déclaration d’Utilité Publique (DUP), enquête publique et études environnementales obligatoires.',
        'Dépasse largement le budget participatif : nécessite un plan de financement État / Région Occitanie / FEDER / Agglo.'
      ]
    },
    {
      keywords: ['parking souterrain', 'parc de stationnement souterrain', 'tunnel', 'tremie', 'trémie'],
      label: 'Ouvrage souterrain / génie civil lourd (excavation, étanchéité, ventilation, sécurité incendie)',
      optimisticCost: 4800000,
      optimalCost: 7500000,
      maintenanceRate: 0.025,
      comp: 'Ville de Nîmes / Nîmes Métropole',
      timeframe: 'Pluriannuel (3 à 5 ans)',
      ecoMaterials: 'Béton bas-carbone (CEM III), récupération eaux d’infiltration, bornes IRVE solaires, réutilisation des déblais.',
      breakdownRatios: [
        { label: 'Études géotechniques, archéologie préventive (INRAP) & MOE (14%)', ratio: 0.14 },
        { label: 'Terrassement profond, parois moulées & gestion nappe/ruissellement (36%)', ratio: 0.36 },
        { label: 'Gros œuvre béton bas-carbone & étanchéité (26%)', ratio: 0.26 },
        { label: 'Ventilation, désenfumage, ascenseurs PMR & bornes électriques (14%)', ratio: 0.14 },
        { label: 'Provision aléas sol/archéologie (10%)', ratio: 0.10 }
      ],
      checks: [
        'À Nîmes, sous-sol archéologique très sensible : fouilles préventives INRAP à anticiper (coût & délai majeurs).',
        'Risque inondation / ruissellement cévenol : cuvelage étanche et avis Loi sur l’Eau indispensables.'
      ]
    },
    {
      keywords: ['piscine', 'centre aquatique', 'parc aquatique', 'bassin olympique', 'patinoire'],
      label: 'Construction / restructuration lourde d’équipement aquatique ou patinoire',
      optimisticCost: 4500000,
      optimalCost: 7800000,
      maintenanceRate: 0.055,
      comp: 'Ville de Nîmes / Nîmes Métropole',
      timeframe: 'Pluriannuel (3 à 4 ans)',
      ecoMaterials: 'Bassins inox durables, récupération chaleur eaux grises, solaire thermique/photovoltaïque en toiture, ossature bois.',
      breakdownRatios: [
        { label: 'Programmation, concours architecture & maîtrise d’œuvre (13%)', ratio: 0.13 },
        { label: 'VRD, terrassement, raccordements réseaux & fondations (17%)', ratio: 0.17 },
        { label: 'Gros œuvre bâtiment, charpente & bassins inox (38%)', ratio: 0.38 },
        { label: 'Traitement eau/air performant, thermique & accessibilité PMR (22%)', ratio: 0.22 },
        { label: 'Aléas chantier & mise en service (10%)', ratio: 0.10 }
      ],
      checks: [
        'Coût d’exploitation élevé (eau, énergie, maîtres-nageurs) : la performance thermique est décisive sur 20 ans.',
        'Éligible aux subventions Agence Nationale du Sport (ANS), Fonds Vert, Région Occitanie et Département.'
      ]
    },
    {
      keywords: ['stade', 'arena', 'arène couverte', 'couvrir les arenes', 'couvrir le stade', 'salle de spectacle', 'zenith', 'zénith', 'conservatoire'],
      label: 'Grand équipement sportif ou culturel (structure lourde, acoustique, sécurité ERP)',
      optimisticCost: 3500000,
      optimalCost: 6500000,
      maintenanceRate: 0.035,
      comp: 'Ville de Nîmes (+ Agglo / Région)',
      timeframe: 'Pluriannuel (2 à 4 ans)',
      ecoMaterials: 'Charpente bois lamellé-collé français, isolation biosourcée (laine de bois/chanvre), éclairage LED scénique.',
      breakdownRatios: [
        { label: 'Études structure, acoustique, sécurité ERP & maîtrise d’œuvre (13%)', ratio: 0.13 },
        { label: 'Fondations, VRD & accès transports / PMR (18%)', ratio: 0.18 },
        { label: 'Structure principale, couverture & clos-couvert (40%)', ratio: 0.40 },
        { label: 'Équipements techniques, gradins, confort d’été & sécurité incendie (19%)', ratio: 0.19 },
        { label: 'Imprévus & révision de prix (10%)', ratio: 0.10 }
      ],
      checks: [
        'Normes ERP (Établissement Recevant du Public) catégorie 1 à 3 : commission de sécurité et accessibilité strictes.',
        'Projet structurant hors budget participatif seul : montage pluri-partenarial requis.'
      ]
    },
    {
      keywords: ['nouvelle ecole', 'nouvelle école', 'construire une ecole', 'construire une école', 'groupe scolaire', 'construire une creche', 'creer une creche', 'nouvelle creche', 'construire un gymnase', 'nouveau gymnase', 'construire une mediatheque', 'nouvelle mediatheque', 'construire un centre social', 'marche couvert', 'marché couvert'],
      label: 'Construction ou réhabilitation énergétique complète d’équipement public de quartier',
      optimisticCost: 1400000,
      optimalCost: 2400000,
      maintenanceRate: 0.025,
      comp: 'Ville de Nîmes',
      timeframe: 'Moyen terme (24 à 36 mois)',
      ecoMaterials: 'Structure bois/pierre locale du Gard, isolation biosourcée (paille/fibre de bois), ventilation naturelle nocturne & ombrières solaires.',
      breakdownRatios: [
        { label: 'Études architecturales, diagnostics amiante/plomb & MOE (13%)', ratio: 0.13 },
        { label: 'Terrassement, VRD & désimperméabilisation cour/abords (15%)', ratio: 0.15 },
        { label: 'Gros œuvre / rénovation thermique globale RE2020 (44%)', ratio: 0.44 },
        { label: 'Second œuvre, mobilier durable, numérique & PMR (18%)', ratio: 0.18 },
        { label: 'Aléas travaux (10%)', ratio: 0.10 }
      ],
      checks: [
        'Conformité RE2020 (confort d’été indispensable à Nîmes) et accessibilité PMR intégrale.',
        'Financements mobilisables : Fonds Vert (rénovation écoles/bâtiments), DSIL État, CAF (si crèche).'
      ]
    },
    {
      keywords: ['pont', 'passerelle', 'viaduc', 'franchissement'],
      label: 'Ouvrage d’art (pont ou passerelle piétons/cycles franchissant voirie, rail ou cadereau)',
      optimisticCost: 950000,
      optimalCost: 1850000,
      maintenanceRate: 0.015,
      comp: 'Ville de Nîmes / Nîmes Métropole',
      timeframe: 'Moyen terme (24 à 36 mois)',
      ecoMaterials: 'Tablier bois-acier recyclé durable, rampes PMR en pierre locale, éclairage solaire rasant respectueux de la biodiversité.',
      breakdownRatios: [
        { label: 'Études géotechniques, hydrauliques (cadereau) & MOE ouvrage d’art (15%)', ratio: 0.15 },
        { label: 'Culées, fondations profondes & dévoiement réseaux (27%)', ratio: 0.27 },
        { label: 'Fabrication & levage tablier / garde-corps (38%)', ratio: 0.38 },
        { label: 'Rampes PMR, raccordements voirie & éclairage (10%)', ratio: 0.10 },
        { label: 'Aléas génie civil (10%)', ratio: 0.10 }
      ],
      checks: [
        'Si franchissement SNCF ou cadereau : conventions SNCF Réseau / dossier Loi sur l’Eau (délai +12 mois).'
      ]
    },
    {
      keywords: ['renover toute', 'rénover toute', 'requalifier', 'requalification', 'boulevard', 'avenue', 'grande place', 'grand parc', 'parc urbain', 'coulee verte', 'coulée verte', 'pietonnisation', 'piétonnisation'],
      label: 'Requalification lourde d’espace public (voirie, réseaux, pierre, végétalisation & éclairage)',
      optimisticCost: 750000,
      optimalCost: 1450000,
      maintenanceRate: 0.02,
      comp: 'Ville de Nîmes + Nîmes Métropole',
      timeframe: 'Moyen terme (18 à 30 mois)',
      ecoMaterials: 'Revêtements clairs/perméables anti-îlot de chaleur, pierre du Gard, fosses d’arbres de grande capacité (Stockholmoise), LED gradables.',
      breakdownRatios: [
        { label: 'Études urbaines, topographie, concertation & MOE (12%)', ratio: 0.12 },
        { label: 'Dépose, dévoiement réseaux souterrains & eaux pluviales (28%)', ratio: 0.28 },
        { label: 'Revêtements de sols perméables / pierre & voirie apaisée (32%)', ratio: 0.32 },
        { label: 'Plantations d’arbres matures, mobilier & éclairage LED (18%)', ratio: 0.18 },
        { label: 'Aléas réseaux souterrains (10%)', ratio: 0.10 }
      ],
      checks: [
        'Maintien des accès riverains, commerçants et secours pendant toute la durée du chantier (phasage par tronçons).',
        'Fonds Vert (renaturation / lutte contre les îlots de chaleur) mobilisable jusqu’à 30–50 %.'
      ]
    },
    {
      keywords: ['reseau de chaleur', 'réseau de chaleur', 'centrale solaire', 'ferme solaire', 'ombriere photovoltaique', 'ombrière photovoltaïque', 'geothermie', 'géothermie'],
      label: 'Infrastructure énergétique renouvelable locale (production & raccordement réseau)',
      optimisticCost: 480000,
      optimalCost: 850000,
      maintenanceRate: 0.02,
      comp: 'Nîmes Métropole / Ville de Nîmes',
      timeframe: 'Moyen terme (18 à 24 mois)',
      ecoMaterials: 'Panneaux photovoltaïques bas-carbone européens, structures acier/bois recyclables, autoconsommation collective municipale.',
      breakdownRatios: [
        { label: 'Études énergétiques, Enedis & ingénierie (12%)', ratio: 0.12 },
        { label: 'Génie civil, tranchées & raccordement réseau (24%)', ratio: 0.24 },
        { label: 'Équipements de production renouvelable & onduleurs (46%)', ratio: 0.46 },
        { label: 'Supervision, sécurité & mise en service (8%)', ratio: 0.08 },
        { label: 'Aléas techniques (10%)', ratio: 0.10 }
      ],
      checks: [
        'Subventions ADEME (Fonds Chaleur) et Région Occitanie + retour sur investissement via baisse des factures d’énergie.'
      ]
    }
  ];

  function buildBudgetImpactNote(optimalTotal) {
    const cap = (typeof state !== 'undefined' && state.budgetCap) ? state.budgetCap : 1500000;
    const pct = Math.round((optimalTotal / cap) * 100);
    if (optimalTotal > cap) {
      return `⚠️ **Projet d’ampleur supérieure au Budget Participatif (${formatEuro(cap)}) :** ce projet relève d’un **Plan Pluriannuel d’Investissement (PPI)** municipal ou métropolitain. Pistes concrètes : **phaser une Tranche 1** (études ou prototype à 150–300 k€) et solliciter des **cofinancements** (Fonds Vert, DSIL État, Région Occitanie, Département du Gard, FEDER).`;
    }
    if (pct >= 35) {
      return `ℹ️ **Impact fort (${pct} % de l’enveloppe participative de ${formatEuro(cap)}) :** réalisable en **projet phare**, ou en **2 tranches annuelles** avec cofinancement (Fonds Vert / Région Occitanie / Département).`;
    }
    return `✅ **Compatible avec le Budget Participatif (${pct} % de l’enveloppe de ${formatEuro(cap)}) :** dimensionnement adapté à une réalisation directe sur le mandat.`;
  }

  // Surcharge de l'estimateur citoyen (Hiérarchie : 1. Grands travaux lourds -> 2. Barème calibré factures -> 3. Barème standard -> 4. Marché éco-durable)
  window.estimateBudgetAndFeasibility = function (title, desc, theme, territoryKey) {
    applyCalibratedBaremeToRuntime();
    const rawCombined = `${title || ''} ${desc || ''} ${theme || ''}`;
    const text = rawCombined.toLowerCase();
    const normText = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

    // 0. Détection prioritaire des grands travaux / infrastructures coûteuses
    const heavyHit = HEAVY_INFRA_BENCHMARKS.find(h =>
      h.keywords.some(k => normText.includes(k.normalize('NFD').replace(/[\u0300-\u036f]/g, '')))
    );

    const breakdown = [];
    let total = 0;
    let optimisticTotal = 0;
    let optimisticSummary = '';
    let optimalSummary = '';
    let annualMaintenance = 0;
    let timeframe = 'Court terme (6 à 12 mois)';
    let scaleLabel = 'Aménagement de proximité';
    let scopeAnalysis = '';
    const comps = new Set();
    const checks = [];
    let calibratedMatches = 0;
    let bestMargin = 0.15;
    let sourceTier = 'bareme'; // 'calibrated' | 'bareme' | 'eco_search' | 'eco_generic' | 'heavy_infra'
    let ecoMaterials = [];
    let pricePositioning = '';
    let searchLinks = [];

    if (heavyHit) {
      sourceTier = 'heavy_infra';
      bestMargin = 0.20;
      total = heavyHit.optimalCost;
      optimisticTotal = heavyHit.optimisticCost;
      annualMaintenance = Math.round((total * heavyHit.maintenanceRate) / 1000) * 1000;
      timeframe = heavyHit.timeframe;
      scaleLabel = total >= 3000000 ? 'Infrastructure majeure (PPI)' : 'Équipement structurant';
      scopeAnalysis = `Ce projet implique des travaux lourds (${heavyHit.label.toLowerCase()}) dépassant un simple aménagement de quartier : il faut intégrer études préalables, génie civil/VRD, conformité réglementaire et aléas chantier.`;
      optimisticSummary = 'Périmètre recentré sur l’essentiel, phasage par tranches, réutilisation d’existant et maîtrise stricte des finitions.';
      optimalSummary = 'Dimensionnement pérenne sur 20–30 ans avec matériaux bas-carbone et performance énergétique réduisant le coût d’entretien annuel.';
      heavyHit.breakdownRatios.forEach(r => {
        breakdown.push({ label: r.label, cost: Math.round((total * r.ratio) / 1000) * 1000 });
      });
      comps.add(heavyHit.comp);
      checks.push(...heavyHit.checks);
      ecoMaterials.push(heavyHit.ecoMaterials);
      pricePositioning = 'Positionnement Qualité-Prix Optimal sur le cycle de vie complet (investissement + entretien sur 20 ans).';
      searchLinks = buildEcoPriceSearchLinks(title || desc || heavyHit.label);
    } else {
      const matched = BUDGET_BAREME.filter(b => b.keywords.some(k => text.includes(k)));
      if (matched.length > 0) {
        matched.slice(0, 3).forEach(m => {
          breakdown.push({ label: m.label, cost: m.unitCost });
          total += m.unitCost;
          comps.add(m.comp);
          checks.push(m.check);
          if (m._calibrated) {
            calibratedMatches++;
            bestMargin = Math.min(bestMargin, m._marginPct || 0.11);
          }
        });
        sourceTier = calibratedMatches > 0 ? 'calibrated' : 'bareme';
      } else {
        const ecoMatches = ECO_MARKET_BENCHMARKS.filter(item =>
          item.keywords.some(k => normText.includes(k.normalize('NFD').replace(/[\u0300-\u036f]/g, '')))
        );
        const qty = extractIdeaQuantity(rawCombined);

        if (ecoMatches.length > 0) {
          sourceTier = 'eco_search';
          bestMargin = 0.16;
          ecoMatches.slice(0, 2).forEach(em => {
            const itemQty = ecoMatches.length === 1 ? qty : 1;
            const unit = itemQty > 1 ? Math.round(em.qualityPriceCost * 0.92) : em.qualityPriceCost;
            const lineCost = Math.round((unit * itemQty) / 100) * 100;
            breakdown.push({ label: `${itemQty > 1 ? `${itemQty} × ` : ''}${em.label}`, cost: lineCost });
            total += lineCost;
            comps.add(em.comp);
            checks.push(em.check);
            ecoMaterials.push(em.ecoMaterials);
            pricePositioning = `Gamme retenue : **Meilleur rapport qualité-prix durable** (${formatEuro(em.qualityPriceCost)} — évite le low-cost fragile ~${formatEuro(em.lowCost)} et le surcoût haut de gamme ~${formatEuro(em.premiumCost)}).`;
          });
          searchLinks = buildEcoPriceSearchLinks(title || desc || 'aménagement écologique');
        } else {
          sourceTier = 'eco_generic';
          bestMargin = 0.2;
          const fallbackMap = {
            'Eau & Fraîcheur': { label: 'Aménagement fraîcheur éco-conçu (gamme qualité-prix durable)', cost: 38000, comp: 'Ville de Nîmes', eco: 'Essences méditerranéennes locales (Végétal Local), pierre sèche du Gard, sols perméables bas-carbone.' },
            'Mobilité': { label: 'Aménagement mobilité douce durable (gamme qualité-prix)', cost: 65000, comp: 'Nîmes Métropole', eco: 'Acier/aluminium recyclé, bois certifié PEFC, marquage biosourcé sans solvants.' },
            'Solidarité & Communs': { label: 'Équipement collectif durable (gamme qualité-prix)', cost: 48000, comp: 'Ville de Nîmes', eco: 'Mobilier de réemploi / économie circulaire, bois français certifié PEFC, peinture sans COV.' },
            'Culture & Patrimoine': { label: 'Installation culturelle durable (gamme qualité-prix)', cost: 26000, comp: 'Ville de Nîmes', eco: 'Bois local PEFC/FSC, pierre locale, éclairage LED basse consommation réparable.' }
          };
          const fb = fallbackMap[theme] || { label: 'Équipement / aménagement citoyen (gamme qualité-prix durable)', cost: 28000, comp: 'Ville de Nîmes', eco: 'Privilégier le réemploi, le bois certifié PEFC/FSC local, la pierre locale ou les matériaux biosourcés et réparables.' };
          breakdown.push({ label: fb.label, cost: fb.cost });
          total = fb.cost;
          comps.add(fb.comp);
          ecoMaterials.push(fb.eco);
          pricePositioning = 'Hors historique de factures : positionnement automatique sur le **meilleur rapport qualité-prix durable** (ni entrée de gamme jetable, ni surcoût prestige).';
          checks.push('Demander 3 devis comparatifs (critères : durabilité, réparabilité et matériaux écologiques locaux).');
          searchLinks = buildEcoPriceSearchLinks(title || desc || 'équipement public écologique');
        }
      }

      const studies = Math.round((total * 0.12) / 100) * 100;
      const contingency = Math.round((total * 0.08) / 100) * 100;
      breakdown.push({ label: 'Études techniques, sécurité & pose (~12%)', cost: studies });
      breakdown.push({ label: 'Provision aléas & raccordements (~8%)', cost: contingency });
      total += studies + contingency;
      optimisticTotal = Math.max(1000, Math.round((total * 0.78) / 500) * 500);
      annualMaintenance = Math.max(500, Math.round((total * 0.04) / 100) * 100);
      scaleLabel = total > 200000 ? 'Équipement de quartier' : total > 50000 ? 'Aménagement intermédiaire' : 'Aménagement de proximité';
      timeframe = total > 200000 ? 'Moyen terme (12 à 24 mois)' : 'Court terme (6 à 12 mois)';
      scopeAnalysis = `Estimation calculée sur le périmètre complet (fournitures/travaux, études techniques 12 % et aléas 8 %).`;
      optimisticSummary = 'Version sobre : réemploi / phasage simple, implantation sur foncier municipal sans gros dévoiement de réseaux.';
      optimalSummary = 'Version durable : matériaux écologiques locaux résistants à la chaleur nîmoise, entretien réduit sur 15 ans.';
    }

    const isHeritage = territoryKey === 'ecusson' || text.includes('arène') || text.includes('arene') || text.includes('maison carrée') || text.includes('écusson') || text.includes('ecusson');
    if (isHeritage) {
      checks.unshift('Secteur sauvegardé (Écusson) : avis obligatoire de l’Architecte des Bâtiments de France (ABF) — prévoir matériaux nobles/réversibles.');
    }

    let tier = '15000';
    let tierLabel = 'Petit aménagement / Fontaine / Bancs (~15 000 €)';
    if (total > 500000) { tier = '1000000'; tierLabel = `Grand projet / Équipement structurant (~${formatEuro(total)})`; }
    else if (total > 200000) { tier = '280000'; tierLabel = 'Aménagement cyclable / Lieu partagé (~280 000 €)'; }
    else if (total > 75000) { tier = '120000'; tierLabel = 'Ombrières / Aire de jeux inclusive (~120 000 €)'; }
    else if (total > 28000) { tier = '45000'; tierLabel = 'Micro-forêt / Végétalisation (~45 000 €)'; }

    let feasibility = { level: 'Forte (réalisable < 12 mois)', color: '#1F5E3B', bg: '#EEF7F1', border: '#B8DBC4', timeframe };
    if (total > 1500000) {
      feasibility = { level: `Projet majeur pluriannuel (${timeframe} · co-financement requis)`, color: '#9B162D', bg: '#FDF2F4', border: '#F5CCD4', timeframe };
    } else if (total > 220000 || (isHeritage && total > 90000)) {
      feasibility = { level: `Complexe (${timeframe} · études / co-financement)`, color: '#1D3E63', bg: '#EDF3F9', border: '#C9DCF0', timeframe };
    } else if (total > 75000 || isHeritage) {
      feasibility = { level: `Moyenne (${timeframe} · ajustements techniques)`, color: '#9A6512', bg: '#FCF6E8', border: '#EFE0B9', timeframe };
    }

    const margin = sourceTier === 'calibrated' ? bestMargin : (sourceTier === 'bareme' ? 0.15 : bestMargin);
    const roundStep = total >= 100000 ? 10000 : total >= 10000 ? 1000 : 100;
    const lowEst = optimisticTotal || Math.max(500, Math.round((total * (1 - margin)) / roundStep) * roundStep);
    const highEst = Math.round((total * (1 + margin * 0.6)) / roundStep) * roundStep;
    const competence = comps.size > 1 ? 'Ville de Nîmes + Nîmes Métropole' : [...comps][0];

    if (sourceTier === 'calibrated') {
      checks.push('Barème municipal actualisé (données agrégées anonymisées — précision renforcée).');
    } else if (ecoMaterials.length) {
      checks.unshift(`🌿 Matériaux écologiques prioritaires : ${ecoMaterials[0]}`);
    }

    const sourceLabels = {
      calibrated: 'Barème municipal actualisé (données agrégées anonymisées)',
      bareme: 'Barème municipal de référence',
      heavy_infra: 'Référentiel travaux publics & infrastructures (cycle de vie 20 ans)',
      eco_search: 'Référentiel marché — Meilleur rapport qualité-prix & éco-matériaux',
      eco_generic: 'Estimation qualité-prix durable & éco-matériaux'
    };

    return {
      estimatedTotal: total,
      rangeLabel: `${formatEuro(lowEst)} à ${formatEuro(highEst)}`,
      optimistic: { total: lowEst, label: 'Version Optimiste / Maîtrisée', summary: optimisticSummary },
      optimal: { total: total, label: 'Version Qualité-Prix Optimal & Éco', summary: optimalSummary },
      selectedScenario: 'optimal',
      annualMaintenance,
      scaleLabel,
      scopeAnalysis,
      budgetImpact: buildBudgetImpactNote(total),
      tier,
      tierLabel,
      competence,
      feasibility,
      breakdown,
      checks: checks.slice(0, 4),
      isCalibrated: sourceTier === 'calibrated',
      isAiReasoned: false,
      sourceTier,
      sourceLabel: sourceLabels[sourceTier],
      pricePositioning,
      ecoMaterials,
      searchLinks,
      marginPct: Math.round(margin * 100),
      ecoAudit: computeScientificEcoAudit(title, desc, theme)
    };
  };


  // ===========================================================================
  // AUDIT SCIENTIFIQUE ÉCOLOGIQUE LONG TERME (BRGM / INRAE / OFB / CEREMA / ADEME / CNRS)
  // Basé sur la science et les professionnels — JAMAIS sur le greenwashing ou médias classiques
  // ===========================================================================
  window.computeScientificEcoAudit = function (title, desc, theme) {
    const raw = `${title || ''} ${desc || ''} ${theme || ''}`.toLowerCase();
    const norm = typeof normalizeFr === 'function' ? normalizeFr(raw) : raw;

    // 1. ALERTE ROUGE : Accaparement / stockage massif d'eau (citernes souterraines, bassines, pompage nappe, détournement)
    const waterCaptureHeavy = /(citerne[s]? souterraine[s]?|cuve[s]? souterraine[s]?|mega ?bassine|bassine[s]?|retenue[s]? collinaire[s]?|retenue[s]? d eau|accapar|capter toute l eau|stocker toute l eau|reservoir[s]? souterrain[s]?|forage|pomper la nappe|pompage nappe|detourner.*(eau|riviere|gardon|source))/.test(norm);
    if (waterCaptureHeavy) {
      return {
        level: 'red',
        badge: '🔴 Alerte Écologique Long Terme · Cycle de l’eau',
        verdict: 'Incompatible avec une vision écologique à long terme : risque d’accaparement de la ressource et d’assèchement des sols/nappes.',
        scientificAnalysis: 'Selon les hydrogéologues et agronomes (BRGM, INRAE, CNRS, OFB), capter et enfermer massivement l’eau de pluie ou de ruissellement dans des citernes souterraines étanches (ou pomper les nappes) rompt le cycle naturel de l’eau : les sols sont privés d’infiltration, la recharge des nappes phréatiques baisse, la vie microbienne et les arbres souffrent, et les milieux aval s’assèchent — sans compter le fort coût carbone du terrassement et du béton/PEHD (ACV ADEME).',
        longTermRisk: 'Privation de la recharge hydrique des sols et des nappes locales (cadereaux, karst nîmois, nappe de la Vistrenque et épisodes cévenols), dépendance technique coûteuse et aggravation de la sécheresse des sols sur 20–50 ans.',
        scientificAlternative: 'Privilégier la désimperméabilisation pleine terre, les noues végétalisées d’infiltration, jardins de pluie et faïsses/restanques qui rendent l’eau directement à la terre et aux nappes (recommandations BRGM / CEREMA / INRAE). Réserver la récupération d’eau uniquement à de petits volumes sur toitures déjà imperméabilisées.',
        scientificRefs: ['BRGM (Hydrogéologie)', 'INRAE (Cycle eau & sols)', 'OFB (Milieux aquatiques)', 'CEREMA (Gestion intégrée eaux pluviales)']
      };
    }

    // 2. ALERTE ROUGE : Artificialisation lourde, bétonisation, gazon synthétique, parking bitumé/souterrain, route neuve
    const artificialisationRed = /(parking souterrain|parking bitume|parking goudron|gazon synthetique|pelouse synthetique|pelouse artificielle|betonner|goudronner|asphalte|route neuve|autoroute|centre commercial|parking de [0-9]+ places|grand parking)/.test(norm);
    if (artificialisationRed) {
      return {
        level: 'red',
        badge: '🔴 Alerte Écologique Long Terme · Artificialisation & Carbone',
        verdict: 'Non conforme à une vision écologique durable : artificialisation irréversible, fort bilan carbone et aggravation des îlots de chaleur.',
        scientificAnalysis: 'Selon le CEREMA, l’ADEME et l’INRAE (loi ZAN), l’excavation et le bétonnage massif génèrent des émissions massives de CO₂ (ciment Portland ~8 % des émissions mondiales), détruisent définitivement les fonctions biologiques et filtrantes du sol, et aggravent le ruissellement lors des épisodes cévenols. Les gazons synthétiques relarguent des microplastiques/PFAS (ANSES/OFB) et dépassent 60 °C au soleil.',
        longTermRisk: 'Perte irréversible de sols vivants, accentuation des crues par ruissellement, surchauffe urbaine (+4 à +7 °C) et pollution durable aux microplastiques.',
        scientificAlternative: 'Réhabiliter ou optimiser les parkings/bâtis existants, utiliser des revêtements perméables clairs (dalles alvéolées, calcaire stabilisé), des prairies rustiques méditerranéennes sobres en eau et renforcer les transports collectifs/mobilités douces.',
        scientificRefs: ['CEREMA (ZAN & Sols)', 'ADEME (ACV Construction)', 'INRAE / OFB (Sols vivants)', 'ANSES (Microplastiques)']
      };
    }

    // 3. ALERTE ROUGE : Mal-adaptation climatique, surconsommation eau/énergie, abattage arbres, pollution lumineuse
    const maladaptationRed = /(climatisation exterieure|clim exterieure|terrasse chauffee|piscine chauffee|piscine plein air chauffee|patinoire|neige artificielle|canon a neige|abattre.*arbre|couper.*arbre|ecran geant led|panneau publicitaire numerique|eclairage.*toute la nuit|arrosage automatique.*pelouse|golf)/.test(norm);
    if (maladaptationRed) {
      return {
        level: 'red',
        badge: '🔴 Alerte Écologique Long Terme · Mal-adaptation climatique',
        verdict: 'Contraire à la sobriété scientifique et climatique : effet rebond énergétique/hydrique et atteinte directe au Vivant.',
        scientificAnalysis: 'Les évaluations du GIEC, de l’ADEME et du MNHN/OFB montrent que refroidir ou chauffer l’air extérieur, entretenir des équipements ultra-énergivores ou abattre des arbres matures constituent des mal-adaptations : un arbre adulte fournit 10 à 30× plus de fraîcheur et de biodiversité qu’un jeune plant, et l’éclairage nocturne intensif effondre les populations de pollinisateurs nocturnes (trame noire OFB).',
        longTermRisk: 'Augmentation des rejets de chaleur en ville, gaspillage d’eau potable et d’électricité en période de tension, et perte durable de biodiversité locale.',
        scientificAlternative: 'Solutions fondées sur la nature (SFN — UICN/OFB) : préservation absolue des arbres matures, ombrage passif biosourcé, ventilation naturelle, extinction ou LED ambrée < 2700K la nuit.',
        scientificRefs: ['GIEC / IPBES (Mal-adaptation)', 'ADEME (Sobriété énergétique)', 'OFB / MNHN (Trame noire & Biodiversité)']
      };
    }

    // 4. VIGILANCE SCIENTIFIQUE (ORANGE) : Récupération eau / citernes classiques, solaire, grands ouvrages/bâtiments neufs, piscine municipale
    const needsCaution = /(citerne|cuve|recuperat.*eau|piscine|stade|gymnase|mediatheque|ecole neuve|batiment neuf|passerelle|pont |panneau[x]? solaire[s]?|photovoltaique|parking relais|cloture|eclairage)/.test(norm);
    if (needsCaution) {
      const isWater = /(citerne|cuve|recuperat.*eau)/.test(norm);
      const isSolar = /(solaire|photovoltaique)/.test(norm);
      return {
        level: 'amber',
        badge: '🟠 Vigilance Écologique · Conditions scientifiques requises',
        verdict: isWater
          ? 'Utile UNIQUEMENT à petite échelle sur toiture déjà imperméabilisée — ne doit jamais priver la terre d’infiltration.'
          : isSolar
            ? 'Pertinent uniquement sur toitures ou parkings déjà artificialisés (jamais sur sol naturel/agricole).'
            : 'Projet techniquement lourd : sa valeur écologique dépend strictement de l’ACV (réhabilitation vs neuf) et de zéro artificialisation.',
        scientificAnalysis: isWater
          ? 'Selon le BRGM et l’INRAE, récupérer l’eau d’une toiture déjà imperméabilisée (qui partirait sinon vers le réseau d’égout) peut soulager l’arrosage estival, MAIS tout surdimensionnement ou captage du ruissellement naturel prive les sols et les nappes de leur recharge. L’infiltration directe en pleine terre reste scientifiquement prioritaire.'
          : isSolar
            ? 'L’ADEME et l’OFB confirment l’intérêt du photovoltaïque sur surfaces déjà bâties ou artificialisées (ombrières de parking, toitures publiques), mais déconseillent fortement l’artificialisation de terres naturelles ou agricoles.'
            : 'Selon l’ADEME (ACV) et le CEREMA, un équipement neuf consomme beaucoup de matières premières et d’énergie grise (béton/acier). Il n’est écologiquement défendable sur le long terme qu’en privilégiant la réhabilitation de l’existant, les matériaux biosourcés locaux (bois PEFC, pierre, terre) et une perméabilité maximale des abords.',
        longTermRisk: isWater
          ? 'Risque de priver les sols environnants d’eau et d’alourdir le bilan carbone si des cuves béton/plastique surdimensionnées sont enterrées.'
          : 'Risque d’énergie grise élevée, d’artificialisation supplémentaire et de coûts de maintenance lourds sur 25 ans si mal conçu.',
        scientificAlternative: isWater
          ? 'Coupler un petit récupérateur aérien en pied de gouttière avec une large noue végétalisée d’infiltration en pleine terre pour recharger la nappe locale.'
          : 'Auditer d’abord la réhabilitation d’un site existant, imposer des matériaux biosourcés/réemployés (RE2020) et 100 % de gestion des eaux pluviales à la parcelle par infiltration.',
        scientificRefs: isWater
          ? ['BRGM (Recharge des nappes)', 'INRAE (Hydrologie sols)', 'CEREMA (Désimperméabilisation)']
          : ['ADEME (Analyse du Cycle de Vie)', 'CEREMA (Aménagement durable)', 'OFB (Biodiversité)']
      };
    }

    // 5. FAVORABLE LONG TERME (VERT) : Solutions fondées sur la nature, mobilités douces, sobriété, circuits courts, réemploi
    return {
      level: 'green',
      badge: '🟢 Valeur Écologique Favorable Long Terme',
      verdict: 'Aligné avec une vision scientifique durable : préserve les sols vivants, le cycle naturel de l’eau et la sobriété carbone.',
      scientificAnalysis: 'Selon le CEREMA, l’INRAE, l’OFB et l’ADEME, les solutions fondées sur la nature (pleine terre, arbres locaux sobres en eau, noues d’infiltration, pierre sèche), les mobilités douces et l’économie circulaire/circuits courts génèrent des bénéfices cumulés sur 20 à 50 ans (rafraîchissement par évapotranspiration, recharge des nappes, biodiversité, baisse du CO₂).',
      longTermRisk: 'Faible — veiller simplement à choisir des essences végétales locales adaptées au climat méditerranéen/cévenol (zéro arrosage après 3 ans) et des matériaux durables réparables.',
      scientificAlternative: 'Maximiser la pleine terre non-imperméabilisée, privilégier le bois certifié local (PEFC) ou la pierre sèche, et éviter les matériaux jetables ou composites non recyclables.',
      scientificRefs: ['CEREMA (Îlots de fraîcheur)', 'INRAE / OFB (Solutions fondées sur la nature)', 'ADEME (Transition écologique)']
    };
  }

  window.renderScientificEcoCardHtml = function (eco) {
    if (!eco) return '';
    const styles = {
      red: { wrap: 'bg-[#FEF2F2] border-2 border-[#DC2626] text-[#7F1D1D]', badgeBg: 'bg-[#DC2626] text-white', titleCol: 'text-[#991B1B]', altBg: 'bg-white border border-[#FCA5A5] text-[#1C1917]' },
      amber: { wrap: 'bg-[#FFFBEB] border-2 border-[#D97706] text-[#78350F]', badgeBg: 'bg-[#D97706] text-white', titleCol: 'text-[#92400E]', altBg: 'bg-white border border-[#FCD34D] text-[#1C1917]' },
      green: { wrap: 'bg-[#ECFDF5] border border-[#16A34A] text-[#14532D]', badgeBg: 'bg-[#16A34A] text-white', titleCol: 'text-[#14532D]', altBg: 'bg-white/90 border border-[#BBF7D0] text-[#1C1917]' }
    };
    const st = styles[eco.level] || styles.amber;
    const refs = Array.isArray(eco.scientificRefs) && eco.scientificRefs.length
      ? `<div class="flex flex-wrap gap-1 pt-1"><span class="text-[10px] font-bold opacity-80">Références scientifiques :</span>${eco.scientificRefs.map(r => `<span class="px-1.5 py-0.5 rounded bg-white/90 border border-black/10 text-[9.5px] font-bold text-[#1C1917]">🔬 ${escapeHtml(r)}</span>`).join('')}</div>`
      : '';
    return `
      <div class="rounded-xl p-2.5 space-y-1.5 text-[11px] ${st.wrap}">
        <div class="flex flex-wrap items-center justify-between gap-1.5">
          <span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold ${st.badgeBg}">${escapeHtml(eco.badge || '🔬 Audit Écologique Scientifique')}</span>
          <span class="text-[9.5px] font-bold opacity-80">Base science &amp; pros (hors médias)</span>
        </div>
        <div class="font-extrabold ${st.titleCol} leading-snug">${escapeHtml(eco.verdict)}</div>
        <p class="leading-relaxed opacity-95">${escapeHtml(eco.scientificAnalysis)}</p>
        ${eco.longTermRisk ? `<div class="text-[10.5px]"><strong>⏳ Enjeu long terme :</strong> ${escapeHtml(eco.longTermRisk)}</div>` : ''}
        ${eco.scientificAlternative ? `<div class="rounded-lg p-2 text-[10.5px] ${st.altBg}"><strong>🌿 Alternative scientifique recommandée :</strong> ${escapeHtml(eco.scientificAlternative)}</div>` : ''}
        ${refs}
      </div>
    `;
  }

  // MOTEUR D'ANALYSE ÉCONOMISTE IA APPROFONDIE (réfléchit vraiment sur l'ampleur réelle des travaux, même sans factures fournisseurs)
  async function runDeepNemaCostEstimation({ title, desc, theme, territoryKey }) {
    const localEst = estimateBudgetAndFeasibility(title, desc, theme, territoryKey);
    if (!isDeviceOnline() || adminOfflineSimMode || !isGenerativeAiActive()) {
      return localEst;
    }

    const qObj = typeof getQuarter === 'function' ? getQuarter(territoryKey || 'all') : { full: 'Nîmes' };
    const calKeys = Object.keys(adminStore.calibratedBareme || {});
    const calSummary = calKeys.length
      ? calKeys.map(k => `${BAREME_SHORT_LABELS[k] || k}: ~${formatEuro(adminStore.calibratedBareme[k].calibratedCost)}`).join(' ; ')
      : 'Aucune facture municipale calibrée sur ce poste — appuyez-vous sur les coûts réels des marchés publics français 2025-2026.';

    const economistPrompt = `Tu es un ingénieur économiste de la construction et des marchés publics français (maîtrise d'œuvre urbaine, BTP, VRD, équipements publics) qui conseille la Ville de Nîmes.
Analyse en profondeur l'ampleur RÉELLE des travaux pour cette idée citoyenne — ne la sous-estime JAMAIS si c'est un projet lourd (bâtiment, parking, pont, piscine, voirie complète, transport, grand parc, énergie, etc.) et ne la surestime pas si c'est un petit aménagement.

IDÉE À CHIFFRER :
- Titre : "${String(title || '').slice(0, 160)}"
- Description / contexte : "${String(desc || title || '').slice(0, 500)}"
- Thème : "${theme || 'Général'}"
- Quartier : "${qObj.full}" ${territoryKey === 'ecusson' ? '(SECTEUR SAUVEGARDÉ ABF + sous-sol archéologique sensible)' : ''}
- Repères internes anonymisés (si pertinents) : ${calSummary}
- Enveloppe du Budget Participatif communal : ${formatEuro(state.budgetCap || 1500000)}

CONSIGNES DE CHIFFRAGE STRICTES :
1. Calcule 2 scénarios bien distincts et réalistes en euros TTC (marchés publics France 2026) :
   - "optimistic" : Version Optimiste / Maîtrisée (périmètre essentiel, phasage sobre, réemploi, optimisation technique sans sacrifier la sécurité).
   - "optimal" : Version Qualité-Prix Optimal & Écologique (meilleur rapport durabilité/coût sur 15-25 ans, matériaux biosourcés/locaux/réparables, ni low-cost fragile ni luxe inutile). Doit être supérieur à optimistic.
2. Décompose la version "optimal" en 4 à 6 postes concrets et exhaustifs (ex : Études/MOE 10-14 %, Foncier/VRD/Réseaux/Terrassement, Gros œuvre ou Fournitures & pose, Aménagements/PMR/Sécurité, Aléas 10-12 %) dont la SOMME est égale à optimal.total.
3. Estime le coût annuel d'entretien/exploitation (annualMaintenance en €/an).
4. Évalue honnêtement l'impact sur l'enveloppe de ${formatEuro(state.budgetCap || 1500000)} (si le projet est trop coûteux, propose une Tranche 1 phasable et des cofinancements : Fonds Vert, DSIL, Région Occitanie, Département, ADEME, FEDER).
5. AUDIT ÉCOLOGIQUE SCIENTIFIQUE LONG TERME OBLIGATOIRE (ZÉRO PROPAGANDE MÉDIATIQUE / ZÉRO GREENWASHING) :
   - Appuie-toi UNIQUEMENT sur la science établie et les organismes scientifiques/techniques (BRGM hydrogéologie, INRAE sols & eau, OFB biodiversité, CEREMA urbanisme/eau, ADEME ACV, CNRS/MNHN, GIEC/IPBES) — JAMAIS sur les articles grand public ou slogans marketing.
   - Remets en question les fausses bonnes idées : par exemple, stocker/accaparer massivement l'eau dans des citernes souterraines ou bassines prive la terre et les nappes phréatiques (cadereaux, karst nîmois, nappe de la Vistrenque et épisodes cévenols) de leur recharge hydrique naturelle ; bétonner, installer du gazon synthétique, abattre des arbres matures ou climatiser l'extérieur détruit le Vivant à long terme.
   - Classe "ecoAudit.level" strictement :
     * "red" si le projet nuit à l'écosystème, accapare une ressource (eau/sol), artificialise ou génère une mal-adaptation à long terme (20-50 ans) ;
     * "amber" si le projet nécessite des garde-fous scientifiques stricts (ex. petite récupération toiture sans priver la pleine terre, solaire uniquement sur bâti existant) ;
     * "green" si le projet est scientifiquement régénératif et sobre sur le long terme.

RÉPONDS UNIQUEMENT EN JSON STRICT (sans markdown, sans texte avant/après) :
{
  "scaleLabel": "Aménagement de proximité | Équipement de quartier | Travaux lourds | Infrastructure majeure (PPI)",
  "competence": "Ville de Nîmes | Nîmes Métropole | Ville de Nîmes + Nîmes Métropole | Co-portage Ville / Agglo / Région / État",
  "scopeAnalysis": "2 phrases très claires expliquant l'ampleur réelle des travaux, ce qui pèse le plus dans le prix et les contraintes locales.",
  "optimistic": { "total": 120000, "summary": "1 phrase expliquant ce que couvre la version optimiste/sobre." },
  "optimal": { "total": 180000, "summary": "1 phrase expliquant pourquoi cette version offre le meilleur rapport qualité-prix durable et écologique." },
  "breakdown": [
    { "label": "Nom clair du poste", "cost": 25000 }
  ],
  "annualMaintenance": 6000,
  "ecoMaterials": "Matériaux écologiques, locaux et durables précis recommandés.",
  "ecoAudit": {
    "level": "red | amber | green",
    "verdict": "Verdict écologique scientifique clair en 1 phrase.",
    "scientificAnalysis": "2-3 phrases rigoureuses sur les impacts réels (cycles eau/nappes, sols, biodiversité, ACV carbone) basées sur la science et les professionnels.",
    "longTermRisk": "Risque ou point d'attention à 20-50 ans.",
    "scientificAlternative": "Alternative écologique concrète recommandée par la science.",
    "scientificRefs": ["BRGM", "INRAE", "CEREMA", "OFB", "ADEME"]
  },
  "timeframe": "ex : 12 à 18 mois",
  "feasibilityLevel": "ex : Complexe (études approfondies & cofinancement)",
  "budgetImpact": "1 à 2 phrases sur la compatibilité avec le budget participatif + pistes concrètes de phasage / cofinancement.",
  "checks": ["Point technique / réglementaire 1", "Point technique / réglementaire 2", "Point technique / réglementaire 3"]
}`;

    try {
      const raw = await callGenerativeBrain(economistPrompt, 'admin');
      if (!raw) return localEst;
      const m = raw.match(/\{[\s\S]*\}/);
      if (!m) return localEst;
      const ai = JSON.parse(m[0]);
      const optTotal = Math.round(Number(ai.optimal && ai.optimal.total) || 0);
      const lowTotal = Math.round(Number(ai.optimistic && ai.optimistic.total) || 0);
      if (!optTotal || optTotal < 500 || !Array.isArray(ai.breakdown) || !ai.breakdown.length) return localEst;

      const cleanBreakdown = ai.breakdown
        .filter(b => b && b.label && Number(b.cost) > 0)
        .slice(0, 7)
        .map(b => ({ label: String(b.label).slice(0, 95), cost: Math.round(Number(b.cost)) }));
      if (!cleanBreakdown.length) return localEst;

      const sumBreakdown = cleanBreakdown.reduce((a, b) => a + b.cost, 0);
      const finalOptimal = sumBreakdown > 0 ? sumBreakdown : optTotal;
      const finalOptimistic = (lowTotal > 0 && lowTotal < finalOptimal) ? lowTotal : Math.round(finalOptimal * 0.76);
      const annualMaint = Math.max(0, Math.round(Number(ai.annualMaintenance) || Math.round(finalOptimal * 0.03)));
      const tf = String(ai.timeframe || localEst.feasibility.timeframe);

      let feasStyle = { color: '#1F5E3B', bg: '#EEF7F1', border: '#B8DBC4' };
      if (finalOptimal > (state.budgetCap || 1500000)) feasStyle = { color: '#9B162D', bg: '#FDF2F4', border: '#F5CCD4' };
      else if (finalOptimal > 220000) feasStyle = { color: '#1D3E63', bg: '#EDF3F9', border: '#C9DCF0' };
      else if (finalOptimal > 75000) feasStyle = { color: '#9A6512', bg: '#FCF6E8', border: '#EFE0B9' };

      let tier = '15000';
      let tierLabel = 'Petit aménagement / Fontaine / Bancs (~15 000 €)';
      if (finalOptimal > 500000) { tier = '1000000'; tierLabel = `Grand projet / Équipement structurant (~${formatEuro(finalOptimal)})`; }
      else if (finalOptimal > 200000) { tier = '280000'; tierLabel = 'Aménagement cyclable / Lieu partagé (~280 000 €)'; }
      else if (finalOptimal > 75000) { tier = '120000'; tierLabel = 'Ombrières / Aire de jeux inclusive (~120 000 €)'; }
      else if (finalOptimal > 28000) { tier = '45000'; tierLabel = 'Micro-forêt / Végétalisation (~45 000 €)'; }

      return {
        ...localEst,
        estimatedTotal: finalOptimal,
        rangeLabel: `${formatEuro(finalOptimistic)} (optimiste) → ${formatEuro(finalOptimal)} (qualité-prix optimal)`,
        optimistic: {
          total: finalOptimistic,
          label: 'Version Optimiste / Maîtrisée',
          summary: String((ai.optimistic && ai.optimistic.summary) || localEst.optimistic.summary)
        },
        optimal: {
          total: finalOptimal,
          label: 'Version Qualité-Prix Optimal & Éco',
          summary: String((ai.optimal && ai.optimal.summary) || localEst.optimal.summary)
        },
        selectedScenario: 'optimal',
        annualMaintenance: annualMaint,
        scaleLabel: String(ai.scaleLabel || localEst.scaleLabel),
        scopeAnalysis: String(ai.scopeAnalysis || localEst.scopeAnalysis),
        budgetImpact: String(ai.budgetImpact || buildBudgetImpactNote(finalOptimal)),
        competence: String(ai.competence || localEst.competence),
        tier,
        tierLabel,
        feasibility: {
          level: String(ai.feasibilityLevel || localEst.feasibility.level),
          timeframe: tf,
          ...feasStyle
        },
        breakdown: cleanBreakdown,
        ecoMaterials: ai.ecoMaterials ? [String(ai.ecoMaterials)] : localEst.ecoMaterials,
        ecoAudit: (() => {
          const baseEco = localEst.ecoAudit || computeScientificEcoAudit(title, desc, theme);
          const aiEco = ai.ecoAudit && typeof ai.ecoAudit === 'object' ? ai.ecoAudit : null;
          if (!aiEco || !aiEco.scientificAnalysis) return baseEco;
          const validLevels = ['red', 'amber', 'green'];
          let lvl = validLevels.includes(String(aiEco.level).toLowerCase()) ? String(aiEco.level).toLowerCase() : baseEco.level;
          // Garde-fou scientifique : une alerte rouge hydrologique/artificialisation ne peut jamais être rétrogradée en vert
          if (baseEco.level === 'red' && lvl !== 'red') lvl = 'red';
          const badgeMap = {
            red: '🔴 Alerte Écologique Long Terme · Non conforme au Vivant',
            amber: '🟠 Vigilance Écologique · Conditions scientifiques requises',
            green: '🟢 Valeur Écologique Favorable Long Terme'
          };
          return {
            level: lvl,
            badge: badgeMap[lvl],
            verdict: String(aiEco.verdict || baseEco.verdict),
            scientificAnalysis: String(aiEco.scientificAnalysis || baseEco.scientificAnalysis),
            longTermRisk: String(aiEco.longTermRisk || baseEco.longTermRisk || ''),
            scientificAlternative: String(aiEco.scientificAlternative || baseEco.scientificAlternative || ''),
            scientificRefs: Array.isArray(aiEco.scientificRefs) && aiEco.scientificRefs.length ? aiEco.scientificRefs.slice(0, 5).map(String) : baseEco.scientificRefs
          };
        })(),
        checks: Array.isArray(ai.checks) && ai.checks.length ? ai.checks.slice(0, 4).map(String) : localEst.checks,
        isAiReasoned: true,
        sourceTier: localEst.isCalibrated ? 'calibrated' : 'ai_economist',
        sourceLabel: localEst.isCalibrated
          ? 'Analyse économiste Néma + barèmes municipaux calibrés'
          : 'Analyse économiste Néma · Ampleur réelle & matériaux écologiques'
      };
    } catch (e) {
      return localEst;
    }
  }

  window.selectStudioEstimateScenario = function (scenarioKey) {
    const est = state.studioEstimate;
    if (!est || !est[scenarioKey]) return;
    est.selectedScenario = scenarioKey;
    est.estimatedTotal = est[scenarioKey].total;
    state.draft.costLabel = `${est[scenarioKey].label} (${formatEuro(est[scenarioKey].total)})`;
    render();
    showToast(`Scénario retenu : ${est[scenarioKey].label} (${formatEuro(est[scenarioKey].total)})`);
  };

  window.runNemaStudioEstimate = async function (silent) {
    const d = state.draft;
    if (!d.title.trim() && !d.constat.trim()) {
      showToast('Décrivez d’abord votre idée à l’étape 1 pour que Néma analyse l’ampleur des travaux.');
      return;
    }
    state.studioEstimating = true;
    render();
    const est = await runDeepNemaCostEstimation({
      title: d.title,
      desc: d.constat,
      theme: d.theme,
      territoryKey: d.territory
    });
    state.studioEstimating = false;
    state.studioEstimate = est;
    d.costTier = est.tier;
    d.costLabel = est.tierLabel;
    d.competence = est.competence;
    if (est.ecoAudit) {
      d.ecoAudit = est.ecoAudit;
      if (est.ecoAudit.level === 'red') d.livingImpact = '🔴 Alerte scientifique — ' + est.ecoAudit.verdict;
      else if (est.ecoAudit.level === 'amber') d.livingImpact = '🟠 Vigilance écologique — ' + est.ecoAudit.verdict;
      else d.livingImpact = '🟢 Positif long terme — ' + est.ecoAudit.verdict;
    }
    if (!silent) {
      render();
      showToast(`✨ Analyse Néma prête : ${formatEuro(est.optimistic.total)} (optimiste) → ${formatEuro(est.optimal.total)} (optimal)`);
    }
  };

  window.applyDeepChatEstimateToStudio = function (ideaText) {
    if (typeof closeAiDrawer === 'function') closeAiDrawer();
    if (typeof innov !== 'undefined') { innov.studioMode = 'idea'; saveInnovStore(); }
    state.activeTab = 'studio';
    state.studioStep = 3;
    if (!state.draft.title.trim()) state.draft.title = ideaText;
    if (!state.draft.constat.trim()) state.draft.constat = ideaText;
    const cached = window.__lastNemaDeepEstimate;
    if (cached && cached.est) {
      state.studioEstimate = cached.est;
      state.draft.costTier = cached.est.tier;
      state.draft.costLabel = cached.est.tierLabel;
      state.draft.competence = cached.est.competence;
      render();
      showToast('✨ Chiffrage complet Néma importé dans l’étape 3 !');
    } else {
      render();
      runNemaStudioEstimate(false);
    }
  };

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
  // 1. NÉMA CITOYENNE 3.0 — MOTEUR ULTRA-PRÉCIS, ADAPTATIF & DEEP-LINK 1 CLIC
  // ===========================================================================
  // Style visuel du projecteur Deep-Link (quand Néma redirige vers un champ/bouton précis)
  (function injectNemaSpotlightStyle() {
    if (document.getElementById('nemaSpotlightStyle')) return;
    const st = document.createElement('style');
    st.id = 'nemaSpotlightStyle';
    st.textContent = `
      @keyframes nemaPulseRing {
        0% { box-shadow: 0 0 0 0 rgba(196, 30, 58, 0.55); }
        70% { box-shadow: 0 0 0 10px rgba(196, 30, 58, 0); }
        100% { box-shadow: 0 0 0 0 rgba(196, 30, 58, 0); }
      }
      .nema-spotlight {
        outline: 2.5px solid #C41E3A !important;
        outline-offset: 2px;
        animation: nemaPulseRing 1.15s ease-out 3;
        background-color: #FFFBEB !important;
        transition: background-color 0.4s ease;
      }
    `;
    document.head.appendChild(st);
  })();

  window.nemaOpenExternal = function (url) {
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  // Redirection intelligente en 1 clic dans l'appli + focus + halo visuel
  window.nemaDeepNavigate = function (opts) {
    const o = opts || {};
    closeAiDrawer();
    if (typeof closeModal === 'function') closeModal();

    if (o.tab === 'inclusion' && o.subTab) {
      state.inclusionSubTab = o.subTab;
    } else if (o.tab === 'budget' && o.subTab) {
      state.budgetSubTab = o.subTab;
    } else if (o.tab === 'maville') {
      if (o.subTab) state.maVilleCat = o.subTab;
      if (typeof o.search === 'string') state.maVilleSearch = o.search;
    } else if (o.tab === 'studio' && o.subTab) {
      if (o.subTab === 'signal' && typeof setProposerMode === 'function') {
        innov.proposerMode = 'signal';
        saveInnovStore();
      } else if (o.subTab === 'idea' && typeof setProposerMode === 'function') {
        innov.proposerMode = 'idea';
        saveInnovStore();
      }
      if (o.step) state.studioStep = o.step;
    } else if (o.tab === 'feed') {
      if (o.quarter) {
        state.onlyMyAlertsFilter = false;
        state.selectedQuarter = o.quarter;
      }
      if (o.openCanicule && typeof innov !== 'undefined') {
        innov.caniculeOpen = true;
        saveInnovStore();
      }
    }

    if (o.tab) switchTab(o.tab);
    else if (typeof render === 'function') render();

    if (o.openModal === 'alerts' && typeof openAlertsModal === 'function') openAlertsModal();
    if (o.openModal === 'entraide' && typeof openEntraideModal === 'function') openEntraideModal();
    if (o.openModal === 'helpRequest' && typeof openHelpRequestModal === 'function') openHelpRequestModal();
    if (o.openModal === 'admin' && typeof openAdminOverlay === 'function') openAdminOverlay();
    if (o.openModal === 'a11y' && typeof toggleA11yDrawer === 'function') toggleA11yDrawer(true);
    if (o.openModal === 'beforeAfter' && typeof openBeforeAfterModal === 'function') openBeforeAfterModal(o.postId || (state.posts[0] && state.posts[0].id));
    if (o.openModal === 'postDetail' && typeof openPostDetail === 'function') openPostDetail(o.postId || (state.posts[0] && state.posts[0].id));

    if (o.focusId) {
      setTimeout(() => {
        const el = document.getElementById(o.focusId) || document.querySelector(o.focusId);
        if (el) {
          try { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
          el.classList.add('nema-spotlight');
          if (typeof el.focus === 'function' && /INPUT|TEXTAREA|SELECT|BUTTON/.test(el.tagName)) {
            try { el.focus(); } catch (e) {}
          }
          setTimeout(() => el.classList.remove('nema-spotlight'), 3600);
        }
      }, 90);
    }

    if (o.spotlightMsg && typeof showToast === 'function') {
      showToast(`✨ ${o.spotlightMsg}`);
    }
  };

  function normalizeFr(str) {
    return String(str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/['’\-.,!?;:()\/«»"]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Mots-outils génériques exclus du scoring thématique (pour éviter qu'une question précise ne soit détournée vers une fiche générique)
  const FR_STOPWORDS = new Set([
    'le', 'la', 'les', 'un', 'une', 'des', 'de', 'du', 'au', 'aux', 'd', 'l',
    'je', 'tu', 'il', 'elle', 'on', 'nous', 'vous', 'ils', 'elles', 'me', 'te', 'se', 'moi', 'toi',
    'mon', 'ma', 'mes', 'ton', 'ta', 'tes', 'son', 'sa', 'ses', 'notre', 'votre', 'leur', 'leurs',
    'ce', 'cet', 'cette', 'ces', 'ca', 'cela', 'celui', 'celle', 'qui', 'que', 'quoi', 'dont', 'ou',
    'et', 'ou', 'mais', 'donc', 'or', 'ni', 'car', 'si', 'par', 'pour', 'sur', 'sous', 'dans', 'avec', 'sans', 'chez', 'vers', 'entre', 'en', 'a', 'y',
    'est', 'sont', 'etre', 'avoir', 'ai', 'as', 'ont', 'fait', 'faire', 'peux', 'peut', 'pouvoir', 'veux', 'veut', 'vouloir', 'dois', 'doit', 'faut',
    'comment', 'pourquoi', 'quand', 'quel', 'quelle', 'quels', 'quelles', 'combien',
    'utiliser', 'utilise', 'marche', 'fonctionne', 'sert', 'trouver', 'trouve', 'savoir', 'voir', 'avoir', 'besoin', 'aide', 'aider', 'passe', 'passer', 'bonjour', 'salut', 'merci', 'svp', 'sil', 'plait', 'nimes', 'ville', 'municipal', 'municipale', 'municipaux'
  ]);

  function stemFr(word) {
    let w = String(word || '');
    if (w.length <= 3) return w;
    w = w.replace(/(ations|ation|ements|ement|euses|euse|eurs|eur|iques|ique|ables|able|aires|aire)$/, '');
    if (w.length > 4) w = w.replace(/(aient|ions|iez|ent|ais|ait|ons|ez|er|es|ee|s|x)$/, '');
    return w.length >= 3 ? w : word;
  }

  function tokenizeMeaningful(normStr) {
    return normStr.split(' ').filter(t => t.length >= 2 && !FR_STOPWORDS.has(t));
  }

  function levenshteinDist(a, b) {
    if (a === b) return 0;
    const al = a.length, bl = b.length;
    if (Math.abs(al - bl) > 2) return 99;
    const prev = Array.from({ length: bl + 1 }, (_, i) => i);
    for (let i = 1; i <= al; i++) {
      let cur = [i];
      for (let j = 1; j <= bl; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        cur[j] = Math.min(cur[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
      }
      for (let j = 0; j <= bl; j++) prev[j] = cur[j];
    }
    return prev[bl];
  }

  function fuzzyTokenMatch(queryTok, targetTok) {
    if (queryTok === targetTok) return 1.0;
    const minLen = Math.min(queryTok.length, targetTok.length);
    const maxLen = Math.max(queryTok.length, targetTok.length);
    if (minLen >= 4) {
      if (stemFr(queryTok) === stemFr(targetTok)) return 0.92;
      if ((targetTok.startsWith(queryTok) || queryTok.startsWith(targetTok)) && (minLen / maxLen) >= 0.75) {
        return 0.85;
      }
      if (minLen >= 5) {
        const maxDist = minLen >= 7 ? 2 : 1;
        if (levenshteinDist(queryTok, targetTok) <= maxDist) return 0.78;
      }
    }
    return 0;
  }

  // Graphe de synonymes métiers & citoyens (élargit automatiquement la compréhension sans faux positifs)
  const SYNONYM_MAP = [
    ['code foyer', 'identifiant foyer', 'numero foyer', 'code nim', 'procuration', 'aider proche', 'voter pour un proche', 'sans smartphone'],
    ['allo nimes', '0 800', '0800', 'numero vert', 'telephone fixe', 'serveur vocal'],
    ['bulletin papier', 'omr', 'magazine municipal', 'urne', 'scan papier'],
    ['100 euros', '100€', 'impots locaux', 'repartir impots', 'simulateur impots', 'curseurs impots'],
    ['budget participatif', 'panier budget', '1 5 m', 'recu scelle', 'voter projets'],
    ['canicule', 'chaleur', 'ilots frais', 'ilot frais', 'point fraicheur', 'parcs ouverts'],
    ['cevenole', 'cevenol', 'crue', 'inondation', 'cadereau', 'cadereaux', 'alabri', 'vigicrues'],
    ['entraide', 'voisins', 'aider senior', 'personne agee', 'isole'],
    ['coup de pouce', 'besoin coup de pouce', 'demander service', 'service quartier', 'aide courses', 'aide bricolage', 'aide numerique'],
    ['avant apres', 'projection', 'comparateur', 'visualiser projet', 'transformation'],
    ['equipage', 'co portage', 'coportage', 'volontaire', 'benevole projet'],
    ['signalement', 'signaler', '15s', 'photo probleme', 'localisation', 'nid de poule', 'trottoir casse', 'lampadaire', 'fontaine cassee', 'depot sauvage', 'poubelle pleine'],
    ['decheterie', 'dechets', 'encombrants', 'composteur', 'poubelle', 'tri selectif', 'vegetaux'],
    ['eau potable', 'fuite eau', 'facture eau', 'compteur eau', 'abonnement eau', 'eau de nimes'],
    ['creche', 'petite enfance', 'garde enfant', 'ecole', 'cantine', 'periscolaire', 'inscription scolaire'],
    ['caf', 'apl', 'rsa', 'allocations', 'aide logement', 'prime activite'],
    ['stationnement', 'parking', 'payer parking', 'fps', 'amende stationnement', 'zone bleue'],
    ['malvoyant', 'gros texte', 'police', 'agrandir', 'contraste', 'aveugle', 'non voyant', 'senior', 'vieux'],
    ['vocal', 'vocaux', 'dicter', 'micro', 'traduire', 'arabe', 'espagnol', 'anglais'],
    ['passeport', 'cni', 'carte identite', 'etat civil', 'acte naissance', 'mariage'],
    ['tango', 'trambus', 'bus', 'velotango', 'nemovelo', 'transport']
  ];

  function expandQueryWithSynonyms(normQuery, meaningfulTokens) {
    const expanded = new Set(meaningfulTokens);
    SYNONYM_MAP.forEach(group => {
      const hit = group.some(term => {
        const nt = normalizeFr(term);
        if (nt.includes(' ')) return normQuery.includes(nt);
        return meaningfulTokens.some(qt => fuzzyTokenMatch(qt, nt) >= 0.85);
      });
      if (hit) {
        group.forEach(term => {
          tokenizeMeaningful(normalizeFr(term)).forEach(t => expanded.add(t));
        });
      }
    });
    return [...expanded];
  }

  function detectIntent(normQuery) {
    if (/^(ouvre|ouvrir|va sur|aller sur|aller dans|affiche|afficher|montre|montrer|redirige|emmene|lance|lancer|active|activer|mets|mettre)\b/.test(normQuery)) return 'ACTION_OPEN';
    if (/(comment utiliser|comment faire|comment activer|comment saisir|comment ca marche|mode d emploi|etapes|procedure)/.test(normQuery)) return 'HOW_TO';
    if (/(ou trouver|ou est|ou se trouve|ou saisir|ou cliquer|quel onglet|quelle page|lien vers|site officiel)/.test(normQuery)) return 'WHERE_IS';
    return 'INFO';
  }

  // Mémoire conversationnelle de Néma (comprend les questions de suivi : "et où je le trouve ?", "ouvre-le", "c'est gratuit ?")
  const nemaContext = {
    lastEntryId: null,
    lastTitle: '',
    lastQuery: '',
    lastActions: [],
    lastSources: [],
    lastFollowUps: {}
  };

  // ===========================================================================
  // BASE DE CONNAISSANCES ULTRA-PRÉCISE (DYNAMIQUE & SYNCHRONISÉE EN TEMPS RÉEL)
  // ===========================================================================
  const APP_GUIDE_KB = [
    {
      id: 'app_code_foyer',
      badge: '🔑 Guide précis · Code Foyer',
      priorityBoost: 6,
      exactPhrases: ['code foyer', 'le code foyer', 'utiliser le code foyer', 'procuration civique', 'derogation civique', 'nim 30000', 'voter pour un proche', 'aider un proche sans smartphone'],
      keywords: ['code foyer', 'foyer', 'procuration', 'proche', 'nim 30000', 'appel vocal', 'telephone fixe', 'sans smartphone', 'aider parent', 'aider senior'],
      title: 'Comment utiliser le Code Foyer (Procuration Civique Simplifiée)',
      answerFn: () => {
        const used = typeof state.procurationsUsed === 'number' ? state.procurationsUsed : 0;
        const max = typeof state.maxProcurations === 'number' ? state.maxProcurations : 2;
        const left = Math.max(0, max - used);
        return `Le **Code Foyer** (ex. \`NIM-30000-4821\`) vous permet de **voter pour un proche sans smartphone**, sans aucun passage en mairie.\n\n**En 3 gestes :**\n1. Ouvrez le formulaire ci-dessous (**Accès → Procuration**).\n2. Tapez le **Code Foyer** + son **téléphone fixe**.\n3. Choisissez son projet : un appel vocal gratuit lui confirme son vote.\n\n*Il vous reste **${left}/${max}** procuration(s). Voulez-vous que je vous y emmène tout de suite ?*`;
      },
      followUps: {
        where: 'C’est dans **Accès** (tout à droite en bas) → **Procuration**. Touchez le bouton ci-dessous, j’ouvre directement le champ !',
        obtain: 'Le **Code Foyer** est imprimé sur l’encart du magazine municipal de Nîmes, ou remis gratuitement en mairie annexe avec un justificatif de domicile.',
        free: 'Oui, c’est **100 % gratuit** (appel vocal inclus), limité à **2 proches maximum** par aidant.'
      },
      actions: [
        { label: '🔑 Ouvrir le formulaire Code Foyer →', fn: "nemaDeepNavigate({ tab: 'inclusion', subTab: 'procuration', focusId: 'procCode', spotlightMsg: 'Tapez le Code Foyer ici !' })" },
        { label: '❓ Où obtenir ce code ?', fn: "handleAiQuery('où obtenir le code foyer ?')" }
      ],
      sources: [
        { label: 'Ville de Nîmes — Mairies annexes', url: 'https://www.nimes.fr/accueil' }
      ]
    },
    {
      id: 'app_allo_vocal',
      badge: '☎️ Guide précis · Allô Nîmes',
      exactPhrases: ['allo nimes', '0 800 30 30 30', 'serveur vocal', 'voter par telephone'],
      keywords: ['allo', '0 800', '0800', 'telephone fixe', 'serveur vocal', 'touche 1', 'touche 2', 'touche 3', 'appeler'],
      title: 'Allô Nîmes Citoyen (0 800 30 30 30) — Participer par téléphone fixe',
      answer: 'Le service **Allô Nîmes Citoyen** (`0 800 30 30 30`, appel gratuit) est un serveur vocal piloté par Néma pour participer depuis n’importe quel **téléphone fixe ou mobile sans internet** :\n• **Touche 1** : voter le Budget Participatif de votre quartier ;\n• **Touche 2** : réserver une place à une rencontre avec le Maire ;\n• **Touche 3** : dicter une idée citoyenne à voix haute (transcrite automatiquement par Néma).',
      actions: [
        { label: '☎️ Ouvrir Allô Vocal →', fn: "nemaDeepNavigate({ tab: 'inclusion', subTab: 'allo', spotlightMsg: 'Simulateur Allô Nîmes Citoyen ouvert' })" }
      ]
    },
    {
      id: 'app_bulletin_omr',
      badge: '📄 Guide précis · Bulletin Papier',
      exactPhrases: ['bulletin papier', 'bulletin auto scanne', 'bulletin scan', 'omr', 'magazine municipal'],
      keywords: ['bulletin', 'papier', 'omr', 'magazine', 'urne', 'urnes', 'pharmacie', 'scan', 'noircir'],
      title: 'Bulletin Papier Auto-Scanné (OMR) — Sans internet',
      answer: 'Pour participer **100 % sur papier** :\n1. Détachez l’encart **Bulletin Auto-Scanné (OMR)** dans le magazine municipal de Nîmes.\n2. Noircissez simplement les cases de vos projets favoris.\n3. Déposez-le dans une **urne partenaire** : **Halles de Nîmes**, **pharmacies partenaires**, **Carré d’Art** ou **mairies annexes**.\n\n*Lecture optique rapide (60 bulletins/min) : zéro saisie manuelle pour les agents municipaux.*',
      actions: [
        { label: '📄 Voir Bulletin Scan →', fn: "nemaDeepNavigate({ tab: 'inclusion', subTab: 'papier', spotlightMsg: 'Détails du Bulletin Papier OMR' })" }
      ]
    },
    {
      id: 'app_canicule_cevenole',
      badge: '🌡️ Guide précis · Canicule & Cévenole',
      exactPhrases: ['canicule et cevenole', 'bandeau canicule', 'ilots frais', 'cadereaux alabri'],
      keywords: ['canicule', 'cevenole', 'cevenol', 'ilots frais', 'ilot frais', 'frais', 'fraicheur', 'cadereaux', 'cadereau', 'chaleur', 'vigilance'],
      title: 'Bandeau Canicule & Cévenole : Îlots frais, Cadereaux & Entraide',
      answerFn: () => {
        const vig = (typeof innov !== 'undefined' && innov.vigilance) || 'normale';
        const vigLabel = vig === 'canicule' ? '🟠 Alerte Canicule active' : vig === 'cevenole' ? '🔴 Vigilance Cévenole active' : '🟢 Vigilance normale';
        const helpers = (typeof innov !== 'undefined' && innov.entraideCount) || 38;
        return `Tout en haut de l’onglet **Quartiers**, la barre compacte **🌡️ Canicule & Cévenole** se déplie en 1 tap (statut actuel : **${vigLabel}**) :\n• **🌿 Îlots frais ouverts** : Jardins de la Fontaine (jusqu’à 22h30 en canicule), Carré d’Art climatisé & 14 fontaines potables.\n• **🌧️ Cadereaux & ALABRI** : liens directs **Météo Gard** / **Vigicrues** + diagnostic inondation gratuit et aides jusqu’à **80 %**.\n• **🤝 Entraide Voisins** : **${helpers} volontaires** prêts à prendre des nouvelles d’un senior de leur rue.`;
      },
      actions: [
        { label: '🌡️ Déplier Canicule & Cévenole →', fn: "nemaDeepNavigate({ tab: 'feed', openCanicule: true, spotlightMsg: 'Bandeau Canicule & Cévenole déplié' })" },
        { label: '🤝 Ouvrir Entraide Voisins', fn: "nemaDeepNavigate({ openModal: 'entraide' })" }
      ],
      sources: [
        { label: 'Météo-France Gard', url: 'https://vigilance.meteofrance.fr/fr/gard' },
        { label: 'Vigicrues', url: 'https://www.vigicrues.gouv.fr/' }
      ]
    },
    {
      id: 'app_entraide_voisins',
      badge: '🤝 Guide précis · Entraide Voisins',
      exactPhrases: ['entraide voisins', 'aider un senior', 'aider un voisin', 'registre canicule'],
      keywords: ['entraide', 'voisin', 'voisins', 'aider senior', 'senior rue', 'courses senior', 'registre canicule', 'personne isolee'],
      title: 'Entraide Voisins — Aider un senior de sa rue',
      answerFn: () => {
        const cnt = (typeof innov !== 'undefined' && innov.entraideCount) || 38;
        const joined = typeof innov !== 'undefined' && innov.entraideJoined;
        return `**🤝 Entraide Voisins** relie les habitants volontaires de chaque quartier nîmois (**${cnt} inscrits** actuellement${joined ? ', dont **vous ✓**' : ''}) lors des pics de chaleur ou épisodes cévenols.\n\n**Comment participer en 10 secondes :**\n1. Cliquez sur le bouton ci-dessous (ou dépliez **🌡️ Canicule & Cévenole** en haut de **Quartiers**).\n2. Choisissez votre quartier et votre type d’aide (*prendre des nouvelles d’un senior*, *courses / eau fraîche*, ou *alerte cévenole*).\n3. Pour inscrire une personne isolée sur le **Registre Canicule officiel**, passez par le **CCAS de Nîmes**.`;
      },
      actions: [
        { label: '🤝 Rejoindre Entraide Voisins →', fn: "nemaDeepNavigate({ openModal: 'entraide' })" },
        { label: '🙋 Besoin d’un coup de pouce →', fn: "nemaDeepNavigate({ openModal: 'helpRequest' })" },
        { label: '🏛️ Site CCAS / nimes.fr ↗', fn: "nemaOpenExternal('https://www.nimes.fr/accueil')" }
      ]
    },
    {
      id: 'app_coup_de_pouce',
      badge: '🙋 Guide précis · Coup de pouce',
      priorityBoost: 6,
      exactPhrases: ['besoin d un coup de pouce', 'coup de pouce', 'demander un service', 'service dans mon quartier', 'demander de l aide quartier'],
      keywords: ['coup de pouce', 'pouce', 'demander service', 'service quartier', 'courses', 'bricolage', 'aide numerique', 'accompagnement', 'voisin'],
      title: 'Besoin d’un coup de pouce — Demander un service dans son quartier',
      answerFn: () => {
        const reqs = (typeof innov !== 'undefined' && innov.helpRequests) ? innov.helpRequests : [];
        return `Dans le dépliant **🌡️ Canicule, Cévenole & Entraide** tout en haut de **Quartiers** (juste sous *Aider un senior*), le bouton **🙋 Besoin d’un coup de pouce** permet à tout habitant de demander gratuitement un petit service de proximité :\n• **Courses / pharmacie**, **bricolage / porter un objet**, **aide numérique / démarches**, **accompagnement RDV** ou **visite**.\n• Les voisins volontaires du même quartier voient la demande (**${reqs.length} demande(s) en cours**) et peuvent cliquer sur **🤝 Je peux aider !** en 1 tap.`;
      },
      actions: [
        { label: '🙋 Demander un coup de pouce →', fn: "nemaDeepNavigate({ openModal: 'helpRequest' })" },
        { label: '🌡️ Ouvrir le dépliant Entraide', fn: "nemaDeepNavigate({ tab: 'feed', openCanicule: true })" }
      ]
    },
    {
      id: 'app_avant_apres',
      badge: '🏛️ Guide précis · Avant / Après',
      exactPhrases: ['avant apres', 'avant/apres', 'projection avant apres', 'ou est avant apres', 'comparateur visuel'],
      keywords: ['avant apres', 'projection', 'visualiser', 'transformation', 'comparateur', 'curseur avant', 'impact chiffre'],
      title: 'Où trouver la Projection « Avant / Après » ?',
      answer: 'Sur **chaque carte projet** dans l’onglet **Quartiers** (ainsi que dans la fiche **Débat →**), cliquez sur le bouton encadré rouge **🏛️ Avant/Après →** :\n• Faites glisser le curseur **Avant ◀━●━▶ Après** pour visualiser concrètement la transformation du lieu ;\n• Consultez les **3 chiffres clés** (ex. `−5 °C au sol l’été`, `−28 % ruissellement`, `+180 m² pleine terre`, `−450 voitures/jour`) et les matériaux écologiques retenus.',
      actions: [
        { label: '🏛️ Ouvrir un Avant/Après maintenant →', fn: "nemaDeepNavigate({ openModal: 'beforeAfter' })" },
        { label: '📍 Aller dans Quartiers', fn: "nemaDeepNavigate({ tab: 'feed', spotlightMsg: 'Cliquez sur le bouton rouge 🏛️ Avant/Après sur n’importe quel projet' })" }
      ]
    },
    {
      id: 'app_equipage',
      badge: '🤝 Guide précis · Équipage Citoyen',
      exactPhrases: ['equipage citoyen', 'co portage', 'rejoindre equipage'],
      keywords: ['equipage', 'coportage', 'portage', 'volontaire', 'benevole', 'equipe projet', 'coup de main', 'chantier benevole'],
      title: 'Équipage Citoyen (Co-portage en 1 clic)',
      answerFn: () => {
        const joinedCount = (typeof innov !== 'undefined' && innov.crewJoinedIds) ? innov.crewJoinedIds.length : 0;
        return `En plus de voter (*Soutenir* / *Améliorer*), chaque projet affiche un bouton **🤝 Équipage** :\n• **1 clic** suffit pour rejoindre l’équipe de volontaires du projet (actuellement vous participez à **${joinedCount} équipage(s)**).\n• En ouvrant **Débat →** sur un projet, vous pouvez préciser votre rôle concret : *Arrosage & soin*, *Chantier bénévole*, *Relais quartier* ou *Lien asso / mairie*.`;
      },
      actions: [
        { label: '📍 Voir les projets & Équipages →', fn: "nemaDeepNavigate({ tab: 'feed', spotlightMsg: 'Cliquez sur 🤝 Équipage sur le projet de votre choix' })" }
      ]
    },
    {
      id: 'app_signalement_15s',
      badge: '⚡ Signalement 15s',
      exactPhrases: ['signalement 15s', 'signalement eclair', 'bouton signalement', 'signaler un probleme', 'envoyer une photo', 'signaler une fuite', 'signaler un nid de poule'],
      keywords: ['signalement', 'signaler', '15s', '15 secondes', 'eclair', 'photo', 'localisation', 'gps', 'nid de poule', 'fontaine cassee', 'trottoir', 'lampadaire', 'depot sauvage', 'arret tango', 'routage'],
      title: 'Signalement rapide (Photo, Localisation GPS ou Texte)',
      answer: 'Touchez **⚡ Signaler** sur l’accueil ou ouvrez **Proposer → ⚡ Signalement 15s** (à côté d’*Idée Citoyenne*).\n\n1. Choisissez le motif (Fontaine, Voirie, Déchets, Arrêt Tango, Cadereau, Éclairage) : Néma route automatiquement vers **Ville de Nîmes** ou **Nîmes Métropole**.\n2. Ajoutez **📍 votre position GPS** et/ou une **📸 photo** *(le texte est facultatif)* puis validez !',
      actions: [
        { label: '⚡ Ouvrir Signalement 15s →', fn: "nemaDeepNavigate({ tab: 'studio', subTab: 'signal', focusId: 'btnDetectGps', spotlightMsg: 'Signalement 15s prêt (Photo, GPS ou Texte)' })" }
      ]
    },
    {
      id: 'app_studio_idees',
      badge: '💡 Guide précis · Studio d’Idées',
      exactPhrases: ['deposer une idee', 'proposer une idee', 'studio idees', 'maturite 80', 'bac a sable'],
      keywords: ['proposer', 'deposer', 'idee', 'studio', 'maturite', '80%', 'bac a sable', 'publier idee', 'creer projet'],
      title: 'Proposer une Idée Citoyenne (Studio 5 étapes & Maturité 80 %)',
      answer: 'Dans **Proposer → 💡 Idée Citoyenne**, la méthode *Anti-Idées en l’Air* vous guide en 5 étapes :\n1. **Constat** : titre, quartier, domaine et description (bouton **✨ Corriger orthographe**).\n2. **Intérêt général** : bénéficiaires et accès public.\n3. **Budget & IA** : estimation instantanée par Néma (barème municipal ou meilleur rapport qualité-prix écologique).\n4. **Impact** : vivant, entretien et parades aux risques.\n5. **Publier** : dès **80 % de maturité**, votre idée passe dans le **Bac à sable 14 jours** et alerte les abonnés du quartier.',
      actions: [
        { label: '💡 Ouvrir le Studio d’Idées →', fn: "nemaDeepNavigate({ tab: 'studio', subTab: 'idea', spotlightMsg: 'Studio d’Idées prêt à l’étape 1' })" }
      ]
    },
    {
      id: 'app_budget_vote',
      badge: '🗳️ Guide précis · Budget 1,5 M€',
      exactPhrases: ['budget participatif', 'panier budget', 'recu scelle', 'voter le budget', '1 5 m'],
      keywords: ['budget participatif', 'panier', '1 5', 'scelle', 'recu', 'voter budget', 'plafond', 'enveloppe'],
      title: 'Voter le Budget Participatif (Panier 1,5 M€ & Reçu scellé)',
      answerFn: () => {
        const used = typeof getUsedBudget === 'function' ? getUsedBudget() : 0;
        const cap = state.budgetCap || 1500000;
        const rem = Math.max(0, cap - used);
        const cnt = (state.selectedBudgetIds || []).length;
        const statusTxt = state.budgetSubmitted
          ? `✅ Votre vote est déjà **scellé** (reçu \`${state.budgetReceipt}\`, modifiable à tout moment).`
          : `Panier actuel : **${formatEuro(used)} / ${formatEuro(cap)}** (${cnt} projet(s), reste **${formatEuro(rem)}**).`;
        return `Dans **Budget → Voter (1,5 M€)** :\n1. Cliquez sur **+ Ajouter** sur vos projets préférés tant que le total reste sous le plafond de **${formatEuro(cap)}**.\n2. Cliquez sur **Valider mes choix** pour générer votre **reçu scellé** (\`NIM-XXXXX\`).\n\n${statusTxt}`;
      },
      actions: [
        { label: '🗳️ Ouvrir mon panier 1,5 M€ →', fn: "nemaDeepNavigate({ tab: 'budget', subTab: 'vote', spotlightMsg: 'Composez puis validez votre panier budget' })" }
      ]
    },
    {
      id: 'app_100_euros',
      badge: '💶 Guide précis · Mes 100 € d’impôts',
      exactPhrases: ['100 euros', 'mes 100 euros', 'repartir mes impots', '100€ impots', 'simulateur impots'],
      keywords: ['100 euros', '100€', 'impots locaux', 'impot', 'repartir', 'curseurs', 'simulateur fiscal'],
      title: 'Simulateur « Comment j’aimerais répartir mes 100 € d’impôts »',
      answerFn: () => {
        const tot = typeof getUserTaxTotal === 'function' ? getUserTaxTotal() : 100;
        return `Dans **Budget → Mes 100 €** :\n1. Déplacez les 6 curseurs (Écoles, Climat/Eau, Mobilité, Culture, Solidarité, Administration) selon vos priorités.\n2. Si votre total s’écarte de 100 € (actuellement **${tot} / 100 €**), cliquez sur **⚖️ Ajuster à 100 €**.\n3. Cliquez sur **Envoyer mon souhait** pour comparer instantanément votre choix au budget municipal réel et à la moyenne des **3 410 Nîmois**.`;
      },
      actions: [
        { label: '💶 Ouvrir Mes 100 € d’impôts →', fn: "nemaDeepNavigate({ tab: 'budget', subTab: '100euros', spotlightMsg: 'Déplacez les curseurs pour répartir vos 100 €' })" }
      ]
    },
    {
      id: 'app_chantiers',
      badge: '🏗️ Guide précis · Suivi Chantiers',
      exactPhrases: ['suivi chantiers', 'avancement chantiers', 'travaux en cours', 'projets votes'],
      keywords: ['chantier', 'chantiers', 'avancement', 'travaux votes', 'realisation', 'livre'],
      title: 'Suivi en temps réel des Chantiers déjà votés',
      answerFn: () => {
        const list = (state.ongoingProjects || []).map(p => `• **${p.title}** — **${p.progress} %** (*${p.stage}*, ${p.budget})`).join('\n');
        return `Dans **Budget → Chantiers**, vous suivez l’avancement réel en % des projets citoyens adoptés :\n\n${list}`;
      },
      actions: [
        { label: '🏗️ Voir les Chantiers →', fn: "nemaDeepNavigate({ tab: 'budget', subTab: 'suivi', spotlightMsg: 'Avancement réel des chantiers citoyens' })" }
      ]
    },
    {
      id: 'app_alertes',
      badge: '🔔 Guide précis · Alertes Zéro Bruit',
      exactPhrases: ['mes alertes', 'regler alertes', 'notifications quartier', 'suivre mon quartier'],
      keywords: ['alerte', 'alertes', 'notification', 'notifications', 'cloche', 'filtre', 'filtrer', 'zero bruit'],
      title: 'Régler ses Alertes sur-mesure (Quartiers & Domaines)',
      answerFn: () => {
        const qs = (state.alerts.quarters || []).map(k => getQuarter(k).short).join(', ') || 'Aucun quartier';
        const ds = (state.alerts.domains || []).join(', ') || 'Aucun domaine';
        return `Les **Alertes sur-mesure** vous évitent le bruit : vous ne voyez que les projets qui touchent vos quartiers et sujets.\n\n**Vos réglages actuels :**\n• Quartiers suivis : **${qs}**\n• Domaines suivis : **${ds}**\n\nCliquez ci-dessous pour modifier vos choix, puis activez **🔔 Mes alertes** dans **Quartiers**.`;
      },
      actions: [
        { label: '🔔 Régler mes Alertes →', fn: "nemaDeepNavigate({ openModal: 'alerts' })" }
      ]
    },
    {
      id: 'app_maire',
      badge: '📅 Guide précis · Rencontres Maire',
      exactPhrases: ['rencontrer le maire', 'onglet maire', 'poser une question au maire', 'reserver rencontre'],
      keywords: ['maire', 'elus', 'rencontre', 'reunion publique', 'reserver', 'salle', 'visio', 'video', 'questions prioritaires', 'engagements'],
      title: 'Onglet Maire : Rencontres, Questions prioritaires & Engagements',
      answerFn: () => {
        const evLines = (state.events || []).map(e => `• **${e.title}** (${e.date} · ${e.registered ? `✓ Inscrit en ${e.mode}` : `${e.seatsLeft} places`})`).join('\n');
        return `Dans l’onglet **Maire**, vous pouvez réserver en salle ou en visio, voter **▲** les questions citoyennes prioritaires (ou poser la vôtre) et contrôler les engagements pris.\n\n**Prochaines rencontres :**\n${evLines}`;
      },
      actions: [
        { label: '📅 Ouvrir l’onglet Maire →', fn: "nemaDeepNavigate({ tab: 'events', spotlightMsg: 'Réservez une place ou votez une question prioritaire' })" }
      ]
    },
    {
      id: 'app_a11y',
      badge: '♿ Guide précis · Accessibilité & Seniors',
      exactPhrases: ['malvoyant', 'gros texte', 'agrandir police', 'contraste fort', 'lire la page', 'depliant accessibilite'],
      keywords: ['malvoyant', 'vieux', 'senior', 'seniors', 'police', 'gros texte', 'agrandir', 'taille', 'contraste', 'non voyant', 'aveugle', 'voix', 'lire la page', 'depliant', 'accessibilite'],
      title: 'Confort de lecture : Malvoyants, Seniors, Contraste & Voix',
      answer: 'En haut de **toutes les pages**, le dépliant **♿ Confort & Accessibilité** donne accès en 1 tap à :\n• **Taille d’écriture** : **Aa Normal**, **Aa+ Grand** ou **Aa++ Très grand** (mémorisé automatiquement) ;\n• **👁️ Contraste fort** : texte noir pur sur fond blanc ;\n• **🔊 Voix auto** et **▶ Lire cette page** : lecture audio intégrale pour les personnes malvoyantes ou fatiguées visuellement.',
      actions: [
        { label: '♿ Ouvrir le dépliant en haut →', fn: "nemaDeepNavigate({ openModal: 'a11y', spotlightMsg: 'Dépliant Confort & Accessibilité ouvert en haut' })" },
        { label: 'Aa++ Passer en Très grand', fn: "setFontSize('xlarge', false)" },
        { label: '🔊 Activer la voix', fn: 'toggleAutoVoice()' }
      ]
    },
    {
      id: 'app_vocaux_traduction',
      badge: '🎙️ Guide précis · Vocaux & Traduction',
      exactPhrases: ['dicter une question', 'traduire un vocal', 'message vocal', 'parler en arabe', 'parler en espagnol'],
      keywords: ['vocal', 'vocaux', 'dicter', 'micro', 'traduire', 'traduction', 'langue', 'arabe', 'espagnol', 'anglais', 'parler'],
      title: 'Dictée vocale (🎙️) & Traduction multilingue de vocaux (🎧)',
      answer: 'Dans la fenêtre **Néma** :\n• Cliquez sur **🎙️** (à gauche du champ texte) pour dicter votre question ou votre idée à voix haute en français ;\n• Cliquez sur **🎧** (en haut de la fenêtre Néma) pour tester la **traduction instantanée de messages vocaux** (arabe, espagnol, anglais, français oral senior) vers le français et obtenir une réponse sourcée.',
      actions: [
        { label: '🎧 Ouvrir le traducteur de vocaux', fn: 'toggleVocalSimBar(true)' },
        { label: '🎙️ Lancer le micro', fn: 'startVoiceDictation()' }
      ]
    },
    {
      id: 'app_demo',
      badge: '🎬 Guide précis · Démo Guidée',
      exactPhrases: ['lancer la demo', 'visite guidee', 'bouton demo'],
      keywords: ['demo', 'visite guidee', 'demonstration', 'presentation rapide'],
      title: 'Visite guidée Démo (1 bouton en haut à droite)',
      answer: 'Le bouton unique **🎬 Démo** en haut à droite de l’en-tête lance une **visite interactive en 6 étapes** (~1 minute) pour présenter l’application à un proche, une association ou la mairie (Quartiers, Studio d’Idées, Ma Ville, 100 € d’impôts, Maire, Sans Smartphone).',
      actions: [
        { label: '🎬 Lancer la Démo maintenant →', fn: 'closeAiDrawer(); startDemoTour();' }
      ]
    },
    {
      id: 'app_install_share',
      badge: '📱 Guide précis · Installer & Partager',
      exactPhrases: ['installer sur telephone', 'ecran d accueil', 'partager le lien', 'application mobile'],
      keywords: ['installer', 'ecran accueil', 'iphone', 'safari', 'android', 'chrome', 'partager', 'lien public', 'raccourci', 'icone'],
      title: 'Installer sur son téléphone & Partager l’application',
      answer: 'Aucune boutique d’applis nécessaire ! Ajoutez-la en icône sur votre téléphone :\n• **iPhone (Safari)** : icône **Partager** (carré + flèche) → **Sur l’écran d’accueil** → **Ajouter**.\n• **Android (Chrome)** : menu **⋮** en haut à droite → **Ajouter à l’écran d’accueil**.\n\n**Lien public officiel :** https://chrisautier90-cmd.github.io/nimes-citoyen/',
      actions: [
        { label: '🔗 Copier / Partager le lien', fn: 'sharePublicAppLink()' }
      ]
    },
    {
      id: 'app_privacy',
      badge: '🔒 Guide précis · RGPD & Confidentialité',
      exactPhrases: ['donnees personnelles', 'vie privee', 'rgpd', 'cookies'],
      keywords: ['rgpd', 'donnees', 'vie privee', 'securite', 'cookie', 'cookies', 'traceur', 'confidentialite', 'localstorage'],
      title: 'Vie privée, RGPD & Confidentialité',
      answer: '• **0 cookie publicitaire, 0 traceur tiers**.\n• Vos réglages (taille de texte, contraste, alertes, signalements) restent stockés **uniquement en local** sur votre navigateur.\n• Côté administration, les factures fournisseurs utilisées pour calibrer les barèmes sont **strictement confidentielles** et jamais affichées ni exportées côté citoyens.',
      sources: [
        { label: 'CNIL — Vos droits RGPD', url: 'https://www.cnil.fr/fr/les-droits-pour-maitriser-vos-donnees-personnelles' }
      ]
    },
    {
      id: 'app_admin_help',
      badge: '🛠️ Administration · Néma Support Pro',
      exactPhrases: ['nemo support', 'nema support', 'support pro', 'acces admin', 'code pin admin', 'facture fournisseur'],
      keywords: ['admin', 'administrateur', 'support pro', 'diagnostic', 'modifier site', 'mettre a jour', 'pin', '30000', 'facture fournisseur', 'baremes admin'],
      title: 'Néma Support Pro (Accès Admin, Factures & Diagnostic)',
      answer: 'Accessible depuis le dépliant **♿ Confort** en haut ou tout en bas de l’onglet **Accès** (PIN démo : `30000`) :\n• **Copilote Tchat** : publier annonces, piloter vigilance Canicule/Cévenole, modérer projets, suivre Signalements 15s ;\n• **Coffre Barèmes** : intégrer des factures fournisseurs confidentielles pour calibrer les estimations sans les exposer ;\n• **Diagnostic & Auto-Fix** : audit technique en 8 points + export `index.html` anonymisé pour GitHub Pages.',
      actions: [
        { label: '🛠️ Ouvrir Néma Support Pro →', fn: "nemaDeepNavigate({ openModal: 'admin' })" }
      ]
    },
    {
      id: 'app_overview',
      badge: 'ℹ️ Vue d’ensemble de l’application',
      isOverview: true,
      exactPhrases: ['comment fonctionne l appli', 'comment fonctionne l application', 'comment marche l appli', 'mode d emploi de l appli', 'a quoi sert l appli', 'les 6 onglets', 'presentation de l appli'],
      keywords: ['onglets', 'menu', 'presentation', 'appli', 'application', 'plateforme', 'nouveautes', 'decouvrir'],
      title: 'Vue d’ensemble : les 6 onglets de Nîmes en Commun',
      answer: 'L’application est organisée en **6 onglets en bas de l’écran** :\n• **Quartiers** : bandeau repliable **🌡️ Canicule & Cévenole**, projets par quartier avec **🏛️ Avant/Après** et **🤝 Équipage Citoyen** en 1 clic.\n• **Ma Ville** : annuaire officiel (sorties, sport, écoles, assos, Tango, ALABRI, *Je Participe*).\n• **Proposer** : switch **💡 Idée Citoyenne** (estimation Néma) / **⚡ Signalement 15s** (routage auto Ville / Agglo).\n• **Budget** : panier **1,5 M€**, simulateur **Mes 100 € d’impôts** et **Chantiers**.\n• **Maire** : rencontres en salle/visio et questions prioritaires.\n• **Accès** : **Code Foyer** (procuration), **Allô Nîmes 0 800**, **Bulletin papier OMR**.\n\n*Posez-moi une question sur n’importe quel sujet précis (ex. « Comment utiliser le code foyer ? ») pour un guide détaillé + redirection en 1 clic !*',
      actions: [
        { label: '🎬 Lancer la Démo 6 étapes', fn: 'closeAiDrawer(); startDemoTour();' },
        { label: '⚡ Signalement 15s', fn: "nemaDeepNavigate({ tab: 'studio', subTab: 'signal' })" },
        { label: '🔑 Utiliser le Code Foyer', fn: "handleAiQuery('Comment utiliser le code foyer ?')" }
      ]
    }
  ];

  // Base locale & services publics officiels (avec redirections directes 1 clic vers les sites officiels)
  const EXTENDED_LOCAL_KB = [
    {
      id: 'urgences',
      badge: '✓ Numéros officiels',
      exactPhrases: ['numeros d urgence', 'police municipale', 'appeler les secours'],
      keywords: ['urgence', 'urgences', 'samu', 'pompier', 'pompiers', 'police', '15', '17', '18', '112', '114', '3919', '3114', 'secours', 'police municipale'],
      title: 'Numéros d’urgence & sécurité à Nîmes',
      answer: '• **15** : SAMU · **18** : Pompiers · **17** : Police secours · **112** : Urgence européenne\n• **114** : Urgences par SMS/visio (sourds/malentendants)\n• **3919** : Violences Femmes Info (24h/24) · **3114** : Prévention suicide\n• **Police Municipale de Nîmes** : via le portail officiel `nimes.fr` (pour toute urgence immédiate, composez le **17**).',
      sources: [
        { label: 'Service-Public — Urgences', url: 'https://www.service-public.fr/particuliers/vosdroits/F33954' },
        { label: 'Ville de Nîmes', url: 'https://www.nimes.fr/accueil' }
      ],
      actions: [
        { label: '🌐 Ouvrir Service-Public Urgences ↗', fn: "nemaOpenExternal('https://www.service-public.fr/particuliers/vosdroits/F33954')" }
      ]
    },
    {
      id: 'sante_chu',
      badge: '✓ Source officielle',
      exactPhrases: ['pharmacie de garde', 'chu caremeau', 'medecin de garde'],
      keywords: ['sante', 'hopital', 'chu', 'caremeau', 'medecin', 'pharmacie', 'pharmacie garde', 'medecin garde', '3237', 'soins', 'ameli', 'cpam'],
      title: 'Santé, CHU Carémeau & Pharmacies de garde à Nîmes',
      answer: '• **CHU de Nîmes (Carémeau)** : Place du Professeur Robert Debré — desservi par les Tram’bus Tango (T2 / T5).\n• **Pharmacie de garde** : appelez le **3237** ou consultez `3237.fr`.\n• **Médecin de garde (soirs/week-ends)** : appelez le **15** avant de vous rendre aux urgences.\n• **Assurance Maladie (CPAM Gard)** : démarches sur `ameli.fr`.',
      sources: [
        { label: 'CHU de Nîmes', url: 'https://www.chu-nimes.fr/' },
        { label: 'Pharmacies de garde (3237)', url: 'https://www.3237.fr/' },
        { label: 'Ameli — Assurance Maladie', url: 'https://www.ameli.fr/' }
      ],
      actions: [
        { label: '🏥 Site CHU de Nîmes ↗', fn: "nemaOpenExternal('https://www.chu-nimes.fr/')" },
        { label: '💊 Trouver pharmacie de garde ↗', fn: "nemaOpenExternal('https://www.3237.fr/')" }
      ]
    },
    {
      id: 'eau_nimes',
      badge: '✓ Service Agglo · Eau',
      exactPhrases: ['fuite d eau', 'eau de nimes', 'facture d eau', 'abonnement eau', 'compteur d eau'],
      keywords: ['fuite', 'eau potable', 'abonnement eau', 'facture eau', 'compteur', 'eau de nimes', 'coupure eau', 'assainissement'],
      title: 'Eau potable, Fuite & Abonnement (Eau de Nîmes Métropole)',
      answer: 'La gestion de l’eau potable et de l’assainissement relève de **Nîmes Métropole** via **Eau de Nîmes Métropole** :\n• **Abonnement, résiliation, facture ou relève de compteur** : directement sur votre espace client `eaudenimesmetropole.fr`.\n• **Fontaine publique en panne ou fuite sur voirie** : vous pouvez aussi envoyer un **⚡ Signalement 15s** dès maintenant !',
      sources: [
        { label: 'Eau de Nîmes Métropole', url: 'https://www.eaudenimesmetropole.fr/' },
        { label: 'Nîmes Métropole — Eau', url: 'https://www.nimes-metropole.fr/plan-du-site' }
      ],
      actions: [
        { label: '💧 Ouvrir Eau de Nîmes ↗', fn: "nemaOpenExternal('https://www.eaudenimesmetropole.fr/')" },
        { label: '⚡ Signaler une fontaine / fuite', fn: "nemaDeepNavigate({ tab: 'studio', subTab: 'signal', focusId: 'quickSignalText', spotlightMsg: 'Signalement fontaine / eau prêt' })" }
      ]
    },
    {
      id: 'dechets_agglo',
      badge: '✓ Service Agglo · Déchets',
      exactPhrases: ['composteur gratuit', 'horaires decheterie', 'encombrants nimes', 'collecte dechets'],
      keywords: ['dechet', 'dechets', 'decheterie', 'decheteries', 'encombrants', 'composteur', 'compost', 'poubelle', 'tri', 'collecte', 'vegetaux', 'broyage'],
      title: 'Déchèteries, Encombrants, Tri & Composteur gratuit (Nîmes Métropole)',
      answer: 'Les déchets sont gérés par **Nîmes Métropole** :\n• **Composteur individuel gratuit** & **Végétaux Mobil’** (broyage à domicile dès 70 ans ou handicap) : demande en ligne sur `nimes-metropole.fr`.\n• **Déchèteries & jours de collecte** : horaires et carte d’accès sur le portail Agglo.\n• **Conteneur plein ou dépôt sauvage dans votre rue ?** Utilisez le **⚡ Signalement 15s** (catégorie *Déchets*), routé automatiquement à l’Agglo.',
      sources: [
        { label: 'Nîmes Métropole — Déchets', url: 'https://www.nimes-metropole.fr/plan-du-site' }
      ],
      actions: [
        { label: '♻️ Voir Agglo dans Ma Ville →', fn: "nemaDeepNavigate({ tab: 'maville', subTab: 'agglo', search: 'Déchèteries', spotlightMsg: 'Fiche Déchèteries & Composteurs affichée' })" },
        { label: '⚡ Signaler un dépôt / conteneur', fn: "nemaDeepNavigate({ tab: 'studio', subTab: 'signal', spotlightMsg: 'Choisissez Déchets pour router à l’Agglo' })" },
        { label: '🌐 Portail Nîmes Métropole ↗', fn: "nemaOpenExternal('https://www.nimes-metropole.fr/plan-du-site')" }
      ]
    },
    {
      id: 'ecoles_creches',
      badge: '✓ Service Ville · Famille',
      exactPhrases: ['inscription ecole', 'inscription creche', 'cantine scolaire', 'portail famille'],
      keywords: ['ecole', 'ecoles', 'cantine', 'creche', 'creches', 'petite enfance', 'garde enfant', 'periscolaire', 'maternelle', 'portail famille', 'centre de loisirs', 'quotient familial'],
      title: 'Écoles, Cantines, Crèches & Portail Famille à Nîmes',
      answer: '• **Inscriptions scolaires (maternelle/élémentaire), cantines & périscolaire** : via le **Portail Famille** sur `nimes.fr` ou en mairie annexe (livret de famille + justificatif de domicile + carnet de santé).\n• **Crèches & Petite enfance** : pré-inscription auprès du Guichet Unique Petite Enfance de la Ville de Nîmes.\n• **Activités jeunesse (6–14 ans / 15–25 ans)** : auprès des **Centres Socio-Culturels (CSCS)** municipaux.',
      sources: [
        { label: 'Ville de Nîmes — Écoles', url: 'https://www.nimes.fr/accueil' },
        { label: 'Je Participe — Enquête Écoles', url: 'https://jeparticipe.nimes.fr/themes' }
      ],
      actions: [
        { label: '🎒 Ouvrir Écoles dans Ma Ville →', fn: "nemaDeepNavigate({ tab: 'maville', subTab: 'ecoles', spotlightMsg: 'Fiches Écoles & Démarches affichées' })" },
        { label: '🌐 Ouvrir nimes.fr ↗', fn: "nemaOpenExternal('https://www.nimes.fr/accueil')" }
      ]
    },
    {
      id: 'impots_caf_aides',
      badge: '✓ Services Publics Officiels',
      exactPhrases: ['declaration impots', 'taxe fonciere', 'aide caf', 'demander apl', 'mes droits sociaux'],
      keywords: ['caf', 'apl', 'rsa', 'allocations', 'prime activite', 'impots gouv', 'taxe fonciere', 'declaration impots', 'dgfip', 'tresor public', 'bourse', 'crous', 'droits sociaux'],
      title: 'Impôts officiels, CAF, APL & Simulateur d’aides sociales',
      answer: '• **Impôts & Taxe foncière** : démarches, déclaration et messagerie sécurisée sur `impots.gouv.fr`.\n• **CAF du Gard (APL, RSA, Prime d’activité, Allocations familiales)** : sur `caf.fr`.\n• **Tester toutes vos aides en 5 min** : simulateur officiel gratuit `mesdroitssociaux.gouv.fr`.\n\n*(Pour exprimer vos priorités sur l’usage de vos impôts locaux à Nîmes, utilisez le simulateur interne **Mes 100 €** !)*',
      sources: [
        { label: 'Impots.gouv.fr', url: 'https://www.impots.gouv.fr/' },
        { label: 'CAF du Gard', url: 'https://www.caf.fr/' },
        { label: 'MesDroitsSociaux.gouv.fr', url: 'https://www.mesdroitssociaux.gouv.fr/' }
      ],
      actions: [
        { label: '💶 Simulateur Mes 100 € (appli) →', fn: "nemaDeepNavigate({ tab: 'budget', subTab: '100euros' })" },
        { label: '🌐 Ouvrir impots.gouv.fr ↗', fn: "nemaOpenExternal('https://www.impots.gouv.fr/')" },
        { label: '🌐 Ouvrir caf.fr ↗', fn: "nemaOpenExternal('https://www.caf.fr/')" }
      ]
    },
    {
      id: 'stationnement_nimes',
      badge: '✓ Ville de Nîmes · Mobilité',
      exactPhrases: ['stationnement nimes', 'payer parking', 'forfait post stationnement', 'parking relais'],
      keywords: ['stationnement', 'parking', 'parkings', 'fps', 'horodateur', 'zone bleue', 'resident', 'garer', 'voiture'],
      title: 'Stationnement, Parkings relais (P+R) & Zones à Nîmes',
      answer: '• **Parkings relais (P+R)** : stationnez en périphérie (Parnasse, Costières, Caissargues…) et rejoignez l’Écusson en **Tram’bus Tango**.\n• **Stationnement résident & voirie** : abonnements, zones tarifaires et contestation FPS sur le portail officiel `nimes.fr`.',
      sources: [
        { label: 'Ville de Nîmes — Stationnement', url: 'https://www.nimes.fr/accueil' },
        { label: 'Tango — Parkings Relais', url: 'https://www.tangobus.fr/' }
      ],
      actions: [
        { label: '🌐 Stationnement sur nimes.fr ↗', fn: "nemaOpenExternal('https://www.nimes.fr/accueil')" },
        { label: '🚌 Parkings Relais Tango ↗', fn: "nemaOpenExternal('https://www.tangobus.fr/')" }
      ]
    },
    {
      id: 'solidarite_ccas',
      badge: '✓ Source officielle',
      exactPhrases: ['logement social', 'france travail', 'mdph gard', 'aide sociale'],
      keywords: ['ccas', 'aide sociale', 'logement social', 'hlm', 'mdph', 'handicap', 'apa', 'retraite', 'precarite', 'alimentation', 'emploi', 'france travail', 'mission locale'],
      title: 'Solidarité, CCAS, Logement social, Handicap & Emploi',
      answer: '• **CCAS de Nîmes** : aides d’urgence, accompagnement social, seniors et registre canicule.\n• **Logement social (HLM)** : dossier unique national sur `demande-logement-social.gouv.fr`.\n• **Handicap (MDPH du Gard)** : dossiers AAH, PCH, carte CMI via le Département du Gard (`gard.fr`).\n• **Emploi & Jeunes (16–25 ans)** : **France Travail** et **Mission Locale Jeunes Nîmes Métropole**.',
      sources: [
        { label: 'Demande Logement Social', url: 'https://www.demande-logement-social.gouv.fr/' },
        { label: 'Département du Gard (MDPH)', url: 'https://www.gard.fr/' },
        { label: 'Ville de Nîmes', url: 'https://www.nimes.fr/accueil' }
      ],
      actions: [
        { label: '🏠 Logement Social en ligne ↗', fn: "nemaOpenExternal('https://www.demande-logement-social.gouv.fr/')" },
        { label: '🌐 Site Département du Gard ↗', fn: "nemaOpenExternal('https://www.gard.fr/')" }
      ]
    },
    {
      id: 'elections_demarches',
      badge: '✓ Source officielle',
      exactPhrases: ['carte d identite', 'renouveler passeport', 'liste electorale', 'procuration electorale', 'acte de naissance'],
      keywords: ['election', 'elections', 'liste electorale', 'procuration electorale', 'cni', 'carte identite', 'passeport', 'etat civil', 'naissance', 'mariage', 'pacs', 'recensement', 'ants', 'titre sejour'],
      title: 'CNI, Passeport, État civil & Listes électorales',
      answer: '• **CNI & Passeport** : 1) Pré-demande gratuite sur `passeport.ants.gouv.fr` → 2) Rendez-vous à l’Hôtel de Ville ou mairie annexe de Nîmes.\n• **Listes électorales** : inscription ou vérification en ligne sur `service-public.fr`.\n• **Procuration électorale (élections nationales/municipales)** : via `maprocuration.gouv.fr` (distincte du **Code Foyer** de l’appli).\n• **Actes d’état civil** (naissance, mariage, décès) : demande gratuite en ligne sur `service-public.fr`.',
      sources: [
        { label: 'ANTS — CNI / Passeport', url: 'https://passeport.ants.gouv.fr/' },
        { label: 'Service-Public — Élections', url: 'https://www.service-public.fr/particuliers/vosdroits/N47' },
        { label: 'MaProcuration.gouv.fr', url: 'https://www.maprocuration.gouv.fr/' }
      ],
      actions: [
        { label: '🪪 Pré-demande ANTS ↗', fn: "nemaOpenExternal('https://passeport.ants.gouv.fr/')" },
        { label: '🗳️ MaProcuration.gouv.fr ↗', fn: "nemaOpenExternal('https://www.maprocuration.gouv.fr/')" }
      ]
    },
    {
      id: 'urbanisme_abf',
      badge: '✓ Source officielle',
      exactPhrases: ['permis de construire', 'declaration prealable', 'secteur sauvegarde', 'architecte des batiments de france'],
      keywords: ['plu', 'urbanisme', 'permis construire', 'declaration prealable', 'travaux maison', 'abf', 'secteur sauvegarde', 'batiments france', 'facade', 'patrimoine'],
      title: 'Urbanisme, PLU, Travaux & Secteur sauvegardé (ABF)',
      answer: '• **Déclaration préalable / Permis de construire** : vérifiez le zonage du **PLU de Nîmes** et déposez votre dossier en ligne via le guichet urbanisme de `nimes.fr`.\n• **Centre historique (Écusson) & abords des monuments (Arènes, Maison Carrée)** : avis obligatoire de l’**Architecte des Bâtiments de France (ABF)** (matériaux compatibles, dispositifs réversibles).',
      sources: [
        { label: 'Service-Public — Urbanisme', url: 'https://www.service-public.fr/particuliers/vosdroits/N319' },
        { label: 'Ville de Nîmes', url: 'https://www.nimes.fr/accueil' }
      ],
      actions: [
        { label: '📐 Guide Urbanisme officiel ↗', fn: "nemaOpenExternal('https://www.service-public.fr/particuliers/vosdroits/N319')" }
      ]
    },
    {
      id: 'inondations_meteo',
      badge: '✓ Source officielle',
      exactPhrases: ['episode cevenol', 'dispositif alabri', 'aide inondation', 'vigicrues gard'],
      keywords: ['inondation', 'inondations', 'cevenol', 'vigicrues', 'meteo', 'pluie', 'cadereau', 'cadereaux', 'alabri', 'batardeau', 'crue'],
      title: 'Épisodes cévenols, Vigilance & Aides ALABRI (jusqu’à 80 %)',
      answer: '• **Réflexes en cas d’épisode cévenol** : ne prenez pas la voiture, évitez les parkings souterrains/sous-sols, montez à l’étage et consultez **Météo-France Gard** & **Vigicrues**.\n• **Dispositif ALABRI (Nîmes Métropole)** : diagnostic gratuit de votre logement + aides jusqu’à **80 %** pour batardeaux, clapets anti-retour ou pièces refuges.',
      sources: [
        { label: 'Vigilance Météo Gard', url: 'https://vigilance.meteofrance.fr/fr/gard' },
        { label: 'Vigicrues', url: 'https://www.vigicrues.gouv.fr/' },
        { label: 'Nîmes Métropole — ALABRI', url: 'https://www.nimes-metropole.fr/plan-du-site' }
      ],
      actions: [
        { label: '🌡️ Ouvrir Canicule & Cévenole →', fn: "nemaDeepNavigate({ tab: 'feed', openCanicule: true })" },
        { label: '🌧️ Vigilance Météo Gard ↗', fn: "nemaOpenExternal('https://vigilance.meteofrance.fr/fr/gard')" }
      ]
    },
    {
      id: 'contre_pouvoirs_cada',
      badge: '✓ Source officielle',
      exactPhrases: ['contre pouvoirs', 'acces documents administratifs', 'defenseur des droits', 'droit de petition'],
      keywords: ['cada', 'document administratif', 'transparence', 'defenseur droits', 'conseil municipal', 'seance publique', 'petition', 'interpellation', 'contre pouvoir', 'controle citoyen', 'tirage sort'],
      title: 'Contre-pouvoirs citoyens, Transparence & Recours (CADA)',
      answer: '• **Séances du Conseil municipal** : publiques, avec délibérations et budgets consultables.\n• **CADA (Accès aux documents administratifs)** : tout citoyen peut demander un contrat, budget ou rapport public à la mairie ; recours gratuit auprès de la **CADA** en cas de refus.\n• **Droit de pétition locale** (art. L.1112-16 CGCT) : inscrire une question communale à l’ordre du jour.\n• **Défenseur des droits** : recours gratuit contre un litige de service public ou une discrimination.',
      sources: [
        { label: 'CADA — Accès documents', url: 'https://www.cada.fr/' },
        { label: 'Défenseur des droits', url: 'https://www.defenseurdesdroits.fr/' },
        { label: 'Vie-publique — Démocratie locale', url: 'https://www.vie-publique.fr/fiches/20183-comment-les-citoyens-peuvent-ils-participer-la-democratie-locale' }
      ],
      actions: [
        { label: '⚖️ Saisir / Consulter la CADA ↗', fn: "nemaOpenExternal('https://www.cada.fr/')" },
        { label: '🛡️ Défenseur des droits ↗', fn: "nemaOpenExternal('https://www.defenseurdesdroits.fr/')" }
      ]
    },
    {
      id: 'mobilite_gares',
      badge: '✓ Source officielle',
      exactPhrases: ['bus tango', 'ligne t5', 'gare pont du gard', 'location velo'],
      keywords: ['gare', 'sncf', 'ter', 'lio', 'pont gard', 'tango', 'bus', 'trambus', 't1', 't2', 't3', 't4', 't5', 'velo', 'nemovelo', 'velotango', 'abonnement bus'],
      title: 'Transports Tango, VéloTango & Gares SNCF (Centre / Pont-du-Gard)',
      answer: '• **Réseau Tango (Nîmes Métropole)** : lignes Tram’bus **T1 à T5** (dont T5 Vaunage–CHU–Gare et T4 Caissargues), bus de quartier et location **VéloTango / NemoVélo**.\n• **Trains & liO Occitanie** : **Gare Nîmes-Centre** (TER + TGV) et **Gare TGV Nîmes Pont-du-Gard** (navette TER).\n• **Arrêt dégradé ou panneau illisible ?** Envoyez un **⚡ Signalement 15s** (catégorie *Arrêt Tango*).',
      sources: [
        { label: 'Réseau Tango', url: 'https://www.tangobus.fr/' },
        { label: 'liO Trains Occitanie', url: 'https://www.lio-occitanie.fr/' }
      ],
      actions: [
        { label: '🚌 Voir Tango dans Ma Ville →', fn: "nemaDeepNavigate({ tab: 'maville', subTab: 'agglo', search: 'Tango' })" },
        { label: '🌐 Horaires & Tarifs Tango ↗', fn: "nemaOpenExternal('https://www.tangobus.fr/')" },
        { label: '🚆 Horaires Trains SNCF / liO ↗', fn: "nemaOpenExternal('https://www.sncf-connect.com/')" }
      ]
    },
    {
      id: 'carte_grise_permis',
      badge: '✓ Service Public · ANTS',
      exactPhrases: ['carte grise', 'permis de conduire', 'certificat immatriculation', 'points permis', 'vendre voiture'],
      keywords: ['carte grise', 'immatriculation', 'permis conduire', 'permis', 'points permis', 'voiture', 'vehicule', 'ants'],
      title: 'Carte grise & Permis de conduire (ANTS officiel)',
      answer: 'Toutes les démarches **carte grise** (achat, vente, changement d’adresse) et **permis de conduire** (perte, renouvellement, solde de points) se font **uniquement en ligne sur le site officiel de l’État (ANTS)** — évitez les sites privés payants.',
      sources: [
        { label: 'ANTS — Carte grise', url: 'https://immatriculation.ants.gouv.fr/' },
        { label: 'ANTS — Permis de conduire', url: 'https://permisdeconduire.ants.gouv.fr/' }
      ],
      actions: [
        { label: '🚗 Carte grise officielle (ANTS) ↗', fn: "nemaOpenExternal('https://immatriculation.ants.gouv.fr/')" },
        { label: '🪪 Permis de conduire (ANTS) ↗', fn: "nemaOpenExternal('https://permisdeconduire.ants.gouv.fr/')" }
      ]
    },
    {
      id: 'renovation_energie',
      badge: '✓ Service Public · France Rénov’',
      exactPhrases: ['renovation energetique', 'maprimerenov', 'aide isolation', 'pompe a chaleur', 'cheque energie'],
      keywords: ['renovation', 'isolation', 'maprimerenov', 'france renov', 'chauffage', 'pompe chaleur', 'dpe', 'energie', 'cheque energie', 'panneaux solaires'],
      title: 'Aides rénovation énergétique, isolation & Chèque énergie',
      answer: 'Pour isoler votre logement, changer de chauffage ou vérifier vos aides (**MaPrimeRénov’**, CEE, aides locales), contactez gratuitement un conseiller public **France Rénov’** (aucun démarchage commercial).',
      sources: [
        { label: 'France Rénov’ (Officiel)', url: 'https://france-renov.gouv.fr/' },
        { label: 'Chèque énergie', url: 'https://chequeenergie.gouv.fr/' }
      ],
      actions: [
        { label: '🏡 Simuler mes aides France Rénov’ ↗', fn: "nemaOpenExternal('https://france-renov.gouv.fr/')" },
        { label: '⚡ Vérifier mon Chèque énergie ↗', fn: "nemaOpenExternal('https://chequeenergie.gouv.fr/')" }
      ]
    },
    {
      id: 'conso_arnaque',
      badge: '✓ État · SignalConso & 17Cyber',
      priorityBoost: 18,
      exactPhrases: ['signaler une arnaque', 'arnaque en ligne', 'signaler arnaque', 'litige commercant', 'probleme livraison', 'fraude internet', 'escroquerie en ligne', '17cyber', 'signalconso'],
      keywords: ['arnaque', 'arnaques', 'litige', 'commercant', 'remboursement', 'livraison', 'signalconso', '17cyber', 'cyber', 'phishing', 'hameconnage', 'dgccrf', 'fraude', 'escroquerie', 'consommateur', 'demarchage'],
      title: 'Litige commerçant, arnaque ou problème conso (SignalConso / 17Cyber)',
      answer: 'En cas de problème avec une entreprise (achat, travaux, démarchage, livraison), signalez-le gratuitement sur **SignalConso** (Répression des Fraudes) ou sur **17Cyber** (assistance officielle Police/Gendarmerie pour les arnaques en ligne).',
      sources: [
        { label: 'SignalConso (DGCCRF)', url: 'https://signal.conso.gouv.fr/' },
        { label: '17Cyber — Arnaques en ligne', url: 'https://17cyber.gouv.fr/' }
      ],
      actions: [
        { label: '🛡️ Signaler sur SignalConso ↗', fn: "nemaOpenExternal('https://signal.conso.gouv.fr/')" },
        { label: '💻 Assistance 17Cyber ↗', fn: "nemaOpenExternal('https://17cyber.gouv.fr/')" }
      ]
    },
    {
      id: 'droit_travail',
      badge: '✓ État · Droit du travail',
      exactPhrases: ['droit du travail', 'rupture conventionnelle', 'conseil prud hommes', 'arret maladie salaire'],
      keywords: ['travail', 'salaire', 'licenciement', 'demission', 'rupture conventionnelle', 'prud hommes', 'conges payes', 'contrat travail', 'employeur', 'chomage'],
      title: 'Droit du travail, contrat, salaire & prud’hommes',
      answer: 'Le **Code du travail numérique** (Ministère du Travail) répond gratuitement à vos questions selon votre convention collective (préavis, indemnités, congés, licenciement) avec des simulateurs officiels.',
      sources: [
        { label: 'Code du travail numérique', url: 'https://code.travail.gouv.fr/' },
        { label: 'France Travail', url: 'https://www.francetravail.fr/' }
      ],
      actions: [
        { label: '💼 Ouvrir Code du travail numérique ↗', fn: "nemaOpenExternal('https://code.travail.gouv.fr/')" },
        { label: '🔎 Ouvrir France Travail ↗', fn: "nemaOpenExternal('https://www.francetravail.fr/')" }
      ]
    },
    {
      id: 'justice_plainte',
      badge: '✓ Ministère de la Justice',
      exactPhrases: ['porter plainte', 'aide juridictionnelle', 'avocat gratuit', 'pre plainte'],
      keywords: ['plainte', 'justice', 'avocat', 'tribunal', 'juridictionnelle', 'vol', 'agression', 'huissier', 'notaire', 'divorce', 'pension alimentaire'],
      title: 'Porter plainte, Justice & Aide juridictionnelle',
      answer: '• **Vol ou dégradation sans auteur connu** : gagnez du temps avec la **Pré-plainte en ligne** officielle avant votre rendez-vous au commissariat de Nîmes.\n• **Conseil juridique gratuit & aide juridictionnelle** : consultez **Justice.fr** (Maisons de la Justice et du Droit).',
      sources: [
        { label: 'Justice.fr (Officiel)', url: 'https://www.justice.fr/' },
        { label: 'Pré-plainte en ligne', url: 'https://www.pre-plainte-en-ligne.gouv.fr/' }
      ],
      actions: [
        { label: '⚖️ Portail Justice.fr ↗', fn: "nemaOpenExternal('https://www.justice.fr/')" },
        { label: '📝 Faire une Pré-plainte en ligne ↗', fn: "nemaOpenExternal('https://www.pre-plainte-en-ligne.gouv.fr/')" }
      ]
    },
    {
      id: 'logement_locataire',
      badge: '✓ Conseil Logement · ADIL',
      exactPhrases: ['depot de garantie', 'caution loyer', 'logement insalubre', 'expulsion locataire', 'preavis appartement'],
      keywords: ['locataire', 'proprietaire', 'loyer', 'caution', 'bail', 'preavis', 'insalubre', 'expulsion', 'adil', 'anil', 'copropriete', 'syndic'],
      title: 'Logement, Loyer, Caution & Droits Locataire / Propriétaire',
      answer: 'Pour tout litige de bail, caution non rendue, hausse de loyer ou logement dégradé, l’**ADIL du Gard** (réseau officiel ANIL) offre des **conseils juridiques gratuits et neutres**.',
      sources: [
        { label: 'ANIL — Droits logement', url: 'https://www.anil.org/' },
        { label: 'Service-Public — Logement', url: 'https://www.service-public.fr/particuliers/vosdroits/N350' }
      ],
      actions: [
        { label: '🏠 Conseils gratuits ANIL / ADIL ↗', fn: "nemaOpenExternal('https://www.anil.org/')" },
        { label: '🇫🇷 Fiches Logement Service-Public ↗', fn: "nemaOpenExternal('https://www.service-public.fr/particuliers/vosdroits/N350')" }
      ]
    },
    {
      id: 'retraite_info',
      badge: '✓ Service Public · Retraite',
      exactPhrases: ['calculer ma retraite', 'age de depart', 'trimestres retraite', 'pension retraite'],
      keywords: ['retraite', 'trimestres', 'pension', 'carsat', 'agirc', 'arrco', 'minimum vieillesse', 'aspa'],
      title: 'Retraite : trimestres, estimation & demande unique',
      answer: 'Le portail officiel **Info-Retraite** regroupe **tous vos régimes** en 1 seul compte (CARSAT, Agirc-Arrco, fonction publique) pour vérifier vos trimestres, simuler votre montant et demander votre retraite en une fois.',
      sources: [
        { label: 'Info-Retraite.fr (Officiel)', url: 'https://www.info-retraite.fr/' }
      ],
      actions: [
        { label: '🧾 Ouvrir Info-Retraite.fr ↗', fn: "nemaOpenExternal('https://www.info-retraite.fr/')" }
      ]
    },
    {
      id: 'voisinage_bruit',
      badge: '✓ Médiation & Recours',
      exactPhrases: ['tapage nocturne', 'bruit voisin', 'conflit voisinage', 'conciliateur de justice'],
      keywords: ['tapage', 'bruit', 'nuisance sonore', 'voisinage', 'conflit', 'mediation', 'conciliateur', 'haie', 'cloture', 'mitoyennete'],
      title: 'Bruit, tapage ou conflit de voisinage : les solutions',
      answer: '• **Tapage en cours (nuit ou jour intense)** : appelez le **17** ou la Police Municipale.\n• **Conflit durable** (haie, bruit répété, limite de terrain) : saisissez gratuitement un **Conciliateur de Justice** (permanences à Nîmes) avant toute procédure judiciaire.',
      sources: [
        { label: 'Conciliateurs de Justice', url: 'https://www.conciliateurs.fr/' },
        { label: 'Service-Public — Bruit & voisinage', url: 'https://www.service-public.fr/particuliers/vosdroits/F612' }
      ],
      actions: [
        { label: '🤝 Trouver un Conciliateur gratuit ↗', fn: "nemaOpenExternal('https://www.conciliateurs.fr/')" },
        { label: '🇫🇷 Règles bruit Service-Public ↗', fn: "nemaOpenExternal('https://www.service-public.fr/particuliers/vosdroits/F612')" }
      ]
    },
    {
      id: 'animaux_spa',
      badge: '✓ Animaux · I-CAD & SPA',
      exactPhrases: ['chien perdu', 'chat perdu', 'animal blesse', 'spa nimes'],
      keywords: ['chien', 'chat', 'animal', 'animaux', 'perdu', 'trouve', 'spa', 'fourriere', 'puce', 'icad', 'maltraitance'],
      title: 'Animal perdu, trouvé ou en détresse à Nîmes',
      answer: '• **Animal perdu / trouvé** : déclarez-le immédiatement sur **I-CAD** (fichier national officiel) et faites lire sa puce gratuitement chez n’importe quel vétérinaire.\n• **Adoption / refuge local** : contactez la **SPA de Nîmes / Gard**.',
      sources: [
        { label: 'I-CAD — Fichier national', url: 'https://www.i-cad.fr/' },
        { label: 'La SPA — Refuges', url: 'https://www.la-spa.fr/' }
      ],
      actions: [
        { label: '🐾 Déclarer sur I-CAD ↗', fn: "nemaOpenExternal('https://www.i-cad.fr/')" },
        { label: '🐶 Site officiel de la SPA ↗', fn: "nemaOpenExternal('https://www.la-spa.fr/')" }
      ]
    },
    {
      id: 'entreprise_urssaf',
      badge: '✓ État · Entreprises',
      exactPhrases: ['creer entreprise', 'auto entrepreneur', 'micro entreprise', 'guichet unique inpi'],
      keywords: ['entreprise', 'auto entrepreneur', 'micro entreprise', 'urssaf', 'siret', 'inpi', 'kbis', 'commercant', 'artisan', 'freelance'],
      title: 'Créer son entreprise / Micro-entreprise (URSSAF & INPI)',
      answer: 'La création d’entreprise ou de micro-entreprise est **gratuite** sur les portails officiels de l’État : **Autoentrepreneur.urssaf.fr** et le **Guichet Unique INPI** (évitez les intermédiaires payants).',
      sources: [
        { label: 'Autoentrepreneur URSSAF', url: 'https://www.autoentrepreneur.urssaf.fr/' },
        { label: 'Guichet Unique INPI', url: 'https://procedures.inpi.fr/' }
      ],
      actions: [
        { label: '🚀 Portail Auto-Entrepreneur URSSAF ↗', fn: "nemaOpenExternal('https://www.autoentrepreneur.urssaf.fr/')" },
        { label: '🏢 Guichet Unique INPI ↗', fn: "nemaOpenExternal('https://procedures.inpi.fr/')" }
      ]
    },
    {
      id: 'etudiants_crous',
      badge: '✓ Étudiants · CROUS',
      exactPhrases: ['bourse etudiante', 'logement crous', 'universite nimes', 'parcoursup'],
      keywords: ['etudiant', 'etudiants', 'bourse', 'crous', 'universite', 'unimes', 'vauban', 'parcoursup', 'dse', 'logement etudiant'],
      title: 'Étudiants à Nîmes (Unîmes), Bourses & Logement CROUS',
      answer: '• **Bourses sur critères sociaux & logements CROUS** : demande unique sur **MesServices.etudiant.gouv.fr**.\n• **Université de Nîmes (sites Vauban, Hoche, Carmes)** : inscriptions et vie étudiante sur **unimes.fr**.',
      sources: [
        { label: 'MesServices Étudiant (CROUS)', url: 'https://www.messervices.etudiant.gouv.fr/' },
        { label: 'Université de Nîmes', url: 'https://www.unimes.fr/' }
      ],
      actions: [
        { label: '🎓 Portail CROUS / Bourses ↗', fn: "nemaOpenExternal('https://www.messervices.etudiant.gouv.fr/')" },
        { label: '🏛️ Site Université de Nîmes ↗', fn: "nemaOpenExternal('https://www.unimes.fr/')" }
      ]
    },
    {
      id: 'ivg_grossesse_planning',
      badge: '✓ Santé · Info officielle & confidentielle',
      priorityBoost: 22,
      exactPhrases: ['comment avorter', 'interruption volontaire de grossesse', 'planning familial', 'pilule du lendemain', 'je suis enceinte', 'test de grossesse'],
      keywords: ['ivg', 'avorter', 'avortement', 'enceinte', 'grossesse', 'contraception', 'planning familial', 'pilule lendemain', 'sage femme', 'gynecologue', 'maternite'],
      title: 'IVG, Grossesse, Contraception & Planning Familial (Anonyme & Gratuit)',
      answer: 'En France, l’**IVG (avortement)** est un droit légal (jusqu’à 14 semaines de grossesse), **100 % prise en charge et sans avance de frais** par l’Assurance Maladie (y compris de façon **anonyme** pour les mineures).\n\n• **Numéro vert national (anonyme & gratuit)** : **0 800 08 11 11** *(Sexualités · Contraception · IVG)*.\n• **À Nîmes / Gard** : le **Planning Familial du Gard**, votre médecin, une sage-femme ou le **CHU Carémeau** accompagnent sans jugement.\n• **Si poursuite de grossesse** : déclaration et suivi sur **Ameli.fr** et aides familiales sur **CAF.fr**.',
      sources: [
        { label: 'ivg.gouv.fr (Ministère de la Santé)', url: 'https://ivg.gouv.fr/' },
        { label: 'Le Planning Familial', url: 'https://www.planning-familial.org/fr' },
        { label: 'Ameli — IVG & Maternité', url: 'https://www.ameli.fr/assure/sante/themes/ivg' },
        { label: 'CAF — Aides famille & naissance', url: 'https://www.caf.fr/' }
      ],
      actions: [
        { label: '🩺 Site officiel ivg.gouv.fr ↗', fn: "nemaOpenExternal('https://ivg.gouv.fr/')" },
        { label: '🤝 Le Planning Familial ↗', fn: "nemaOpenExternal('https://www.planning-familial.org/fr')" },
        { label: '💙 Infos prise en charge Ameli ↗', fn: "nemaOpenExternal('https://www.ameli.fr/assure/sante/themes/ivg')" },
        { label: '👨‍👩‍👧 Aides CAF ↗', fn: "nemaOpenExternal('https://www.caf.fr/')" }
      ]
    },
    {
      id: 'sante_ecoute_aide',
      badge: '✓ Écoute & Soutien · Gratuit 24h/24',
      priorityBoost: 20,
      exactPhrases: ['idees noires', 'envie de mourir', 'violences conjugales', 'enfant en danger', 'besoin de parler', 'soutien psychologique'],
      keywords: ['depression', 'deprime', 'anxiete', 'suicide', 'psychologue', 'mon soutien psy', 'violence', 'harcelement', 'addiction', 'alcool', 'drogue', 'solitude'],
      title: 'Écoute, Soutien psychologique & Numéros d’aide gratuits',
      answer: 'Vous n’êtes pas seul(e) — des professionnels répondent gratuitement et anonymement :\n• **3114** : prévention suicide et détresse psychologique (**24h/24, 7j/7**).\n• **3919** : Violences Femmes Info (anonyme, 24h/24).\n• **119** : Allô Enfance en Danger (24h/24).\n• **Mon Soutien Psy (Ameli)** : jusqu’à **12 séances par an remboursées** chez un psychologue partenaire.',
      sources: [
        { label: '3114.fr (Numéro national)', url: 'https://3114.fr/' },
        { label: 'Ameli — Mon Soutien Psy', url: 'https://www.ameli.fr/assure/remboursements/rembourse/remboursement-seance-psychologue-mon-soutien-psy' },
        { label: 'Arrêtons les violences (gouv.fr)', url: 'https://arretonslesviolences.gouv.fr/' }
      ],
      actions: [
        { label: '📞 Infos 3114 (24h/24) ↗', fn: "nemaOpenExternal('https://3114.fr/')" },
        { label: '💙 Mon Soutien Psy (Ameli) ↗', fn: "nemaOpenExternal('https://www.ameli.fr/assure/remboursements/rembourse/remboursement-seance-psychologue-mon-soutien-psy')" }
      ]
    }
  ];

  // ===========================================================================
  // MOTEUR DE SCORING SÉMANTIQUE + RECHERCHE UNIVERSELLE EN DIRECT DANS L'APPLI
  // ===========================================================================
  function scoreKnowledgeEntry(normQuery, meaningfulTokens, expandedTokens, entry) {
    let score = 0;

    // 1. Correspondance exacte de syntagme / expression clé (très haute précision)
    (entry.exactPhrases || []).forEach(phrase => {
      const np = normalizeFr(phrase);
      if (np && normQuery.includes(np)) score += 28;
    });

    // 2. Correspondance de mots-clés (exact + multi-mots + flou/racine, sans double-comptage d'un mot partiel)
    const matchedKws = new Set();
    const countedPartialTokens = new Set();
    (entry.keywords || []).forEach(kw => {
      const nkw = normalizeFr(kw);
      if (!nkw) return;
      if (nkw.includes(' ')) {
        if (normQuery.includes(nkw)) {
          score += 18;
          matchedKws.add(nkw);
        } else {
          const parts = tokenizeMeaningful(nkw);
          if (parts.length > 0) {
            const partHits = parts.filter(p => expandedTokens.some(qt => fuzzyTokenMatch(qt, p) >= 0.8));
            if (partHits.length === parts.length) {
              score += 14;
              matchedKws.add(nkw);
            } else if (partHits.length > 0) {
              partHits.forEach(ph => {
                if (!countedPartialTokens.has(ph)) {
                  countedPartialTokens.add(ph);
                  score += 2;
                }
              });
            }
          }
        }
      } else {
        let bestSim = 0;
        meaningfulTokens.forEach(qt => { bestSim = Math.max(bestSim, fuzzyTokenMatch(qt, nkw)); });
        if (bestSim >= 0.95) { score += 11; matchedKws.add(nkw); }
        else if (bestSim >= 0.78) { score += 8; matchedKws.add(nkw); }
        else {
          expandedTokens.forEach(et => {
            if (fuzzyTokenMatch(et, nkw) >= 0.92) score += 4;
          });
        }
      }
    });

    // 3. Correspondance dans le titre & le contenu réel de la fiche (auto-indexation)
    const titleTokens = tokenizeMeaningful(normalizeFr(entry.title || ''));
    const bodyStr = typeof entry.answerFn === 'function' ? entry.answerFn() : (entry.answer || '');
    const normBody = normalizeFr(bodyStr);

    meaningfulTokens.forEach(qt => {
      if (qt.length < 3) return;
      if (titleTokens.some(tt => fuzzyTokenMatch(qt, tt) >= 0.82)) score += 5;
      else if (normBody.includes(qt)) score += 2;
    });

    // 4. Règle anti-détournement : app_overview ne doit JAMAIS gagner si l'utilisateur mentionne un sujet précis
    if (entry.isOverview) {
      const overviewWords = new Set(['appli', 'application', 'site', 'plateforme', 'onglets', 'onglet', 'menu', 'guide', 'mode', 'emploi', 'presentation', 'nouveautes', 'decouvrir', 'fonctionnement']);
      const specificTokens = meaningfulTokens.filter(t => !overviewWords.has(t));
      if (specificTokens.length > 0) {
        score = Math.min(score, 3); // Ne peut pas écraser une question précise
      }
    }

    if (entry.priorityBoost && score >= 10) score += entry.priorityBoost;
    return score;
  }

  // Recherche en direct dans TOUTES les données vivantes de l'appli (projets, quartiers, Ma Ville, budget, chantiers, rencontres)
  function searchLiveAppData(normQuery, meaningfulTokens) {
    const results = [];
    if (meaningfulTokens.length === 0) return results;

    // A. Quartier précis demandé (ex. "Que se passe-t-il à Pissevin ?", "Projets Écusson")
    QUARTERS.forEach(q => {
      const qTokens = tokenizeMeaningful(normalizeFr(`${q.short} ${q.full} ${q.key}`));
      const hit = meaningfulTokens.some(t => t.length >= 4 && qTokens.some(qt => fuzzyTokenMatch(t, qt) >= 0.85));
      if (hit && meaningfulTokens.length <= 5 && !/(estime|combien|prix|cout|signal|fuite|code foyer)/.test(normQuery)) {
        const qPosts = (state.posts || []).filter(p => p.territoryKey === q.key);
        const qBudgets = (state.budgetProjects || []).filter(p => p.territoryKey === q.key);
        const qWorks = (state.ongoingProjects || []).filter(p => p.territoryKey === q.key);
        const qEvents = (state.events || []).filter(e => e.territoryKey === q.key);
        const lines = [];
        if (qPosts.length) lines.push(`**Projets citoyens (${qPosts.length}) :**\n` + qPosts.map(p => `• ${p.title} (${p.cost} · ${p.support} soutiens)`).join('\n'));
        if (qBudgets.length) lines.push(`**Au Budget Participatif (${qBudgets.length}) :**\n` + qBudgets.map(p => `• ${p.title} (${formatEuro(p.cost)})`).join('\n'));
        if (qWorks.length) lines.push(`**Chantiers en cours (${qWorks.length}) :**\n` + qWorks.map(p => `• ${p.title} — ${p.progress} % (${p.stage})`).join('\n'));
        if (qEvents.length) lines.push(`**Rencontres Maire :**\n` + qEvents.map(e => `• ${e.title} (${e.date})`).join('\n'));
        results.push({
          score: 16,
          badge: `📍 En direct · ${q.short}`,
          title: `Tout ce qui bouge dans « ${q.full} »`,
          text: lines.length ? lines.join('\n\n') : `Aucun projet spécifique n’est encore publié pour **${q.short}** — soyez le premier à proposer une idée ou un signalement !`,
          actions: [
            { label: `📍 Filtrer Quartiers sur ${q.short} →`, fn: `nemaDeepNavigate({ tab: 'feed', quarter: '${q.key}', spotlightMsg: 'Filtré sur ${q.short.replace(/'/g, "\\'")}' })` },
            { label: '💡 Proposer une idée ici', fn: "nemaDeepNavigate({ tab: 'studio', subTab: 'idea' })" }
          ],
          sources: []
        });
      }
    });

    // B. Projets citoyens vivants (state.posts — inclut ceux ajoutés par citoyens/admin)
    (state.posts || []).forEach(p => {
      const textNorm = normalizeFr(`${p.title} ${p.summary} ${p.theme} ${p.author}`);
      const postTokens = tokenizeMeaningful(textNorm);
      let s = 0;
      meaningfulTokens.forEach(t => {
        if (t.length < 3) return;
        if (postTokens.some(pt => fuzzyTokenMatch(t, pt) >= 0.85)) s += (normalizeFr(p.title).includes(t) ? 7 : 4);
      });
      if (s >= 10) {
        const q = getQuarter(p.territoryKey);
        const crew = typeof getCrewCount === 'function' ? getCrewCount(p.id) : 8;
        results.push({
          score: s,
          badge: '📍 Projet citoyen en direct',
          title: p.title,
          text: `**Quartier :** ${q.full} · **Coût :** ${p.cost} (${p.competence})\n\n${p.summary}\n\n• **Soutiens :** ${p.support} · **Équipage Citoyen :** ${crew} volontaires\n• **Impact vivant :** ${p.livingImpact}`,
          actions: [
            { label: '🏛️ Voir Projection Avant/Après →', fn: `nemaDeepNavigate({ openModal: 'beforeAfter', postId: ${p.id} })` },
            { label: '💬 Ouvrir le Débat & Équipage', fn: `nemaDeepNavigate({ openModal: 'postDetail', postId: ${p.id} })` }
          ],
          sources: []
        });
      }
    });

    // C. Fiches Ma Ville (CITY_DIRECTORY — inclut lieux précis : Paloma, Nemausa, Espeisses, Simone Veil, Maison Carrée...)
    (CITY_DIRECTORY || []).forEach(item => {
      const titleNorm = normalizeFr(item.title);
      const fullTokens = tokenizeMeaningful(normalizeFr(`${item.title} ${item.desc} ${item.badge} ${item.practical}`));
      let s = 0;
      meaningfulTokens.forEach(t => {
        if (t.length < 3) return;
        if (fullTokens.some(ft => fuzzyTokenMatch(t, ft) >= 0.84)) s += (titleNorm.includes(t) ? 9 : 4);
      });
      if (s >= 9) {
        const catObj = CITY_CATEGORIES.find(c => c.key === item.cat) || { icon: '🏛️', label: 'Ma Ville' };
        const shortSearch = item.title.split(/[—:(]/)[0].trim().slice(0, 22).replace(/'/g, "\\'");
        results.push({
          score: s,
          badge: `✓ Ma Ville · ${catObj.label}`,
          title: item.title,
          text: `${item.desc}\n\nℹ️ **Infos pratiques :** ${item.practical}`,
          sources: [{ label: item.sourceLabel, url: item.url }],
          actions: [
            { label: `${catObj.icon} Voir dans Ma Ville →`, fn: `nemaDeepNavigate({ tab: 'maville', subTab: '${item.cat}', search: '${shortSearch}', spotlightMsg: 'Fiche affichée dans Ma Ville' })` },
            { label: `🌐 Ouvrir ${item.sourceLabel} ↗`, fn: `nemaOpenExternal('${item.url}')` }
          ]
        });
      }
    });

    // D. Projets du Budget Participatif (1,5 M€) & Chantiers en cours
    (state.budgetProjects || []).forEach(bp => {
      const bpTokens = tokenizeMeaningful(normalizeFr(`${bp.title} ${bp.desc} ${bp.domain}`));
      let s = 0;
      meaningfulTokens.forEach(t => {
        if (t.length >= 3 && bpTokens.some(bt => fuzzyTokenMatch(t, bt) >= 0.85)) s += (normalizeFr(bp.title).includes(t) ? 7 : 4);
      });
      if (s >= 10) {
        results.push({
          score: s,
          badge: '🗳️ Projet au Budget 1,5 M€',
          title: bp.title,
          text: `${bp.desc}\n\n• **Coût :** ${formatEuro(bp.cost)} (${bp.competence})\n• **Score Vivant :** ${bp.livingScore} · **${bp.votes} voix**`,
          actions: [
            { label: '🗳️ Voir dans Budget (1,5 M€) →', fn: "nemaDeepNavigate({ tab: 'budget', subTab: 'vote', spotlightMsg: 'Retrouvez ce projet dans votre panier 1,5 M€' })" }
          ],
          sources: []
        });
      }
    });

    return results.sort((a, b) => b.score - a.score);
  }

  // ===========================================================================
  // COMMANDES DIRECTES & QUESTIONS DE SUIVI CONTEXTUELLES
  // ===========================================================================
  function tryFollowUpQuestion(normQuery, meaningfulTokens) {
    if (!nemaContext.lastEntryId) return null;
    const isShortFollowUp = meaningfulTokens.length <= 3 && /^(et |mais |c est |ou |comment |ouvre|ouvrir|y aller|vas y|le lien|lien|gratuit|combien|plus|detail|autre)/.test(normQuery);
    if (!isShortFollowUp) return null;

    if (/(ouvre|ouvrir|y aller|emmene|redirige|vas y|montre|lien)/.test(normQuery) && nemaContext.lastActions.length) {
      return {
        badge: '⚡ Suivi direct Néma',
        text: `Voici l’accès direct en 1 clic concernant **${nemaContext.lastTitle}** :`,
        actions: nemaContext.lastActions,
        sources: nemaContext.lastSources
      };
    }
    if (/(ou |trouv|page|onglet)/.test(normQuery) && nemaContext.lastFollowUps.where) {
      return {
        badge: '🎯 Précision Néma',
        text: nemaContext.lastFollowUps.where,
        actions: nemaContext.lastActions,
        sources: nemaContext.lastSources
      };
    }
    if (/(obten|avoir|recevoir|demander)/.test(normQuery) && nemaContext.lastFollowUps.obtain) {
      return {
        badge: '🎯 Précision Néma',
        text: nemaContext.lastFollowUps.obtain,
        actions: nemaContext.lastActions,
        sources: nemaContext.lastSources
      };
    }
    if (/(gratuit|payant|prix|combien|limite|fois)/.test(normQuery) && nemaContext.lastFollowUps.free) {
      return {
        badge: '🎯 Précision Néma',
        text: nemaContext.lastFollowUps.free,
        actions: nemaContext.lastActions,
        sources: nemaContext.lastSources
      };
    }
    return null;
  }

  function tryDirectCitizenCommand(normQuery) {
    if (/(tres grand|grossi|agrandi|plus gros|gros texte|grosse police)/.test(normQuery) && !normQuery.includes('comment')) {
      const target = normQuery.includes('tres') || normQuery.includes('malvoyant') ? 'xlarge' : 'large';
      setFontSize(target, false);
      return {
        badge: '⚡ Action exécutée',
        text: `C’est fait ! J’ai activé le mode **${target === 'xlarge' ? 'Très grand texte (Aa++)' : 'Grand texte (Aa+)'}**. Vous pouvez ajuster ou revenir en normal dans **♿ Confort & Accessibilité** en haut.`,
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
        text: 'Le mode **Contraste fort** est maintenant activé.',
        actions: [{ label: 'Désactiver le contraste', fn: 'toggleHighContrast()' }]
      };
    }
    if (/^(lis|lire)\s+(la\s+)?page/.test(normQuery)) {
      closeAiDrawer();
      readCurrentPageAloud();
      return { badge: '⚡ Action exécutée', text: 'Je lance la lecture vocale de la page affichée.' };
    }
    if (/^(ouvre|ouvrir|aller|va|affiche|emmene).*(code foyer|procuration)/.test(normQuery)) {
      nemaDeepNavigate({ tab: 'inclusion', subTab: 'procuration', focusId: 'procCode', spotlightMsg: 'Saisissez le Code Foyer ici' });
      return { badge: '⚡ Redirection 1 clic', text: 'Je vous ai redirigé directement vers **Accès → Procuration** (champ **Code Foyer** prêt).' };
    }
    if (/^(ouvre|ouvrir|aller|va|affiche).*(100|impot)/.test(normQuery)) {
      nemaDeepNavigate({ tab: 'budget', subTab: '100euros', spotlightMsg: 'Simulateur Mes 100 € d’impôts ouvert' });
      return { badge: '⚡ Redirection 1 clic', text: 'J’ouvre le simulateur **Mes 100 € d’impôts**.' };
    }
    if (/^(ouvre|ouvrir|aller|va|affiche).*(admin|support pro)/.test(normQuery)) {
      nemaDeepNavigate({ openModal: 'admin' });
      return { badge: '⚡ Redirection 1 clic', text: 'Ouverture de **Néma Support Pro (Admin)**.' };
    }
    if (/^(lance|demarre).*(demo|visite)/.test(normQuery)) {
      closeAiDrawer();
      startDemoTour();
      return { badge: '⚡ Action exécutée', text: 'Visite guidée lancée !' };
    }
    if (/^(ouvre|ouvrir|affiche|faire|je veux|signaler|signalement)/.test(normQuery) && /(signalement|signaler)/.test(normQuery)) {
      return { triggerSignalCard: true };
    }
    if (/^(ouvre|ouvrir|affiche|voir).*(canicule|cevenol|ilots? frais)/.test(normQuery)) {
      nemaDeepNavigate({ tab: 'feed', openCanicule: true, spotlightMsg: 'Bandeau Canicule, Cévenole & Entraide déplié' });
      return { badge: '⚡ Redirection 1 clic', text: 'J’ai déplié le bandeau **🌡️ Canicule, Cévenole & Entraide** en haut de l’accueil.' };
    }
    if (/^(ouvre|ouvrir|demande|demander|j ai besoin|besoin).*(coup de pouce|service)/.test(normQuery)) {
      nemaDeepNavigate({ openModal: 'helpRequest' });
      return { badge: '⚡ Redirection 1 clic', text: 'J’ouvre **🙋 Besoin d’un coup de pouce** pour demander un service dans votre quartier.' };
    }
    if (/^(ouvre|ouvrir|rejoindre|aider).*(entraide|voisin)/.test(normQuery)) {
      nemaDeepNavigate({ openModal: 'entraide' });
      return { badge: '⚡ Redirection 1 clic', text: 'J’ouvre **🤝 Entraide Voisins**.' };
    }
    return null;
  }

  // ===========================================================================
  // 1a. MOTEUR DE SOURCES EXTERNES FIABLES EN DIRECT (SANS CLÉ API · TEMPS RÉEL)
  //     1. Météo Nîmes en direct (Open-Meteo + Météo-France Gard)
  //     2. Annuaire officiel de l'État à Nîmes (api-lannuaire.service-public.fr)
  //     3. Géocodage officiel adresses Nîmes (api-adresse.data.gouv.fr)
  //     4. Encyclopédie Wikipédia FR en direct (fr.wikipedia.org)
  // ===========================================================================
  async function fetchJsonWithTimeout(url, timeoutMs) {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs || 4500) : null;
    try {
      const res = await fetch(url, ctrl ? { signal: ctrl.signal } : undefined);
      if (timer) clearTimeout(timer);
      if (!res.ok) return null;
      return await res.json();
    } catch (e) {
      if (timer) clearTimeout(timer);
      return null;
    }
  }

  function safeJsonParse(raw, fallback) {
    if (typeof raw !== 'string') return raw || fallback;
    try { return JSON.parse(raw); } catch (e) { return fallback; }
  }

  function decodeWmoWeather(code) {
    const c = Number(code);
    if (c === 0) return '☀️ Ciel dégagé';
    if (c <= 3) return '⛅ Partiellement nuageux';
    if (c <= 48) return '🌫️ Brouillard';
    if (c <= 57) return '🌦️ Bruine';
    if (c <= 67) return '🌧️ Pluie';
    if (c <= 77) return '❄️ Neige';
    if (c <= 82) return '🌧️ Averses';
    if (c >= 95) return '⛈️ Orage';
    return '🌤️ Temps variable';
  }

  async function fetchLiveNimesWeather() {
    const url = 'https://api.open-meteo.com/v1/forecast?latitude=43.8367&longitude=4.3601&current=temperature_2m,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Europe%2FParis&forecast_days=2';
    const d = await fetchJsonWithTimeout(url, 4200);
    if (!d || !d.current) return null;
    const curTemp = Math.round(d.current.temperature_2m);
    const curCond = decodeWmoWeather(d.current.weather_code);
    const wind = Math.round(d.current.wind_speed_10m || 0);
    let tomorrowTxt = '';
    if (d.daily && d.daily.temperature_2m_max && d.daily.temperature_2m_max.length >= 2) {
      const tMin = Math.round(d.daily.temperature_2m_min[1]);
      const tMax = Math.round(d.daily.temperature_2m_max[1]);
      const tRain = d.daily.precipitation_probability_max ? d.daily.precipitation_probability_max[1] : 0;
      const tCond = decodeWmoWeather(d.daily.weather_code[1]);
      tomorrowTxt = `\n• **Demain :** ${tCond} (${tMin} °C → ${tMax} °C · risque pluie ${tRain} %)`;
    }
    return {
      badge: '🌤️ Météo Nîmes en direct',
      title: 'Météo actuelle à Nîmes',
      text: `Voici la météo en direct à **Nîmes** :\n• **Maintenant :** ${curCond} · **${curTemp} °C** (vent ${wind} km/h)${tomorrowTxt}\n\nPour les alertes officielles (canicule ou épisode cévenol), consultez **Météo-France Gard** ci-dessous.`,
      sources: [
        { label: 'Météo-France Gard (Officiel)', url: 'https://vigilance.meteofrance.fr/fr/gard' },
        { label: 'Open-Meteo (Données temps réel)', url: 'https://open-meteo.com/' }
      ],
      actions: [
        { label: '🌡️ Vigilance Météo-France Gard ↗', fn: "nemaOpenExternal('https://vigilance.meteofrance.fr/fr/gard')" },
        { label: '🌿 Ouvrir Canicule & Îlots frais →', fn: "nemaDeepNavigate({ tab: 'feed', openCanicule: true })" }
      ]
    };
  }

  async function fetchServicePublicNimes(userText, norm) {
    const adminKeywords = [
      { test: /\b(prefecture|sous prefecture)\b/, term: 'préfecture' },
      { test: /\b(caf|allocations familiales)\b/, term: 'caf' },
      { test: /\b(cpam|assurance maladie|secu|securite sociale)\b/, term: 'cpam' },
      { test: /\b(impots|tresor public|finances publiques|sip|dgfip)\b/, term: 'finances publiques' },
      { test: /\b(france travail|pole emploi)\b/, term: 'france travail' },
      { test: /\b(commissariat|police nationale)\b/, term: 'commissariat' },
      { test: /\b(gendarmerie)\b/, term: 'gendarmerie' },
      { test: /\b(tribunal|palais de justice|cour d appel)\b/, term: 'tribunal' },
      { test: /\b(ccas)\b/, term: 'ccas' },
      { test: /\b(mdph|handicap)\b/, term: 'mdph' },
      { test: /\b(mission locale)\b/, term: 'mission locale' },
      { test: /\b(hotel de ville|mairie de nimes|mairie annexe|mairie)\b/, term: 'mairie' },
      { test: /\b(crous)\b/, term: 'crous' },
      { test: /\b(urssaf)\b/, term: 'urssaf' },
      { test: /\b(pmi|protection maternelle)\b/, term: 'pmi' },
      { test: /\b(maison france services|france services)\b/, term: 'france services' }
    ];

    const hit = adminKeywords.find(k => k.test.test(norm));
    if (!hit) return null;

    const where = encodeURIComponent(`search(nom,"${hit.term}") AND code_insee_commune="30189"`);
    let data = await fetchJsonWithTimeout(`https://api-lannuaire.service-public.fr/api/explore/v2.1/catalog/datasets/api-lannuaire-administration/records?where=${where}&limit=2`, 4500);
    if (!data || !data.results || !data.results.length) {
      const whereDept = encodeURIComponent(`search(nom,"${hit.term}") AND startswith(code_insee_commune,"30")`);
      data = await fetchJsonWithTimeout(`https://api-lannuaire.service-public.fr/api/explore/v2.1/catalog/datasets/api-lannuaire-administration/records?where=${whereDept}&limit=2`, 4500);
    }
    if (!data || !data.results || !data.results.length) return null;

    const r = data.results[0];
    const adrs = safeJsonParse(r.adresse, []);
    const tels = safeJsonParse(r.telephone, []);
    const sites = safeJsonParse(r.site_internet, []);
    const hours = safeJsonParse(r.plage_ouverture, []);

    const adrObj = Array.isArray(adrs) && adrs[0] ? adrs[0] : null;
    const adrStr = adrObj ? `${adrObj.numero_voie || ''} ${adrObj.code_postal || ''} ${adrObj.nom_commune || ''}`.trim() : '';
    const telStr = Array.isArray(tels) && tels[0] && tels[0].valeur ? tels[0].valeur : '';
    const siteUrl = Array.isArray(sites) && sites[0] && sites[0].valeur ? sites[0].valeur : '';
    const spUrl = r.url_service_public || 'https://lannuaire.service-public.fr/';

    let horaireStr = '';
    if (Array.isArray(hours) && hours[0]) {
      const h = hours[0];
      const d1 = h.valeur_heure_debut_1 ? h.valeur_heure_debut_1.slice(0, 5) : '';
      const f1 = h.valeur_heure_fin_1 ? h.valeur_heure_fin_1.slice(0, 5) : '';
      const d2 = h.valeur_heure_debut_2 ? h.valeur_heure_debut_2.slice(0, 5) : '';
      const f2 = h.valeur_heure_fin_2 ? h.valeur_heure_fin_2.slice(0, 5) : '';
      horaireStr = `${h.nom_jour_debut || ''}${h.nom_jour_fin && h.nom_jour_fin !== h.nom_jour_debut ? '–' + h.nom_jour_fin : ''} : ${d1}–${f1}${d2 && f2 ? ` et ${d2}–${f2}` : ''}`.trim();
    }

    const lines = [];
    if (adrStr) lines.push(`• **Adresse :** ${adrStr}`);
    if (telStr) lines.push(`• **Téléphone :** ${telStr}`);
    if (horaireStr) lines.push(`• **Horaires :** ${horaireStr}`);

    const actions = [
      { label: '🇫🇷 Fiche officielle Service-Public ↗', fn: `nemaOpenExternal('${spUrl.replace(/'/g, "\\'")}')` }
    ];
    if (siteUrl && /^https?:\/\//i.test(siteUrl)) {
      actions.push({ label: '🌐 Site officiel ↗', fn: `nemaOpenExternal('${siteUrl.replace(/'/g, "\\'")}')` });
    }
    if (adrStr) {
      const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(adrStr)}`;
      actions.push({ label: '📍 Voir sur la carte ↗', fn: `nemaOpenExternal('${mapUrl}')` });
    }

    return {
      badge: '🏛️ Annuaire officiel de l’État (Direct)',
      title: r.nom,
      text: `**${r.nom}**\n\n${lines.join('\n') || 'Fiche officielle trouvée dans l’annuaire Service-Public.'}`,
      sources: [{ label: 'Annuaire Service-Public.gouv.fr', url: spUrl }],
      actions
    };
  }

  async function fetchNimesAddress(userText, norm) {
    if (!/(ou se trouve|ou est|plan |carte |itineraire|adresse).*(rue|avenue|boulevard|place|impasse|chemin|allee|route)\b/.test(norm)) return null;
    const m = userText.match(/(rue|avenue|boulevard|place|impasse|chemin|allée|allee|route)\s+[^?!.]{3,50}/i);
    if (!m) return null;
    const street = m[0].trim();
    const url = `https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(street + ' Nîmes')}&limit=1`;
    const data = await fetchJsonWithTimeout(url, 4000);
    if (!data || !data.features || !data.features.length) return null;
    const feat = data.features[0];
    const label = feat.properties && feat.properties.label ? feat.properties.label : street;
    const coords = feat.geometry && feat.geometry.coordinates;
    const mapUrl = coords
      ? `https://www.openstreetmap.org/?mlat=${coords[1]}&mlon=${coords[0]}#map=17/${coords[1]}/${coords[0]}`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(label)}`;
    return {
      badge: '📍 Base Adresse Nationale (État)',
      title: label,
      text: `Adresse localisée dans la Base Adresse Nationale :\n**${label}**`,
      sources: [{ label: 'Base Adresse Nationale (data.gouv.fr)', url: 'https://adresse.data.gouv.fr/' }],
      actions: [
        { label: '🗺️ Ouvrir sur la carte ↗', fn: `nemaOpenExternal('${mapUrl}')` },
        { label: '⚡ Signaler un problème ici', fn: `startAiSignalementFlow({ location: '${label.replace(/'/g, "\\'")}' })` }
      ]
    };
  }

  async function fetchWikipediaFr(userText, norm) {
    // SÉCURITÉ ANTI-HORS-SUJET : ne JAMAIS lancer Wikipédia sur une question personnelle, médicale, pratique ("j'ai...", "comment faire...")
    if (/(^|\b)(j ai |je suis |je veux |je voudrais |mon |ma |mes |notre |amie? |copain|copine|enfant|enceinte|avorter|ivg|malade|douleur|symptome|medecin|medicament|comment faire|comment obtenir|comment demander|ou faire|puis je |peut on |ai je droit|a qui parler|m aider)\b/.test(norm)) {
      return null;
    }

    // Nettoyer la question pour extraire le sujet encyclopédique exact
    const cleaned = String(userText || '')
      .replace(/^(c['’ ]est quoi|qu['’ ]est[- ]ce que|qu['’ ]est[- ]ce qu['’ ]|qui a (construit|b[âa]ti|cr[ée][ée]|invent[ée]|fond[ée]|[ée]crit|peint|d[ée]couvert)|quand a [ée]t[ée] (construit[e]?|cr[ée][ée][e]?|fond[ée][e]?)|qui est|qui [ée]tait|qui a|quelle est la (date|hauteur|population|surface|d[ée]finition|capitale) de|quelle est|quel est|quels sont|quelles sont|comment fonctionne|comment marche|explique[- ]moi|parle[- ]moi de|dis[- ]moi|histoire de|origine de|d[ée]finition de|definition de)\s+/i, '')
      .replace(/^(le |la |les |l['’ ]|un |une |des |du |de la |d['’ ])/i, '')
      .replace(/[?!.]+$/g, '')
      .trim();
    const cleanedTokens = tokenizeMeaningful(normalizeFr(cleaned)).filter(t => t.length >= 4);
    if (cleaned.length < 3 || cleanedTokens.length === 0 || cleanedTokens.length > 5) return null;

    const nimesBias = /(maison carr|arenes|tour magne|jardins? de la fontaine|castellum|porte d auguste|pont du gard|crocodil|cevenol|garrigue|nimes)/.test(norm);
    const searchQuery = nimesBias && !/n[îi]mes/i.test(cleaned) ? `${cleaned} Nîmes` : cleaned;

    const searchUrl = `https://fr.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(searchQuery)}&format=json&origin=*&srlimit=3`;
    const sData = await fetchJsonWithTimeout(searchUrl, 4200);
    const hits = (sData && sData.query && sData.query.search) || [];
    if (!hits.length) return null;

    const normClean = normalizeFr(cleaned);
    const top = hits.find(h => normalizeFr(h.title) === normClean)
      || (nimesBias && hits.find(h => /n[îi]mes|gard/i.test((h.title || '') + ' ' + (h.snippet || ''))))
      || hits[0];
    if (!top || !top.title) return null;

    // CONTRÔLE DE PERTINENCE STRICT : au moins 1 mot-clé significatif de la question doit figurer dans le TITRE de l'article
    const titleTokens = tokenizeMeaningful(normalizeFr(top.title));
    const titleMatches = cleanedTokens.filter(qt => titleTokens.some(tt => fuzzyTokenMatch(qt, tt) >= 0.80));
    if (titleMatches.length === 0) return null;

    const sumUrl = `https://fr.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(top.title.replace(/ /g, '_'))}`;
    const summary = await fetchJsonWithTimeout(sumUrl, 4200);
    if (!summary || !summary.extract || summary.type === 'disambiguation') return null;

    // Garder 2-3 phrases courtes et lisibles (pas un mur de texte)
    const sentences = summary.extract.split(/(?<=[.!?])\s+/).slice(0, 3).join(' ');
    const pageUrl = (summary.content_urls && summary.content_urls.desktop && summary.content_urls.desktop.page) || `https://fr.wikipedia.org/wiki/${encodeURIComponent(top.title.replace(/ /g, '_'))}`;

    const encSp = encodeURIComponent(`site:service-public.fr ${cleaned}`);
    return {
      badge: '📚 Source fiable · Wikipédia FR (Direct)',
      title: summary.title || top.title,
      text: `**${summary.title || top.title}**\n\n${sentences}`,
      sources: [{ label: 'Wikipédia FR', url: pageUrl }],
      actions: [
        { label: '📚 Lire l’article complet ↗', fn: `nemaOpenExternal('${pageUrl.replace(/'/g, "\\'")}')` },
        { label: '🇫🇷 Chercher sur service-public.fr ↗', fn: `nemaOpenExternal('https://www.google.com/search?q=${encSp}')` }
      ]
    };
  }

  async function resolveLiveExternalSources(userText, norm, meaningfulTokens) {
    // 1. Météo en direct à Nîmes
    if (/(meteo|quel temps|fait il chaud|fait il froid|va t il pleuvoir|temperature|previsions? meteo)/.test(norm) && !/(alabri|inondation|cevenol)/.test(norm)) {
      const w = await fetchLiveNimesWeather();
      if (w) return w;
    }

    // 2. Adresse / coordonnées / horaires d'une administration officielle à Nîmes
    const asksContactOrPlace = /(adresse|horaire|horaires|telephone|numero|contact|ou est|ou se trouve|siege|agence|bureau|prefecture|commissariat|tribunal|cpam|caf|france travail|impots|mairie|ccas|mdph|urssaf|crous|gendarmerie)/.test(norm);
    if (asksContactOrPlace) {
      const sp = await fetchServicePublicNimes(userText, norm);
      if (sp) return sp;
    }

    // 3. Localisation d'une rue / avenue / place à Nîmes
    const addr = await fetchNimesAddress(userText, norm);
    if (addr) return addr;

    // 4. Recherche encyclopédique en direct (Wikipédia FR) UNIQUEMENT pour les questions factuelles/culturelles courtes (sécurisée par contrôle strict du titre)
    if (meaningfulTokens.length >= 1 && meaningfulTokens.length <= 5) {
      const wiki = await fetchWikipediaFr(userText, norm);
      if (wiki) return wiki;
    }

    return null;
  }

  // Constructeur universel de solutions externes fiables (garantit ZÉRO impasse, même hors ligne ou sujet ultra-spécifique)
  function buildSmartSolutionFallback(userText, normQuery, partialScored, liveResults) {
    const qClean = String(userText || '').trim();
    const encNimes = encodeURIComponent(`site:nimes.fr ${qClean}`);
    const encAgglo = encodeURIComponent(`site:nimes-metropole.fr ${qClean}`);
    const encServPub = encodeURIComponent(`site:service-public.fr ${qClean}`);
    const encLegi = encodeURIComponent(`site:legifrance.gouv.fr ${qClean}`);
    const encAmeli = encodeURIComponent(`site:ameli.fr ${qClean}`);
    const encSante = encodeURIComponent(`site:sante.fr ${qClean}`);
    const encWeb = encodeURIComponent(`${qClean} site officiel france`);

    const isHealthTopic = /(sante|medecin|hopital|clinique|dentiste|pharmacie|mal |maladie|douleur|symptome|vaccin|enceinte|grossesse|ivg|avort|contracept|ordonnance|ameli|mutuelle|secu|soins|psy|depress)/.test(normQuery);
    const isAggloTopic = /(tango|bus|eau|dechet|decheterie|compost|inondation|alabri|cadereau|nemausa|paloma|agglo|metropole|commune)/.test(normQuery);
    const isLegalTopic = /(loi|code |article |recours|amende|tribunal|avocat|justice|contrat|droit|bail|loyer|caution|adopter|adoption|succession|heritage|mariage|divorce|garde enfant|pension)/.test(normQuery);
    const isStateTopic = /(impot|caf|apl|rsa|passeport|cni|sejour|carte grise|permis|ameli|cpam|retraite|logement|allocation|bourse|urssaf|demarche|papier|attestation|aide|subvention)/.test(normQuery);
    const isLocalNimesTopic = /(nimes|nimois|gard|ecusson|pissevin|costieres|garrigue|vauban|arenes|mairie|quartier|stationnement|marche)/.test(normQuery);

    const actions = [];
    const sources = [];

    if (liveResults.length && liveResults[0].score >= 10) {
      actions.push(...(liveResults[0].actions || []).slice(0, 1));
    }

    if (isHealthTopic) {
      actions.push({ label: '💙 Chercher sur Ameli.fr ↗', fn: `nemaOpenExternal('https://www.google.com/search?q=${encAmeli}')` });
      actions.push({ label: '🩺 Chercher sur Santé.fr ↗', fn: `nemaOpenExternal('https://www.google.com/search?q=${encSante}')` });
      sources.push({ label: 'Ameli.fr (Assurance Maladie)', url: `https://www.google.com/search?q=${encAmeli}` });
      sources.push({ label: 'Santé.fr (Service Public)', url: `https://www.google.com/search?q=${encSante}` });
    }
    if (isLegalTopic) {
      actions.push({ label: '⚖️ Chercher sur Légifrance ↗', fn: `nemaOpenExternal('https://www.google.com/search?q=${encLegi}')` });
      sources.push({ label: 'Légifrance.gouv.fr', url: `https://www.google.com/search?q=${encLegi}` });
    }
    if (isStateTopic || isLegalTopic || !isLocalNimesTopic) {
      actions.push({ label: '🇫🇷 Chercher sur Service-Public.fr ↗', fn: `nemaOpenExternal('https://www.google.com/search?q=${encServPub}')` });
      sources.push({ label: 'Service-Public.fr', url: `https://www.google.com/search?q=${encServPub}` });
    }
    if (isAggloTopic) {
      actions.push({ label: '🚌 Chercher sur Nîmes Métropole ↗', fn: `nemaOpenExternal('https://www.google.com/search?q=${encAgglo}')` });
      sources.push({ label: 'Nîmes Métropole', url: `https://www.google.com/search?q=${encAgglo}` });
    } else if (isLocalNimesTopic) {
      actions.push({ label: '🏛️ Chercher sur nimes.fr ↗', fn: `nemaOpenExternal('https://www.google.com/search?q=${encNimes}')` });
      sources.push({ label: 'Ville de Nîmes', url: `https://www.google.com/search?q=${encNimes}` });
    }
    actions.push({ label: '🔎 Recherche officielle ciblée ↗', fn: `nemaOpenExternal('https://www.google.com/search?q=${encWeb}')` });

    const domainHint = isHealthTopic
      ? 'Pour une information médicale fiable et officielle, je vous redirige directement vers **Ameli.fr** et **Santé.fr** (en cas d’urgence : **15**).'
      : isLegalTopic
        ? 'Pour une réponse juridique exacte et à jour, appuyez-vous sur **Service-Public.fr** et **Légifrance**.'
        : isStateTopic
          ? 'Cette démarche dépend des services officiels de l’État (**Service-Public.fr**).'
          : isAggloTopic
            ? 'Ce sujet relève directement de **Nîmes Métropole**.'
            : 'Je n’ai pas encore de réponse pré-rédigée sur ce sujet précis en mode hors-IA générative — voici les **sources officielles pré-remplies** les plus fiables :';

    return {
      badge: '🌐 Redirection sources officielles',
      text: `${domainHint}\n\nTouchez un bouton ci-dessous pour ouvrir directement la réponse officielle sur **« ${qClean.slice(0, 65)} »** :`,
      actions: actions.slice(0, 4),
      sources
    };
  }

  // Retour qualité citoyen (👍 / 👎) -> auto-amélioration + recherche approfondie immédiate
  window.rateNemaReply = function (msgId, helpful) {
    const msg = state.aiMessages.find(m => m.id === msgId);
    if (!msg) return;
    msg.rated = helpful ? 'up' : 'down';

    if (helpful) {
      renderAiMessages();
      showToast('Merci ! Néma mémorise que cette réponse était utile.');
      return;
    }

    // Enregistrer dans le journal Admin pour amélioration continue
    adminStore.nemaFeedbackLog = adminStore.nemaFeedbackLog || [];
    adminStore.nemaFeedbackLog.unshift({
      time: new Date().toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }),
      query: msg.sourceQuery || nemaContext.lastQuery || '(question)',
      matched: msg.matchedTitle || msg.badge || ''
    });
    if (adminStore.nemaFeedbackLog.length > 30) adminStore.nemaFeedbackLog.pop();
    saveAdminStore();

    // Déclencher immédiatement le mode "Chercher plus loin" avec redirections ciblées
    const qOrig = msg.sourceQuery || nemaContext.lastQuery || '';
    const normQ = normalizeFr(qOrig);
    const encNimes = encodeURIComponent(`site:nimes.fr ${qOrig}`);
    const encAgglo = encodeURIComponent(`site:nimes-metropole.fr ${qOrig}`);
    const encSp = encodeURIComponent(`site:service-public.fr ${qOrig}`);
    const deeper = {
      id: 'ad' + Date.now(),
      role: 'ai',
      badge: '🔍 Recherche approfondie Néma',
      text: `Compris, je vais chercher plus loin pour **« ${qOrig} »** !\n\nChoisissez une piste directe (dans l’appli ou vers le site officiel déjà ciblé sur votre question) — ou reformulez avec 2–3 mots-clés précis :`,
      actions: [
        { label: '🏛️ Chercher sur nimes.fr ↗', fn: `nemaOpenExternal('https://www.google.com/search?q=${encNimes}')` },
        { label: '🚌 Chercher sur Nîmes Métropole ↗', fn: `nemaOpenExternal('https://www.google.com/search?q=${encAgglo}')` },
        { label: '🇫🇷 Chercher sur Service-Public ↗', fn: `nemaOpenExternal('https://www.google.com/search?q=${encSp}')` },
        ...(normQ.includes('signal') ? [] : [{ label: '⚡ Faire un Signalement 15s', fn: "nemaDeepNavigate({ tab: 'studio', subTab: 'signal' })" }])
      ],
      sources: [],
      hideFeedback: true
    };
    state.aiMessages.push(deeper);
    renderAiMessages();
  };

  // ===========================================================================
  // 1b. MOTEUR GÉNÉRATIF AGENTIQUE NÉMA 4.0 (GEMINI / MISTRAL / OPENAI / PROXY)
  //     + ASSISTANT SIGNALEMENT CONVERSATIONNEL INTÉGRÉ AU TCHAT
  // ===========================================================================
  function isGenerativeAiActive() {
    const cfg = adminStore && adminStore.llmConfig;
    if (!cfg || !cfg.enabled) return false;
    const prov = cfg.provider || 'gemini';
    if (prov === 'proxy') return Boolean(cfg.endpoint && cfg.endpoint.trim());
    return Boolean(cfg.apiKey && cfg.apiKey.trim());
  }

  function isDeviceOnline() {
    return typeof navigator === 'undefined' || navigator.onLine !== false;
  }

  function getActiveAiLabel() {
    if (!isDeviceOnline() || adminOfflineSimMode) return '📡 Mode Local';
    if (!isGenerativeAiActive()) return '✨ Néma · Local';
    return '✨ Néma';
  }

  function syncNemaEngineBadge() {
    const el = document.getElementById('nemaEngineStatus');
    if (!el) return;
    const onlineAi = isDeviceOnline() && !adminOfflineSimMode && isGenerativeAiActive();
    el.textContent = onlineAi ? '✨ Néma · En ligne' : '📡 Mode Local';
    el.className = onlineAi
      ? 'px-1.5 py-0.5 rounded-full bg-emerald-400/25 border border-emerald-300/60 text-emerald-100 text-[9.5px] font-extrabold'
      : 'px-1.5 py-0.5 rounded-full bg-amber-400/25 border border-amber-300/60 text-amber-100 text-[9.5px] font-bold';
  }

  function buildLiveAppContextPrompt(mode) {
    const tabNames = { feed: 'Quartiers', maville: 'Ma Ville', studio: 'Proposer', budget: 'Budget', events: 'Maire', inclusion: 'Accès' };
    const postsTxt = (state.posts || []).slice(0, 6).map(p => `[#${p.id}] ${p.title} (${getQuarter(p.territoryKey).short}, ${p.cost}, ${p.support} soutiens)`).join(' ; ');
    const eventsTxt = (state.events || []).slice(0, 3).map(e => `${e.title} (${e.date}, ${e.seatsLeft} places)`).join(' ; ');
    const worksTxt = (state.ongoingProjects || []).map(w => `${w.title} (${w.progress}%)`).join(' ; ');
    const sigCount = (typeof innov !== 'undefined' && innov.quickSignals) ? innov.quickSignals.length : 0;
    const helpCount = (typeof innov !== 'undefined' && innov.helpRequests) ? innov.helpRequests.length : 0;
    const vig = (typeof innov !== 'undefined' && innov.vigilance) ? innov.vigilance : 'normale';

    if (mode === 'admin') {
      const diag = typeof runFullTechnicalDiagnostic === 'function' ? runFullTechnicalDiagnostic() : { score: 100, checks: [] };
      const issues = (diag.checks || []).filter(c => c.status !== 'ok').map(c => `${c.title}: ${c.detail}`).join(' | ') || 'Aucune anomalie';
      const fb = (adminStore.nemaFeedbackLog || []).slice(0, 5).map(f => `"${f.query}"`).join(', ') || 'Aucun';
      const invCount = (adminStore.invoiceHistory || []).length;
      return `Tu es Néma Support Pro, copilote technique, UX et éditorial de niveau Antigravity/Gemini pour l’application citoyenne "Nîmes en Commun" (GitHub Pages).
STYLE : Réponds en français naturel, direct, clair, structuré, bienveillant et orienté solution. Jamais de blabla ni de pavés indigestes.

ÉTAT EN DIRECT DE L’APPLI :
- Score diagnostic technique : ${diag.score}/100 (${issues}) · Erreurs JS runtime : ${runtimeErrors.length}
- Vigilance accueil : ${vig} · Plafond budget : ${formatEuro(state.budgetCap)} · Projets : ${(state.posts || []).length}
- Signalements 15s : ${sigCount} · Demandes Coup de pouce : ${helpCount} · Factures en coffre privé : ${invCount}
- Questions citoyens marquées à améliorer : ${fb}

ACTIONS AGENTIQUES QUE TU PEUX EXÉCUTER (écris la balise sur une ligne dédiée à la fin de ta réponse si tu veux agir) :
- [[ADMIN:announcement|info|Texte]] (ou warn / urgent) : publier un bandeau officiel
- [[ADMIN:vigilance|canicule]] (ou cevenole / normale) : changer le bandeau Canicule & Cévenole
- [[ADMIN:autofix]] : réparer automatiquement les anomalies détectées
- [[ADMIN:budget|2000000]] : modifier le plafond budget
- [[ADMIN:export_html]] : exporter index.html public anonymisé (0 facture exposée)
- [[ADMIN:undo]] : restaurer le dernier Snapshot`;
    }

    return `Tu es Néma, l’assistante IA citoyenne de "Nîmes en Commun" (Ville de Nîmes & Nîmes Métropole).
EXIGENCE DE QUALITÉ ABSOLUE (niveau Gemini) :
- Parle en français naturel, chaleureux, ultra-clair et facile à prendre en main (2 à 5 phrases courtes max, pas de mur de texte ni de jargon administratif).
- RÈGLE D’OR : Trouve TOUJOURS une solution concrète ou une source d’information fiable pour N’IMPORTE QUELLE question (même hors de l’application) — quitte à rediriger en 1 clic vers le site officiel ou encyclopédique exact (service-public.fr, nimes.fr, nimes-metropole.fr, legifrance.gouv.fr, ameli.fr, caf.fr, impots.gouv.fr, france-renov.gouv.fr, signal.conso.gouv.fr, code.travail.gouv.fr, justice.fr, info-retraite.fr, sante.fr, fr.wikipedia.org…). Ne laisse jamais l’utilisateur dans une impasse.
- Pour toute estimation de prix sans barème municipal : vise le meilleur rapport qualité-prix durable (ni low-cost fragile, ni luxe) et privilégie les matériaux écologiques locaux. Ne mentionne JAMAIS de factures fournisseurs.
- Ajoute toujours 1 ou 2 balises [[ACTION:...]] pertinentes en fin de réponse pour proposer une redirection en 1 clic.

FONCTIONS DE L’APPLI EN DIRECT (onglet actuel : ${tabNames[state.activeTab] || state.activeTab}) :
- Signalement rapide : dans l’onglet Proposer → ⚡ Signalement 15s (ou bouton ⚡ Signaler sur Quartiers) avec 6 motifs, photo facultative, localisation GPS et routage auto Ville de Nîmes / Nîmes Métropole.
- Accès sans smartphone : Code Foyer (format NIM-30000-XXXX, onglet Accès → Procuration, ${state.procurationsUsed}/${state.maxProcurations} utilisées, appel vocal gratuit sur fixe), Allô Nîmes 0 800 30 30 30, Bulletin papier OMR.
- Canicule, Cévenole & Entraide (dépliant 1 ligne en haut de Quartiers, vigilance actuelle : ${vig}) : îlots frais, cadereaux/ALABRI 80 %, Entraide Voisins (aider un senior) + Besoin d’un coup de pouce (${helpCount} demandes de service de quartier).
- Projets en cours : ${postsTxt} (chacun a un bouton rouge "🏛️ Avant/Après" et "🤝 Équipage" en 1 clic).
- Budget : Voter 1,5 M€ (reçu scellé), Mes 100 € d’impôts, Chantiers (${worksTxt}).
- Rencontres Maire : ${eventsTxt}.
- Accessibilité : dépliant "♿ Confort" en haut de chaque page (Aa / Aa+ / Aa++, Contraste fort, Voix).

BALISES D’ACTION 1 CLIC (ajoute 1 ou 2 balises pertinentes en fin de réponse) :
- [[ACTION:nav|studio|signal|btnDetectGps|⚡ Ouvrir Signalement 15s →]]
- [[ACTION:nav|inclusion|procuration|procCode|🔑 Ouvrir le formulaire Code Foyer →]]
- [[ACTION:nav|budget|100euros||💶 Ouvrir Mes 100 € d’impôts →]]
- [[ACTION:nav|budget|vote||🗳️ Ouvrir le panier Budget 1,5 M€ →]]
- [[ACTION:nav|feed|all||📍 Voir les projets Quartiers →]]
- [[ACTION:modal|beforeAfter|1|🏛️ Voir un Avant/Après →]]
- [[ACTION:modal|helpRequest||🙋 Besoin d’un coup de pouce →]]
- [[ACTION:modal|entraide||🤝 Entraide Voisins →]]
- [[ACTION:modal|alerts||🔔 Régler mes alertes →]]
- [[ACTION:modal|a11y||♿ Ouvrir Confort & Gros texte →]]
- [[ACTION:external|https://www.service-public.fr/|🇫🇷 Ouvrir le site officiel ↗]] (remplace par l’URL officielle exacte pertinente)`;
  }

  function parseAgentDirectives(rawText, mode) {
    let text = String(rawText || '').trim();
    const actions = [];
    const executed = [];
    let inlineSignalPayload = null;

    if (mode === 'citizen') {
      text = text.replace(/\[\[ACTION:([^\]]+)\]\]/g, (_, inner) => {
        const parts = inner.split('|').map(s => s.trim());
        const kind = parts[0];
        if (kind === 'signal_card') {
          inlineSignalPayload = {
            cat: parts[1] || 'voirie',
            quarter: parts[2] || innov.signalQuarter || 'ecusson',
            location: parts[3] || ''
          };
        } else if (kind === 'nav') {
          const tab = parts[1] || 'feed';
          const sub = parts[2] || '';
          const focus = parts[3] || '';
          const label = parts[4] || '👉 Ouvrir la page concernée →';
          const safeFocus = focus.replace(/'/g, "\\'");
          actions.push({
            label,
            fn: `nemaDeepNavigate({ tab: '${tab.replace(/'/g, "\\'")}', subTab: '${sub.replace(/'/g, "\\'")}', focusId: '${safeFocus}', spotlightMsg: 'Redirigé par Néma' })`
          });
        } else if (kind === 'modal') {
          const mName = parts[1] || '';
          const arg = parts[2] || '';
          const label = parts[3] || '👉 Ouvrir →';
          const postPart = arg && /^\d+$/.test(arg) ? `, postId: ${Number(arg)}` : '';
          actions.push({ label, fn: `nemaDeepNavigate({ openModal: '${mName.replace(/'/g, "\\'")}'${postPart} })` });
        } else if (kind === 'external' && /^https?:\/\//i.test(parts[1] || '')) {
          const url = parts[1].replace(/'/g, "\\'");
          const label = parts[2] || '🌐 Ouvrir le site officiel ↗';
          actions.push({ label, fn: `nemaOpenExternal('${url}')` });
        } else if (kind === 'font') {
          const lvl = parts[1] || 'xlarge';
          if (typeof setFontSize === 'function') setFontSize(lvl, false);
        }
        return '';
      });
    } else if (mode === 'admin') {
      text = text.replace(/\[\[ADMIN:([^\]]+)\]\]/g, (_, inner) => {
        const parts = inner.split('|').map(s => s.trim());
        const kind = parts[0];
        if (kind === 'announcement' && parts[2]) {
          createSnapshot('Avant annonce Gemini');
          adminStore.announcement = { level: parts[1] || 'info', text: parts[2] };
          recordAudit('Annonce publiée (IA)', parts[2]);
          applyAdminOverridesToApp();
          executed.push('📢 Annonce publiée en haut de l’appli');
          actions.push({ label: '↺ Annuler', fn: 'restoreSnapshot(0)' });
        } else if (kind === 'vigilance' && parts[1]) {
          innov.vigilance = parts[1];
          innov.caniculeOpen = parts[1] !== 'normale';
          saveInnovStore();
          recordAudit('Vigilance (IA)', parts[1]);
          render();
          executed.push(`🌡️ Vigilance passée en mode ${parts[1]}`);
        } else if (kind === 'autofix') {
          const fx = runAutoFixAll();
          executed.push(`🔧 Auto-Fix exécuté (${fx.fixed.length} action(s))`);
        } else if (kind === 'budget' && Number(parts[1]) >= 100000) {
          createSnapshot('Avant budget IA');
          adminStore.budgetCapOverride = Number(parts[1]);
          applyAdminOverridesToApp();
          render();
          executed.push(`💶 Plafond budget mis à jour : ${formatEuro(Number(parts[1]))}`);
        } else if (kind === 'export_html') {
          actions.push({ label: '📦 Télécharger index.html public', fn: 'exportReadyHtmlForGithub()' });
        } else if (kind === 'undo' && (adminStore.snapshots || []).length) {
          restoreSnapshot(0);
          executed.push('↺ Dernier Snapshot restauré');
        }
        return '';
      });
    }

    return {
      text: text.replace(/\n{3,}/g, '\n\n').trim(),
      actions,
      executed,
      inlineSignalPayload
    };
  }

  async function callGenerativeBrain(userText, mode) {
    const cfg = adminStore && adminStore.llmConfig;
    if (!isGenerativeAiActive()) return null;

    const provider = cfg.provider || 'gemini';
    const sysPrompt = buildLiveAppContextPrompt(mode);
    const historySrc = mode === 'admin' ? adminChatMessages : state.aiMessages;
    const recentHistory = (historySrc || [])
      .filter(m => m && !m.typing && m.type !== 'signal_card' && m.text)
      .slice(-10)
      .map(m => ({ role: m.role === 'user' ? 'user' : 'assistant', content: String(m.text).slice(0, 1200) }));

    // Garantir que le message courant est bien en fin d'historique
    if (!recentHistory.length || recentHistory[recentHistory.length - 1].content !== userText) {
      recentHistory.push({ role: 'user', content: userText });
    }

    try {
      if (provider === 'gemini') {
        const primary = (cfg.model || DEFAULT_GEMINI_MODEL).trim();
        const modelsToTry = [primary, ...GEMINI_MODEL_CASCADE.filter(m => m !== primary)];
        const contents = recentHistory.map(m => ({
          role: m.role === 'user' ? 'user' : 'model',
          parts: [{ text: m.content }]
        }));
        const basePayload = {
          system_instruction: { parts: [{ text: sysPrompt }] },
          contents,
          generationConfig: { temperature: 0.45, maxOutputTokens: 900 }
        };
        const headers = { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.apiKey.trim() };

        for (const model of modelsToTry) {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
          let res = await fetch(url, {
            method: 'POST',
            headers,
            body: JSON.stringify(mode === 'citizen' ? { ...basePayload, tools: [{ google_search: {} }] } : basePayload)
          });
          if (!res.ok && mode === 'citizen') {
            res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(basePayload) });
          }
          if (!res.ok) continue;
          const data = await res.json();
          const cand = data && data.candidates && data.candidates[0];
          const parts = cand && cand.content && cand.content.parts;
          let txt = Array.isArray(parts) ? parts.map(p => p.text || '').join('') : '';
          const chunks = cand && cand.groundingMetadata && cand.groundingMetadata.groundingChunks;
          if (Array.isArray(chunks) && chunks.length && txt && !txt.includes('[[ACTION:external|')) {
            chunks.filter(c => c && c.web && /^https?:\/\//i.test(c.web.uri || '')).slice(0, 2).forEach(c => {
              const label = String(c.web.title || 'Source officielle').replace(/[\[\]|]/g, '').slice(0, 34);
              txt += `\n[[ACTION:external|${c.web.uri}|🌐 ${label} ↗]]`;
            });
          }
          if (txt && txt.trim()) return txt.trim();
        }
        return null;
      }

      if (provider === 'proxy') {
        const primary = (cfg.model || DEFAULT_GEMINI_MODEL).trim();
        const modelsToTry = [primary, ...GEMINI_MODEL_CASCADE.filter(m => m !== primary)];
        for (const model of modelsToTry) {
          const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
          const timer = ctrl ? setTimeout(() => ctrl.abort(), 14000) : null;
          try {
            const res = await fetch(cfg.endpoint.trim(), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: ctrl ? ctrl.signal : undefined,
              body: JSON.stringify({
                mode,
                model,
                systemPrompt: sysPrompt,
                messages: recentHistory
              })
            });
            if (timer) clearTimeout(timer);
            if (!res.ok) continue;
            const data = await res.json();
            const txt = data.reply || data.text || (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '';
            if (txt && String(txt).trim()) return String(txt).trim();
          } catch (err) {
            if (timer) clearTimeout(timer);
          }
        }
        return null;
      }

      // OpenAI / Mistral / Groq / OpenRouter / Ollama compatible
      const endpoint = (cfg.endpoint || (provider === 'mistral' ? 'https://api.mistral.ai/v1/chat/completions' : 'https://api.openai.com/v1/chat/completions')).trim();
      const model = (cfg.model || (provider === 'mistral' ? 'mistral-small-latest' : 'gpt-4o-mini')).trim();
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${cfg.apiKey.trim()}`
        },
        body: JSON.stringify({
          model,
          messages: [{ role: 'system', content: sysPrompt }, ...recentHistory],
          temperature: 0.4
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

  async function tryOptionalExternalLlm(userText, mode) {
    return callGenerativeBrain(userText, mode);
  }

  // --- Assistant Signalement 100 % intégré dans le tchat Néma ---
  let aiSignalDraft = {
    activeCardId: null,
    cat: 'voirie',
    quarter: 'ecusson',
    location: '',
    coords: null,
    text: '',
    photo: null,
    submittedId: null
  };

  function detectNaturalSignalIntent(userText, norm) {
    const isQuestionGuide = /^(comment|ou |pourquoi|c est quoi|quel)/.test(norm) && !/(signaler|nid de poule|fuite|casse|panne|deborde|eteint|bouche|degrade)/.test(norm);
    if (isQuestionGuide) return null;

    const patterns = [
      { cat: 'fontaine', re: /(fontaine.*(panne|casse|fuit|coule|hs|marche plus)|fuite.*(eau|fontaine|tuyau|rue))/ },
      { cat: 'voirie', re: /(nid de poule|trottoir.*(casse|abime|defonce|trou)|chaussee.*(abime|trou)|route.*(trou|defonce)|plaque.*(egout|casse))/ },
      { cat: 'dechets', re: /(poubelle.*(pleine|deborde|casse)|conteneur.*(plein|deborde)|depot sauvage|encombrant.*(rue|trottoir)|ordure|dechet.*(rue|trottoir))/ },
      { cat: 'tango', re: /(arret.*(tango|bus).*(casse|degrade|sale|illisible)|abribus.*(casse|degrade|vitre)|panneau.*tango)/ },
      { cat: 'cadereau', re: /(cadereau.*(bouche|branche|encombre|sale|obstacle)|grille.*(pluviale|bouche|egout))/ },
      { cat: 'eclairage', re: /(lampadaire.*(eteint|casse|panne|hs|clignote)|eclairage.*(panne|eteint|hs)|banc.*(casse|abime)|jeu.*casse)/ }
    ];

    for (const p of patterns) {
      if (p.re.test(norm)) {
        const qHit = QUARTERS.find(q => norm.includes(normalizeFr(q.key)) || norm.includes(normalizeFr(q.short.split('/')[0])));
        const locMatch = userText.match(/\b(rue|avenue|boulevard|place|impasse|chemin|allée|allee|devant|près de|pres de)\s+[^,.!?]{3,45}/i);
        return {
          cat: p.cat,
          quarter: qHit ? qHit.key : (innov.signalQuarter || 'ecusson'),
          location: locMatch ? locMatch[0].trim() : '',
          text: userText.trim()
        };
      }
    }
    return null;
  }

  window.startAiSignalementFlow = function (opts) {
    const o = opts || {};
    if (typeof innov !== 'undefined') {
      if (o.cat) innov.signalCat = o.cat;
      if (o.quarter) innov.signalQuarter = o.quarter;
      if (typeof o.location === 'string' && o.location) innov.signalLocation = o.location;
      if (typeof o.text === 'string' && o.text) innov.signalText = o.text;
      saveInnovStore();
    }
    if (o.text) {
      const catInfo = typeof getSignalType === 'function' ? getSignalType(o.cat || 'voirie') : { label: 'Problème', service: 'Ville de Nîmes' };
      state.aiMessages.push({
        id: 'sigmsg-' + Date.now(),
        role: 'ai',
        badge: '⚡ Signalement pré-rempli',
        text: `J’ai pré-rempli votre signalement **${catInfo.label}** (routé vers **${catInfo.service}**).\nTouchez le bouton ci-dessous pour ajouter **📍 GPS** ou **📸 photo** et envoyer en 1 clic :`,
        actions: [
          { label: '⚡ Ouvrir Signalement 15s pré-rempli →', fn: "nemaDeepNavigate({ tab: 'studio', subTab: 'signal', focusId: 'btnDetectGps', spotlightMsg: 'Signalement pré-rempli par Néma !' })" }
        ]
      });
      renderAiMessages();
      return;
    }
    nemaDeepNavigate({ tab: 'studio', subTab: 'signal', focusId: 'btnDetectGps', spotlightMsg: 'Signalement 15s prêt (Photo, GPS ou Texte)' });
  };

  window.aiSignalSetCat = function (cat) {
    aiSignalDraft.cat = cat;
    if (typeof innov !== 'undefined') { innov.signalCat = cat; saveInnovStore(); }
    renderAiMessages();
  };
  window.aiSignalSetQuarter = function (q) {
    aiSignalDraft.quarter = q;
    if (typeof innov !== 'undefined') { innov.signalQuarter = q; saveInnovStore(); }
  };
  window.aiSignalSetLoc = function (val) {
    aiSignalDraft.location = val;
  };
  window.aiSignalSetText = function (val) {
    aiSignalDraft.text = val;
  };
  window.aiSignalGps = function () {
    if (!('geolocation' in navigator)) {
      showToast('GPS indisponible — indiquez simplement la rue ou le quartier.');
      return;
    }
    showToast('📍 Localisation GPS en cours…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude).toFixed(5);
        const lng = Number(pos.coords.longitude).toFixed(5);
        aiSignalDraft.coords = { lat, lng };
        aiSignalDraft.location = `Position GPS (${lat}, ${lng})`;
        renderAiMessages();
        showToast('📍 Position GPS enregistrée !');
      },
      () => {
        const qName = getQuarter(aiSignalDraft.quarter).short;
        aiSignalDraft.coords = { lat: '43.83670', lng: '4.36005' };
        aiSignalDraft.location = `Quartier ${qName} (position manuelle)`;
        renderAiMessages();
        showToast('Position quartier enregistrée (modifiable ci-dessous).');
      },
      { enableHighAccuracy: true, timeout: 7000 }
    );
  };
  window.aiSignalPhoto = function (input) {
    const file = input && input.files && input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function (ev) {
      const img = new Image();
      img.onload = function () {
        try {
          const maxW = 520;
          const scale = img.width > maxW ? maxW / img.width : 1;
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          aiSignalDraft.photo = canvas.toDataURL('image/jpeg', 0.72);
        } catch (err) {
          aiSignalDraft.photo = ev.target.result;
        }
        renderAiMessages();
        showToast('📸 Photo jointe au signalement !');
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  };
  window.aiSignalClearPhoto = function () {
    aiSignalDraft.photo = null;
    renderAiMessages();
  };
  window.aiSignalSubmit = function (cardId) {
    const catInfo = getSignalType(aiSignalDraft.cat);
    const qInfo = getQuarter(aiSignalDraft.quarter);
    const raw = (aiSignalDraft.text || '').trim();
    const cleaned = raw
      ? correctFrenchText(raw).corrected
      : `Signalement : ${catInfo.label} (${aiSignalDraft.location || qInfo.short}${aiSignalDraft.photo ? ' · photo jointe' : ''}).`;
    const sigId = 'SIG-NIM-' + Math.floor(1000 + Math.random() * 9000);

    innov.quickSignals = innov.quickSignals || [];
    innov.quickSignals.unshift({
      id: sigId,
      cat: aiSignalDraft.cat,
      quarter: aiSignalDraft.quarter,
      location: aiSignalDraft.location || qInfo.short,
      coords: aiSignalDraft.coords ? { ...aiSignalDraft.coords } : null,
      photo: aiSignalDraft.photo || null,
      text: cleaned,
      service: catInfo.service,
      badgeColor: catInfo.color,
      date: 'À l’instant',
      status: 'Routé automatiquement par Néma'
    });
    saveInnovStore();
    aiSignalDraft.submittedId = sigId;

    // Verrouiller la carte en résumé envoyé + message de confirmation chaleureux
    const msg = state.aiMessages.find(m => m.id === cardId);
    if (msg) {
      msg.type = 'signal_done';
      msg.text = `✅ **Signalement transmis (${sigId}) !**\n• **Motif :** ${catInfo.icon} ${catInfo.label}\n• **Lieu :** ${aiSignalDraft.location || qInfo.short}\n• **Service destinataire :** ${catInfo.service}${aiSignalDraft.photo ? '\n• **Pièce jointe :** 📸 Photo transmise' : ''}`;
      msg.actions = [
        { label: '📋 Voir mes signalements →', fn: "nemaDeepNavigate({ tab: 'studio', subTab: 'signal', spotlightMsg: 'Historique de vos signalements' })" },
        { label: '⚡ Nouveau signalement', fn: 'startAiSignalementFlow()' }
      ];
    }
    aiSignalDraft.activeCardId = null;
    renderAiMessages();
    render();
    showToast(`⚡ ${sigId} envoyé → ${catInfo.org} !`);
  };

  function renderInlineSignalCardHtml(m) {
    const activeCat = getSignalType(aiSignalDraft.cat);
    return `
      <div class="mt-2 bg-[#FAF8F4] border border-[#DFD6C7] rounded-xl p-2.5 space-y-2.5">
        <div class="grid grid-cols-3 gap-1">
          ${SIGNAL_TYPES.map(t => `
            <button type="button" onclick="aiSignalSetCat('${t.key}')" class="py-1.5 px-1 rounded-lg text-[10.5px] font-bold border cursor-pointer text-center ${aiSignalDraft.cat === t.key ? 'bg-[#1C1917] text-white border-[#1C1917]' : 'bg-white text-[#1C1917] border-[#E4DCCE]'}">
              <span class="block text-sm leading-none mb-0.5">${t.icon}</span>
              <span>${t.label}</span>
            </button>
          `).join('')}
        </div>

        <div class="rounded-lg px-2.5 py-1.5 text-[10.5px] font-semibold border" style="background:${activeCat.bg}; border-color:${activeCat.color}33; color:${activeCat.color};">
          🎯 Routage auto → <strong>${activeCat.service}</strong>
        </div>

        <div class="flex gap-1.5">
          <button type="button" onclick="aiSignalGps()" class="flex-1 py-1.5 px-2 rounded-lg bg-[#1D3E63] text-white text-[11px] font-bold cursor-pointer">📍 Me localiser (GPS)</button>
          <label class="flex-1 py-1.5 px-2 rounded-lg bg-white border border-[#D8CEBE] text-[#1C1917] text-[11px] font-bold cursor-pointer text-center">
            📸 ${aiSignalDraft.photo ? 'Changer photo' : 'Photo (facultatif)'}
            <input type="file" accept="image/*" capture="environment" onchange="aiSignalPhoto(this)" class="hidden" />
          </label>
        </div>

        ${aiSignalDraft.photo ? `
          <div class="relative rounded-lg overflow-hidden border border-[#E4DCCE]">
            <img src="${aiSignalDraft.photo}" alt="Aperçu photo" class="w-full max-h-28 object-cover" />
            <button type="button" onclick="aiSignalClearPhoto()" class="absolute top-1 right-1 px-2 py-0.5 rounded bg-black/70 text-white text-[10px] font-bold cursor-pointer">✕</button>
          </div>
        ` : ''}

        <div class="grid grid-cols-2 gap-1.5">
          <select onchange="aiSignalSetQuarter(this.value)" class="bg-white border border-[#D8CEBE] rounded-lg px-2 py-1.5 text-[11px]">
            ${QUARTERS.map(q => `<option value="${q.key}" ${aiSignalDraft.quarter === q.key ? 'selected' : ''}>${q.short}</option>`).join('')}
          </select>
          <input type="text" value="${escapeHtml(aiSignalDraft.location || '')}" oninput="aiSignalSetLoc(this.value)" placeholder="Rue / repère (facultatif)" class="bg-white border border-[#D8CEBE] rounded-lg px-2 py-1.5 text-[11px] outline-none" />
        </div>

        <input type="text" value="${escapeHtml(aiSignalDraft.text || '')}" oninput="aiSignalSetText(this.value)" placeholder="Précision écrite (facultatif — envoyable vide)" class="w-full bg-white border border-[#D8CEBE] rounded-lg px-2.5 py-1.5 text-[11px] outline-none" />

        <button type="button" onclick="aiSignalSubmit('${m.id}')" class="w-full py-2 rounded-xl bg-[#C41E3A] hover:bg-[#9B162D] text-white text-xs font-extrabold cursor-pointer">
          ⚡ Envoyer au bon service
        </button>
      </div>
    `;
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

  window.aiQuickAction = function (type) {
    if (type === 'guide') {
      handleAiQuery('Comment fonctionne l’application Nîmes en Commun ?');
    } else if (type === 'code_foyer') {
      handleAiQuery('Comment utiliser le code foyer ?');
    } else if (type === 'coup_de_pouce') {
      handleAiQuery('Comment demander un coup de pouce dans mon quartier ?');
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
      handleAiQuery('Où trouver les infos sur les écoles, cantines et crèches à Nîmes ?');
    }
  };

  window.handleAiQuery = async function (userText, skipUserBubble) {
    if (!skipUserBubble) state.aiMessages.push({ id: 'u' + Date.now(), role: 'user', text: userText });
    const norm = normalizeFr(userText);
    const meaningfulTokens = tokenizeMeaningful(norm);
    const expandedTokens = expandQueryWithSynonyms(norm, meaningfulTokens);
    const intent = detectIntent(norm);
    const low = userText.toLowerCase();

    // Indicateur de réflexion naturel ("Néma cherche…")
    const typingId = 'typing-' + Date.now();
    state.aiMessages.push({
      id: typingId,
      role: 'ai',
      typing: true,
      badge: '✨ Néma cherche…',
      text: '…',
      hideFeedback: true
    });
    renderAiMessages();

    const removeTyping = () => {
      const idx = state.aiMessages.findIndex(m => m.id === typingId);
      if (idx >= 0) state.aiMessages.splice(idx, 1);
    };

    let reply = {
      id: 'a' + Date.now(),
      role: 'ai',
      badge: '✨ Néma',
      text: '',
      sources: [],
      actions: [],
      sourceQuery: userText,
      matchedTitle: ''
    };

    // 1. Commandes directes exécutables (ex. "Agrandis le texte", "Ouvre code foyer", "Signaler un problème")
    const cmdHit = tryDirectCitizenCommand(norm);
    const naturalSignal = !cmdHit ? detectNaturalSignalIntent(userText, norm) : null;
    const asksTicketOrFee = /(code foyer|procuration|impot|carte grise|passeport|cni|identite|permis|timbre|tango|ticket|billet|abonnement|loyer|entree|facture d eau|prix du m3|tarif cantine|tarif bus|tarif train|tarif piscine|tarif musee|tarif stationnement)/.test(norm);
    const mentionsProjectBuild = /(estime|estimation|chiffrer|chiffrage|faisabilit|construire|creer|amenager|installer|pose |poser|renover|requalifier|nouvelle|nouveau|travaux|fontaine|souterrain)/.test(norm);
    const wantsEcoProjectAudit = /(ecologique|impact ecologique|valeur ecologique|bon pour la planete|respecte l environnement|intelligent|accapar|citerne[s]? souterraine[s]?|bassine[s]?|nappe[s]? phreatique[s]?|gazon synthetique|parking souterrain|cycle de l eau)/.test(norm) && /(projet|idee|citerne|cuve|bassine|parking|piscine|arbre|eau|beton|gazon|construire|installer|creer|amenager|climatisation|solaire|stade|route)/.test(norm);
    const wantsEstimate = (/(estime|estimation|combien coute|combien pour|faisabilit|bareme|cout d |prix d |tarif d |chiffrer|chiffrage)/.test(norm) && (!asksTicketOrFee || mentionsProjectBuild)) || wantsEcoProjectAudit;
    const explicitFix = /^(corrige|corriges|corriger|orthographe|reformule)\s*:?\s*/i.test(userText);

    if (cmdHit) {
      removeTyping();
      if (cmdHit.triggerSignalCard) {
        startAiSignalementFlow();
        return;
      }
      reply.badge = cmdHit.badge;
      reply.text = cmdHit.text;
      reply.actions = cmdHit.actions || [];
    } else if (naturalSignal) {
      // 2. Signalement naturel détecté -> redirection pré-remplie vers Signalement 15s
      removeTyping();
      startAiSignalementFlow(naturalSignal);
      return;
    } else if (isDeviceOnline() && !adminOfflineSimMode && isGenerativeAiActive() && !wantsEstimate && !explicitFix) {
      // 3. MOTEUR GÉNÉRATIF EN PRIORITÉ (Qualité conversationnelle maximale + Actions agentiques)
      const rawLlm = await callGenerativeBrain(userText, 'citizen');
      removeTyping();
      if (rawLlm) {
        const parsed = parseAgentDirectives(rawLlm, 'citizen');
        if (parsed.inlineSignalPayload) {
          if (parsed.text) {
            state.aiMessages.push({
              id: 'a' + Date.now(),
              role: 'ai',
              badge: '✨ Néma',
              text: parsed.text,
              actions: parsed.actions,
              sourceQuery: userText
            });
          }
          startAiSignalementFlow(parsed.inlineSignalPayload);
          return;
        }
        reply.badge = '✨ Néma';
        reply.text = parsed.text;
        reply.actions = parsed.actions;
        nemaContext.lastQuery = userText;
      }
    }

    // 4. Si pas de réponse générative (mode local rapide, estimation barème, correction orthographe, ou sources externes en direct)
    if (!reply.text) {
      const followHit = tryFollowUpQuestion(norm, meaningfulTokens);
      if (followHit) {
        reply.badge = followHit.badge;
        reply.text = followHit.text;
        reply.actions = followHit.actions || [];
        reply.sources = followHit.sources || [];
      } else {
        const stripped = userText.replace(/^(corrige|corriges|corriger|orthographe|reformule)\s*:?\s*/i, '').trim();
        const check = correctFrenchText(stripped || userText);
        const realSpellingChanges = (check.changes || []).filter(c =>
          c !== 'Majuscule initiale' &&
          c !== 'Ponctuation finale' &&
          !/^(nimes|pissevin|ecusson|arenes|garrigue)\s+→/i.test(c)
        );
        const looksLikeDraftSentence = realSpellingChanges.length >= 3 && !low.includes('?') && norm.length >= 36 && /(je voudrai|j aimerai|il faudrai|sa serai|ca serai|par ce qu|pck|pcq)/.test(norm);

        if (wantsEstimate) {
          const cleanIdea = userText.replace(/.*?(estime[rz]?|faisabilité|combien coûte|combien coute|combien pour|chiffrer|prix d['’]?une?|co[ûu]t d['’]?une?)[^:]*:?\s*/i, '').trim() || userText;
          const qHit = QUARTERS.find(q => norm.includes(normalizeFr(q.key)) || norm.includes(normalizeFr(q.short.split('/')[0])));
          const est = await runDeepNemaCostEstimation({
            title: cleanIdea,
            desc: userText,
            theme: '',
            territoryKey: qHit ? qHit.key : (norm.includes('ecusson') ? 'ecusson' : 'all')
          });
          window.__lastNemaDeepEstimate = { idea: cleanIdea, est };
          const lines = est.breakdown.map(b => `• ${b.label} : **${formatEuro(b.cost)}**`).join('\n');
          const safeIdea = cleanIdea.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

          reply.badge = est.isAiReasoned
            ? `✨ Néma · Chiffrage ${est.scaleLabel}`
            : est.sourceTier === 'calibrated'
              ? '💶 Estimation calibrée (±' + est.marginPct + '%)'
              : `🌿 ${est.scaleLabel}`;

          const ecoTxt = (est.ecoMaterials && est.ecoMaterials.length) ? `\n🌿 **Matériaux éco recommandés :** ${est.ecoMaterials[0]}` : '';
          const maintTxt = est.annualMaintenance ? `\n🔧 **Entretien / exploitation annuel estimé :** ~**${formatEuro(est.annualMaintenance)}/an**` : '';
          const impactTxt = est.budgetImpact ? `\n\n${est.budgetImpact}` : '';

          reply.text = `**${est.scaleLabel}** · *${est.competence}*\n${est.scopeAnalysis}\n\n🟢 **Version Optimiste / Maîtrisée : ${formatEuro(est.optimistic.total)}**\n*${est.optimistic.summary}*\n\n🌿 **Version Qualité-Prix Optimal & Écologique : ${formatEuro(est.optimal.total)}** *(recommandée)*\n*${est.optimal.summary}*\n\n**Détail des travaux (version Qualité-Prix Optimal) :**\n${lines}${maintTxt}${ecoTxt}\n\n**Faisabilité :** ${est.feasibility.level}${impactTxt}`;
          reply.ecoAudit = est.ecoAudit || computeScientificEcoAudit(cleanIdea, userText, '');
          if (reply.ecoAudit && reply.ecoAudit.level === 'red') {
            reply.badge = '🔴 ALERTE ÉCOLOGIQUE · ' + (est.isAiReasoned ? 'Néma Science & Coût' : est.scaleLabel);
          }
          reply.sources = est.searchLinks && est.searchLinks.length ? est.searchLinks : [];
          reply.actions = [{ label: '➕ Utiliser ce chiffrage dans le Studio →', fn: `applyDeepChatEstimateToStudio('${safeIdea}')` }];
        } else if (explicitFix || looksLikeDraftSentence) {
          const safeArg = check.corrected.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
          reply.badge = '✍️ Texte corrigé';
          reply.text = `Voici une version bien propre de votre message :\n\n« **${check.corrected}** »`;
          reply.actions = [{ label: '✨ Copier dans le Studio d’Idées →', fn: `aiCopyToStudio('${safeArg}')` }];
        } else {
          // 4a. Demandes temps réel prioritaires (météo Nîmes, coordonnées exactes d'une administration, adresse de rue, question encyclopédique/historique)
          let liveExtPriority = null;
          const asksLiveWeather = /(meteo|quel temps|fait il chaud|fait il froid|va t il pleuvoir|temperature|previsions? meteo)/.test(norm) && !/(alabri|inondation|cevenol)/.test(norm);
          const asksLiveAdminContact = /(adresse|horaire|horaires|telephone|numero|contact|ou est|ou se trouve).*(prefecture|caf|cpam|impots|tresor|finances publiques|france travail|commissariat|gendarmerie|tribunal|ccas|mdph|mission locale|hotel de ville|mairie|crous|urssaf|france services)/.test(norm);
          const asksStreetAddress = /(ou se trouve|ou est|plan |carte |itineraire|adresse).*(rue|avenue|boulevard|place|impasse|chemin|allee|route)\b/.test(norm);
          const asksEncyclopedicFact = /^(qui a |qui est |qui etait |quand a |quand est |en quelle annee |quelle est la date |quelle est la hauteur |pourquoi |c est quoi |qu est ce qu|histoire de |origine de |definition de )/.test(norm)
            && !/(code foyer|budget|signalement|coup de pouce|equipage|avant apres|nema|appli|application|plateforme|tango|alabri|cadereau|carte grise|passeport|impot|caf|cpam|retraite)/.test(norm);

          if (asksLiveWeather) {
            liveExtPriority = await fetchLiveNimesWeather();
          } else if (asksLiveAdminContact) {
            liveExtPriority = await fetchServicePublicNimes(userText, norm);
          } else if (asksStreetAddress) {
            liveExtPriority = await fetchNimesAddress(userText, norm);
          } else if (asksEncyclopedicFact) {
            liveExtPriority = await fetchWikipediaFr(userText, norm);
          }

          if (liveExtPriority) {
            reply.badge = liveExtPriority.badge;
            reply.matchedTitle = liveExtPriority.title || '';
            reply.text = liveExtPriority.text;
            reply.sources = liveExtPriority.sources || [];
            reply.actions = liveExtPriority.actions || [];
            nemaContext.lastEntryId = 'ext_live_' + (liveExtPriority.title || 'direct');
            nemaContext.lastTitle = liveExtPriority.title || '';
            nemaContext.lastQuery = userText;
            nemaContext.lastActions = reply.actions;
            nemaContext.lastSources = reply.sources;
            nemaContext.lastFollowUps = {};
          } else {
            const allKb = [
              ...APP_GUIDE_KB,
              ...EXTENDED_LOCAL_KB,
              ...CIVIC_KB.map(e => ({ ...e, badge: '✓ Source officielle' }))
            ];
            const scored = allKb
              .map(entry => ({ entry, score: scoreKnowledgeEntry(norm, meaningfulTokens, expandedTokens, entry) }))
              .filter(x => x.score >= 4)
              .sort((a, b) => b.score - a.score);

            const liveResults = searchLiveAppData(norm, meaningfulTokens);
            const dirHit = findDirectoryMatches(low);
            const bestKb = scored[0] || null;
            const bestLive = liveResults[0] || null;

            if (bestLive && (!bestKb || bestLive.score > bestKb.score + 2) && bestLive.score >= 10) {
              reply.badge = bestLive.badge;
              reply.matchedTitle = bestLive.title;
              reply.text = `**${bestLive.title}**\n\n${bestLive.text}`;
              reply.sources = bestLive.sources || [];
              reply.actions = [...(bestLive.actions || [])];
              nemaContext.lastEntryId = 'live_' + bestLive.title;
              nemaContext.lastTitle = bestLive.title;
              nemaContext.lastQuery = userText;
              nemaContext.lastActions = reply.actions;
              nemaContext.lastSources = reply.sources;
              nemaContext.lastFollowUps = {};
            } else if (bestKb && bestKb.score >= 10) {
              const best = bestKb.entry;
              const answerBody = typeof best.answerFn === 'function' ? best.answerFn() : best.answer;
              reply.badge = best.badge || '✨ Néma';
              reply.matchedTitle = best.title;
              reply.text = answerBody;
              reply.sources = best.sources || [];
              reply.actions = [...(best.actions || [])];
              if (scored.length > 1 && scored[1].score >= 11 && !scored[1].entry.isOverview) {
                const secondTitle = scored[1].entry.title.replace(/'/g, "\\'");
                reply.actions.push({ label: `Voir aussi : ${scored[1].entry.title.slice(0, 24)}…`, fn: `handleAiQuery('${secondTitle}')` });
              }
              nemaContext.lastEntryId = best.id;
              nemaContext.lastTitle = best.title;
              nemaContext.lastQuery = userText;
              nemaContext.lastActions = best.actions || [];
              nemaContext.lastSources = best.sources || [];
              nemaContext.lastFollowUps = best.followUps || {};
            } else if (dirHit.cat) {
              const catObj = CITY_CATEGORIES.find(c => c.key === dirHit.cat);
              reply.badge = `✓ Ma Ville · ${catObj.label}`;
              reply.matchedTitle = catObj.label;
              reply.text = `Voici ce que j’ai trouvé dans **${catObj.label}** :\n` + dirHit.items.slice(0, 2).map(i => `• **${i.title}** — ${i.desc}`).join('\n');
              reply.sources = dirHit.items.slice(0, 2).map(i => ({ label: i.sourceLabel, url: i.url }));
              reply.actions = [{ label: `${catObj.icon} Ouvrir « ${catObj.label} » →`, fn: `nemaDeepNavigate({ tab: 'maville', subTab: '${dirHit.cat}' })` }];
            } else {
              // 4b. Recherche universelle sur sources externes fiables en direct (Annuaire État, Adresse, Météo, Wikipédia FR)
              const extHit = await resolveLiveExternalSources(userText, norm, meaningfulTokens);
              if (extHit) {
                reply.badge = extHit.badge;
                reply.matchedTitle = extHit.title || '';
                reply.text = extHit.text;
                reply.sources = extHit.sources || [];
                reply.actions = extHit.actions || [];
                nemaContext.lastEntryId = 'ext_' + (extHit.title || 'direct');
                nemaContext.lastTitle = extHit.title || '';
                nemaContext.lastQuery = userText;
                nemaContext.lastActions = reply.actions;
                nemaContext.lastSources = reply.sources;
                nemaContext.lastFollowUps = {};
              } else {
                // 4c. Filet de sécurité ZÉRO impasse : redirections officielles ciblées en 1 clic
                const smartFb = buildSmartSolutionFallback(userText, norm, scored, liveResults);
                reply.badge = smartFb.badge;
                reply.text = smartFb.text;
                reply.actions = smartFb.actions;
                reply.sources = smartFb.sources;
                nemaContext.lastQuery = userText;
              }
            }
          }
        }
      }
    }

    removeTyping();
    state.aiMessages.push(reply);
    renderAiMessages();
    if (state.autoVoice) speakText(reply.text);
  };

  window.renderAiMessages = function () {
    syncNemaEngineBadge();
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
      if (m.typing) {
        return `<div class="flex justify-start"><div class="bg-white border border-[#E4DCCE] text-[#57534E] px-3 py-2 rounded-2xl rounded-bl-sm text-xs animate-pulse">${escapeHtml(m.badge || '✨ Néma cherche…')}</div></div>`;
      }
      const badgeTxt = m.badge || '✨ Néma IA';
      const showFeedback = m.id !== 'm0' && !m.hideFeedback;
      const inlineSignalHtml = m.type === 'signal_card' && aiSignalDraft.activeCardId === m.id ? renderInlineSignalCardHtml(m) : '';
      return `
        <div class="flex justify-start">
          <div class="max-w-[95%] bg-white border border-[#E4DCCE] text-[#1C1917] px-3 py-2.5 rounded-2xl rounded-bl-sm space-y-2 shadow-sm">
            <div class="flex items-center justify-between gap-2 border-b border-[#F2ECE2] pb-1">
              <span class="text-[10px] font-bold uppercase text-[#1D3E63]">${escapeHtml(badgeTxt)}</span>
              <button onclick="speakAiMessageById('${m.id}')" class="px-2 py-0.5 rounded-md bg-[#F6F2EA] text-[10px] font-bold cursor-pointer">🔊 Écouter</button>
            </div>
            <div class="leading-relaxed">${formatted}</div>
            ${m.ecoAudit ? renderScientificEcoCardHtml(m.ecoAudit) : ''}
            ${inlineSignalHtml}
            ${m.sources && m.sources.length ? `<div class="pt-1 border-t border-[#F2ECE2] flex flex-wrap items-center gap-1 text-[10px]"><span class="font-bold text-[#57534E]">Sources :</span>${m.sources.map(s => `<a href="${s.url}" target="_blank" rel="noopener noreferrer" class="px-2 py-0.5 rounded-full bg-[#EEF7F1] text-[#1F5E3B] font-semibold hover:underline">${s.label} ↗</a>`).join('')}</div>` : ''}
            ${m.actions && m.actions.length ? `<div class="flex flex-wrap gap-1.5 pt-0.5">${m.actions.map(a => `<button onclick="${a.fn}" class="px-2.5 py-1.5 rounded-lg bg-[#EDF3F9] hover:bg-[#DCE9F7] text-[#1D3E63] text-[11px] font-bold cursor-pointer">${a.label}</button>`).join('')}</div>` : ''}
            ${showFeedback ? `
              <div class="pt-1 border-t border-[#F2ECE2] flex items-center justify-between gap-2 text-[10px] text-[#78716C]">
                <span>${m.rated === 'up' ? '✓ Merci !' : m.rated === 'down' ? '🔍 Recherche élargie ci-dessous' : 'Ça vous aide ?'}</span>
                ${!m.rated ? `<div class="flex gap-1"><button type="button" onclick="rateNemaReply('${m.id}', true)" class="px-2 py-0.5 rounded bg-[#EEF7F1] text-[#1F5E3B] font-bold cursor-pointer">👍 Oui</button><button type="button" onclick="rateNemaReply('${m.id}', false)" class="px-2 py-0.5 rounded bg-[#FDF2F4] text-[#C41E3A] font-bold cursor-pointer">👎 Chercher plus loin</button></div>` : ''}
              </div>
            ` : ''}
          </div>
        </div>
      `;
    }).join('');
    box.scrollTop = box.scrollHeight;
  };

  // Message d'accueil ultra-clair & humain (zéro pavé !)
  if (state.aiMessages && state.aiMessages[0] && state.aiMessages[0].id === 'm0') {
    state.aiMessages[0].badge = '✨ Néma IA · Bonjour !';
    state.aiMessages[0].text = 'Bonjour ! Je suis **Néma**, votre assistante pour **Nîmes en Commun**.\n\nParlez-moi naturellement : je peux **envoyer un signalement** (photo + GPS), vous **expliquer n’importe quelle fonction simplement** ou vous **emmener au bon endroit en 1 clic**.\n\nQue voulez-vous faire ?';
    state.aiMessages[0].actions = [
      { label: '⚡ Signaler un problème', fn: 'startAiSignalementFlow()' },
      { label: '🔑 Utiliser le Code Foyer', fn: "aiQuickAction('code_foyer')" },
      { label: '🙋 Demander un coup de pouce', fn: "nemaDeepNavigate({ openModal: 'helpRequest' })" },
      { label: '💶 Estimer une idée', fn: "aiQuickAction('estimer')" }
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
      applyCalibratedBaremeToRuntime();
      const publicConfig = structuredClone(adminStore);
      // CONFIDENTIALITÉ ABSOLUE : ne JAMAIS embarquer les factures fournisseurs, les clés API ni les logs internes dans le site public
      if (publicConfig.llmConfig && publicConfig.llmConfig.enabled && publicConfig.llmConfig.provider === 'proxy' && publicConfig.llmConfig.endpoint) {
        publicConfig.llmConfig = { enabled: true, provider: 'proxy', endpoint: publicConfig.llmConfig.endpoint, model: publicConfig.llmConfig.model || 'gemini-2.5-flash', apiKey: '' };
      } else {
        publicConfig.llmConfig = { enabled: false, provider: 'gemini', endpoint: '', model: 'gemini-2.5-flash', apiKey: '' };
      }
      publicConfig.snapshots = [];
      publicConfig.invoiceHistory = [];
      publicConfig.auditLog = [];
      publicConfig.nemaFeedbackLog = [];
      const marker = '<!-- NIMES_EMBEDDED_CONFIG -->';
      const payload = `${marker}<script>window.__NIMES_EMBEDDED_CONFIG__ = ${JSON.stringify(publicConfig).replace(/<\//g, '<\\/')};</script>`;
      if (html.includes(marker)) {
        html = html.replace(/<!-- NIMES_EMBEDDED_CONFIG --><script>window\.__NIMES_EMBEDDED_CONFIG__ = .*?;<\/script>/, payload);
      } else {
        html = html.replace(/<script src="\.\/nema-pro\.js(\?[^"]*)?"><\/script>/, (m) => `${payload}\n  ${m}`);
      }
      downloadTextFile('index.html', html, 'text/html;charset=utf-8');
      recordAudit('Export index.html (anonymisé)', 'Barèmes calibrés inclus · 0 facture fournisseur exposée.');
      showToast('📦 index.html public (anonymisé) téléchargé !');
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

  // ===========================================================================
  // 4a. MODE LOCAL AUTONOME & BASE DE DONNÉES HEBDOMADAIRE (NÉMA SUPPORT PRO)
  //     Recense chaque semaine les problèmes techniques les plus courants d'une
  //     application web/mobile dans localStorage pour fonctionner 100 % hors-ligne.
  // ===========================================================================
  const DEFAULT_OFFLINE_TECH_KB = [
    {
      id: 'tech_cache_mobile',
      category: 'Déploiement & Cache',
      title: 'Ancienne version affichée sur mobile / Cache navigateur bloqué',
      keywords: ['cache', 'ancienne version', 'pas a jour', 'mise a jour', 'mobile', 'safari', 'chrome', 'github pages', 'v=', 'rafraichir'],
      symptom: 'Le téléphone ou l’ordinateur continue d’afficher une ancienne version après une mise à jour GitHub Pages.',
      solution: '1. Incrémentez le paramètre cache-buster `?v=X.Y` sur `<script src="./nema-pro.js?v=...">` dans `index.html`.\n2. Sur mobile : fermez complètement l’onglet et rechargez en navigation privée ou videz le cache du site.\n3. Vérifiez dans GitHub Actions que le job `pages-build-deployment` est bien passé au vert (✓).',
      autoFixCmd: 'diagnostic'
    },
    {
      id: 'tech_perte_connexion',
      category: 'Réseau & Relais IA',
      title: 'Perte de connexion Internet ou panne du relais Cloudflare / IA',
      keywords: ['connexion', 'hors ligne', 'offline', 'internet', 'reseau', 'cloudflare', 'worker', 'timeout', '503', '401', 'quota', 'relais', 'ne repond plus'],
      symptom: 'Néma ou Néma Support Pro ne reçoit plus de réponse du serveur cloud (coupure réseau, pic 503, quota ou clé expirée).',
      solution: '1. En cas de coupure réseau, **Néma Support Pro bascule automatiquement sur cette base locale hors-ligne** (diagnostic, Auto-Fix, Snapshots, barèmes et fiches techniques restent 100 % utilisables).\n2. Dès le retour réseau, ouvrez l’URL du relais Cloudflare dans votre navigateur : elle doit répondre `{"ok":true,"cleConfiguree":true}`.\n3. Si `401` ou `403`, régénérez votre clé sur Google AI Studio et mettez à jour le secret `NEMA_API_KEY` dans Cloudflare → *Paramètres → Variables et secrets → Déployer*.',
      autoFixCmd: 'diagnostic'
    },
    {
      id: 'tech_cors_fetch',
      category: 'Réseau & API',
      title: 'Erreur CORS ou appel réseau bloqué (Failed to fetch)',
      keywords: ['cors', 'failed to fetch', 'blocked', 'origin', 'access-control', 'requete bloquee', 'https', 'mixte'],
      symptom: 'La console affiche `CORS policy` ou `TypeError: Failed to fetch` lors d’un appel vers le relais ou une API publique.',
      solution: '1. Vérifiez que le site et l’API sont tous deux servis en **HTTPS**.\n2. Dans le Worker Cloudflare, vérifiez la présence des en-têtes `Access-Control-Allow-Origin: *`, `Access-Control-Allow-Methods: GET, POST, OPTIONS` et de la réponse immédiate sur `OPTIONS`.\n3. Vérifiez qu’un pare-feu d’entreprise ou bloqueur de pub ne filtre pas `workers.dev`.',
      autoFixCmd: 'diagnostic'
    },
    {
      id: 'tech_localstorage_quota',
      category: 'Stockage Local',
      title: 'Stockage local plein (QuotaExceededError) ou réglages non sauvegardés',
      keywords: ['localstorage', 'stockage', 'quota', 'memoire', 'plein', 'sauvegarde', 'navigation privee', 'disparu', 'perdu'],
      symptom: 'Les réglages, factures, photos ou brouillons ne s’enregistrent plus ou génèrent une erreur `QuotaExceededError`.',
      solution: '1. En **navigation privée Safari/Chrome**, le stockage local est effacé à la fermeture : ouvrez le site en fenêtre normale.\n2. Si le quota (~5 Mo) est saturé (ex. trop de photos ou snapshots), exportez d’abord un **Backup Privé JSON** dans *📦 Studio*, puis supprimez les anciennes photos/snapshots inutiles.\n3. Lancez **🔧 Auto-Fix** pour vérifier l’intégrité des clés `localStorage`.',
      autoFixCmd: 'autofix'
    },
    {
      id: 'tech_gps_micro',
      category: 'Capteurs Mobile',
      title: 'GPS ou Micro vocal refusé sur iPhone (Safari) ou Android (Chrome)',
      keywords: ['gps', 'localisation', 'geolocalisation', 'micro', 'vocal', 'dictee', 'permission', 'refuse', 'iphone', 'safari', 'android'],
      symptom: 'Le bouton 📍 Me localiser ou 🎙️ Micro ne répond pas ou affiche un refus d’autorisation.',
      solution: '1. Le GPS et le micro exigent impérativement une adresse **HTTPS** (ok sur `github.io`, bloqué si ouvert via `file://`).\n2. Sur iPhone : *Réglages → Safari → Localisation / Micro → Demander ou Autoriser*.\n3. Sur Android Chrome : touchez le cadenas à gauche de l’URL → *Autorisations*.\n4. Plan B immédiat : la rue ou le quartier peuvent toujours être saisis manuellement.',
      autoFixCmd: 'diagnostic'
    },
    {
      id: 'tech_photo_signalement',
      category: 'Médias & Formulaires',
      title: 'Photo de signalement trop lourde ou non chargée sur mobile',
      keywords: ['photo', 'image', 'camera', 'galerie', 'signalement', 'trop lourd', 'upload', 'fichier'],
      symptom: 'La sélection d’une photo haute définition ralentit le formulaire ou échoue sur un téléphone ancien.',
      solution: '1. Vérifiez que le format est standard (JPEG/PNG/WebP/HEIC converti par le navigateur).\n2. En cas de fichier trop lourd (> 4 Mo), le formulaire accepte l’envoi **sans photo** (motif + localisation suffisent).\n3. Redémarrez le navigateur mobile si l’appareil photo Safari/Chrome reste figé.',
      autoFixCmd: 'diagnostic'
    },
    {
      id: 'tech_mobile_layout',
      category: 'Interface & Mobile',
      title: 'Débordement horizontal, bouton coupé ou barre basse mal affichée sur mobile',
      keywords: ['debordement', 'horizontal', 'coupe', 'responsive', 'ecran', 'affichage', 'layout', 'scroll', 'barre', 'css', 'tailw'],
      symptom: 'La page glisse latéralement sur petit écran (360–390 px) ou un bouton déborde hors cadre.',
      solution: '1. Lancez **🔧 Auto-Fix** qui répare automatiquement le débordement `overflow-x` et la visibilité de la barre d’onglets.\n2. Vérifiez que les conteneurs flex contiennent `min-w-0` et `break-words` sur les titres longs.\n3. Testez aussi en mode **Aa++ Très grand** (bouton *👁️ Tester Aa++* dans *🩺 Diagnostic*).',
      autoFixCmd: 'autofix'
    },
    {
      id: 'tech_modal_zindex',
      category: 'Interface & Modales',
      title: 'Fenêtre bloquée, fond grisé figé ou bouton Néma masqué',
      keywords: ['modale', 'fenetre', 'bloquee', 'figee', 'grise', 'z-index', 'bouton', 'cache', 'masque', 'fermer', 'overlay'],
      symptom: 'Une fenêtre (Débat, Avant/Après, Néma ou Admin) reste coincée ou recouvre un bouton indispensable.',
      solution: '1. Lancez **🔧 Auto-Fix** : réinitialise le z-index du bouton flottant Néma et restaure le défilement de la page (`overflow: auto`).\n2. Appuyez sur la touche `Échap` (ordinateur) ou rechargez la vue via `render()`.\n3. Si un contenu injecté casse l’affichage, utilisez **↺ Restaurer** sur le dernier Snapshot.',
      autoFixCmd: 'autofix'
    },
    {
      id: 'tech_accessibilite',
      category: 'Accessibilité RGAA',
      title: 'Texte illisible, contraste faible ou lecture audio muette',
      keywords: ['accessibilite', 'rgaa', 'malvoyant', 'senior', 'contraste', 'police', 'voix', 'audio', 'son', 'muet', 'speech'],
      symptom: 'Les textes paraissent trop petits, peu contrastés ou la voix de lecture ne parle pas.',
      solution: '1. Ouvrez **♿ Confort & Accessibilité** en haut de l’écran : activez **Aa++ Très grand** et **👁️ Contraste fort**.\n2. Si la voix est muette sur iPhone : désactivez le bouton silencieux physique et déclenchez la lecture par un tap utilisateur (requis par iOS Safari).\n3. Vérifiez la présence des attributs `aria-label` via **🩺 Diagnostic**.',
      autoFixCmd: 'diagnostic'
    },
    {
      id: 'tech_erreur_js',
      category: 'Stabilité & Erreurs JS',
      title: 'Erreur JavaScript runtime, écran blanc ou bouton sans réaction',
      keywords: ['erreur', 'bug', 'crash', 'ecran blanc', 'js', 'javascript', 'console', 'plante', 'marche pas', 'clique', 'rien ne se passe'],
      symptom: 'Un bouton ne réagit plus ou une erreur apparaît dans la Console Erreurs Runtime.',
      solution: '1. Ouvrez l’onglet **🩺 Diagnostic** et lisez la section **Console Erreurs Runtime** (nom du fichier + numéro de ligne exact).\n2. Lancez **🔧 Auto-Fix** pour réparer automatiquement l’état interne (`state` / `adminStore`).\n3. Si le bug survient après une modification éditoriale, restaurez le dernier **Snapshot** dans *📦 Studio*. En dernier recours après backup JSON, utilisez **↺ Reset usine**.',
      autoFixCmd: 'autofix'
    },
    {
      id: 'tech_securite_privacy',
      category: 'Sécurité & RGPD',
      title: 'Protection des clés API, factures confidentielles et export GitHub',
      keywords: ['securite', 'rgpd', 'cle api', 'facture', 'fuite', 'confidentiel', 'export', 'github', 'pin', 'mot de passe'],
      symptom: 'Besoin de vérifier qu’aucune donnée sensible (factures fournisseurs, clé API, PIN) ne fuit sur le dépôt public.',
      solution: '1. Utilisez exclusivement **📦 Exporter index.html** : la fonction anonymise automatiquement les données et supprime `invoiceHistory`, `apiKey`, `snapshots` et `auditLog`.\n2. La clé Gemini doit rester uniquement dans le coffre **Secret** Cloudflare (`NEMA_API_KEY`), jamais dans `index.html` ou `nema-pro.js`.\n3. Changez le code PIN par défaut (`30000`) dans *📦 Studio → Identité & Sécurité*.',
      autoFixCmd: 'diagnostic'
    },
    {
      id: 'tech_api_externes',
      category: 'Données Temps Réel',
      title: 'API externe lente ou indisponible (Météo, Service-Public, Base Adresse)',
      keywords: ['meteo', 'service public', 'annuaire', 'adresse', 'api externe', 'lent', 'indisponible', 'wikipedia'],
      symptom: 'Une source publique (Open-Meteo, Annuaire de l’État, Base Adresse) met trop de temps ou ne répond pas.',
      solution: '1. Chaque appel externe est protégé par un timeout court (4,5 s) pour ne jamais bloquer Néma.\n2. En cas de panne d’une API publique, Néma bascule automatiquement vers ses guides officiels intégrés et ses redirections directes 1 clic (`service-public.fr`, `nimes.fr`, `ameli.fr`).',
      autoFixCmd: 'diagnostic'
    },
    {
      id: 'tech_pwa_install',
      category: 'Installation Mobile',
      title: 'Icône écran d’accueil / Installation app mobile ne se met pas à jour',
      keywords: ['pwa', 'icone', 'installer', 'ecran accueil', 'raccourci', 'application', 'ios', 'android'],
      symptom: 'L’icône installée sur le téléphone garde un ancien comportement ou ne s’ajoute pas.',
      solution: '1. Sur iPhone, utilisez **Safari** (pas Chrome) → *Partager → Sur l’écran d’accueil*.\n2. Sur Android, utilisez **Chrome** → menu *⋮ → Ajouter à l’écran d’accueil*.\n3. Si le raccourci garde une ancienne version, supprimez l’icône puis recréez-la après vidage du cache navigateur.',
      autoFixCmd: 'diagnostic'
    },
    {
      id: 'tech_perfs_lenteur',
      category: 'Performance',
      title: 'Ralentissement sur anciens smartphones ou mémoire saturée',
      keywords: ['lent', 'lenteur', 'rame', 'performance', 'fluide', 'batterie', 'memoire', 'vieux telephone'],
      symptom: 'Le défilement ou l’ouverture du tchat paraît lent sur un smartphone d’entrée de gamme.',
      solution: '1. L’historique envoyé à l’IA est déjà plafonné aux 10 derniers messages pour garantir une réponse rapide.\n2. Évitez d’accumuler trop de projets avec photos lourdes dans le stockage local ; exportez un backup JSON puis purgez les brouillons anciens.\n3. Vérifiez qu’aucune erreur JS ne tourne en boucle dans la **Console Erreurs Runtime**.',
      autoFixCmd: 'diagnostic'
    }
  ];

  function getIsoWeekKey(dateObj) {
    const d = dateObj ? new Date(dateObj) : new Date();
    const utc = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const dayNum = utc.getUTCDay() || 7;
    utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil((((utc - yearStart) / 86400000) + 1) / 7);
    return `${utc.getUTCFullYear()}-S${String(weekNo).padStart(2, '0')}`;
  }

  function loadOfflineSupportDb() {
    const baseEntries = DEFAULT_OFFLINE_TECH_KB.map(e => ({ ...e, origin: 'socle', updatedAt: 'Socle intégré' }));
    try {
      const raw = localStorage.getItem(OFFLINE_SUPPORT_DB_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.entries)) {
          const byId = new Map();
          baseEntries.forEach(e => byId.set(e.id, e));
          parsed.entries.forEach(e => {
            if (e && e.id && e.title && e.solution) byId.set(e.id, e);
          });
          return {
            lastSyncIso: parsed.lastSyncIso || null,
            weekKey: parsed.weekKey || '',
            syncCount: parsed.syncCount || 0,
            entries: [...byId.values()],
            weeklyLogs: Array.isArray(parsed.weeklyLogs) ? parsed.weeklyLogs.slice(0, 12) : []
          };
        }
      }
    } catch (e) {}
    return {
      lastSyncIso: null,
      weekKey: '',
      syncCount: 0,
      entries: baseEntries,
      weeklyLogs: []
    };
  }

  let offlineSupportDb = loadOfflineSupportDb();

  function saveOfflineSupportDb() {
    try {
      localStorage.setItem(OFFLINE_SUPPORT_DB_KEY, JSON.stringify(offlineSupportDb));
    } catch (e) {}
  }

  function isWeeklySyncDue() {
    if (!offlineSupportDb.lastSyncIso) return true;
    const elapsed = Date.now() - new Date(offlineSupportDb.lastSyncIso).getTime();
    return Number.isNaN(elapsed) || elapsed >= 7 * 24 * 3600 * 1000 || offlineSupportDb.weekKey !== getIsoWeekKey();
  }

  function formatOfflineSyncDates() {
    if (!offlineSupportDb.lastSyncIso) {
      return { lastTxt: 'Socle initial prêt (1re synchro hebdo en attente)', nextTxt: 'Automatique dès connexion' };
    }
    const lastD = new Date(offlineSupportDb.lastSyncIso);
    const nextD = new Date(lastD.getTime() + 7 * 24 * 3600 * 1000);
    return {
      lastTxt: `${lastD.toLocaleDateString('fr-FR')} à ${lastD.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} (${offlineSupportDb.weekKey})`,
      nextTxt: nextD.toLocaleDateString('fr-FR')
    };
  }

  async function syncWeeklyOfflineSupportDb(force) {
    if (adminOfflineSyncInProgress) return { ok: false, reason: 'already_running' };
    if (!force && !isWeeklySyncDue()) return { ok: true, skipped: true };
    if (!isDeviceOnline() || adminOfflineSimMode) return { ok: false, reason: 'offline' };

    adminOfflineSyncInProgress = true;
    if (adminUnlocked) renderAdminOverlay();

    const weekKey = getIsoWeekKey();
    let addedCount = 0;
    let sourceLabel = 'Socle local vérifié';

    try {
      if (isGenerativeAiActive()) {
        const existingTitles = offlineSupportDb.entries.map(e => e.title).slice(0, 25).join(' ; ');
        const syncPrompt = `Recensement hebdomadaire technique (${weekKey}) pour la base de secours HORS-LIGNE d'une application web citoyenne (HTML/JS/Tailwind sur GitHub Pages, mobile iOS/Android, PWA, localStorage, API publiques, relais Cloudflare).
Donne EXACTEMENT 3 problèmes techniques courants récents (distincts de : ${existingTitles}) en JSON STRICT uniquement (un tableau JSON [...], sans markdown ni texte autour) avec ce format exact :
[{"id":"tech_slug_unique","category":"Catégorie courte","title":"Titre clair du problème","keywords":["mot1","mot2","mot3","mot4","mot5"],"symptom":"Symptôme court en 1 phrase","solution":"1. Étape 1\\n2. Étape 2\\n3. Étape 3","autoFixCmd":"diagnostic"}]`;

        const raw = await callGenerativeBrain(syncPrompt, 'admin');
        if (raw) {
          const jsonMatch = raw.match(/\[[\s\S]*\]/);
          if (jsonMatch) {
            const items = JSON.parse(jsonMatch[0]);
            if (Array.isArray(items)) {
              const existingIds = new Set(offlineSupportDb.entries.map(e => e.id));
              items.slice(0, 5).forEach((it, idx) => {
                if (!it || !it.title || !it.solution) return;
                const cleanId = String(it.id || `hebdo_${weekKey}_${idx}`).replace(/[^a-z0-9_]/gi, '_').toLowerCase();
                if (existingIds.has(cleanId)) return;
                offlineSupportDb.entries.unshift({
                  id: cleanId,
                  category: String(it.category || 'Veille hebdo').slice(0, 32),
                  title: String(it.title).slice(0, 110),
                  keywords: Array.isArray(it.keywords) ? it.keywords.map(k => String(k).toLowerCase()).slice(0, 10) : tokenizeMeaningful(normalizeFr(it.title)),
                  symptom: String(it.symptom || '').slice(0, 180),
                  solution: String(it.solution).slice(0, 700),
                  autoFixCmd: it.autoFixCmd === 'autofix' ? 'autofix' : 'diagnostic',
                  origin: 'hebdo',
                  updatedAt: weekKey
                });
                existingIds.add(cleanId);
                addedCount++;
              });
              // Plafonner à 60 fiches locales pour garder localStorage léger et rapide
              if (offlineSupportDb.entries.length > 60) {
                offlineSupportDb.entries = offlineSupportDb.entries.slice(0, 60);
              }
              sourceLabel = addedCount > 0 ? `Veille hebdo IA (+${addedCount} fiche(s))` : 'Veille hebdo vérifiée (base déjà à jour)';
            }
          }
        }
      }

      offlineSupportDb.lastSyncIso = new Date().toISOString();
      offlineSupportDb.weekKey = weekKey;
      offlineSupportDb.syncCount = (offlineSupportDb.syncCount || 0) + 1;
      offlineSupportDb.weeklyLogs = offlineSupportDb.weeklyLogs || [];
      offlineSupportDb.weeklyLogs.unshift({
        time: new Date().toLocaleDateString('fr-FR'),
        weekKey,
        added: addedCount,
        total: offlineSupportDb.entries.length,
        detail: sourceLabel
      });
      if (offlineSupportDb.weeklyLogs.length > 12) offlineSupportDb.weeklyLogs.pop();
      saveOfflineSupportDb();
      recordAudit('Base locale Support (Hebdo)', `${sourceLabel} · ${offlineSupportDb.entries.length} fiches hors-ligne`);
      return { ok: true, addedCount, total: offlineSupportDb.entries.length, sourceLabel };
    } catch (err) {
      return { ok: false, reason: 'error' };
    } finally {
      adminOfflineSyncInProgress = false;
      if (adminUnlocked) renderAdminOverlay();
    }
  }

  function maybeAutoSyncWeeklySupportDb() {
    if (!isDeviceOnline() || adminOfflineSimMode || !isWeeklySyncDue()) return;
    setTimeout(() => { syncWeeklyOfflineSupportDb(false); }, 1200);
  }

  function searchOfflineSupportDb(userQuery) {
    const norm = normalizeFr(userQuery);
    const tokens = tokenizeMeaningful(norm);
    return (offlineSupportDb.entries || [])
      .map(entry => {
        let score = 0;
        const nTitle = normalizeFr(entry.title || '');
        const nCat = normalizeFr(entry.category || '');
        const nSym = normalizeFr(entry.symptom || '');
        const nSol = normalizeFr(entry.solution || '');

        (entry.keywords || []).forEach(kw => {
          const nkw = normalizeFr(kw);
          if (!nkw) return;
          if (nkw.includes(' ') && norm.includes(nkw)) score += 16;
          else if (tokens.some(t => fuzzyTokenMatch(t, nkw) >= 0.82)) score += 10;
        });
        tokens.forEach(t => {
          if (t.length < 3) return;
          if (nTitle.includes(t)) score += 6;
          else if (nCat.includes(t) || nSym.includes(t)) score += 3;
          else if (nSol.includes(t)) score += 1;
        });
        return { entry, score };
      })
      .filter(x => x.score >= 6)
      .sort((a, b) => b.score - a.score);
  }

  function buildOfflineSupportReply(userText, reasonOffline) {
    const hits = searchOfflineSupportDb(userText);
    const diag = runFullTechnicalDiagnostic();
    const dates = formatOfflineSyncDates();
    const modeHeader = reasonOffline === 'network'
      ? '📡 **Mode Local activé (hors connexion)** — Néma Support puise dans sa **base de secours locale**'
      : '📡 **Mode Local de secours** — Néma Support répond depuis sa **base technique locale**';

    if (hits.length > 0) {
      const best = hits[0].entry;
      const others = hits.slice(1, 3).map(h => `• *${h.entry.title}*`).join('\n');
      const actions = [
        { label: best.autoFixCmd === 'autofix' ? '🔧 Lancer Auto-Fix (local)' : '🩺 Ouvrir Diagnostic local', fn: best.autoFixCmd === 'autofix' ? "runAdminQuickCmd('autofix')" : "setAdminTab('diag')" },
        { label: '🕒 Snapshots / Retour arrière', fn: "setAdminTab('studio')" }
      ];
      if (isDeviceOnline() && !adminOfflineSimMode) {
        actions.push({ label: '🔄 Synchro hebdo base locale', fn: 'adminSyncOfflineDbNow()' });
      }
      return {
        badge: '📡 Néma Support · Mode Local',
        text: `${modeHeader} *(${offlineSupportDb.entries.length} fiches · MAJ : ${dates.lastTxt})*.\n\n**🔧 ${best.title}** *(${best.category})*\n${best.symptom ? `**Symptôme :** ${best.symptom}\n\n` : '\n'}**Procédure de résolution hors-ligne :**\n${best.solution}${others ? `\n\n**Pistes associées en base locale :**\n${others}` : ''}\n\n📊 **État local actuel :** Score santé **${diag.score}/100** · **${runtimeErrors.length}** erreur(s) JS capturée(s).`,
        actions
      };
    }

    const topCats = offlineSupportDb.entries.slice(0, 4).map(e => `• **${e.category}** — ${e.title}`).join('\n');
    return {
      badge: '📡 Néma Support · Mode Local',
      text: `${modeHeader} *(${offlineSupportDb.entries.length} fiches disponibles sans connexion)*.\n\n📊 **Bilan technique local immédiat :**\n• **Score santé :** ${diag.score}/100 (${diag.fixableCount} point(s) réparable(s) en 1 clic)\n• **Erreurs JS runtime :** ${runtimeErrors.length}\n\n**Fiches locales prêtes à consulter** *(tapez un mot-clé : cache, CORS, stockage, GPS, mobile, erreur JS, modale, Cloudflare…)* :\n${topCats}`,
      actions: [
        { label: '🩺 Diagnostic complet local', fn: "runAdminQuickCmd('diagnostic')" },
        { label: '🔧 Auto-réparer (hors-ligne)', fn: "runAdminQuickCmd('autofix')" },
        { label: '🗄️ Voir la Base Locale', fn: "setAdminTab('diag')" }
      ]
    };
  }

  window.adminSyncOfflineDbNow = async function () {
    if (!isDeviceOnline() || adminOfflineSimMode) {
      showToast('📡 Impossible de synchroniser en mode hors-ligne — la base locale existante reste active.');
      return;
    }
    showToast('🔄 Recensement hebdomadaire technique en cours…');
    const res = await syncWeeklyOfflineSupportDb(true);
    if (res && res.ok) {
      showToast(`✅ Base locale à jour (${res.total} fiches · ${res.sourceLabel}) !`);
    } else {
      showToast('⚠️ Synchronisation indisponible : la base locale actuelle reste intacte.');
    }
  };

  window.adminToggleOfflineSimMode = function () {
    adminOfflineSimMode = !adminOfflineSimMode;
    syncNemaEngineBadge();
    renderAdminOverlay();
    showToast(adminOfflineSimMode ? '📡 Simulation Hors-Ligne activée (Mode Local autonome)' : '🟢 Retour en mode connecté normal');
  };

  window.adminExportOfflineDbJson = function () {
    downloadTextFile(
      `nema-support-base-locale-${getIsoWeekKey()}.json`,
      JSON.stringify(offlineSupportDb, null, 2),
      'application/json'
    );
    showToast(`💾 Base locale exportée (${offlineSupportDb.entries.length} fiches) !`);
  };

  async function handleAdminChatQuery(rawInput) {
    const text = String(rawInput || '').trim();
    if (!text) return;
    adminChatMessages.push({ id: 'au' + Date.now(), role: 'user', text });
    const norm = normalizeFr(text);
    const reply = { id: 'aa' + Date.now(), role: 'ai', badge: '🛠️ Néma Support Pro', text: '', actions: [] };

    // Indicateur animé ("Néma Support cherche…")
    const typingId = 'adm-typing-' + Date.now();
    adminChatMessages.push({
      id: typingId,
      role: 'ai',
      typing: true,
      badge: '🛠️ Néma Support cherche…',
      text: '…'
    });
    renderAdminOverlay();

    const removeAdmTyping = () => {
      const idx = adminChatMessages.findIndex(m => m.id === typingId);
      if (idx >= 0) adminChatMessages.splice(idx, 1);
    };

    // 0a. Intégrer une facture fournisseur confidentielle par tchat
    if (/^(facture|integre[r]?\s+une?\s+facture|ajoute[r]?\s+une?\s+facture)\s*:?\s*/i.test(text)) {
      const body = text.replace(/^(facture|integre[r]?\s+une?\s+facture|ajoute[r]?\s+une?\s+facture)\s*:?\s*/i, '').trim();
      const parts = body.split('|').map(s => s.trim()).filter(Boolean);
      let label = parts[0] || '';
      let amount = 0;
      let year = CURRENT_CALIBRATION_YEAR;
      let cat = '';
      let supplier = '';

      if (parts.length >= 2) {
        amount = Number(String(parts[1]).replace(/[^\d.,]/g, '').replace(',', '.'));
        if (parts[2]) {
          const yMatch = parts[2].match(/20\d{2}/);
          if (yMatch) year = Number(yMatch[0]);
          else cat = parts[2];
        }
        if (parts[3]) cat = parts[3];
        if (parts[4]) supplier = parts[4];
      } else {
        // Extraction langage naturel : "Fontaine Halles à 18 400 € (2025)"
        const yMatch = body.match(/\b(201[89]|202[0-6])\b/);
        if (yMatch) year = Number(yMatch[1]);
        const cleanedNoYear = yMatch ? body.replace(yMatch[0], '') : body;
        const mMatch = cleanedNoYear.replace(/\s(?=\d{3}\b)/g, '').match(/(\d{3,7})/);
        if (mMatch) amount = Number(mMatch[1]);
        label = body;
      }

      if (!amount || amount <= 0) {
        reply.text = 'Indiquez au moins un libellé et un montant TTC, par exemple :\n`Facture : Fontaine potable Halles | 18400 | 2025 | fontaine`';
      } else {
        const res = addSupplierInvoice({ label, amount, year, category: cat, supplier }, false);
        const catInfo = BASE_BAREME_SNAPSHOT.find(c => c.key === res.inv.category);
        const deltaSign = res.cal.deltaPct >= 0 ? `+${res.cal.deltaPct}%` : `${res.cal.deltaPct}%`;
        reply.text = `🧾 **Facture intégrée en coffre confidentiel Admin !**\n• **Poste calibré :** ${BAREME_SHORT_LABELS[res.inv.category]}\n• **Montant saisi (${res.inv.year}) :** ${formatEuro(res.inv.amount)} → actualisé 2026 : **${formatEuro(res.inv.adjustedUnit)}**\n• **Barème public actualisé :** ${formatEuro(catInfo.baseCost)} → **${formatEuro(res.cal.calibratedCost)}** (${deltaSign}, précision **±${Math.round(res.cal.marginPct * 100)} %**)\n${res.inv.isOutlier ? '⚠️ *Écart atypique détecté : pondération atténuée automatiquement pour ne pas fausser les estimations.*\n' : ''}\n🔒 *Cette facture reste strictement invisible côté citoyens et ne sera jamais exportée dans le fichier public.*`;
        reply.actions = [
          { label: '🧾 Voir l’onglet Barèmes', fn: "setAdminTab('baremes')" },
          { label: '↺ Annuler', fn: 'restoreSnapshot(0)' }
        ];
      }
    }
    // 0b. Charger 4 factures d'exemple (Démo)
    else if (/(factures? demo|charger factures|exemple factures)/.test(norm)) {
      loadDemoInvoices();
      reply.text = '✅ **4 factures fournisseurs de démonstration** ont été intégrées dans le coffre privé et les barèmes ont été recalibrés automatiquement (sans exposer les factures aux citoyens).';
      reply.actions = [
        { label: '🧾 Voir les barèmes recalibrés', fn: "setAdminTab('baremes')" },
        { label: '✨ Tester côté Néma Citoyenne', fn: "closeAdminOverlay(); openAiDrawer(); aiQuickAction('estimer');" }
      ];
    }
    // 0c. Voir l'état des barèmes calibrés
    else if (/(bareme|baremes|etalonnage|factures|historique)/.test(norm)) {
      const cal = adminStore.calibratedBareme || {};
      const count = (adminStore.invoiceHistory || []).length;
      const lines = BASE_BAREME_SNAPSHOT.map(cat => {
        const c = cal[cat.key];
        if (!c) return `• ${cat.shortLabel} : **${formatEuro(cat.baseCost)}** *(standard)*`;
        const sign = c.deltaPct >= 0 ? `+${c.deltaPct}%` : `${c.deltaPct}%`;
        return `• ${cat.shortLabel} : ${formatEuro(cat.baseCost)} → **${formatEuro(c.calibratedCost)}** (${sign} · *${c.confidence}*)`;
      }).join('\n');
      reply.text = `**État des barèmes d’estimation (${count} facture(s) confidentielle(s) en coffre)**\n\n${lines}\n\n🔒 *Seuls les barèmes agrégés sont utilisés côté citoyens.*`;
      reply.actions = [
        { label: '🧾 Gérer les factures', fn: "setAdminTab('baremes')" },
        { label: '✨ Charger 4 factures démo', fn: "runAdminQuickCmd('factures demo')" }
      ];
    }
    // 1. Diagnostic complet
    else if (/(diagnostic|audit|bug|bugs|probleme|problemes|verifier|sante|check|erreur|erreurs|log|logs)/.test(norm) && !/(corrige|repare|fix)/.test(norm)) {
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
    // 11b. Piloter la vigilance Canicule / Cévenole (bandeau accueil)
    else if (/(vigilance|alerte canicule|alerte cevenole|mode canicule|mode cevenol)/.test(norm)) {
      const nextVig = /(cevenol|inondation|crue)/.test(norm)
        ? 'cevenole'
        : /(canicule|chaleur)/.test(norm)
          ? 'canicule'
          : 'normale';
      const labels = {
        normale: 'Vigilance normale 🟢',
        canicule: 'Alerte Canicule 🟠 (îlots frais mis en avant)',
        cevenole: 'Vigilance Cévenole 🔴 (cadereaux & ALABRI mis en avant)'
      };
      innov.vigilance = nextVig;
      innov.caniculeOpen = nextVig !== 'normale';
      saveInnovStore();
      recordAudit('Vigilance Nîmes modifiée', labels[nextVig]);
      render();
      reply.text = `🌡️ **Statut Canicule & Cévenole mis à jour : ${labels[nextVig]}**\nLe bandeau d’accueil est synchronisé immédiatement pour tous les habitants.`;
      reply.actions = [
        { label: '👀 Voir le bandeau accueil', fn: "closeAdminOverlay(); switchTab('feed');" },
        { label: '🟢 Repasser en vigilance normale', fn: "runAdminQuickCmd('vigilance normale')" }
      ];
    }
    // 11c. Suivi des Signalements 15s, Entraide Voisins & Équipages Citoyens
    else if (/(signalement|signalements|entraide|equipage|equipages|co-portage|volontaires)/.test(norm)) {
      const sigs = innov.quickSignals || [];
      const totalCrew = state.posts.reduce((acc, p) => acc + getCrewCount(p.id), 0);
      const sigLines = sigs.slice(0, 4).map(s => {
        const t = getSignalType(s.cat);
        const q = getQuarter(s.quarter);
        return `• **${s.id}** (${t.icon} ${t.label} · ${q.short}) : ${s.text.slice(0, 70)}${s.text.length > 70 ? '…' : ''} → *${s.service}*`;
      }).join('\n');
      reply.text = `**Activité terrain Nîmes en direct :**\n• ⚡ **Signalements Éclair 15s :** ${sigs.length} transmis\n• 🤝 **Entraide Voisins :** ${innov.entraideCount} volontaires de rue\n• 🏛️ **Équipages Citoyens :** ${totalCrew} co-porteurs mobilisés sur ${state.posts.length} projets\n\n**Derniers signalements routés :**\n${sigLines || 'Aucun signalement pour le moment.'}`;
      reply.actions = [
        { label: '⚡ Ouvrir Signalement 15s', fn: 'closeAdminOverlay(); openQuickSignalMode();' },
        { label: '🌡️ Activer Alerte Canicule', fn: "runAdminQuickCmd('vigilance canicule')" }
      ];
    }
    // 11d. Suivi des questions citoyens marquées "👎 Chercher plus loin" (auto-amélioration)
    else if (/(questions? citoyen|feedback|retours? nema|non resolu|ameliorer nema)/.test(norm)) {
      const fb = adminStore.nemaFeedbackLog || [];
      reply.text = fb.length
        ? `**Questions citoyens signalées pour enrichir Néma (${fb.length}) :**\n` + fb.slice(0, 8).map(f => `• [${f.time}] « **${f.query}** » *(réponse affichée : ${f.matched || 'recherche externe'})*`).join('\n')
        : '✅ **0 question non satisfaite enregistrée !** Toutes les réponses Néma ont été jugées satisfaisantes jusqu’ici.';
    }
    // 11e. Base de données locale hebdomadaire & Mode Secours Hors-Ligne
    else if (/(base locale|sync hebdo|synchro hebdo|recensement|mode hors ligne|hors ligne|offline)/.test(norm)) {
      if (/(sync|synchro|mettre a jour|recenser|actualiser)/.test(norm)) {
        const res = await syncWeeklyOfflineSupportDb(true);
        const dates = formatOfflineSyncDates();
        reply.badge = '🗄️ Base Locale · Synchro Hebdo';
        reply.text = res.ok
          ? `✅ **Recensement hebdomadaire enregistré !**\n• **Statut :** ${res.sourceLabel}\n• **Base locale :** **${res.total} fiches techniques** prêtes sans connexion\n• **Prochaine synchro auto :** ${dates.nextTxt}`
          : `📡 **Mode Hors-Ligne actif** — synchronisation reportée au retour réseau. Vos **${offlineSupportDb.entries.length} fiches locales** restent immédiatement utilisables.`;
        reply.actions = [
          { label: '🗄️ Ouvrir Diagnostic & Base Locale', fn: "setAdminTab('diag')" },
          { label: '💾 Exporter Base Locale JSON', fn: 'adminExportOfflineDbJson()' }
        ];
      } else if (/(simuler|activer.*hors ligne|tester.*hors ligne)/.test(norm)) {
        adminOfflineSimMode = true;
        syncNemaEngineBadge();
        reply.badge = '📡 Néma Support · Mode Local';
        reply.text = `📡 **Mode Local Hors-Ligne activé** (${offlineSupportDb.entries.length} fiches locales prêtes).\nPosez-moi n’importe quel problème technique (ex. *« problème cache mobile »*, *« erreur CORS »*, *« stockage local plein »*, *« micro GPS refusé »*) pour tester le dépannage 100 % autonome sans connexion !`;
        reply.actions = [
          { label: '🟢 Quitter simulation hors-ligne', fn: 'adminToggleOfflineSimMode()' },
          { label: '🗄️ Voir les fiches locales', fn: "setAdminTab('diag')" }
        ];
      } else {
        const dates = formatOfflineSyncDates();
        reply.badge = '🗄️ Base Locale Hors-Ligne';
        reply.text = `**Base locale de secours Néma Support Pro :**\n• **Fiches techniques disponibles hors connexion :** **${offlineSupportDb.entries.length}**\n• **Dernier recensement hebdo :** ${dates.lastTxt}\n• **Prochaine mise à jour auto :** ${dates.nextTxt}\n• **État réseau actuel :** ${isDeviceOnline() && !adminOfflineSimMode ? '🟢 En ligne' : '🟠 Hors-ligne (Mode Local actif)'}`;
        reply.actions = [
          { label: '🔄 Recenser cette semaine', fn: 'adminSyncOfflineDbNow()' },
          { label: adminOfflineSimMode ? '🟢 Repasser en ligne' : '🧪 Tester Mode Hors-Ligne', fn: 'adminToggleOfflineSimMode()' },
          { label: '💾 Exporter Base JSON', fn: 'adminExportOfflineDbJson()' }
        ];
      }
    }
    // 12. Aide commandes admin
    else if (/(aide|help|commandes|que peux tu faire|quoi faire)/.test(norm)) {
      reply.text = `**Commandes directes de Néma Support Pro :**\n• \`Facture : Libellé | Montant | Année | Catégorie\` — Intégrer une facture confidentielle pour calibrer les barèmes\n• \`barèmes\` / \`factures démo\` — Voir les barèmes calibrés ou charger 4 factures d’exemple\n• \`vigilance canicule\` / \`vigilance cevenole\` / \`vigilance normale\` — Piloter le bandeau Canicule & Cévenole\n• \`signalements\` — Suivre les Signalements 15s, l’Entraide Voisins et les Équipages Citoyens\n• \`base locale\` / \`sync hebdo\` — Consulter ou actualiser la base de secours hors-ligne hebdomadaire\n• \`feedback\` — Voir les questions citoyens à enrichir dans Néma\n• \`diagnostic\` — Audit complet (mobile, onglets, Néma FAB, RGAA, liens, logs)\n• \`autofix\` — Réparation automatique des anomalies détectées\n• \`Annonce : Votre message\` — Publier un bandeau officiel en haut de l’appli\n• \`Supprimer annonce\` — Retirer le bandeau\n• \`Ajouter projet : Titre | Quartier | Coût\` — Publier un nouveau projet\n• \`Valider projet #1\` / \`Supprimer projet #3\` — Modérer les projets\n• \`Budget 2000000\` — Modifier le plafond du budget participatif\n• \`Titre : Nouveau nom\` / \`Couleur : bleu\` — Personnaliser l’en-tête\n• \`Annuler\` — Restaurer le dernier Snapshot\n• \`Déployer\` / \`Exporter\` — Télécharger \`index.html\` anonymisé & guide GitHub Pages`;
    }
    // 13. Cerveau IA en ligne ou bascule automatique sur Mode Local & Base de secours hors-ligne
    else {
      const canCallCloud = isDeviceOnline() && !adminOfflineSimMode && isGenerativeAiActive();
      if (canCallCloud) {
        const rawLlm = await callGenerativeBrain(text, 'admin');
        if (rawLlm) {
          const parsed = parseAgentDirectives(rawLlm, 'admin');
          const execNote = parsed.executed.length ? `\n\n**⚡ Actions exécutées :**\n${parsed.executed.map(x => `• ${x}`).join('\n')}` : '';
          reply.badge = '🛠️ Néma Support Pro';
          reply.text = `${parsed.text}${execNote}`;
          reply.actions = parsed.actions;
        }
      }
      if (!reply.text) {
        const off = buildOfflineSupportReply(text, !isDeviceOnline() || adminOfflineSimMode ? 'network' : 'fallback');
        reply.badge = off.badge;
        reply.text = off.text;
        reply.actions = off.actions;
      }
    }

    removeAdmTyping();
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
    if (adminUnlocked) {
      if (!lastDiagnostic) runFullTechnicalDiagnostic();
      maybeAutoSyncWeeklySupportDb();
    }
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
      maybeAutoSyncWeeklySupportDb();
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

  window.adminSelectLlmProvider = function (prov) {
    adminStore.llmConfig = adminStore.llmConfig || {};
    adminStore.llmConfig.provider = prov;
    if (prov === 'gemini') {
      adminStore.llmConfig.model = DEFAULT_GEMINI_MODEL;
      adminStore.llmConfig.endpoint = '';
    } else if (prov === 'mistral') {
      adminStore.llmConfig.model = 'mistral-small-latest';
      adminStore.llmConfig.endpoint = 'https://api.mistral.ai/v1/chat/completions';
    } else if (prov === 'openai') {
      adminStore.llmConfig.model = 'gpt-4o-mini';
      adminStore.llmConfig.endpoint = 'https://api.openai.com/v1/chat/completions';
    } else if (prov === 'proxy') {
      adminStore.llmConfig.model = DEFAULT_GEMINI_MODEL;
      if (!adminStore.llmConfig.endpoint) adminStore.llmConfig.endpoint = DEFAULT_PUBLIC_PROXY_URL;
    }
    saveAdminStore();
    renderAdminOverlay();
  };

  window.adminStudioSaveLlm = function (e) {
    e.preventDefault();
    const prov = document.getElementById('admLlmProvider').value || 'proxy';
    const epEl = document.getElementById('admLlmEndpoint');
    const keyEl = document.getElementById('admLlmKey');
    const modEl = document.getElementById('admLlmModel');
    const isEnabled = document.getElementById('admLlmEnabled').checked;
    adminStore.llmConfig = {
      enabled: isEnabled,
      userDisabled: !isEnabled,
      provider: prov,
      endpoint: epEl ? epEl.value.trim() : (prov === 'proxy' ? DEFAULT_PUBLIC_PROXY_URL : ''),
      model: modEl ? modEl.value.trim() : DEFAULT_GEMINI_MODEL,
      apiKey: keyEl ? keyEl.value.trim() : ''
    };
    saveAdminStore();
    syncNemaEngineBadge();
    recordAudit('Moteur IA Néma', adminStore.llmConfig.enabled ? `${prov.toUpperCase()} (${adminStore.llmConfig.model})` : 'Désactivé (Mode Local)');
    renderAdminOverlay();
    showToast(adminStore.llmConfig.enabled ? `🧠 ${getActiveAiLabel()} enregistré ! Cliquez sur « ⚡ Tester ».` : 'Mode Local activé.');
  };

  window.adminTestLlmConnection = async function () {
    if (!isGenerativeAiActive()) {
      showToast('Cochez « Activer » et renseignez votre clé Gemini (ou URL Proxy) puis cliquez sur Enregistrer.');
      return;
    }
    showToast('⚡ Test de connexion Gemini / IA en cours…');
    const reply = await callGenerativeBrain('Dis simplement bonjour en 1 phrase courte en confirmant que tu es bien connecté pour Nîmes en Commun.', 'citizen');
    if (reply) {
      adminChatMessages.push({
        id: 'atest' + Date.now(),
        role: 'ai',
        text: `✅ **Connexion IA vérifiée avec succès (${getActiveAiLabel()}) !**\n\nRéponse test :\n« *${reply}* »\n\nNéma Citoyenne et Néma Support Pro fonctionnent maintenant en **qualité générative complète**.`
      });
      adminActiveTab = 'chat';
      renderAdminOverlay();
      syncNemaEngineBadge();
      showToast('✅ IA générative opérationnelle !');
    } else {
      showToast('❌ Échec du test : vérifiez votre clé API, le modèle (ex. gemini-2.5-flash) ou l’URL du proxy.');
    }
  };

  window.copyCloudflareWorkerProxy = async function () {
    const workerCode = `export default {
  async fetch(request, env) {
    const cors = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    };
    if (request.method === "OPTIONS") return new Response(null, { headers: cors });

    const mistralKey = (env.MISTRAL_API_KEY || "").trim();
    const geminiKey = (env.NEMA_API_KEY || env.GEMINI_API_KEY || "").trim();

    if (request.method === "GET") {
      return new Response(JSON.stringify({
        ok: true,
        service: "Néma IA · Relais Universel (Mistral France + Gemini)",
        souverainMistral: Boolean(mistralKey),
        cleGemini: Boolean(geminiKey)
      }), { headers: { ...cors, "Content-Type": "application/json" } });
    }

    try {
      const { mode = "citizen", provider = "", model = "", systemPrompt = "", messages = [] } = await request.json();

      // 1. Priorité Souveraine Française : Mistral AI (si MISTRAL_API_KEY présent ou demandé)
      if ((provider === "mistral" || (mistralKey && provider !== "gemini")) && mistralKey) {
        const r = await fetch("https://api.mistral.ai/v1/chat/completions", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Authorization": \`Bearer \${mistralKey}\` },
          body: JSON.stringify({
            model: model && model.startsWith("mistral") ? model : "mistral-small-latest",
            messages: [{ role: "system", content: systemPrompt }, ...messages],
            temperature: 0.45,
            max_tokens: 900
          })
        });
        const d = await r.json();
        const reply = d?.choices?.[0]?.message?.content || "";
        if (reply) return new Response(JSON.stringify({ reply, engine: "mistral-france" }), { headers: { ...cors, "Content-Type": "application/json" } });
      }

      // 2. Relais Gemini + Recherche Google en direct
      if (!geminiKey) {
        return new Response(JSON.stringify({ error: "Ajoutez MISTRAL_API_KEY (France) ou NEMA_API_KEY dans Cloudflare" }), { status: 500, headers: { ...cors, "Content-Type": "application/json" } });
      }
      const chosenModel = model && model.startsWith("gemini") ? model : "gemini-3.5-flash-lite";
      const url = \`https://generativelanguage.googleapis.com/v1beta/models/\${encodeURIComponent(chosenModel)}:generateContent\`;
      const contents = messages.map(m => ({ role: m.role === "user" ? "user" : "model", parts: [{ text: String(m.content || "") }] }));
      const payload = { system_instruction: { parts: [{ text: systemPrompt }] }, contents, generationConfig: { temperature: 0.45, maxOutputTokens: 900 } };
      if (mode === "citizen") payload.tools = [{ google_search: {} }];
      const headers = { "Content-Type": "application/json", "x-goog-api-key": geminiKey };
      let r = await fetch(url, { method: "POST", headers, body: JSON.stringify(payload) });
      if (!r.ok && payload.tools) { delete payload.tools; r = await fetch(url, { method: "POST", headers, body: JSON.stringify(payload) }); }
      const d = await r.json();
      const cand = d?.candidates?.[0];
      let reply = cand?.content?.parts?.map(p => p.text || "").join("") || "";
      const chunks = cand?.groundingMetadata?.groundingChunks || [];
      if (chunks.length && reply && !reply.includes("[[ACTION:external|")) {
        chunks.filter(c => c?.web?.uri).slice(0, 2).forEach(c => {
          const lbl = String(c.web.title || "Source officielle").replace(/[\\[\\]|]/g, "").slice(0, 34);
          reply += \`\\n[[ACTION:external|\${c.web.uri}|🌐 \${lbl} ↗]]\`;
        });
      }
      return new Response(JSON.stringify({ reply, engine: "gemini" }), { headers: { ...cors, "Content-Type": "application/json" } });
    } catch (err) {
      return new Response(JSON.stringify({ error: String(err) }), { status: 500, headers: { ...cors, "Content-Type": "application/json" } });
    }
  }
};`;
    try {
      await navigator.clipboard.writeText(workerCode);
      showToast('📋 Code Proxy Universel (Mistral France + Gemini) copié !');
    } catch (e) {
      showToast('Copie impossible : autorisez le presse-papiers.');
    }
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

  window.adminAddInvoiceForm = function (e) {
    e.preventDefault();
    const category = document.getElementById('invCategory').value;
    const label = document.getElementById('invLabel').value.trim();
    const supplier = document.getElementById('invSupplier').value.trim();
    const amount = document.getElementById('invAmount').value;
    const qty = document.getElementById('invQty').value || 1;
    const year = document.getElementById('invYear').value || CURRENT_CALIBRATION_YEAR;
    const res = addSupplierInvoice({ category, label, supplier, amount, qty, year }, false);
    if (!res.ok) { showToast(`❌ ${res.error}`); return; }
    renderAdminOverlay();
    showToast(`🧾 Facture intégrée → barème « ${BAREME_SHORT_LABELS[category]} » : ${formatEuro(res.cal.calibratedCost)}`);
  };

  window.toggleInvoiceExcluded = function (id) {
    const inv = (adminStore.invoiceHistory || []).find(x => x.id === id);
    if (!inv) return;
    inv.excluded = !inv.excluded;
    applyCalibratedBaremeToRuntime();
    renderAdminOverlay();
    showToast(inv.excluded ? 'Facture exclue du calcul du barème.' : 'Facture réintégrée au calcul.');
  };

  window.deleteSupplierInvoice = function (id) {
    createSnapshot('Avant suppression facture');
    adminStore.invoiceHistory = (adminStore.invoiceHistory || []).filter(x => x.id !== id);
    applyCalibratedBaremeToRuntime();
    recordAudit('Facture supprimée (confidentiel)', 'Barèmes recalculés');
    renderAdminOverlay();
    showToast('🗑️ Facture supprimée et barèmes recalculés.');
  };

  window.clearAllInvoices = function () {
    createSnapshot('Avant purge factures');
    adminStore.invoiceHistory = [];
    adminStore.calibratedBareme = {};
    applyCalibratedBaremeToRuntime();
    recordAudit('Barèmes réinitialisés', 'Retour aux barèmes standards');
    renderAdminOverlay();
    showToast('↺ Barèmes remis aux valeurs standards.');
  };

  function loadDemoInvoices() {
    createSnapshot('Avant chargement factures démo');
    const demos = [
      { category: 'fontaine', label: 'Pose fontaine potable inox + raccordement', supplier: 'HydroGard TP (conf.)', amount: 18400, qty: 1, year: 2025 },
      { category: 'fontaine', label: 'Point fraîcheur pierre de Lens — Centre', supplier: 'Fontainerie Occitane (conf.)', amount: 17200, qty: 1, year: 2026 },
      { category: 'banc', label: 'Lot 4 bancs bois/pierre PMR', supplier: 'Mobilier Sud (conf.)', amount: 10800, qty: 1, year: 2025 },
      { category: 'arbre', label: 'Plantation 12 arbres méditerranéens + fosses', supplier: 'Pépinières Garrigue (conf.)', amount: 52500, qty: 1, year: 2025 }
    ];
    demos.forEach(d => addSupplierInvoice(d, true));
    applyCalibratedBaremeToRuntime();
    renderAdminOverlay();
    showToast('🧾 4 factures démo intégrées (barèmes recalibrés) !');
  }
  window.loadDemoInvoices = loadDemoInvoices;

  window.downloadInvoiceCsvTemplate = function () {
    const csv = [
      'categorie;libelle;fournisseur;montant_ttc;quantite;annee',
      'fontaine;Fontaine eau potable Halles;Entreprise Exemple TP;18400;1;2025',
      'banc;Lot bancs pierre de Lens;Mobilier Sud;10200;1;2026',
      'arbre;Plantation micro-foret 15 arbres;Pepiniere Gard;51000;1;2025',
      'ombriere;Voiles ombrage biosources;Structures Sud;72000;1;2026'
    ].join('\n');
    downloadTextFile('modele-factures-nimes-confidentiel.csv', csv, 'text/csv;charset=utf-8');
    showToast('📄 Modèle CSV téléchargé !');
  };

  window.adminImportInvoicesFile = function (input) {
    const file = input.files && input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '').trim();
      let imported = 0;
      createSnapshot('Avant import lot factures');
      try {
        if (file.name.toLowerCase().endsWith('.json')) {
          const arr = JSON.parse(content);
          (Array.isArray(arr) ? arr : [arr]).forEach(row => {
            const r = addSupplierInvoice({
              category: row.category || row.categorie,
              label: row.label || row.libelle,
              supplier: row.supplier || row.fournisseur,
              amount: row.amount || row.montant || row.montant_ttc,
              qty: row.qty || row.quantite || 1,
              year: row.year || row.annee || CURRENT_CALIBRATION_YEAR
            }, true);
            if (r.ok) imported++;
          });
        } else {
          const lines = content.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
          lines.forEach((line, idx) => {
            if (idx === 0 && /montant|categorie|fournisseur/i.test(line)) return;
            const sep = line.includes(';') ? ';' : ',';
            const cols = line.split(sep).map(c => c.trim().replace(/^"|"$/g, ''));
            if (cols.length >= 2) {
              const r = cols.length >= 4
                ? addSupplierInvoice({ category: cols[0], label: cols[1], supplier: cols[2], amount: cols[3], qty: cols[4] || 1, year: cols[5] || CURRENT_CALIBRATION_YEAR }, true)
                : addSupplierInvoice({ label: cols[0], amount: cols[1], year: cols[2] || CURRENT_CALIBRATION_YEAR }, true);
              if (r.ok) imported++;
            }
          });
        }
        applyCalibratedBaremeToRuntime();
        renderAdminOverlay();
        showToast(imported > 0 ? `🧾 ${imported} facture(s) intégrée(s) — barèmes recalibrés !` : '❌ Aucune facture valide détectée.');
      } catch (err) {
        showToast('❌ Format de fichier non reconnu (utilisez CSV ou JSON).');
      }
    };
    reader.readAsText(file);
  };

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
        if (m.typing) {
          return `<div class="flex justify-start"><div class="bg-white border border-slate-200 text-slate-600 px-3 py-2 rounded-2xl rounded-bl-sm text-xs font-semibold animate-pulse shadow-sm">${escapeHtml(m.badge || '🛠️ Néma Support cherche…')}</div></div>`;
        }
        const formatted = escapeHtml(m.text)
          .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
          .replace(/\*(.*?)\*/g, '<em>$1</em>')
          .replace(/`(.*?)`/g, '<code class="px-1 py-0.5 rounded bg-slate-100 text-slate-800 font-mono text-[11px]">$1</code>')
          .replace(/\n/g, '<br/>');
        if (m.role === 'user') {
          return `<div class="flex justify-end"><div class="max-w-[88%] bg-slate-900 text-white px-3 py-2 rounded-2xl rounded-br-sm leading-relaxed">${formatted}</div></div>`;
        }
        const badgeLabel = m.badge || '🛠️ Néma Support Pro';
        const isLocalBadge = badgeLabel.includes('Local') || badgeLabel.includes('Base');
        return `
          <div class="flex justify-start">
            <div class="max-w-[96%] bg-white border ${isLocalBadge ? 'border-amber-300' : 'border-slate-200'} text-slate-900 px-3 py-2.5 rounded-2xl rounded-bl-sm space-y-2 shadow-sm">
              <div class="text-[10px] font-extrabold uppercase ${isLocalBadge ? 'text-amber-700' : 'text-emerald-700'} border-b border-slate-100 pb-1">${escapeHtml(badgeLabel)}</div>
              <div class="leading-relaxed">${formatted}</div>
              ${m.actions && m.actions.length ? `<div class="flex flex-wrap gap-1.5 pt-0.5">${m.actions.map(a => `<button type="button" onclick="${a.fn}" class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-900 text-[11px] font-bold cursor-pointer">${a.label}</button>`).join('')}</div>` : ''}
            </div>
          </div>
        `;
      }).join('');

      tabBody = `
        <div class="px-3 py-2 bg-white border-b border-slate-200 flex gap-1.5 overflow-x-auto pill-scroll shrink-0">
          <button type="button" onclick="prefillAdminPrompt('Facture : Fontaine potable Halles | 18400 | 2025 | fontaine')" class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200 whitespace-nowrap cursor-pointer">🧾 Facture</button>
          <button type="button" onclick="runAdminQuickCmd('baremes')" class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 whitespace-nowrap cursor-pointer">📊 Barèmes</button>
          <button type="button" onclick="runAdminQuickCmd('diagnostic')" class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 whitespace-nowrap cursor-pointer">🩺 Diagnostic</button>
          <button type="button" onclick="runAdminQuickCmd('autofix')" class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap cursor-pointer">🔧 Auto-réparer</button>
          <button type="button" onclick="runAdminQuickCmd('base locale')" class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-900 border border-amber-300 whitespace-nowrap cursor-pointer">🗄️ Base Locale</button>
          <button type="button" onclick="prefillAdminPrompt('Annonce : ')" class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-50 text-blue-800 border border-blue-200 whitespace-nowrap cursor-pointer">📢 Annonce</button>
          <button type="button" onclick="runAdminQuickCmd('deployer')" class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-800 border border-slate-300 whitespace-nowrap cursor-pointer">🚀 Déployer</button>
        </div>
        <div id="adminMessagesBox" class="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs bg-slate-50">${msgsHtml}</div>
        <form onsubmit="sendAdminChatForm(event)" class="p-2.5 bg-white border-t border-slate-200 flex gap-1.5 shrink-0">
          <input id="adminChatInput" type="text" required placeholder="Ex : problème cache mobile, diagnostic, base locale, Facture : ..." class="flex-1 min-w-0 bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-slate-900" />
          <button type="submit" class="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold shrink-0 cursor-pointer">Envoyer</button>
        </form>
      `;
    } else if (adminActiveTab === 'baremes') {
      const invoices = adminStore.invoiceHistory || [];
      const cal = adminStore.calibratedBareme || {};
      const calCount = Object.keys(cal).length;

      tabBody = `
        <div class="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs bg-slate-50">
          <!-- Garantie Confidentialité -->
          <div class="bg-slate-900 text-white rounded-2xl p-3.5 space-y-1.5">
            <div class="flex items-center justify-between gap-2">
              <span class="text-[10px] font-extrabold uppercase text-emerald-300">🔒 Coffre Privé · Secret des affaires respecté</span>
              <span class="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-bold">${invoices.length} facture(s)</span>
            </div>
            <p class="text-[11px] text-slate-200 leading-relaxed">
              Les factures saisies ici ne sont <strong>jamais affichées aux citoyens</strong> ni exportées dans <code>index.html</code>. Seuls les <strong>barèmes agrégés anonymisés</strong> (actualisés +2,5 %/an BTP) sont utilisés par Néma.
            </p>
          </div>

          <!-- Ajouter une facture fournisseur -->
          <form onsubmit="adminAddInvoiceForm(event)" class="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5">
            <div class="flex items-center justify-between gap-2">
              <span class="font-bold text-slate-900">➕ Intégrer une facture fournisseur</span>
              <button type="button" onclick="loadDemoInvoices()" class="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold cursor-pointer">✨ 4 factures démo</button>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <select id="invCategory" class="bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-2 text-xs">
                ${BASE_BAREME_SNAPSHOT.map(cat => `<option value="${cat.key}">${cat.shortLabel}</option>`).join('')}
              </select>
              <input id="invAmount" type="number" min="500" step="100" required placeholder="Montant TTC (€)" class="bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-2 text-xs" />
            </div>
            <input id="invLabel" type="text" required placeholder="Objet interne (ex : Pose fontaine inox Halles)" class="w-full bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-2 text-xs" />
            <div class="grid grid-cols-3 gap-2">
              <input id="invSupplier" type="text" placeholder="Fournisseur (privé)" class="bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-2 text-xs" />
              <input id="invQty" type="number" min="1" value="1" title="Quantité de projets/lots" placeholder="Qté" class="bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-2 text-xs" />
              <input id="invYear" type="number" min="2018" max="2026" value="2025" title="Année de facture" placeholder="Année" class="bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-2 text-xs" />
            </div>
            <div class="flex flex-wrap gap-2 items-center">
              <button type="submit" class="flex-1 py-2 rounded-xl bg-slate-900 text-white font-bold cursor-pointer">Intégrer &amp; Recalibrer</button>
              <label class="px-3 py-2 rounded-xl bg-blue-50 text-blue-800 border border-blue-200 font-bold cursor-pointer">📥 CSV/JSON<input type="file" accept=".csv,.json,.txt" onchange="adminImportInvoicesFile(this)" class="hidden" /></label>
              <button type="button" onclick="downloadInvoiceCsvTemplate()" class="px-2.5 py-2 rounded-xl bg-slate-100 text-slate-800 font-bold cursor-pointer" title="Modèle CSV">📄</button>
            </div>
          </form>

          <!-- Tableau Avant / Après des barèmes publics -->
          <div class="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2">
            <div class="flex items-center justify-between">
              <span class="font-bold text-slate-900">📊 Barèmes publics recalibrés (${calCount}/${BASE_BAREME_SNAPSHOT.length})</span>
              ${invoices.length || calCount ? '<button type="button" onclick="clearAllInvoices()" class="text-[11px] font-bold text-red-700 hover:underline cursor-pointer">↺ Standards</button>' : ''}
            </div>
            <div class="space-y-1.5">
              ${BASE_BAREME_SNAPSHOT.map(cat => {
                const c = cal[cat.key];
                const sign = c ? (c.deltaPct >= 0 ? `+${c.deltaPct}%` : `${c.deltaPct}%`) : '';
                return `
                  <div class="flex items-center justify-between gap-2 py-1.5 px-2.5 rounded-lg border ${c ? 'bg-emerald-50/70 border-emerald-200' : 'bg-slate-50 border-slate-200'}">
                    <div class="min-w-0">
                      <div class="font-semibold text-slate-900 truncate">${cat.shortLabel}</div>
                      <div class="text-[10px] text-slate-600">${c ? `${c.confidence} · fourchette ±${Math.round(c.marginPct * 100)}%` : 'Barème standard (±15%)'}</div>
                    </div>
                    <div class="text-right shrink-0 tabular-nums">
                      ${c ? `<div class="font-extrabold text-emerald-800">${formatEuro(c.calibratedCost)}</div><div class="text-[10px] text-slate-500">Base ${formatEuro(cat.baseCost)} (${sign})</div>` : `<div class="font-bold text-slate-700">${formatEuro(cat.baseCost)}</div>`}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <!-- Historique privé des factures (uniquement visible ici) -->
          <div class="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2">
            <div class="font-bold text-slate-900">🗂️ Historique privé des factures (${invoices.length})</div>
            ${invoices.length ? invoices.map(inv => `
              <div class="p-2.5 rounded-xl border ${inv.excluded ? 'bg-slate-100 border-slate-200 opacity-60' : inv.isOutlier ? 'bg-amber-50 border-amber-300' : 'bg-slate-50 border-slate-200'} space-y-1">
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0">
                    <div class="font-bold text-slate-900 truncate">${escapeHtml(inv.label)}</div>
                    <div class="text-[10px] text-slate-600">${BAREME_SHORT_LABELS[inv.category]} · ${escapeHtml(inv.supplier)} · ${inv.year}${inv.qty > 1 ? ` · Qté ${inv.qty}` : ''}</div>
                  </div>
                  <strong class="tabular-nums text-slate-900 shrink-0">${formatEuro(inv.amount)}</strong>
                </div>
                <div class="flex items-center justify-between gap-2 pt-1">
                  <span class="text-[10px] ${inv.isOutlier ? 'font-bold text-amber-800' : 'text-slate-500'}">
                    ${inv.isOutlier ? '⚠️ Écart atypique (pondération réduite)' : `Actualisé 2026 : ${formatEuro(inv.adjustedUnit || inv.amount)}`}
                  </span>
                  <div class="flex gap-1.5">
                    <button type="button" onclick="toggleInvoiceExcluded('${inv.id}')" class="px-2 py-0.5 rounded bg-white border border-slate-300 text-[10px] font-bold cursor-pointer">${inv.excluded ? 'Réinclure' : 'Exclure'}</button>
                    <button type="button" onclick="deleteSupplierInvoice('${inv.id}')" class="px-2 py-0.5 rounded bg-red-50 text-red-700 text-[10px] font-bold cursor-pointer">✕</button>
                  </div>
                </div>
              </div>
            `).join('') : '<p class="text-slate-500 italic">Aucune facture enregistrée. Ajoutez-en une ci-dessus, importez un CSV, ou cliquez sur « ✨ 4 factures démo ».</p>'}
          </div>
        </div>
      `;
    } else if (adminActiveTab === 'diag') {
      const offDates = formatOfflineSyncDates();
      const onlineNow = isDeviceOnline() && !adminOfflineSimMode;
      const hebdoEntries = (offlineSupportDb.entries || []).filter(e => e.origin === 'hebdo').length;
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

          <!-- Base Locale de Secours Hors-Ligne (Recensement hebdomadaire automatique) -->
          <div class="bg-white border-2 ${onlineNow ? 'border-emerald-200' : 'border-amber-400'} rounded-2xl p-3.5 space-y-2.5 shadow-sm">
            <div class="flex items-center justify-between gap-2">
              <div>
                <div class="font-extrabold text-slate-900">🗄️ Base Locale de Secours Hors-Ligne</div>
                <div class="text-[10px] text-slate-600">Recensement hebdomadaire auto des pannes &amp; solutions web/mobile</div>
              </div>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${onlineNow ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-amber-100 text-amber-900 border border-amber-300'}">${onlineNow ? '🟢 En ligne' : '📡 Mode Local actif'}</span>
            </div>
            <div class="grid grid-cols-2 gap-2 text-[11px]">
              <div class="bg-slate-50 border border-slate-200 rounded-xl p-2">
                <div class="text-slate-500 text-[10px]">Fiches hors-ligne</div>
                <div class="font-extrabold text-slate-900">${offlineSupportDb.entries.length} fiches <span class="font-normal text-slate-500">(${hebdoEntries} veille hebdo)</span></div>
              </div>
              <div class="bg-slate-50 border border-slate-200 rounded-xl p-2">
                <div class="text-slate-500 text-[10px]">Prochaine MAJ hebdo</div>
                <div class="font-extrabold text-slate-900">${escapeHtml(offDates.nextTxt)}</div>
              </div>
            </div>
            <div class="text-[10.5px] text-slate-600">Dernière synchro : <strong>${escapeHtml(offDates.lastTxt)}</strong></div>
            <div class="flex flex-wrap gap-1.5">
              <button type="button" onclick="adminSyncOfflineDbNow()" class="flex-1 py-1.5 px-2.5 rounded-xl bg-slate-900 text-white text-[11px] font-bold cursor-pointer">${adminOfflineSyncInProgress ? '⏳ Recensement…' : '🔄 Recenser maintenant'}</button>
              <button type="button" onclick="adminToggleOfflineSimMode()" class="py-1.5 px-2.5 rounded-xl ${adminOfflineSimMode ? 'bg-emerald-600 text-white' : 'bg-amber-50 text-amber-900 border border-amber-300'} text-[11px] font-bold cursor-pointer">${adminOfflineSimMode ? '🟢 Quitter test hors-ligne' : '🧪 Tester hors-ligne'}</button>
              <button type="button" onclick="adminExportOfflineDbJson()" class="py-1.5 px-2.5 rounded-xl bg-slate-100 text-slate-800 text-[11px] font-bold cursor-pointer" title="Exporter la base locale JSON">💾 JSON</button>
            </div>
            <details class="text-[11px] pt-1 border-t border-slate-100">
              <summary class="font-bold text-slate-700 cursor-pointer">Voir les dernières fiches en base locale (${offlineSupportDb.entries.length})</summary>
              <div class="mt-2 space-y-1.5 max-h-40 overflow-y-auto">
                ${offlineSupportDb.entries.slice(0, 8).map(e => `
                  <div class="p-2 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                    <div class="min-w-0">
                      <div class="font-bold text-slate-900 truncate">${escapeHtml(e.title)}</div>
                      <div class="text-[10px] text-slate-500">${escapeHtml(e.category)} · ${escapeHtml(e.updatedAt || 'Socle')}</div>
                    </div>
                    <button type="button" onclick="setAdminTab('chat'); runAdminQuickCmd('${escapeHtml(e.title.slice(0, 38)).replace(/'/g, "\\'")}');" class="px-2 py-1 rounded bg-white border border-slate-300 text-[10px] font-bold shrink-0 cursor-pointer">Ouvrir</button>
                  </div>
                `).join('')}
              </div>
            </details>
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
    } else if (adminActiveTab === 'cockpit') {
      const sigs = (typeof innov !== 'undefined' && innov.quickSignals) ? innov.quickSignals : [];
      const resolvedCount = sigs.filter(s => s.status === 'Résolu').length;
      const inProgCount = sigs.filter(s => s.status === 'Programmé').length;
      const openCount = Math.max(0, sigs.length - resolvedCount - inProgCount);
      const totalCrew = state.posts.reduce((acc, p) => acc + (typeof getCrewCount === 'function' ? getCrewCount(p.id) : 0), 0);
      const helpCount = (typeof innov !== 'undefined' && innov.helpRequests) ? innov.helpRequests.length : 0;
      const avoidedCalls = 420 + (state.aiMessages.length * 12) + (sigs.length * 4);
      const activeRole = adminStore.activeRole || 'Maire / DGS';
      const heatRows = QUARTERS.slice(0, 7).map(q => {
        const pCnt = state.posts.filter(p => p.territoryKey === q.key).length;
        const sCnt = sigs.filter(s => s.quarter === q.key).length;
        const supSum = state.posts.filter(p => p.territoryKey === q.key).reduce((a, p) => a + (p.support || 0), 0);
        const pct = Math.min(100, Math.max(12, Math.round((pCnt * 22) + (sCnt * 18) + (supSum / 14))));
        return { q, pCnt, sCnt, supSum, pct };
      });

      tabBody = `
        <div class="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs bg-slate-50">
          <!-- En-tête Cockpit du Maire & Rapport Hebdo PDF -->
          <div class="rounded-2xl p-4 text-white space-y-2.5" style="background: linear-gradient(135deg, #0F172A 0%, #1D3E63 100%);">
            <div class="flex items-start justify-between gap-2">
              <div>
                <div class="text-[10px] font-extrabold uppercase text-emerald-300">📊 Cockpit Décisionnel · ${escapeHtml(activeRole)}</div>
                <div class="font-roman text-lg font-bold leading-snug mt-0.5">Pilotage de la Commune en Direct</div>
              </div>
              <a href="./presentation-maire.html" target="_blank" rel="noopener noreferrer" class="px-2.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-[10.5px] font-bold shrink-0">🎯 Pitch Maire ↗</a>
            </div>
            <div class="grid grid-cols-2 gap-2 text-[11px]">
              <div class="bg-white/10 rounded-xl p-2.5">
                <div class="text-slate-300 text-[10px]">Appels évités (est./mois)</div>
                <div class="font-extrabold text-base text-emerald-300">~${avoidedCalls} appels</div>
              </div>
              <div class="bg-white/10 rounded-xl p-2.5">
                <div class="text-slate-300 text-[10px]">Économie vs SaaS classiques</div>
                <div class="font-extrabold text-base text-amber-300">~42 000 €/an</div>
              </div>
              <div class="bg-white/10 rounded-xl p-2.5">
                <div class="text-slate-300 text-[10px]">Signalements 15s</div>
                <div class="font-extrabold text-sm">${sigs.length} total <span class="font-normal text-emerald-300">(${resolvedCount} résolus)</span></div>
              </div>
              <div class="bg-white/10 rounded-xl p-2.5">
                <div class="text-slate-300 text-[10px]">Citoyens mobilisés</div>
                <div class="font-extrabold text-sm">${totalCrew} équipages · ${helpCount} coups de pouce</div>
              </div>
            </div>
            <button type="button" onclick="openMayorWeeklyReport()" class="w-full py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-extrabold text-xs cursor-pointer">
              📄 Générer le Rapport Hebdo du Maire (PDF / Impression)
            </button>
          </div>

          <!-- Diffuser une Alerte Push sur demande -->
          <form onsubmit="broadcastMunicipalPushAlert(event)" class="bg-white border-2 border-[#E6B8BF] rounded-2xl p-3.5 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <span class="font-extrabold text-slate-900">🔔 Diffuser une Alerte Push sur demande</span>
              <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-50 text-red-800">Temps réel</span>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <select id="pushTargetQuarter" class="bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-2 text-xs">
                <option value="all">📍 Toute la commune</option>
                ${QUARTERS.map(q => `<option value="${q.key}">${q.short}</option>`).join('')}
              </select>
              <select id="pushTargetLevel" class="bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-2 text-xs">
                <option value="info">ℹ️ Info / Cantine / Agenda</option>
                <option value="warn">⚠️ Vigilance / Travaux / Eau</option>
                <option value="urgent">🚨 Alerte Canicule / Cévenole</option>
              </select>
            </div>
            <input id="pushAlertMsg" type="text" required placeholder="Ex : Coupure d’eau secteur Écusson 14h–16h · Rétablissement prévu 16h" class="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs" />
            <button type="submit" class="w-full py-2 rounded-xl bg-[#C41E3A] hover:bg-[#9B162D] text-white font-extrabold text-xs cursor-pointer">
              📢 Envoyer l’alerte + Notification Push
            </button>
          </form>

          <!-- Carte thermique par quartier -->
          <div class="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2">
            <div class="font-extrabold text-slate-900">🗺️ Thermomètre d’activité par quartier</div>
            <div class="space-y-2">
              ${heatRows.map(r => `
                <div class="space-y-1">
                  <div class="flex items-center justify-between text-[11px]">
                    <span class="font-bold text-slate-800">${r.q.short}</span>
                    <span class="text-slate-500">${r.pCnt} projet(s) · ${r.sCnt} signal. · ${r.supSum} soutiens</span>
                  </div>
                  <div class="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div class="h-full rounded-full" style="width:${r.pct}%; background:${r.q.color};"></div>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>

          <!-- Suivi & Traitement des Signalements 15s -->
          <div class="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <span class="font-extrabold text-slate-900">⚡ Suivi Signalements (${openCount} reçus · ${inProgCount} prog. · ${resolvedCount} résolus)</span>
              <button type="button" onclick="exportSignalsCsv()" class="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 text-[10.5px] font-bold cursor-pointer">📥 CSV</button>
            </div>
            ${sigs.length ? sigs.slice(0, 6).map(s => {
              const st = s.status || 'Reçu';
              const stCls = st === 'Résolu' ? 'bg-emerald-100 text-emerald-800' : st === 'Programmé' ? 'bg-blue-100 text-blue-800' : 'bg-amber-100 text-amber-900';
              const tInfo = typeof getSignalType === 'function' ? getSignalType(s.cat) : { icon: '⚡', label: s.cat };
              return `
                <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <div class="flex items-center justify-between gap-2">
                    <span class="font-bold text-slate-900 truncate">${tInfo.icon} ${escapeHtml(s.id)} · ${escapeHtml(s.service)}</span>
                    <span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold ${stCls}">${escapeHtml(st)}</span>
                  </div>
                  <div class="text-[11px] text-slate-600">${s.location ? `📍 ${escapeHtml(s.location)} — ` : ''}${escapeHtml(s.text)}</div>
                  <div class="flex items-center justify-between gap-2 pt-1">
                    <span class="text-[10px] text-slate-500">${escapeHtml(s.date)}</span>
                    <button type="button" onclick="advanceSignalStatus('${s.id}')" class="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[10px] font-bold cursor-pointer">${st === 'Reçu' ? '▶ Passer Programmé' : st === 'Programmé' ? '✅ Marquer Résolu' : '↺ Rouvrir'}</button>
                  </div>
                </div>
              `;
            }).join('') : '<p class="text-slate-500 italic">Aucun signalement enregistré.</p>'}
          </div>
        </div>
      `;
    } else {
      const cMenus = getCantineMenus();
      const cloudCfg = adminStore.cloudDbConfig || { enabled: false, provider: 'supabase', url: '', anonKey: '' };
      const activeRole = adminStore.activeRole || 'Maire / DGS';
      tabBody = `
        <div class="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs bg-slate-50">
          <!-- Profil Agent / Multi-Rôles -->
          <div class="bg-white border border-slate-200 rounded-xl p-3 flex items-center justify-between gap-2">
            <div>
              <div class="font-bold text-slate-900">👤 Rôle actif (Audit horodaté)</div>
              <div class="text-[10px] text-slate-500">Traçabilité des actions par service municipal</div>
            </div>
            <select onchange="setAdminRole(this.value)" class="bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-1.5 text-[11px] font-bold">
              ${['Maire / DGS', 'Communication', 'Services Techniques', 'Modérateur Citoyen'].map(r => `<option value="${r}" ${activeRole === r ? 'selected' : ''}>${r}</option>`).join('')}
            </select>
          </div>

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

          <!-- Menus Cantines Scolaires (éditable en 30s) -->
          <form onsubmit="saveAdminCantineMenus(event)" class="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2">
            <div class="font-bold text-slate-900">🍽️ Menus des Cantines de la semaine (affiché dans Ma Ville)</div>
            ${cMenus.map((m, idx) => `
              <div class="flex items-center gap-2">
                <span class="w-12 font-bold text-slate-600 shrink-0">${m.day}</span>
                <input id="cantineDay_${idx}" type="text" value="${escapeHtml(m.dish)}" class="flex-1 bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-[11px]" />
              </div>
            `).join('')}
            <button type="submit" class="w-full py-2 rounded-xl bg-emerald-700 text-white font-bold cursor-pointer">💾 Mettre à jour les menus cantines</button>
          </form>

          <!-- Souveraineté IA Française (Mistral AI) & Relais Cloud -->
          <form onsubmit="adminStudioSaveLlm(event)" class="bg-emerald-50/70 border border-emerald-300 rounded-xl p-3.5 space-y-2.5">
            <div class="flex items-center justify-between gap-2">
              <div class="font-bold text-slate-900">🇫🇷 Moteur IA · Souveraineté Mistral (France) ou Relais Cloud</div>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold ${isGenerativeAiActive() ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'}">${getActiveAiLabel()}</span>
            </div>
            <p class="text-[11px] text-slate-700 leading-snug">
              Choisissez <strong>🇫🇷 Mistral AI (100 % français, hébergé en UE — <a href="https://console.mistral.ai/" target="_blank" rel="noopener noreferrer" class="underline font-bold text-emerald-800">console.mistral.ai ↗</a>)</strong> ou le <strong>Relais Public Cloudflare</strong> (zéro clé exposée, bascule Mistral/Gemini en 1 variable).
            </p>
            <label class="flex items-center gap-2 font-bold text-slate-900 cursor-pointer">
              <input id="admLlmEnabled" type="checkbox" ${adminStore.llmConfig && adminStore.llmConfig.enabled ? 'checked' : ''} />
              Activer le moteur IA en ligne (bascule auto Mode Local si coupure)
            </label>
            <div class="grid grid-cols-2 gap-2">
              <select id="admLlmProvider" onchange="adminSelectLlmProvider(this.value)" class="bg-white border border-slate-300 rounded-xl px-2.5 py-2 text-xs font-semibold">
                <option value="proxy" ${adminStore.llmConfig && adminStore.llmConfig.provider === 'proxy' ? 'selected' : ''}>☁️ Relais Public (Mistral / Gemini)</option>
                <option value="mistral" ${adminStore.llmConfig && adminStore.llmConfig.provider === 'mistral' ? 'selected' : ''}>🇫🇷 Mistral AI Direct (France)</option>
                <option value="gemini" ${(!adminStore.llmConfig || !adminStore.llmConfig.provider || adminStore.llmConfig.provider === 'gemini') ? 'selected' : ''}>✨ Google Gemini Direct</option>
                <option value="openai" ${adminStore.llmConfig && adminStore.llmConfig.provider === 'openai' ? 'selected' : ''}>🌐 OpenAI / Souverain UE</option>
              </select>
              <input id="admLlmModel" type="text" value="${escapeHtml((adminStore.llmConfig && adminStore.llmConfig.model) || DEFAULT_GEMINI_MODEL)}" placeholder="mistral-small-latest" class="bg-white border border-slate-300 rounded-xl px-2.5 py-2 text-xs" />
            </div>
            ${adminStore.llmConfig && adminStore.llmConfig.provider === 'proxy' ? `
              <input id="admLlmEndpoint" type="url" value="${escapeHtml(adminStore.llmConfig.endpoint || DEFAULT_PUBLIC_PROXY_URL)}" placeholder="https://nema-mairie.workers.dev" class="w-full bg-white border border-slate-300 rounded-xl px-2.5 py-2 text-xs" />
            ` : (!adminStore.llmConfig || !adminStore.llmConfig.provider || adminStore.llmConfig.provider === 'gemini') ? `
              <input id="admLlmKey" type="password" value="${escapeHtml(adminStore.llmConfig ? adminStore.llmConfig.apiKey : '')}" placeholder="Clé API Gemini (stockée en local uniquement)" class="w-full bg-white border border-slate-300 rounded-xl px-2.5 py-2 text-xs" />
            ` : `
              <input id="admLlmEndpoint" type="url" value="${escapeHtml(adminStore.llmConfig.endpoint || 'https://api.mistral.ai/v1/chat/completions')}" placeholder="https://api.mistral.ai/v1/chat/completions" class="w-full bg-white border border-slate-300 rounded-xl px-2.5 py-2 text-xs" />
              <input id="admLlmKey" type="password" value="${escapeHtml(adminStore.llmConfig.apiKey || '')}" placeholder="Clé API Mistral France (stockée en local)" class="w-full bg-white border border-slate-300 rounded-xl px-2.5 py-2 text-xs" />
            `}
            <div class="flex gap-2">
              <button type="submit" class="flex-1 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer">💾 Enregistrer</button>
              <button type="button" onclick="adminTestLlmConnection()" class="px-3 py-2 rounded-xl bg-slate-900 text-white font-bold cursor-pointer">⚡ Tester</button>
            </div>
            <div class="pt-1 border-t border-emerald-200 flex items-center justify-between gap-2 text-[10.5px]">
              <span class="text-slate-600">Relais souverain Mairie (Mistral + Gemini) :</span>
              <button type="button" onclick="copyCloudflareWorkerProxy()" class="font-bold text-emerald-800 underline cursor-pointer shrink-0">📋 Copier Proxy Universel</button>
            </div>
          </form>

          <!-- Connecteur Base Partagée Souveraine UE (Multi-utilisateurs) -->
          <form onsubmit="saveAdminCloudDbConfig(event)" class="bg-white border border-blue-200 rounded-xl p-3.5 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <div class="font-bold text-slate-900">☁️ Base Partagée Temps Réel (UE · Supabase / PocketBase)</div>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${cloudCfg.enabled && cloudCfg.url ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-600'}">${cloudCfg.enabled && cloudCfg.url ? 'Connectée' : 'Mode Autonome'}</span>
            </div>
            <p class="text-[11px] text-slate-600">Branchez en 2 champs la base hébergée en France/UE (OVHcloud, Scaleway ou Supabase Paris) pour partager votes, projets et signalements entre tous les habitants.</p>
            <label class="flex items-center gap-2 text-[11px] font-semibold cursor-pointer">
              <input id="admCloudDbEnabled" type="checkbox" ${cloudCfg.enabled ? 'checked' : ''} /> Activer la synchronisation temps réel UE
            </label>
            <input id="admCloudDbUrl" type="url" value="${escapeHtml(cloudCfg.url || '')}" placeholder="https://votre-commune.supabase.co (ou PocketBase OVH)" class="w-full bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-2 text-xs" />
            <input id="admCloudDbKey" type="password" value="${escapeHtml(cloudCfg.anonKey || '')}" placeholder="Clé publique Anon (RLS activé)" class="w-full bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-2 text-xs" />
            <div class="flex gap-2">
              <button type="submit" class="flex-1 py-2 rounded-xl bg-blue-700 text-white font-bold cursor-pointer">💾 Enregistrer Base UE</button>
              <button type="button" onclick="testAdminCloudDbConnection()" class="px-3 py-2 rounded-xl bg-slate-100 text-slate-900 font-bold cursor-pointer">⚡ Tester</button>
            </div>
          </form>

          <!-- Réglages rapides & Passation Mairie 100 % Autonome -->
          <form onsubmit="adminStudioSaveSettings(event)" class="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5">
            <div class="font-bold text-slate-900">🔑 Identité Commune, Services &amp; Passation Autonome</div>
            <div class="grid grid-cols-2 gap-2">
              <div><label class="block text-[11px] font-semibold mb-1">Nom de l’appli / Commune</label><input id="admBrandTitle" type="text" value="${escapeHtml(adminStore.brandTitle || 'Nîmes en Commun')}" class="w-full bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-2 text-xs" /></div>
              <div><label class="block text-[11px] font-semibold mb-1">Plafond Budget (€)</label><input id="admBudgetCap" type="number" min="100000" step="50000" value="${state.budgetCap}" class="w-full bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-2 text-xs" /></div>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <div><label class="block text-[11px] font-semibold mb-1">E-mail Services Techniques</label><input id="admServiceEmail" type="email" value="${escapeHtml(adminStore.serviceEmail || 'services-techniques@ville-nimes.fr')}" class="w-full bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-2 text-xs" /></div>
              <div><label class="block text-[11px] font-semibold mb-1">Nouveau PIN Admin</label><input id="admPinNew" type="password" placeholder="Changer le PIN (passation)" class="w-full bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-2 text-xs" /></div>
            </div>
            <button type="submit" class="w-full py-2 rounded-xl bg-emerald-700 text-white font-bold cursor-pointer">Appliquer les réglages</button>
          </form>

          <!-- Publication autonome, Passation & Sauvegardes -->
          <div class="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5">
            <div class="font-bold text-slate-900">📦 Passation Totale, Déploiement &amp; Sauvegarde</div>
            <p class="text-[11px] text-slate-600">L’export <code>index.html</code> embarque les barèmes calibrés anonymisés (<strong>0 facture fournisseur, 0 clé privée</strong>) : la mairie est <strong>100 % propriétaire et indépendante</strong>.</p>
            <div class="grid grid-cols-2 gap-2">
              <button type="button" onclick="exportReadyHtmlForGithub()" class="py-2 px-2.5 rounded-xl bg-slate-900 text-white font-bold cursor-pointer">📦 Exporter index.html</button>
              <button type="button" onclick="adminRunPassationExport()" class="py-2 px-2.5 rounded-xl bg-indigo-700 text-white font-bold cursor-pointer">🔑 Kit Passation Mairie</button>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <button type="button" onclick="exportAdminConfigJson()" class="py-2 px-2.5 rounded-xl bg-slate-100 text-slate-900 font-bold cursor-pointer">💾 Backup Privé JSON</button>
              <label class="py-2 px-2.5 rounded-xl bg-blue-50 text-blue-800 font-bold text-center cursor-pointer">📥 Importer JSON<input type="file" accept=".json" onchange="adminImportConfigJson(this)" class="hidden" /></label>
            </div>
            <div class="flex flex-wrap gap-2 items-center justify-between pt-1">
              <a href="./presentation-maire.html" target="_blank" rel="noopener noreferrer" class="text-[11px] font-bold text-indigo-700 hover:underline">🎯 Présentation Maire ↗</a>
              <a href="${REPO_URL}" target="_blank" rel="noopener noreferrer" class="text-[11px] font-bold text-emerald-700 hover:underline">GitHub ↗</a>
              <button type="button" onclick="adminFactoryReset()" class="text-[11px] font-bold text-red-700 hover:underline cursor-pointer">↺ Reset usine</button>
            </div>
          </div>

          <!-- Snapshots & Audit Log -->
          <div class="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2">
            <div class="font-bold text-slate-900">🕒 Snapshots (Retour arrière) &amp; Journal d’audit</div>
            ${(adminStore.snapshots || []).length ? adminStore.snapshots.slice(0, 4).map((s, idx) => `<div class="flex items-center justify-between gap-2 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200"><span class="truncate">${s.time} · ${escapeHtml(s.reason)}</span><button type="button" onclick="restoreSnapshot(${idx})" class="px-2 py-0.5 rounded bg-slate-900 text-white text-[10px] font-bold shrink-0 cursor-pointer">↺ Restaurer</button></div>`).join('') : '<p class="text-slate-500 italic">Les sauvegardes automatiques apparaîtront avant chaque modification.</p>'}
            ${(adminStore.auditLog || []).length ? `<div class="pt-1 border-t border-slate-100 space-y-1">${adminStore.auditLog.slice(0, 5).map(l => `<div class="text-[11px] text-slate-600"><strong>${l.time}</strong> · ${escapeHtml(l.action)} — ${escapeHtml(l.detail)}</div>`).join('')}</div>` : ''}
          </div>
        </div>
      `;
    }

    box.innerHTML = `
      <div class="px-3.5 py-3 text-white flex items-center justify-between gap-2 shrink-0" style="background: linear-gradient(135deg, #0F172A 0%, #1E293B 100%);">
        <div class="flex items-center gap-2 min-w-0">
          <div class="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-base shrink-0">🛠️</div>
          <div class="min-w-0">
            <div class="font-roman font-bold text-sm leading-tight truncate">Néma Support Pro</div>
            <div class="text-[10px] text-slate-300 truncate">Copilote · Cockpit Maire · Souveraineté</div>
          </div>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <span class="px-2 py-0.5 rounded-full border text-[10px] font-extrabold ${scoreBadgeColor}">${diag.score}/100</span>
          <button type="button" onclick="lockAdminOverlay()" title="Verrouiller" class="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-xs cursor-pointer">🔒</button>
          <button type="button" onclick="closeAdminOverlay()" aria-label="Fermer" class="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold cursor-pointer">✕</button>
        </div>
      </div>
      <div class="grid grid-cols-5 gap-1 p-1.5 bg-slate-900 shrink-0">
        <button type="button" onclick="setAdminTab('chat')" class="py-1.5 rounded-lg text-[10px] font-bold cursor-pointer ${adminActiveTab === 'chat' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:bg-white/10'}">💬 Tchat</button>
        <button type="button" onclick="setAdminTab('cockpit')" class="py-1.5 rounded-lg text-[10px] font-bold cursor-pointer ${adminActiveTab === 'cockpit' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:bg-white/10'}">📊 Cockpit</button>
        <button type="button" onclick="setAdminTab('baremes')" class="py-1.5 rounded-lg text-[10px] font-bold cursor-pointer ${adminActiveTab === 'baremes' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:bg-white/10'}">🧾 Barèmes</button>
        <button type="button" onclick="setAdminTab('diag')" class="py-1.5 rounded-lg text-[10px] font-bold cursor-pointer ${adminActiveTab === 'diag' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:bg-white/10'}">🩺 Diag</button>
        <button type="button" onclick="setAdminTab('studio')" class="py-1.5 rounded-lg text-[10px] font-bold cursor-pointer ${adminActiveTab === 'studio' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:bg-white/10'}">📦 Studio</button>
      </div>
      ${tabBody}
    `;

    const msgBox = document.getElementById('adminMessagesBox');
    if (msgBox) msgBox.scrollTop = msgBox.scrollHeight;
  }

  // ===========================================================================
  // 6. NOUVEAUTÉS AVANT-GARDISTES NÎMOISES (SIMPLES, UTILES & ZÉRO ENCOMBREMENT)
  //    1. Canicule & Cévenole (1 ligne repliable + Entraide Voisins)
  //    2. Projection interactive « Avant / Après » sur chaque projet
  //    3. Équipage Citoyen (Co-portage en 1 clic)
  //    4. Signalement Éclair 15s (switch dans Proposer + routage auto Ville/Agglo)
  // ===========================================================================
  const INNOV_STORAGE_KEY = 'nimes_innovations_v1';

  function loadInnovStore() {
    const defaults = {
      caniculeOpen: false,
      vigilance: 'normale', // 'normale' | 'canicule' | 'cevenole'
      entraideJoined: false,
      entraideQuarter: 'ecusson',
      entraideRole: 'Prendre des nouvelles d’un senior',
      entraideCount: 38,
      helpRequests: [
        {
          id: 'CDP-101',
          quarter: 'ecusson',
          category: 'Courses / pharmacie',
          text: 'Besoin d’un voisin pour récupérer une ordonnance à la pharmacie des Halles demain matin.',
          contact: 'Via voisin référent du quartier',
          date: 'Aujourd’hui · 10h20',
          helpedByMe: false,
          helpers: 1
        },
        {
          id: 'CDP-102',
          quarter: 'gambetta',
          category: 'Aide numérique / démarches',
          text: 'Coup de pouce 15 min pour imprimer un justificatif Ameli / impôts.',
          contact: 'Téléphone fixe (via CCAS / voisin)',
          date: 'Hier · 16h40',
          helpedByMe: false,
          helpers: 0
        }
      ],
      crewJoinedIds: [2],
      crewCounts: { 1: 11, 2: 19, 3: 7, 4: 16, 5: 9 },
      crewRoles: {},
      proposerMode: 'idea', // 'idea' | 'signal'
      signalCat: 'fontaine',
      signalQuarter: 'ecusson',
      signalLocation: '',
      signalCoords: null, // { lat, lng }
      signalText: '',
      quickSignals: [
        {
          id: 'SIG-NIM-2601',
          cat: 'fontaine',
          quarter: 'ecusson',
          location: 'Place de la Maison Carrée',
          text: 'Fontaine d’eau potable débit très faible près de la Maison Carrée.',
          service: 'Ville de Nîmes · Espaces Publics',
          badgeColor: '#C41E3A',
          date: 'Aujourd’hui · 09h15',
          status: 'Transmis au service'
        }
      ]
    };
    try {
      const raw = localStorage.getItem(INNOV_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return { ...defaults, ...parsed, helpRequests: parsed.helpRequests || defaults.helpRequests };
      }
    } catch (e) {}
    return defaults;
  }

  const innov = loadInnovStore();
  let pendingSignalPhoto = null; // { dataUrl, name } en mémoire (sans saturer localStorage)

  function saveInnovStore() {
    try { localStorage.setItem(INNOV_STORAGE_KEY, JSON.stringify(innov)); } catch (e) {}
  }

  // --- 6.1 Données Projection Avant / Après par projet ---
  const PROJECT_PROJECTIONS = {
    1: {
      beforeTitle: 'Aujourd’hui : couloir minéral brûlant',
      beforeDesc: 'Sol à 44 °C entre 13h et 17h · 0 point d’eau sur 600 m · Seniors et familles évitent le centre.',
      afterTitle: 'Demain : parcours frais continu',
      afterDesc: 'Voiles biosourcées réversibles (avis ABF) + 6 fontaines potables entre Maison Carrée et Halles.',
      kpis: [
        { val: '−5 °C', label: 'au sol l’été' },
        { val: '6', label: 'fontaines potables' },
        { val: '−18 000', label: 'bouteilles/an' }
      ],
      ecoNote: 'Mâts lestés pierre locale sans perçage · toiles naturelles démontables.'
    },
    2: {
      beforeTitle: 'Aujourd’hui : local vacant & accès bio limité',
      beforeDesc: 'Bâtiment municipal inutilisé · Peu de circuits courts accessibles à tarif solidaire dans le quartier.',
      afterTitle: 'Demain : cuisine partagée & caisse locale',
      afterDesc: 'Ateliers anti-gaspi, cuisine collective et paniers fermiers de la Vistrenque accessibles à tous.',
      kpis: [
        { val: '< 25 km', label: 'circuit court' },
        { val: '8 fermes', label: 'du Gard soutenues' },
        { val: '+220', label: 'familles / sem.' }
      ],
      ecoNote: 'Équipements reconditionnés, zéro déchet organique et compostage sur place.'
    },
    3: {
      beforeTitle: 'Aujourd’hui : bouchons & parking plein soleil',
      beforeDesc: 'Saturation automobile le matin sur l’axe Est · Stationnement non abrité et peu de places vélos.',
      afterTitle: 'Demain : pôle relais solaire & Trambus rapide',
      afterDesc: 'Départ toutes les 8 min en heure de pointe + parking ombragé photovoltaïque et abri vélos.',
      kpis: [
        { val: '−450', label: 'voitures / jour' },
        { val: '8 min', label: 'cadence Trambus' },
        { val: '+120 MWh', label: 'solaire / an' }
      ],
      ecoNote: 'Ombrières acier recyclé & panneaux bas-carbone autofinançant une partie du coût.'
    },
    4: {
      beforeTitle: 'Aujourd’hui : murets effondrés & crues rapides',
      beforeDesc: 'Lors des épisodes cévenols, l’eau dévale les pentes de la garrigue sans frein vers les quartiers aval.',
      afterTitle: 'Demain : 600 m de restanques filtrantes',
      afterDesc: 'Murets en pierre sèche restaurés en chantiers citoyens : freinage naturel de l’eau et refuge faune.',
      kpis: [
        { val: '−28 %', label: 'ruissellement' },
        { val: '600 m', label: 'pierre sèche' },
        { val: '+100 %', label: 'refuge faune' }
      ],
      ecoNote: '100 % pierre locale sans ciment · zéro artificialisation.'
    },
    5: {
      beforeTitle: 'Aujourd’hui : carrefour minéral & bruit routier',
      beforeDesc: 'Bitume imperméable accumulant la chaleur · Peu d’assises ombragées pour les habitants de la rue.',
      afterTitle: 'Demain : placette piétonne & jardin de poche',
      afterDesc: '8 arbres méditerranéens en pleine terre, bancs ombragés et kiosque acoustique ouvert à tous.',
      kpis: [
        { val: '+180 m²', label: 'pleine terre' },
        { val: '−4 °C', label: 'en été' },
        { val: '8 arbres', label: 'locaux plantés' }
      ],
      ecoNote: 'Bois certifié PEFC/FSC, sols perméables clairs et essences sobres en eau.'
    }
  };

  function getProjectionForPost(p) {
    if (PROJECT_PROJECTIONS[p.id]) return PROJECT_PROJECTIONS[p.id];
    const themePresets = {
      'Eau & Fraîcheur': [
        { val: '−4 °C', label: 'îlot de fraîcheur' },
        { val: '−22 %', label: 'ruissellement' },
        { val: '+120 m²', label: 'surface fraîche' }
      ],
      'Mobilité': [
        { val: '−30 %', label: 'trafic local' },
        { val: '100 %', label: 'sécurisé PMR/vélo' },
        { val: '−15 t', label: 'CO₂ / an' }
      ],
      'Solidarité & Communs': [
        { val: '+150', label: 'riverains aidés' },
        { val: '100 %', label: 'accès libre' },
        { val: 'Local', label: 'co-géré quartier' }
      ]
    };
    return {
      beforeTitle: 'Aujourd’hui : besoin identifié sur le terrain',
      beforeDesc: `Situation actuelle dans ${getQuarter(p.territoryKey).short} avant aménagement citoyen.`,
      afterTitle: 'Demain : transformation réalisée',
      afterDesc: p.summary,
      kpis: themePresets[p.theme] || [
        { val: '+100 %', label: 'qualité de vie' },
        { val: 'Éco', label: 'matériaux durables' },
        { val: 'Local', label: 'ouvert à tous' }
      ],
      ecoNote: p.livingImpact || 'Conception durable privilégiant les matériaux écologiques locaux.'
    };
  }

  // --- 6.2 Routage automatique Signalement Éclair 15s (Ville vs Agglo) ---
  const SIGNAL_TYPES = [
    { key: 'fontaine', icon: '💧', label: 'Fontaine', service: 'Ville de Nîmes · Eau & Espaces Publics', org: 'Ville de Nîmes', color: '#1D3E63', bg: '#EDF3F9', placeholder: 'Facultatif : ex. fontaine en panne place aux Herbes...' },
    { key: 'voirie', icon: '🛣️', label: 'Voirie', service: 'Ville de Nîmes · Voirie & Proximité', org: 'Ville de Nîmes', color: '#C41E3A', bg: '#FDF2F4', placeholder: 'Facultatif : ex. nid-de-poule ou trottoir abîmé...' },
    { key: 'dechets', icon: '♻️', label: 'Déchets', service: 'Nîmes Métropole · Collecte & Propreté', org: 'Nîmes Métropole (Agglo)', color: '#1F5E3B', bg: '#EEF7F1', placeholder: 'Facultatif : ex. conteneur plein ou dépôt sauvage...' },
    { key: 'tango', icon: '🚌', label: 'Arrêt Tango', service: 'Nîmes Métropole · Mobilités Tango', org: 'Nîmes Métropole (Agglo)', color: '#B97E1F', bg: '#FCF6E8', placeholder: 'Facultatif : ex. abribus dégradé ou panneau illisible...' },
    { key: 'cadereau', icon: '🌧️', label: 'Cadereau', service: 'Nîmes Métropole · GEMAPI / Cadereaux', org: 'Nîmes Métropole (Agglo)', color: '#0F766E', bg: '#ECFDF5', placeholder: 'Facultatif : ex. grille bouchée ou branches dans le cadereau...' },
    { key: 'eclairage', icon: '💡', label: 'Éclairage / Autre', service: 'Ville de Nîmes · Éclairage & Proximité', org: 'Ville de Nîmes', color: '#6D28D9', bg: '#F5F3FF', placeholder: 'Facultatif : ex. lampadaire éteint, banc cassé, danger...' }
  ];

  function getSignalType(key) {
    return SIGNAL_TYPES.find(s => s.key === key) || SIGNAL_TYPES[0];
  }

  // --- 6.3 Actions globales : Canicule & Cévenole + Entraide Voisins + Coup de Pouce ---
  window.toggleCaniculeBar = function (forceOpen) {
    innov.caniculeOpen = typeof forceOpen === 'boolean' ? forceOpen : !innov.caniculeOpen;
    saveInnovStore();
    render();
  };

  window.openCaniculeFromNema = function () {
    innov.caniculeOpen = true;
    saveInnovStore();
    switchTab('feed');
  };

  window.openEntraideModal = function () {
    const modal = document.getElementById('modalContent');
    if (!modal) return;
    modal.innerHTML = `
      <div class="px-4 py-3 bg-white border-b border-[#E4DCCE] flex items-center justify-between gap-2">
        <div>
          <span class="text-[10px] font-bold uppercase text-[#1F5E3B]">Solidarité de rue · Nîmes</span>
          <h3 class="font-roman text-base font-bold">🤝 Entraide Voisins</h3>
        </div>
        <button type="button" onclick="closeModal()" class="w-8 h-8 rounded-lg bg-[#F6F2EA] font-bold cursor-pointer">✕</button>
      </div>
      <div class="p-4 overflow-y-auto space-y-3 text-xs">
        <p class="text-[#57534E] leading-relaxed">
          Lors des pics de canicule ou d’épisodes cévenols, un simple coup de fil ou un passage de voisin sauve des vies. Déjà <strong>${innov.entraideCount} voisins volontaires</strong> à Nîmes.
        </p>
        <form onsubmit="submitEntraideForm(event)" class="space-y-2.5">
          <div>
            <label class="block font-bold mb-1">Mon quartier</label>
            <select id="entraideQuarterSel" class="w-full bg-white border border-[#D8CEBE] rounded-xl px-3 py-2 text-xs">
              ${QUARTERS.map(q => `<option value="${q.key}" ${innov.entraideQuarter === q.key ? 'selected' : ''}>${q.short}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block font-bold mb-1">Comment je peux aider</label>
            <select id="entraideRoleSel" class="w-full bg-white border border-[#D8CEBE] rounded-xl px-3 py-2 text-xs">
              <option ${innov.entraideRole.includes('nouvelles') ? 'selected' : ''}>Prendre des nouvelles d’un senior de ma rue</option>
              <option ${innov.entraideRole.includes('courses') ? 'selected' : ''}>Aider pour les courses / eau fraîche</option>
              <option ${innov.entraideRole.includes('inondation') ? 'selected' : ''}>Alerter &amp; aider en cas d’épisode cévenol</option>
            </select>
          </div>
          <button type="submit" class="w-full py-2.5 rounded-xl bg-[#1F5E3B] text-white font-bold cursor-pointer">
            ${innov.entraideJoined ? '✓ Mettre à jour mon engagement voisin' : '🤝 Je me porte volontaire dans ma rue'}
          </button>
        </form>
        <div class="p-3 rounded-xl bg-[#EDF3F9] border border-[#C9DCF0] text-[11px] text-[#1D3E63] space-y-1">
          <strong>Inscrire un proche isolé (Registre Canicule CCAS) :</strong>
          <p>Gratuit et confidentiel auprès du CCAS de la Ville de Nîmes ou via <a href="https://www.nimes.fr/accueil" target="_blank" rel="noopener noreferrer" class="underline font-bold">nimes.fr ↗</a>.</p>
        </div>
      </div>
    `;
    document.getElementById('modalOverlay').classList.remove('hidden');
  };

  window.submitEntraideForm = function (e) {
    e.preventDefault();
    const q = document.getElementById('entraideQuarterSel').value;
    const r = document.getElementById('entraideRoleSel').value;
    if (!innov.entraideJoined) innov.entraideCount += 1;
    innov.entraideJoined = true;
    innov.entraideQuarter = q;
    innov.entraideRole = r;
    saveInnovStore();
    closeModal();
    render();
    showToast(`🤝 Merci ! Vous faites partie de l’Entraide Voisins (${getQuarter(q).short}).`);
  };

  // --- 6.3b Besoin d'un coup de pouce (Demander un service dans son quartier) ---
  window.openHelpRequestModal = function () {
    const modal = document.getElementById('modalContent');
    if (!modal) return;
    const reqs = innov.helpRequests || [];
    modal.innerHTML = `
      <div class="px-4 py-3 bg-white border-b border-[#E4DCCE] flex items-center justify-between gap-2">
        <div>
          <span class="text-[10px] font-bold uppercase text-[#B97E1F]">Solidarité de proximité · Gratuit</span>
          <h3 class="font-roman text-base font-bold">🙋 Besoin d’un coup de pouce</h3>
        </div>
        <button type="button" onclick="closeModal()" class="w-8 h-8 rounded-lg bg-[#F6F2EA] font-bold cursor-pointer">✕</button>
      </div>
      <div class="p-4 overflow-y-auto space-y-3.5 text-xs">
        <p class="text-[#57534E] leading-relaxed">
          Besoin d’un petit service ponctuel dans votre quartier ? Publiez votre demande en 10 secondes : les voisins volontaires inscrits dans votre secteur la voient aussitôt.
        </p>

        <form onsubmit="submitHelpRequestForm(event)" class="bg-[#FAF8F4] border border-[#E4DCCE] rounded-xl p-3 space-y-2.5">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label class="block font-bold mb-1">Mon quartier</label>
              <select id="helpReqQuarter" class="w-full bg-white border border-[#D8CEBE] rounded-xl px-2.5 py-2 text-xs">
                ${QUARTERS.map(q => `<option value="${q.key}" ${innov.entraideQuarter === q.key ? 'selected' : ''}>${q.short}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block font-bold mb-1">Type de service</label>
              <select id="helpReqCat" class="w-full bg-white border border-[#D8CEBE] rounded-xl px-2.5 py-2 text-xs">
                <option>Courses / pharmacie</option>
                <option>Bricolage / porter un objet</option>
                <option>Aide numérique / démarches</option>
                <option>Accompagnement RDV / sortie</option>
                <option>Visite / prendre des nouvelles</option>
                <option>Autre service de quartier</option>
              </select>
            </div>
          </div>
          <div>
            <label class="block font-bold mb-1">Expliquez en 1 phrase *</label>
            <textarea id="helpReqText" rows="2" required placeholder="Ex : Quelqu’un peut-il m’aider à monter 2 packs d’eau ou faire une démarche en ligne ?" class="w-full bg-white border border-[#D8CEBE] rounded-xl px-3 py-2 text-xs outline-none"></textarea>
          </div>
          <div>
            <label class="block font-bold mb-1">Comment me joindre</label>
            <select id="helpReqContact" class="w-full bg-white border border-[#D8CEBE] rounded-xl px-2.5 py-2 text-xs">
              <option>Via voisin référent du quartier</option>
              <option>Appel sur téléphone fixe (confidentiel)</option>
              <option>Message direct via l’appli</option>
            </select>
          </div>
          <div class="flex gap-2">
            <button type="button" onclick="fixHelpReqWithNema()" class="px-3 py-2 rounded-xl bg-[#EDF3F9] border border-[#C9DCF0] text-[#1D3E63] font-bold cursor-pointer">✨ Corriger</button>
            <button type="submit" class="flex-1 py-2.5 rounded-xl bg-[#B97E1F] hover:bg-[#9A6512] text-white font-extrabold cursor-pointer">🙋 Publier ma demande</button>
          </div>
        </form>

        <div class="space-y-2">
          <div class="font-bold text-[#1C1917]">Demandes de coup de pouce en cours (${reqs.length})</div>
          ${reqs.slice(0, 6).map(r => {
            const q = getQuarter(r.quarter);
            return `
              <div class="bg-white border border-[#E4DCCE] rounded-xl p-3 space-y-1.5">
                <div class="flex items-center justify-between gap-2">
                  <span style="background:${q.bg};color:${q.color}" class="px-2 py-0.5 rounded-full text-[10px] font-bold">📍 ${q.short} · ${escapeHtml(r.category)}</span>
                  <span class="text-[10px] text-[#78716C]">${escapeHtml(r.date)}</span>
                </div>
                <p class="text-[#1C1917] leading-snug">${escapeHtml(r.text)}</p>
                <div class="flex items-center justify-between gap-2 pt-1 border-t border-[#F2ECE2]">
                  <span class="text-[10px] text-[#57534E]">${escapeHtml(r.contact)}</span>
                  <button type="button" onclick="offerHelpForRequest('${r.id}')" class="px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${r.helpedByMe ? 'bg-[#1F5E3B] text-white' : 'bg-[#EEF7F1] text-[#1F5E3B] border border-[#B8DBC4]'}">
                    ${r.helpedByMe ? `✓ Je propose mon aide (${r.helpers})` : `🤝 Je peux aider (${r.helpers})`}
                  </button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
    document.getElementById('modalOverlay').classList.remove('hidden');
  };

  window.fixHelpReqWithNema = function () {
    const inp = document.getElementById('helpReqText');
    if (!inp || !inp.value.trim()) { showToast('Écrivez d’abord quelques mots à corriger.'); return; }
    inp.value = correctFrenchText(inp.value).corrected;
    showToast('✨ Texte corrigé par Néma !');
  };

  window.submitHelpRequestForm = function (e) {
    e.preventDefault();
    const q = document.getElementById('helpReqQuarter').value;
    const cat = document.getElementById('helpReqCat').value;
    const raw = (document.getElementById('helpReqText').value || '').trim();
    const contact = document.getElementById('helpReqContact').value;
    if (!raw) return;
    const cleaned = correctFrenchText(raw).corrected;
    innov.helpRequests = innov.helpRequests || [];
    innov.helpRequests.unshift({
      id: 'CDP-' + Math.floor(200 + Math.random() * 800),
      quarter: q,
      category: cat,
      text: cleaned,
      contact,
      date: 'À l’instant',
      helpedByMe: false,
      helpers: 0
    });
    saveInnovStore();
    openHelpRequestModal();
    render();
    showToast(`🙋 Demande publiée pour les voisins de ${getQuarter(q).short} !`);
  };

  window.offerHelpForRequest = function (reqId) {
    const req = (innov.helpRequests || []).find(r => r.id === reqId);
    if (!req) return;
    req.helpedByMe = !req.helpedByMe;
    req.helpers = Math.max(0, (req.helpers || 0) + (req.helpedByMe ? 1 : -1));
    saveInnovStore();
    openHelpRequestModal();
    render();
    showToast(req.helpedByMe ? '🤝 Merci ! Votre proposition d’aide est enregistrée.' : 'Proposition d’aide retirée.');
  };

  // --- 6.4 Actions globales : Équipage Citoyen (Co-portage en 1 clic) ---
  function getCrewCount(postId) {
    const base = (innov.crewCounts && innov.crewCounts[postId]) || 4;
    const joined = (innov.crewJoinedIds || []).includes(postId);
    return base + (joined && postId !== 2 ? 1 : 0);
  }

  window.toggleCrewJoin = function (postId) {
    innov.crewJoinedIds = innov.crewJoinedIds || [];
    const idx = innov.crewJoinedIds.indexOf(postId);
    if (idx >= 0) {
      innov.crewJoinedIds.splice(idx, 1);
      showToast('Vous avez quitté l’Équipage Citoyen de ce projet.');
    } else {
      innov.crewJoinedIds.push(postId);
      showToast('🤝 Bienvenue dans l’Équipage Citoyen du projet !');
    }
    saveInnovStore();
    render();
  };

  window.setCrewRoleForPost = function (postId, role) {
    innov.crewRoles = innov.crewRoles || {};
    innov.crewRoles[postId] = role;
    if (!(innov.crewJoinedIds || []).includes(postId)) innov.crewJoinedIds.push(postId);
    saveInnovStore();
    openPostDetail(postId);
    render();
    showToast(`🤝 Rôle enregistré : ${role}`);
  };

  // --- 6.5 Actions globales : Projection interactive « Avant / Après » ---
  window.updateBeforeAfterSlider = function (val) {
    const pct = Math.max(0, Math.min(100, Number(val)));
    const afterLayer = document.getElementById('baAfterLayer');
    const divider = document.getElementById('baDivider');
    const label = document.getElementById('baSliderLabel');
    if (afterLayer) afterLayer.style.clipPath = `inset(0 ${100 - pct}% 0 0)`;
    if (divider) divider.style.left = `${pct}%`;
    if (label) label.textContent = pct >= 60 ? 'Vue : Après aménagement 🌿' : pct <= 40 ? 'Vue : Avant (actuel)' : 'Comparaison 50 / 50';
  };

  window.openBeforeAfterModal = function (postId) {
    const p = state.posts.find(x => x.id === postId) || state.posts[0];
    if (!p) return;
    const q = getQuarter(p.territoryKey);
    const proj = getProjectionForPost(p);
    const joined = (innov.crewJoinedIds || []).includes(p.id);
    const crewCount = getCrewCount(p.id);

    const modal = document.getElementById('modalContent');
    modal.innerHTML = `
      <div class="px-4 py-3 bg-white border-b border-[#E4DCCE] flex items-center justify-between gap-2">
        <div class="min-w-0">
          <span class="text-[10px] font-bold uppercase" style="color:${q.color}">🏛️ Projection Avant / Après · ${q.short}</span>
          <h3 class="font-roman text-sm font-bold truncate">${escapeHtml(p.title)}</h3>
        </div>
        <button type="button" onclick="closeModal()" class="w-8 h-8 rounded-lg bg-[#F6F2EA] font-bold cursor-pointer">✕</button>
      </div>
      <div class="p-4 overflow-y-auto space-y-3.5 text-xs">
        <!-- Comparateur visuel interactif -->
        <div class="space-y-2">
          <div class="relative rounded-2xl overflow-hidden border border-[#DFD6C7] h-36 select-none bg-[#E7DED0]">
            <!-- COUCHE AVANT (Minéral / Chaleur) -->
            <div class="absolute inset-0 p-3 flex flex-col justify-between" style="background: linear-gradient(135deg, #D6C7B2 0%, #C4A789 100%);">
              <div class="flex justify-between items-center">
                <span class="px-2 py-0.5 rounded-full bg-black/60 text-white text-[10px] font-bold">AVANT · Actuel</span>
                <span class="text-lg">☀️🏙️</span>
              </div>
              <div class="bg-white/85 rounded-xl p-2 text-[11px] text-[#44403C] font-medium">
                ${escapeHtml(proj.beforeTitle)}
              </div>
            </div>
            <!-- COUCHE APRÈS (Végétalisé / Apaisé) -->
            <div id="baAfterLayer" class="absolute inset-0 p-3 flex flex-col justify-between" style="background: linear-gradient(135deg, #1F5E3B 0%, #2D7A4E 55%, #1D3E63 100%); clip-path: inset(0 30% 0 0);">
              <div class="flex justify-between items-center">
                <span class="px-2 py-0.5 rounded-full bg-[#FDE68A] text-[#1C1917] text-[10px] font-extrabold">APRÈS · Projeté</span>
                <span class="text-lg">🌿💧</span>
              </div>
              <div class="bg-white/95 rounded-xl p-2 text-[11px] text-[#1F5E3B] font-bold">
                ${escapeHtml(proj.afterTitle)}
              </div>
            </div>
            <div id="baDivider" class="absolute top-0 bottom-0 w-0.5 bg-white shadow-md pointer-events-none" style="left: 70%;"></div>
          </div>

          <div class="space-y-1">
            <div class="flex justify-between text-[10px] font-bold text-[#57534E]">
              <span>◀ Avant</span>
              <span id="baSliderLabel" class="text-[#1F5E3B]">Vue : Après aménagement 🌿</span>
              <span>Après ▶</span>
            </div>
            <input type="range" min="0" max="100" value="70" oninput="updateBeforeAfterSlider(this.value)" aria-label="Curseur Avant Après" class="w-full accent-[#1F5E3B] cursor-pointer" />
          </div>
        </div>

        <!-- 3 indicateurs chiffrés concrets -->
        <div class="grid grid-cols-3 gap-2">
          ${proj.kpis.map(k => `
            <div class="bg-white border border-[#E4DCCE] rounded-xl p-2.5 text-center">
              <div class="font-roman text-sm font-extrabold text-[#1F5E3B]">${escapeHtml(k.val)}</div>
              <div class="text-[10px] text-[#57534E] leading-tight mt-0.5">${escapeHtml(k.label)}</div>
            </div>
          `).join('')}
        </div>

        <!-- Détail Avant vs Après -->
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div class="bg-[#FAF8F4] border border-[#E4DCCE] rounded-xl p-3 space-y-1">
            <div class="text-[10px] font-bold uppercase text-[#78716C]">Situation actuelle</div>
            <p class="text-[#57534E]">${escapeHtml(proj.beforeDesc)}</p>
          </div>
          <div class="bg-[#EEF7F1] border border-[#B8DBC4] rounded-xl p-3 space-y-1">
            <div class="text-[10px] font-bold uppercase text-[#1F5E3B]">Transformation attendue</div>
            <p class="text-[#1C1917]">${escapeHtml(proj.afterDesc)}</p>
          </div>
        </div>

        <div class="text-[11px] bg-white border border-[#E4DCCE] rounded-xl p-2.5 text-[#1D3E63]">
          🌿 <strong>Matériaux &amp; sobriété :</strong> ${escapeHtml(proj.ecoNote)}
        </div>

        <div class="flex gap-2">
          <button type="button" onclick="toggleCrewJoin(${p.id}); openBeforeAfterModal(${p.id});" class="flex-1 py-2.5 rounded-xl text-xs font-bold cursor-pointer ${joined ? 'bg-[#1F5E3B] text-white' : 'bg-[#EDF3F9] text-[#1D3E63] border border-[#C9DCF0]'}">
            ${joined ? `✓ Dans l’Équipage (${crewCount})` : `🤝 Rejoindre l’Équipage (${crewCount})`}
          </button>
          <button type="button" onclick="openPostDetail(${p.id})" class="px-3.5 py-2.5 rounded-xl bg-[#1C1917] text-white text-xs font-bold cursor-pointer">Débat →</button>
        </div>
      </div>
    `;
    document.getElementById('modalOverlay').classList.remove('hidden');
  };

  // --- 6.6 Actions globales : Switch Proposer (Idée vs Signalement Éclair 15s) ---
  window.setProposerMode = function (mode) {
    innov.proposerMode = mode === 'signal' ? 'signal' : 'idea';
    saveInnovStore();
    render();
  };
  window.openQuickSignalMode = function () {
    innov.proposerMode = 'signal';
    saveInnovStore();
    switchTab('studio');
  };
  window.openIdeaMode = function () {
    innov.proposerMode = 'idea';
    saveInnovStore();
    switchTab('studio');
  };
  window.setQuickSignalCat = function (cat) {
    innov.signalCat = cat;
    saveInnovStore();
    render();
  };
  window.updateQuickSignalQuarter = function (q) {
    innov.signalQuarter = q;
    saveInnovStore();
  };
  window.updateQuickSignalLocation = function (loc) {
    innov.signalLocation = loc;
  };
  window.updateQuickSignalText = function (txt) {
    innov.signalText = txt;
  };
  window.detectSignalLocation = function () {
    if (!('geolocation' in navigator)) {
      showToast('GPS non disponible sur cet appareil — saisissez simplement la rue ou le quartier.');
      return;
    }
    showToast('📍 Recherche de votre position GPS…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude).toFixed(5);
        const lng = Number(pos.coords.longitude).toFixed(5);
        innov.signalCoords = { lat, lng };
        innov.signalLocation = `Position GPS (${lat}, ${lng})`;
        saveInnovStore();
        render();
        showToast(`📍 Position localisée (${lat}, ${lng}) !`);
      },
      () => {
        // Fallback propre sur le centre de Nîmes / quartier choisi si l'autorisation GPS est refusée
        const qName = getQuarter(innov.signalQuarter).short;
        innov.signalCoords = { lat: '43.83670', lng: '4.36005' };
        innov.signalLocation = `Quartier ${qName} (localisation manuelle)`;
        saveInnovStore();
        render();
        showToast('Autorisation GPS refusée : quartier sélectionné enregistré (modifiable ci-dessous).');
      },
      { enableHighAccuracy: true, timeout: 7000 }
    );
  };
  window.handleSignalPhotoSelect = function (input) {
    const file = input && input.files && input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function (ev) {
      const img = new Image();
      img.onload = function () {
        try {
          const maxW = 540;
          const scale = img.width > maxW ? maxW / img.width : 1;
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          pendingSignalPhoto = { dataUrl: canvas.toDataURL('image/jpeg', 0.72), name: file.name };
        } catch (err) {
          pendingSignalPhoto = { dataUrl: ev.target.result, name: file.name };
        }
        render();
        showToast('📸 Photo ajoutée au signalement !');
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  };
  window.clearSignalPhoto = function () {
    pendingSignalPhoto = null;
    render();
    showToast('Photo retirée.');
  };
  window.fixQuickSignalWithNema = function () {
    const inp = document.getElementById('quickSignalText');
    if (!inp || !inp.value.trim()) { showToast('Écrivez d’abord quelques mots à corriger (ou envoyez directement sans texte !).'); return; }
    const res = correctFrenchText(inp.value);
    inp.value = res.corrected;
    innov.signalText = res.corrected;
    showToast(res.changes.length ? '✨ Texte corrigé par Néma !' : '✨ Orthographe impeccable !');
  };
  window.submitQuickSignalForm = function (e) {
    e.preventDefault();
    const inp = document.getElementById('quickSignalText');
    const locInp = document.getElementById('quickSignalLoc');
    const raw = (inp ? inp.value : innov.signalText || '').trim();
    const locTxt = (locInp ? locInp.value : innov.signalLocation || '').trim();
    const catInfo = getSignalType(innov.signalCat);
    const qInfo = getQuarter(innov.signalQuarter);

    // Le texte est 100 % facultatif : si vide, Néma génère un résumé clair à partir de la problématique + localisation + photo
    const cleaned = raw
      ? correctFrenchText(raw).corrected
      : `Signalement rapide : ${catInfo.label} (${locTxt || qInfo.short}${pendingSignalPhoto ? ' · photo jointe' : ''}).`;

    const sigId = 'SIG-NIM-' + Math.floor(1000 + Math.random() * 9000);
    innov.quickSignals = innov.quickSignals || [];
    innov.quickSignals.unshift({
      id: sigId,
      cat: innov.signalCat,
      quarter: innov.signalQuarter,
      location: locTxt || qInfo.short,
      coords: innov.signalCoords ? { ...innov.signalCoords } : null,
      photo: pendingSignalPhoto ? pendingSignalPhoto.dataUrl : null,
      text: cleaned,
      service: catInfo.service,
      badgeColor: catInfo.color,
      date: 'À l’instant',
      status: 'Routé automatiquement'
    });
    innov.signalText = '';
    innov.signalLocation = '';
    innov.signalCoords = null;
    pendingSignalPhoto = null;
    saveInnovStore();
    render();
    showToast(`⚡ ${sigId} transmis → ${catInfo.org} !`);
  };

  // --- 6.7 Rendu enrichi de Quartiers (Canicule + Coup de pouce + Signaler + Avant/Après + Équipage) ---
  window.renderFeed = function () {
    const themes = ['all', 'Eau & Fraîcheur', 'Mobilité', 'Solidarité & Communs', 'Culture & Patrimoine'];
    const filtered = state.posts.filter(p => state.onlyMyAlertsFilter ? matchesUserAlerts(p.territoryKey, p.theme) : (state.selectedQuarter === 'all' || p.territoryKey === state.selectedQuarter) && (state.feedTheme === 'all' || p.theme === state.feedTheme));
    const hasExtraFilter = state.onlyMyAlertsFilter || state.feedTheme !== 'all';

    const vigMap = {
      normale: { dot: '#10B981', label: 'Vigilance normale', tagBg: 'bg-[#EEF7F1] text-[#1F5E3B]' },
      canicule: { dot: '#F59E0B', label: 'Alerte Canicule', tagBg: 'bg-[#FEF3C7] text-[#92400E]' },
      cevenole: { dot: '#EF4444', label: 'Vigilance Cévenole', tagBg: 'bg-[#FEE2E2] text-[#991B1B]' }
    };
    const vig = vigMap[innov.vigilance || 'normale'] || vigMap.normale;
    const helpReqCount = (innov.helpRequests || []).length;

    const caniculeBarHtml = `
      <section class="card-nimes overflow-hidden">
        <button
          type="button"
          onclick="toggleCaniculeBar()"
          aria-expanded="${innov.caniculeOpen ? 'true' : 'false'}"
          class="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[#FAF8F4] cursor-pointer"
        >
          <span class="flex items-center gap-2 text-xs font-bold text-[#1C1917] min-w-0">
            <span class="w-2 h-2 rounded-full shrink-0" style="background:${vig.dot}"></span>
            <span class="truncate">🌡️ Canicule, Cévenole &amp; Entraide Quartier</span>
          </span>
          <span class="text-[11px] font-bold text-[#1D3E63] shrink-0">${innov.caniculeOpen ? 'Fermer ▴' : 'Ouvrir ▾'}</span>
        </button>

        ${innov.caniculeOpen ? `
          <div class="px-3.5 pb-3.5 pt-2 border-t border-[#ECE5D8] bg-[#FAF8F4] space-y-2.5 text-xs animate-fade">
            <div class="flex items-center justify-between gap-2">
              <span class="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${vig.tagBg}">${vig.label} · Gard</span>
              <div class="flex gap-2 text-[11px]">
                <a href="https://vigilance.meteofrance.fr/fr/gard" target="_blank" rel="noopener noreferrer" class="font-bold text-[#1D3E63] hover:underline">Météo Gard ↗</a>
                <a href="https://www.vigicrues.gouv.fr/" target="_blank" rel="noopener noreferrer" class="font-bold text-[#1F5E3B] hover:underline">Vigicrues ↗</a>
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div class="bg-white border border-[#E4DCCE] rounded-xl p-2.5 space-y-1">
                <div class="font-bold text-[#1F5E3B] text-[11px]">🌿 Îlots frais ouverts</div>
                <p class="text-[11px] text-[#57534E]">Jardins de la Fontaine (jusqu’à 22h30 en canicule), Carré d’Art climatisé &amp; 14 fontaines potables.</p>
              </div>
              <div class="bg-white border border-[#E4DCCE] rounded-xl p-2.5 space-y-1">
                <div class="font-bold text-[#1D3E63] text-[11px]">🌧️ Cadereaux &amp; Aides ALABRI</div>
                <p class="text-[11px] text-[#57534E]">Diagnostic inondation gratuit + aides jusqu’à 80 % (<a href="https://www.nimes-metropole.fr/plan-du-site" target="_blank" rel="noopener noreferrer" class="underline font-semibold text-[#1D3E63]">Nîmes Métropole ↗</a>).</p>
              </div>
            </div>

            <div class="space-y-2">
              <button type="button" onclick="openEntraideModal()" class="w-full py-2.5 px-3 rounded-xl font-bold text-xs cursor-pointer flex items-center justify-between gap-2 ${innov.entraideJoined ? 'bg-[#1F5E3B] text-white' : 'bg-[#EEF7F1] text-[#1F5E3B] border border-[#B8DBC4]'}">
                <span class="text-left">🤝 Entraide Voisins — ${innov.entraideJoined ? 'Volontaire actif dans ma rue ✓' : 'Aider un senior de ma rue'}</span>
                <span class="text-[11px] opacity-90 shrink-0">${innov.entraideCount} voisins →</span>
              </button>

              <button type="button" onclick="openHelpRequestModal()" class="w-full py-2.5 px-3 rounded-xl font-bold text-xs cursor-pointer flex items-center justify-between gap-2 bg-[#FCF6E8] text-[#9A6512] border border-[#EFE0B9]">
                <span class="text-left">🙋 Besoin d’un coup de pouce — Demander un service dans mon quartier</span>
                <span class="text-[11px] opacity-90 shrink-0">${helpReqCount} demande${helpReqCount > 1 ? 's' : ''} →</span>
              </button>
            </div>
          </div>
        ` : ''}
      </section>
    `;

    const cardsHtml = filtered.length ? filtered.map(p => {
      const q = getQuarter(p.territoryKey);
      const total = p.support + p.nuance + p.block;
      const pctSupport = Math.round((p.support / total) * 100);
      const pctNuance = Math.round((p.nuance / total) * 100);
      const joinedCrew = (innov.crewJoinedIds || []).includes(p.id);
      const crewCount = getCrewCount(p.id);

      return `
        <article class="card-nimes p-4 space-y-3 animate-fade">
          <div class="flex items-center justify-between gap-2">
            <span style="background:${q.bg};color:${q.color}" class="px-2.5 py-0.5 rounded-full text-[11px] font-bold truncate">📍 ${q.short}</span>
            <span class="text-xs font-bold tabular-nums text-[#57534E] bg-[#F6F2EA] px-2.5 py-0.5 rounded-lg border border-[#E4DCCE] shrink-0">${p.cost}</span>
          </div>
          <div class="space-y-1">
            ${p.ecoAudit && p.ecoAudit.level === 'red' ? `<div class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#DC2626] text-white text-[10px] font-extrabold mb-1">🔴 Alerte Écologique Long Terme</div>` : p.ecoAudit && p.ecoAudit.level === 'amber' ? `<div class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#D97706] text-white text-[10px] font-extrabold mb-1">🟠 Vigilance Écologique</div>` : ''}
              <h3 class="font-roman text-[15px] font-bold leading-snug text-[#1C1917]">${p.title}</h3>
            <p class="text-xs text-[#57534E] leading-relaxed">${p.summary}</p>
          </div>
          <div class="space-y-1.5">
            <div class="flex justify-between items-center gap-2 text-[11px]">
              <span class="font-semibold text-[#1F5E3B]">Consensus ${pctSupport}% · ${p.support} soutiens</span>
              <button type="button" onclick="openBeforeAfterModal(${p.id})" class="px-2.5 py-1 rounded-lg bg-[#FDF2F4] hover:bg-[#FCE3E8] text-[#C41E3A] border border-[#F5CCD4] font-extrabold text-[11px] shrink-0 cursor-pointer">🏛️ Avant/Après →</button>
            </div>
            <div class="w-full h-2 rounded-full overflow-hidden flex bg-[#ECE5D8]"><div style="width:${pctSupport}%" class="bg-[#1F5E3B]"></div><div style="width:${pctNuance}%" class="bg-[#D99B26]"></div><div style="width:${100-pctSupport-pctNuance}%" class="bg-[#C41E3A]"></div></div>
          </div>
          <div class="flex flex-wrap justify-between items-center gap-1.5 pt-2 border-t border-[#F0EAE0]">
            <div class="flex flex-wrap gap-1.5">
              <button type="button" onclick="votePost(${p.id},'support')" class="px-2.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${p.userVote==='support'?'bg-[#1F5E3B] text-white':'bg-[#EEF7F1] text-[#1F5E3B]'}">Soutenir (${p.support})</button>
              <button type="button" onclick="votePost(${p.id},'nuance')" class="px-2.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${p.userVote==='nuance'?'bg-[#B97E1F] text-white':'bg-[#FCF6E8] text-[#9A6512]'}">Améliorer</button>
              <button type="button" onclick="toggleCrewJoin(${p.id})" title="Rejoindre l'équipe citoyenne du projet" class="px-2.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer border ${joinedCrew?'bg-[#1D3E63] text-white border-[#1D3E63]':'bg-[#EDF3F9] text-[#1D3E63] border-[#C9DCF0]'}">${joinedCrew ? `✓ Équipage (${crewCount})` : `🤝 Équipage (${crewCount})`}</button>
            </div>
            <button type="button" onclick="openPostDetail(${p.id})" class="text-xs font-bold text-[#1D3E63] hover:underline cursor-pointer">Débat →</button>
          </div>
        </article>
      `;
    }).join('') : `<div class="card-nimes p-6 text-center space-y-2.5"><p class="font-roman font-bold">Aucun projet dans ce filtre</p><button onclick="resetFeedFilters()" class="px-4 py-2 rounded-xl bg-[#1C1917] text-white text-xs font-bold cursor-pointer">Tout afficher</button></div>`;

    return `
      ${caniculeBarHtml}

      <!-- Barre de quartiers épurée + accès direct ⚡ Signaler -->
      <section class="space-y-2">
        <div class="flex items-center gap-1.5 overflow-x-auto pill-scroll pb-0.5">
          <button onclick="selectQuarter('all')" class="px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap cursor-pointer border ${!state.onlyMyAlertsFilter&&state.selectedQuarter==='all'?'bg-[#1C1917] text-white border-[#1C1917]':'bg-white text-[#57534E] border-[#E4DCCE]'}">Tous quartiers</button>
          ${QUARTERS.map(q => {
            const sel = !state.onlyMyAlertsFilter && state.selectedQuarter === q.key;
            return `<button onclick="selectQuarter('${q.key}')" class="px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer border ${sel?'bg-[#C41E3A] text-white border-[#C41E3A]':'bg-white text-[#1C1917] border-[#E4DCCE]'}">${q.short}</button>`;
          }).join('')}
        </div>

        <div class="flex items-center justify-between gap-2 px-0.5">
          <div class="flex items-center gap-1.5 flex-wrap">
            <button onclick="toggleFeedFilters()" class="px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${state.showFeedFilters || hasExtraFilter ? 'bg-[#1D3E63] text-white border-[#1D3E63]' : 'bg-white text-[#57534E] border-[#E4DCCE]'}">
              Filtres${hasExtraFilter ? ' · Actifs' : ''}
            </button>
            <button onclick="toggleOnlyMyAlerts()" class="px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${state.onlyMyAlertsFilter ? 'bg-[#1F5E3B] text-white border-[#1F5E3B]' : 'bg-white text-[#57534E] border-[#E4DCCE]'}">
              🔔 Mes alertes
            </button>
            <button type="button" onclick="openQuickSignalMode()" class="px-2.5 py-1 rounded-lg text-[11px] font-extrabold bg-[#C41E3A] hover:bg-[#9B162D] text-white shadow-sm cursor-pointer">
              ⚡ Signaler
            </button>
          </div>
          <span class="text-[11px] text-[#57534E] shrink-0">${filtered.length} projet${filtered.length > 1 ? 's' : ''}</span>
        </div>

        ${state.showFeedFilters ? `
          <div class="card-nimes p-2.5 flex items-center gap-1.5 overflow-x-auto pill-scroll animate-fade">
            ${themes.map(t => `<button onclick="setFeedTheme('${t}')" class="px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap cursor-pointer ${!state.onlyMyAlertsFilter&&state.feedTheme===t?'bg-[#1D3E63] text-white':'bg-[#F6F2EA] text-[#57534E]'}">${t==='all'?'Tous domaines':t}</button>`).join('')}
          </div>
        ` : ''}
      </section>

      <div class="space-y-3.5">${cardsHtml}</div>
    `;
  };

  // --- 6.8 Enrichir openPostDetail avec Avant/Après + Équipage Citoyen ---
  const origOpenPostDetail = window.openPostDetail;
  window.openPostDetail = function (id) {
    const p = state.posts.find(x => x.id === id);
    if (!p) return origOpenPostDetail(id);
    const q = getQuarter(p.territoryKey);
    const joined = (innov.crewJoinedIds || []).includes(p.id);
    const crewCount = getCrewCount(p.id);
    const myRole = (innov.crewRoles || {})[p.id] || '';
    const roles = ['Arrosage & soin', 'Chantier bénévole', 'Relais quartier', 'Lien asso / mairie'];

    document.getElementById('modalContent').innerHTML = `
      <div class="px-4 py-3 bg-white border-b border-[#E4DCCE] flex justify-between gap-2">
        <div class="min-w-0">
          <span class="text-[11px] font-bold" style="color:${q.color}">📍 ${q.full} · ${p.type}</span>
          <h3 class="font-roman text-sm font-bold truncate">${p.title}</h3>
        </div>
        <button onclick="closeModal()" class="w-8 h-8 rounded-lg bg-[#F6F2EA] font-bold cursor-pointer">✕</button>
      </div>
      <div class="p-4 overflow-y-auto space-y-3 text-xs">
        <div class="flex items-center justify-between gap-2">
          <p class="text-[#57534E]">Par <strong class="text-[#1C1917]">${p.author}</strong> · ${p.theme}</p>
          <button type="button" onclick="openBeforeAfterModal(${p.id})" class="px-2.5 py-1 rounded-lg bg-[#FDF2F4] text-[#C41E3A] border border-[#F5CCD4] text-[11px] font-bold shrink-0 cursor-pointer">🏛️ Avant/Après</button>
        </div>
        <p>${p.summary}</p>
        <div class="card-nimes p-3 space-y-1">
          <div><strong>Coût :</strong> ${p.cost} (${p.competence})</div>
          <div><strong>Entretien :</strong> ${p.maintenance}</div>
          <div><strong>Vivant :</strong> ${p.livingImpact}</div>
          <div><strong>Vigilance :</strong> ${p.risks}</div>
        </div>

        <!-- Équipage Citoyen -->
        <div class="bg-[#EDF3F9] border border-[#C9DCF0] rounded-xl p-3 space-y-2">
          <div class="flex items-center justify-between gap-2">
            <span class="font-bold text-[#1D3E63]">🤝 Équipage Citoyen (${crewCount} volontaires)</span>
            <button type="button" onclick="toggleCrewJoin(${p.id}); openPostDetail(${p.id});" class="px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${joined ? 'bg-[#1F5E3B] text-white' : 'bg-[#1D3E63] text-white'}">${joined ? '✓ Inscrit' : '+ Rejoindre'}</button>
          </div>
          <div class="flex flex-wrap gap-1.5">
            ${roles.map(r => `<button type="button" onclick="setCrewRoleForPost(${p.id}, '${r.replace(/'/g, "\\'")}')" class="px-2 py-1 rounded-lg text-[10px] font-semibold border cursor-pointer ${myRole === r && joined ? 'bg-[#1D3E63] text-white border-[#1D3E63]' : 'bg-white text-[#1D3E63] border-[#C9DCF0]'}">${myRole === r && joined ? '✓ ' : '+ '}${r}</button>`).join('')}
          </div>
        </div>

        <div class="space-y-2">
          <div class="font-bold">Discussion (${p.comments.length})</div>
          ${p.comments.map(c => `<div class="bg-white p-2.5 rounded-xl border border-[#E4DCCE]"><div class="font-semibold text-[#1D3E63] text-[11px]">${c.author}</div><p>${c.text}</p></div>`).join('') || '<p class="italic text-[#57534E]">Aucun commentaire.</p>'}
        </div>
        <form onsubmit="submitComment(event,${p.id})" class="flex gap-1.5">
          <input id="newCommentInput" type="text" required placeholder="Améliorer cette idée..." class="flex-1 bg-white border border-[#D8CEBE] rounded-xl px-3 py-2 text-xs" />
          <button type="button" onclick="fixCommentInput()" class="px-2.5 py-2 rounded-xl bg-[#EDF3F9] text-[#1D3E63] font-bold cursor-pointer">✨</button>
          <button type="submit" class="px-3 py-2 rounded-xl bg-[#C41E3A] text-white font-semibold cursor-pointer">Envoyer</button>
        </form>
      </div>
    `;
    document.getElementById('modalOverlay').classList.remove('hidden');
  };

  // --- 6.9 Enrichir l'onglet Proposer : Switch 💡 Idée Citoyenne / ⚡ Signalement 15s (Photo + GPS + Texte facultatif) ---
  const origRenderStudio = window.renderStudio;
  window.renderStudio = function () {
    const modeSwitch = `
      <div class="flex gap-1.5 bg-white p-1 rounded-xl border border-[#E4DCCE] mb-3">
        <button type="button" onclick="setProposerMode('idea')" class="flex-1 py-2 rounded-lg text-xs font-bold cursor-pointer ${innov.proposerMode === 'idea' ? 'bg-[#1C1917] text-white' : 'text-[#57534E]'}">💡 Idée Citoyenne</button>
        <button type="button" onclick="setProposerMode('signal')" class="flex-1 py-2 rounded-lg text-xs font-bold cursor-pointer ${innov.proposerMode === 'signal' ? 'bg-[#C41E3A] text-white' : 'text-[#57534E]'}">⚡ Signalement 15s</button>
      </div>
    `;

    if (innov.proposerMode !== 'signal') {
      return modeSwitch + origRenderStudio();
    }

    const activeCat = getSignalType(innov.signalCat);
    const recentSignals = innov.quickSignals || [];

    return `
      ${modeSwitch}
      <section class="space-y-3.5 animate-fade">
        <form onsubmit="submitQuickSignalForm(event)" class="card-nimes p-4 space-y-3">
          <div>
            <span class="text-[10px] font-bold uppercase text-[#C41E3A]">Signalement Éclair · Photo, GPS ou Texte</span>
            <h2 class="font-roman text-[16px] font-bold">Signaler un problème dans la ville</h2>
          </div>

          <div class="grid grid-cols-3 gap-1.5">
            ${SIGNAL_TYPES.map(t => `
              <button type="button" onclick="setQuickSignalCat('${t.key}')" class="py-2 px-1.5 rounded-xl text-[11px] font-bold border cursor-pointer text-center ${innov.signalCat === t.key ? 'bg-[#1C1917] text-white border-[#1C1917]' : 'bg-[#FAF8F4] text-[#1C1917] border-[#E4DCCE]'}">
                <span class="block text-base leading-none mb-1">${t.icon}</span>
                <span>${t.label}</span>
              </button>
            `).join('')}
          </div>

          <!-- Routage automatique en temps réel -->
          <div class="rounded-xl px-3 py-2 text-[11px] border flex items-center justify-between gap-2" style="background:${activeCat.bg}; border-color:${activeCat.color}33; color:${activeCat.color};">
            <span><strong>Routage auto :</strong> ${activeCat.service}</span>
            <span class="font-extrabold shrink-0">✓</span>
          </div>

          <!-- Localisation GPS en 1 clic + Quartier -->
          <div class="space-y-2 bg-[#FAF8F4] border border-[#E4DCCE] rounded-xl p-2.5">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-bold text-[#1C1917]">📍 Localisation</span>
              <button id="btnDetectGps" type="button" onclick="detectSignalLocation()" class="px-2.5 py-1 rounded-lg bg-[#1D3E63] hover:bg-[#152E4A] text-white text-[11px] font-bold cursor-pointer">
                📍 Me localiser (GPS)
              </button>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              <select onchange="updateQuickSignalQuarter(this.value)" class="w-full bg-white border border-[#D8CEBE] rounded-xl px-2.5 py-2 text-xs">
                ${QUARTERS.map(q => `<option value="${q.key}" ${innov.signalQuarter === q.key ? 'selected' : ''}>${q.short}</option>`).join('')}
              </select>
              <input id="quickSignalLoc" type="text" value="${escapeHtml(innov.signalLocation || '')}" oninput="updateQuickSignalLocation(this.value)" placeholder="Rue, place ou repère (facultatif)" class="w-full bg-white border border-[#D8CEBE] rounded-xl px-2.5 py-2 text-xs outline-none" />
            </div>
          </div>

          <!-- Photo facultative (caméra ou galerie) -->
          <div class="space-y-2">
            <div class="flex items-center justify-between gap-2">
              <label class="px-3 py-2 rounded-xl bg-white border border-[#D8CEBE] hover:bg-[#FAF8F4] text-xs font-bold text-[#1C1917] cursor-pointer inline-flex items-center gap-1.5">
                📸 ${pendingSignalPhoto ? 'Changer la photo' : 'Ajouter une photo (facultatif)'}
                <input type="file" accept="image/*" capture="environment" onchange="handleSignalPhotoSelect(this)" class="hidden" />
              </label>
              ${pendingSignalPhoto ? `<button type="button" onclick="clearSignalPhoto()" class="px-2.5 py-1.5 rounded-lg bg-[#FDF2F4] text-[#C41E3A] text-[11px] font-bold cursor-pointer">✕ Retirer</button>` : '<span class="text-[10px] text-[#78716C]">Caméra ou galerie</span>'}
            </div>
            ${pendingSignalPhoto ? `
              <div class="rounded-xl overflow-hidden border border-[#E4DCCE] bg-white p-1.5">
                <img src="${pendingSignalPhoto.dataUrl}" alt="Aperçu signalement" class="w-full max-h-36 object-cover rounded-lg" />
              </div>
            ` : ''}
          </div>

          <!-- Texte facultatif (on peut envoyer juste problématique + localisation ou photo) -->
          <div>
            <label class="block text-xs font-bold mb-1">Détail écrit <span class="font-normal text-[#78716C]">(facultatif — vous pouvez envoyer sans texte)</span></label>
            <textarea id="quickSignalText" rows="2" oninput="updateQuickSignalText(this.value)" placeholder="${escapeHtml(activeCat.placeholder)}" class="w-full bg-[#FAF8F4] border border-[#D8CEBE] rounded-xl px-3 py-2 text-xs outline-none">${escapeHtml(innov.signalText || '')}</textarea>
          </div>

          <div class="flex gap-2">
            <button type="button" onclick="fixQuickSignalWithNema()" class="px-3 py-2 rounded-xl bg-[#EDF3F9] border border-[#C9DCF0] text-[#1D3E63] text-xs font-bold cursor-pointer">✨ Corriger</button>
            <button type="submit" class="flex-1 py-2.5 rounded-xl bg-[#C41E3A] hover:bg-[#9B162D] text-white text-xs font-extrabold cursor-pointer">⚡ Envoyer au bon service</button>
          </div>
        </form>

        <div class="space-y-2">
          <h3 class="font-roman text-sm font-bold px-1">Mes derniers signalements (${recentSignals.length})</h3>
          ${recentSignals.slice(0, 6).map(sig => {
            const tInfo = getSignalType(sig.cat);
            const qInfo = getQuarter(sig.quarter);
            const st = sig.status || 'Reçu';
            const stCls = st === 'Résolu' ? 'bg-emerald-100 text-emerald-800' : st === 'Programmé' ? 'bg-blue-100 text-blue-800' : 'bg-amber-100 text-amber-900';
            const stIcon = st === 'Résolu' ? '🟢' : st === 'Programmé' ? '🔵' : '🟡';
            const mailTo = encodeURIComponent(`[Signalement ${sig.id}] ${tInfo.label} — ${qInfo.short}`);
            const mailBody = encodeURIComponent(`Bonjour,\n\nRéférence : ${sig.id}\nType : ${tInfo.label}\nQuartier : ${qInfo.full}\nLocalisation : ${sig.location || 'Non précisée'}\nDétails : ${sig.text}\nService routé : ${sig.service}\n\nEnvoyé depuis Nîmes en Commun.`);
            const destEmail = (adminStore && adminStore.serviceEmail) ? adminStore.serviceEmail : 'services-techniques@ville-nimes.fr';
            return `
              <div class="card-nimes p-3 space-y-1.5 text-xs">
                <div class="flex items-center justify-between gap-2">
                  <span class="font-bold text-[#1C1917]">${tInfo.icon} ${tInfo.label} · ${qInfo.short}</span>
                  <div class="flex items-center gap-1 shrink-0">
                    <span class="text-[10px] font-extrabold px-2 py-0.5 rounded-full ${stCls}">${stIcon} ${escapeHtml(st)}</span>
                    <span class="font-mono text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#F6F2EA] text-[#57534E]">${escapeHtml(sig.id)}</span>
                  </div>
                </div>
                ${sig.location ? `<div class="text-[11px] font-semibold text-[#1D3E63]">📍 ${escapeHtml(sig.location)}</div>` : ''}
                ${sig.photo ? `<img src="${sig.photo}" alt="Photo signalée" class="w-full max-h-28 object-cover rounded-lg border border-[#E4DCCE]" />` : ''}
                <p class="text-[#57534E]">${escapeHtml(sig.text)}</p>
                <div class="flex items-center justify-between gap-2 text-[10px] text-[#78716C] pt-1 border-t border-[#F2ECE2]">
                  <span class="font-semibold text-[#1D3E63]">→ ${escapeHtml(sig.service)}</span>
                  <div class="flex items-center gap-2">
                    <a href="mailto:${escapeHtml(destEmail)}?subject=${mailTo}&body=${mailBody}" class="font-bold text-[#C41E3A] hover:underline">✉️ Mail service</a>
                    <span>${escapeHtml(sig.date)}</span>
                  </div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </section>
    `;
  };

  // ===========================================================================
  // 7. SUITE MAIRIE PRÊT-À-L'EMPLOI v6.0
  //    - Alertes & Notifications Push sur demande par quartier / thème
  //    - Menus des Cantines scolaires & Actualités/Agenda dans Ma Ville
  //    - Cockpit du Maire (Rapport Hebdo PDF, Suivi Signalements, Export CSV)
  //    - Souveraineté IA France (Mistral) + Base UE + Kit RGPD/RGAA + Passation
  // ===========================================================================
  const DEFAULT_CANTINE_MENUS = [
    { day: 'Lundi', dish: 'Carottes râpées Bio · Poulet fermier du Gard & riz de Camargue · Yaourt Bio', badges: ['🌱 Bio', '🌾 Local Gard'] },
    { day: 'Mardi', dish: 'Salade tomates · Parmentier de lentilles vertes (100 % végé) · Pomme des Cévennes', badges: ['🥗 Végétarien', '🌾 Local'] },
    { day: 'Mercredi', dish: 'Velouté de courge · Filet de colin sauce citron & haricots verts · Compote sans sucre', badges: ['🐟 Pêche durable'] },
    { day: 'Jeudi', dish: 'Betteraves Bio · Rôti de bœuf Camargue & purée maison · Fromage & poire', badges: ['🌱 Bio', '🌾 Circuit court'] },
    { day: 'Vendredi', dish: 'Taboulé frais · Gratin de pâtes complètes aux légumes d’hiver · Clémentine Bio', badges: ['🥗 Végétarien', '🌱 Bio'] }
  ];

  const PUSH_TOPICS = [
    { key: 'canicule_cevenole', icon: '🌡️', label: 'Canicule & Épisodes Cévenols (Urgence)' },
    { key: 'travaux_eau', icon: '🚧', label: 'Travaux, Voirie & Coupures d’eau' },
    { key: 'cantines_ecoles', icon: '🍽️', label: 'Menus Cantines & Infos Écoles' },
    { key: 'suivi_signalements', icon: '⚡', label: 'Suivi en direct de mes signalements' },
    { key: 'projets_quartier', icon: '💡', label: 'Nouveaux projets dans mon quartier' }
  ];

  function getCantineMenus() {
    if (adminStore && Array.isArray(adminStore.cantineMenus) && adminStore.cantineMenus.length) {
      return adminStore.cantineMenus;
    }
    return DEFAULT_CANTINE_MENUS;
  }

  function getPushState() {
    if (!innov.pushTopics) innov.pushTopics = ['canicule_cevenole', 'travaux_eau', 'suivi_signalements'];
    if (!Array.isArray(innov.municipalAlerts)) {
      innov.municipalAlerts = [
        { id: 'al-1', time: 'Aujourd’hui', quarter: 'all', level: 'info', text: 'Menus cantines de la semaine en ligne (3 produits Bio & circuit court Gard).' }
      ];
    }
    return innov;
  }

  window.enableBrowserPushAlerts = async function () {
    if (typeof Notification === 'undefined') {
      showToast('🔔 Alertes locales activées dans l’application (ce navigateur ne gère pas les notifications système).');
      innov.pushBrowserEnabled = true;
      saveInnovStore();
      openAlertsModal();
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        innov.pushBrowserEnabled = true;
        saveInnovStore();
        try {
          new Notification('Nîmes en Commun · Alertes activées', {
            body: 'Vous recevrez uniquement les alertes choisies pour votre quartier (zéro spam).'
          });
        } catch (e) {}
        showToast('🔔 Notifications Push activées sur cet appareil !');
      } else {
        showToast('Notifications système refusées — les alertes restent visibles dans le bandeau de l’appli.');
      }
      openAlertsModal();
    } catch (e) {
      showToast('🔔 Alertes sur demande enregistrées dans l’appli !');
    }
  };

  window.togglePushTopic = function (key) {
    getPushState();
    const idx = innov.pushTopics.indexOf(key);
    if (idx >= 0) innov.pushTopics.splice(idx, 1);
    else innov.pushTopics.push(key);
    saveInnovStore();
    openAlertsModal();
  };

  window.sendTestPushNotification = function () {
    const qNames = (state.alerts.quarters || []).map(k => getQuarter(k).short).join(', ') || 'Toute la ville';
    const msg = `Test alerte (${qNames}) : vos notifications sur demande fonctionnent parfaitement !`;
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try { new Notification('🔔 Nîmes en Commun', { body: msg }); } catch (e) {}
    }
    showToast('🔔 ' + msg);
  };

  // Enrichissement propre de la modale "Mes alertes" avec Notifications Push sur demande
  window.openAlertsModal = function () {
    getPushState();
    const modal = document.getElementById('modalContent');
    if (!modal) return;
    const matchingPosts = state.posts.filter(p => matchesUserAlerts(p.territoryKey, p.theme)).length;
    const permGranted = (typeof Notification !== 'undefined' && Notification.permission === 'granted') || innov.pushBrowserEnabled;
    modal.innerHTML = `
      <div class="px-4 py-3 bg-white border-b border-[#E4DCCE] flex items-center justify-between gap-2">
        <div><span class="text-[11px] font-bold uppercase text-[#C41E3A]">Notifications &amp; Alertes sur demande</span><h3 class="font-roman text-base font-bold">Mes Alertes Quartier (Zéro spam)</h3></div>
        <button onclick="closeModal()" class="w-8 h-8 rounded-lg bg-[#F6F2EA] font-bold cursor-pointer">✕</button>
      </div>
      <div class="p-4 overflow-y-auto space-y-4 text-xs">
        <!-- Activation Push Appareil -->
        <div class="rounded-2xl p-3.5 border ${permGranted ? 'bg-[#EEF7F1] border-[#B8DBC4]' : 'bg-[#FFF5F5] border-[#E6B8BF]'} space-y-2">
          <div class="flex items-center justify-between gap-2">
            <strong class="${permGranted ? 'text-[#1F5E3B]' : 'text-[#9B162D]'}">${permGranted ? '🔔 Notifications Push actives' : '🔕 Notifications Push en attente'}</strong>
            <button type="button" onclick="${permGranted ? 'sendTestPushNotification()' : 'enableBrowserPushAlerts()'}" class="px-2.5 py-1.5 rounded-xl ${permGranted ? 'bg-[#1F5E3B]' : 'bg-[#C41E3A]'} text-white text-[11px] font-extrabold cursor-pointer">${permGranted ? '🧪 Tester' : 'Activer en 1 tap'}</button>
          </div>
          <p class="text-[11px] text-[#57534E]">Recevez en temps réel les alertes choisies ci-dessous (canicule, coupure d’eau, cantine, suivi de signalement) — <strong>${matchingPosts} projet(s)</strong> correspondent déjà.</p>
        </div>

        <!-- 1. Thèmes d'alertes sur demande -->
        <div class="space-y-2">
          <div class="font-bold">1. Alertes sur demande (choisissez vos thèmes)</div>
          <div class="space-y-1.5">
            ${PUSH_TOPICS.map(t => {
              const on = innov.pushTopics.includes(t.key);
              return `<button type="button" onclick="togglePushTopic('${t.key}')" class="w-full flex items-center justify-between px-3 py-2 rounded-xl border text-left text-[11.5px] font-semibold cursor-pointer ${on ? 'bg-[#EDF3F9] border-[#1D3E63] text-[#1D3E63]' : 'bg-white border-[#E4DCCE] text-[#57534E]'}"><span>${t.icon} ${t.label}</span><span class="font-extrabold">${on ? '✓ Activée' : '+ Activer'}</span></button>`;
            }).join('')}
          </div>
        </div>

        <!-- 2. Mes quartiers -->
        <div class="space-y-2"><div class="font-bold">2. Mes quartiers &amp; communes suivis</div><div class="flex flex-wrap gap-1.5">${QUARTERS.map(q=>{const a=state.alerts.quarters.includes(q.key);return `<button onclick="toggleAlertQuarter('${q.key}')" class="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${a?'bg-[#C41E3A] text-white border-[#C41E3A]':'bg-white text-[#57534E] border-[#DFD6C7]'}">${a?'✓ ':'+ '}${q.short}</button>`;}).join('')}</div></div>

        <!-- 3. Mes domaines -->
        <div class="space-y-2"><div class="font-bold">3. Mes domaines projets</div><div class="flex flex-wrap gap-1.5">${DOMAINS.map(dom=>{const a=state.alerts.domains.includes(dom);return `<button onclick="toggleAlertDomain('${dom}')" class="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${a?'bg-[#1D3E63] text-white border-[#1D3E63]':'bg-white text-[#57534E] border-[#DFD6C7]'}">${a?'✓ ':'+ '}${dom}</button>`;}).join('')}</div></div>

        <!-- 4. Dernières alertes diffusées -->
        ${innov.municipalAlerts.length ? `
          <div class="space-y-1.5 pt-2 border-t border-[#E4DCCE]">
            <div class="font-bold text-[#1C1917]">📡 Dernières alertes municipales reçues</div>
            ${innov.municipalAlerts.slice(0, 3).map(a => `<div class="p-2.5 rounded-xl bg-[#FAF8F4] border border-[#E4DCCE] text-[11px]"><div class="font-bold text-[#1D3E63]">${escapeHtml(a.time)} · ${a.quarter === 'all' ? 'Toute la ville' : getQuarter(a.quarter).short}</div><div class="text-[#1C1917] mt-0.5">${escapeHtml(a.text)}</div></div>`).join('')}
          </div>
        ` : ''}

        <div class="flex gap-2"><button onclick="applyMyAlertsOnFeed()" class="flex-1 py-2.5 rounded-xl bg-[#1C1917] text-white font-bold cursor-pointer">Filtrer le fil</button><button onclick="closeModal(); showToast('🔔 Préférences d’alertes enregistrées !');" class="px-4 py-2.5 rounded-xl bg-[#C41E3A] text-white font-bold cursor-pointer">Enregistrer</button></div>
      </div>
    `;
    document.getElementById('modalOverlay').classList.remove('hidden');
  };

  // Enrichissement de Ma Ville : Cantines Scolaires & Actualités/Agenda (repliables, 0 encombrement)
  const origRenderMaVille = window.renderMaVille;
  window.renderMaVille = function () {
    const baseHtml = typeof origRenderMaVille === 'function' ? origRenderMaVille() : '';
    const menus = getCantineMenus();
    const dailyCards = `
      <div class="grid grid-cols-1 gap-2">
        <details class="card-nimes p-3 text-xs border-[#B8DBC4] bg-[#F7FBF8]">
          <summary class="flex items-center justify-between gap-2 font-bold text-[#1F5E3B] cursor-pointer list-none">
            <span>🍽️ Menus des Cantines scolaires de la semaine (Bio &amp; Gard)</span>
            <span class="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-[#EEF7F1]">Voir ▾</span>
          </summary>
          <div class="mt-2.5 pt-2.5 border-t border-[#D6EBD9] space-y-2">
            ${menus.map(m => `
              <div class="bg-white rounded-xl p-2.5 border border-[#E4DCCE] space-y-1">
                <div class="flex items-center justify-between gap-2">
                  <strong class="text-[#1C1917]">${escapeHtml(m.day)}</strong>
                  <div class="flex gap-1">${(m.badges || []).map(b => `<span class="px-1.5 py-0.5 rounded bg-[#EEF7F1] text-[#1F5E3B] text-[9.5px] font-bold">${b}</span>`).join('')}</div>
                </div>
                <p class="text-[11px] text-[#57534E]">${escapeHtml(m.dish)}</p>
              </div>
            `).join('')}
            <div class="flex justify-between items-center text-[10.5px] pt-1">
              <a href="https://www.nimes.fr/accueil" target="_blank" rel="noopener" class="font-bold text-[#1F5E3B] hover:underline">Portail Familles nimes.fr ↗</a>
              <button type="button" onclick="openAlertsModal()" class="font-bold text-[#C41E3A] cursor-pointer">🔔 M’alerter en cas de grève</button>
            </div>
          </div>
        </details>

        <details class="card-nimes p-3 text-xs border-[#C9DCF0] bg-[#F5F9FD]">
          <summary class="flex items-center justify-between gap-2 font-bold text-[#1D3E63] cursor-pointer list-none">
            <span>📅 Actualités &amp; Agenda officiel de la Ville (Flux direct)</span>
            <span class="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-[#EDF3F9]">Voir ▾</span>
          </summary>
          <div class="mt-2.5 pt-2.5 border-t border-[#D6E4F2] space-y-2 text-[11px]">
            <div class="bg-white rounded-xl p-2.5 border border-[#E4DCCE]"><strong>🏛️ Semaine du Patrimoine &amp; Visites Maison Carrée</strong><div class="text-[#57534E] mt-0.5">Entrée gratuite Nîmois le 1er dimanche du mois · Centre-ville</div></div>
            <div class="bg-white rounded-xl p-2.5 border border-[#E4DCCE]"><strong>🌿 Distribution gratuite de composteurs individuels</strong><div class="text-[#57534E] mt-0.5">Nîmes Métropole · Sur inscription en ligne (0 €)</div></div>
            <div class="bg-white rounded-xl p-2.5 border border-[#E4DCCE]"><strong>🎭 Concert &amp; Scène locale à Paloma + Expositions Carré d’Art</strong><div class="text-[#57534E] mt-0.5">Accès direct Tram’bus T1/T2 · Billetterie en ligne</div></div>
            <div class="flex justify-between items-center pt-1">
              <a href="https://www.nimes.fr/accueil" target="_blank" rel="noopener" class="font-bold text-[#1D3E63] hover:underline">Tout l’agenda sur nimes.fr ↗</a>
              <button type="button" onclick="openAiDrawer(); handleAiQuery('Quelles sont les sorties et actualités à Nîmes cette semaine ?');" class="font-bold text-[#C41E3A] cursor-pointer">✨ Demander à Néma</button>
            </div>
          </div>
        </details>
      </div>
    `;
    return baseHtml.replace('<div class="space-y-3">', dailyCards + '<div class="space-y-3">');
  };

  // Enrichissement de l'onglet Accès : Kit Légal RGPD, Souveraineté & RGAA 4.1
  const origRenderInclusion = window.renderInclusion;
  window.renderInclusion = function () {
    const baseHtml = typeof origRenderInclusion === 'function' ? origRenderInclusion() : '';
    const legalCard = `
      <div class="card-nimes p-3.5 bg-white border-[#E4DCCE] flex items-center justify-between gap-3">
        <div class="min-w-0">
          <span class="text-[10px] font-bold uppercase text-[#1D3E63]">Conformité &amp; Confiance</span>
          <h3 class="font-roman text-[14px] font-bold mt-0.5">RGPD, Souveraineté &amp; Accessibilité RGAA 4.1</h3>
          <p class="text-[11px] text-[#57534E] mt-0.5">0 cookie pub · Purge auto 12 mois · Option IA Française Mistral.</p>
        </div>
        <button type="button" onclick="openLegalRgpdModal()" class="px-3 py-2 rounded-xl bg-[#F6F2EA] hover:bg-[#EAE2D4] text-[#1C1917] text-xs font-bold shrink-0 cursor-pointer">⚖️ Voir</button>
      </div>
    `;
    return baseHtml.replace('</section>', legalCard + '</section>');
  };

  window.openLegalRgpdModal = function () {
    const modal = document.getElementById('modalContent');
    if (!modal) return;
    modal.innerHTML = `
      <div class="px-4 py-3 bg-white border-b border-[#E4DCCE] flex items-center justify-between gap-2">
        <div><span class="text-[11px] font-bold uppercase text-[#1D3E63]">Kit Conformité Mairie</span><h3 class="font-roman text-base font-bold">RGPD, Souveraineté &amp; RGAA 4.1</h3></div>
        <button onclick="closeModal()" class="w-8 h-8 rounded-lg bg-[#F6F2EA] font-bold cursor-pointer">✕</button>
      </div>
      <div class="p-4 overflow-y-auto space-y-3 text-xs leading-relaxed text-[#1C1917]">
        <div class="p-3 rounded-xl bg-[#EEF7F1] border border-[#B8DBC4] text-[#1F5E3B]">
          <strong>✅ Engagement Zéro Traceur :</strong> 0 cookie publicitaire, 0 revente de données, 0 profilage commercial. Conforme aux recommandations CNIL &amp; AI Act européen.
        </div>
        <div class="space-y-1">
          <div class="font-bold">1. Souveraineté des données &amp; IA Française</div>
          <p class="text-[#57534E]">L’application fonctionne nativement avec un hébergement France/UE (OVHcloud / Scaleway / Supabase Paris) et supporte en 1 clic l’IA française souveraine <strong>Mistral AI</strong>. Aucune donnée personnelle n’est vendue ni utilisée pour entraîner des modèles publicitaires.</p>
        </div>
        <div class="space-y-1">
          <div class="font-bold">2. Durée de conservation &amp; Confidentialité</div>
          <p class="text-[#57534E]">Les signalements et pièces jointes sont purgés automatiquement au bout de <strong>12 mois</strong> après résolution. Les factures fournisseurs utilisées par la mairie pour calibrer les barèmes sont strictement confidentielles et jamais publiées.</p>
        </div>
        <div class="space-y-1">
          <div class="font-bold">3. Accessibilité légale RGAA 4.1</div>
          <p class="text-[#57534E]">Conception conforme aux exigences d’accessibilité publique : agrandissement <strong>Aa++</strong>, <strong>contraste fort</strong>, synthèse vocale intégrale, dictée micro et accès sans smartphone (<strong>Code Foyer</strong>, Allô Vocal, Bulletin papier OMR).</p>
        </div>
        <div class="pt-2 border-t border-[#E4DCCE] flex flex-wrap gap-2">
          <button type="button" onclick="exportCitizenMyData()" class="flex-1 py-2 px-3 rounded-xl bg-[#EDF3F9] text-[#1D3E63] font-bold cursor-pointer">📥 Exporter mes données</button>
          <button type="button" onclick="eraseCitizenMyData()" class="py-2 px-3 rounded-xl bg-red-50 text-red-700 font-bold cursor-pointer">🗑️ Effacer mes données</button>
        </div>
      </div>
    `;
    document.getElementById('modalOverlay').classList.remove('hidden');
  };

  window.exportCitizenMyData = function () {
    const payload = {
      exportedAt: new Date().toISOString(),
      alerts: state.alerts,
      signals: innov.quickSignals || [],
      crewJoinedIds: innov.crewJoinedIds || [],
      helpRequests: innov.helpRequests || []
    };
    downloadTextFile('mes-donnees-nimes-en-commun.json', JSON.stringify(payload, null, 2), 'application/json');
    showToast('📥 Vos données personnelles locales ont été exportées (droit à la portabilité RGPD).');
  };

  window.eraseCitizenMyData = function () {
    if (!confirm('Effacer toutes vos préférences, alertes et signalements enregistrés sur cet appareil ?')) return;
    try {
      localStorage.removeItem(INNOV_STORAGE_KEY);
      localStorage.removeItem('nimes_font_size');
      localStorage.removeItem('nimes_high_contrast');
    } catch (e) {}
    closeModal();
    showToast('🗑️ Données locales effacées (droit à l’oubli RGPD).');
    setTimeout(() => location.reload(), 600);
  };

  // Fonctions Cockpit du Maire, Cantines, Base UE & Passation
  window.setAdminRole = function (role) {
    adminStore.activeRole = role;
    saveAdminStore();
    recordAudit('Changement rôle agent', role);
    renderAdminOverlay();
    showToast(`👤 Profil actif : ${role}`);
  };

  window.advanceSignalStatus = function (sigId) {
    const s = (innov.quickSignals || []).find(x => x.id === sigId);
    if (!s) return;
    const cur = s.status || 'Reçu';
    s.status = cur === 'Reçu' ? 'Programmé' : cur === 'Programmé' ? 'Résolu' : 'Reçu';
    saveInnovStore();
    recordAudit(`Signalement ${s.id}`, `Statut → ${s.status} (${adminStore.activeRole || 'Agent'})`);
    renderAdminOverlay();
    render();
    showToast(`⚡ ${s.id} passé en statut « ${s.status} » !`);
  };

  window.exportSignalsCsv = function () {
    const sigs = innov.quickSignals || [];
    const rows = ['id;date;categorie;quartier;localisation;service;statut;description'];
    sigs.forEach(s => {
      const clean = v => `"${String(v || '').replace(/"/g, '""')}"`;
      rows.push([s.id, s.date, s.cat, s.quarter, s.location, s.service, s.status || 'Reçu', s.text].map(clean).join(';'));
    });
    downloadTextFile(`signalements-nimes-${getIsoWeekKey()}.csv`, rows.join('\n'), 'text/csv;charset=utf-8');
    showToast(`📥 ${sigs.length} signalement(s) exporté(s) en CSV !`);
  };

  window.broadcastMunicipalPushAlert = function (e) {
    e.preventDefault();
    getPushState();
    const quarter = document.getElementById('pushTargetQuarter').value || 'all';
    const level = document.getElementById('pushTargetLevel').value || 'info';
    const msg = (document.getElementById('pushAlertMsg').value || '').trim();
    if (!msg) return;

    createSnapshot('Avant alerte Push municipale');
    adminStore.announcement = { level, text: (quarter !== 'all' ? `[${getQuarter(quarter).short}] ` : '') + msg };
    innov.municipalAlerts.unshift({
      id: 'al-' + Date.now(),
      time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
      quarter,
      level,
      text: msg
    });
    if (innov.municipalAlerts.length > 20) innov.municipalAlerts.pop();
    saveInnovStore();
    recordAudit('Alerte Push diffusée', `${quarter === 'all' ? 'Commune' : quarter} (${level}) : ${msg}`);
    applyAdminOverridesToApp();
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try { new Notification('🔔 Alerte ' + (adminStore.brandTitle || 'Nîmes en Commun'), { body: msg }); } catch (err) {}
    }
    render();
    renderAdminOverlay();
    showToast('📢 Alerte diffusée en temps réel + notification Push envoyée !');
  };

  window.openMayorWeeklyReport = function () {
    const sigs = innov.quickSignals || [];
    const resolved = sigs.filter(s => s.status === 'Résolu').length;
    const totalCrew = state.posts.reduce((acc, p) => acc + (typeof getCrewCount === 'function' ? getCrewCount(p.id) : 0), 0);
    const topPosts = [...state.posts].sort((a, b) => (b.support || 0) - (a.support || 0)).slice(0, 4);
    const diag = runFullTechnicalDiagnostic();
    const cityName = adminStore.brandTitle || 'Nîmes en Commun';
    const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><title>Rapport Hebdomadaire du Maire — ${escapeHtml(cityName)}</title>
    <style>body{font-family:Inter,Arial,sans-serif;color:#1c1917;max-width:820px;margin:28px auto;padding:0 24px;line-height:1.5}
    h1{font-family:Georgia,serif;color:#9B162D;margin-bottom:4px}.meta{color:#57534E;font-size:13px;margin-bottom:20px;border-bottom:2px solid #C41E3A;padding-bottom:10px}
    .grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:18px 0}.kpi{background:#FAF8F4;border:1px solid #E4DCCE;border-radius:12px;padding:12px}
    .kpi .v{font-size:20px;font-weight:800;color:#1D3E63}.kpi .l{font-size:11px;color:#57534E}
    h2{font-size:15px;color:#1D3E63;margin-top:22px;border-bottom:1px solid #E4DCCE;padding-bottom:4px}
    table{width:100%;border-collapse:collapse;font-size:12px;margin-top:8px}th,td{border:1px solid #E4DCCE;padding:7px 9px;text-align:left}th{background:#F6F2EA}
    .btn{background:#C41E3A;color:#fff;border:none;padding:10px 18px;border-radius:10px;font-weight:700;cursor:pointer;margin-bottom:16px}
    @media print{.btn{display:none}}</style></head><body>
    <button class="btn" onclick="window.print()">🖨️ Imprimer / Enregistrer en PDF</button>
    <h1>Synthèse Hebdomadaire du Maire — ${escapeHtml(cityName)}</h1>
    <div class="meta">Semaine ${getIsoWeekKey()} · Généré automatiquement par Néma Support Pro le ${new Date().toLocaleDateString('fr-FR')} · 100 % autonome</div>
    <div class="grid">
      <div class="kpi"><div class="v">${state.posts.length}</div><div class="l">Projets citoyens actifs</div></div>
      <div class="kpi"><div class="v">${sigs.length} (${resolved} résolus)</div><div class="l">Signalements 15s</div></div>
      <div class="kpi"><div class="v">${totalCrew}</div><div class="l">Volontaires Équipages</div></div>
      <div class="kpi"><div class="v">${diag.score}/100</div><div class="l">Score Santé &amp; RGAA</div></div>
    </div>
    <h2>1. Projets les plus soutenus par les habitants</h2>
    <table><tr><th>Projet</th><th>Quartier</th><th>Coût estimé</th><th>Soutiens</th></tr>
    ${topPosts.map(p => `<tr><td>${escapeHtml(p.title)}</td><td>${getQuarter(p.territoryKey).short}</td><td>${escapeHtml(p.cost)}</td><td><strong>${p.support}</strong></td></tr>`).join('')}
    </table>
    <h2>2. Derniers signalements terrain routés</h2>
    <table><tr><th>Réf.</th><th>Service</th><th>Localisation</th><th>Statut</th></tr>
    ${sigs.slice(0, 6).map(s => `<tr><td>${escapeHtml(s.id)}</td><td>${escapeHtml(s.service)}</td><td>${escapeHtml(s.location || getQuarter(s.quarter).short)}</td><td><strong>${escapeHtml(s.status || 'Reçu')}</strong></td></tr>`).join('') || '<tr><td colspan="4">Aucun signalement en attente</td></tr>'}
    </table>
    <h2>3. Impact budgétaire &amp; relation usagers</h2>
    <p>• <strong>Réduction des appels perdus :</strong> Néma répond 24h/24 aux questions courantes, réduisant la saturation du standard.<br/>
    • <strong>Économie estimée :</strong> ~35 000 à 55 000 €/an par rapport aux plateformes SaaS municipales classiques à abonnements.<br/>
    • <strong>Vigilance météo actuelle :</strong> ${escapeHtml(innov.vigilance || 'normale')} · Base locale hors-ligne : ${offlineSupportDb.entries.length} fiches prêtes.</p>
    </body></html>`;
    const w = window.open('', '_blank');
    if (w) { w.document.write(html); w.document.close(); }
    else { downloadTextFile(`rapport-maire-${getIsoWeekKey()}.html`, html, 'text/html;charset=utf-8'); }
    showToast('📄 Rapport Hebdo du Maire généré (prêt à imprimer en PDF) !');
  };

  window.saveAdminCantineMenus = function (e) {
    e.preventDefault();
    const cur = getCantineMenus();
    adminStore.cantineMenus = cur.map((m, idx) => {
      const inp = document.getElementById(`cantineDay_${idx}`);
      return { ...m, dish: inp ? inp.value.trim() : m.dish };
    });
    saveAdminStore();
    recordAudit('Menus Cantines mis à jour', 'Semaine actualisée dans Ma Ville');
    render();
    showToast('🍽️ Menus des cantines mis à jour en direct !');
  };

  window.saveAdminCloudDbConfig = function (e) {
    e.preventDefault();
    adminStore.cloudDbConfig = {
      enabled: document.getElementById('admCloudDbEnabled').checked,
      url: (document.getElementById('admCloudDbUrl').value || '').trim(),
      anonKey: (document.getElementById('admCloudDbKey').value || '').trim()
    };
    saveAdminStore();
    recordAudit('Base Partagée UE', adminStore.cloudDbConfig.enabled ? adminStore.cloudDbConfig.url : 'Mode autonome local');
    renderAdminOverlay();
    showToast('☁️ Configuration Base Partagée UE enregistrée !');
  };

  window.testAdminCloudDbConnection = async function () {
    const cfg = adminStore.cloudDbConfig || {};
    if (!cfg.url) { showToast('Renseignez d’abord l’URL de votre base Supabase/PocketBase UE.'); return; }
    showToast('⚡ Vérification de la base souveraine UE…');
    try {
      const r = await fetch(cfg.url, { method: 'GET', headers: cfg.anonKey ? { apikey: cfg.anonKey } : {} });
      showToast(r.ok || r.status === 401 || r.status === 404 ? '✅ Serveur de base de données UE joignable !' : `⚠️ Réponse HTTP ${r.status}`);
    } catch (e) {
      showToast('❌ Impossible de joindre l’URL (vérifiez HTTPS et CORS).');
    }
  };

  const origAdminStudioSaveSettings = window.adminStudioSaveSettings;
  window.adminStudioSaveSettings = function (e) {
    const emailEl = document.getElementById('admServiceEmail');
    if (emailEl && emailEl.value.trim()) adminStore.serviceEmail = emailEl.value.trim();
    if (typeof origAdminStudioSaveSettings === 'function') origAdminStudioSaveSettings(e);
  };

  window.adminRunPassationExport = function () {
    const passationManifest = {
      commune: adminStore.brandTitle || 'Nîmes en Commun',
      datePassation: new Date().toISOString(),
      serviceEmail: adminStore.serviceEmail || 'services-techniques@ville-nimes.fr',
      budgetCap: state.budgetCap,
      cantineMenus: getCantineMenus(),
      calibratedBareme: adminStore.calibratedBareme || {},
      offlineSupportDbEntriesCount: offlineSupportDb.entries.length,
      checklistPassation: [
        '1. Transférer ou cloner le dépôt vers le compte GitHub/serveur de la Mairie',
        '2. Créer le Worker Cloudflare (ou serveur France) sur le compte officiel de la Mairie avec MISTRAL_API_KEY ou GEMINI_API_KEY',
        '3. Renseigner l’URL du Worker de la Mairie dans Studio -> Moteur IA',
        '4. Changer le code PIN Admin dans Studio -> Identité & Passation',
        '5. Cliquer sur Exporter index.html pour publier la version 100 % autonome détachée du compte créateur'
      ]
    };
    downloadTextFile('kit-passation-autonome-mairie.json', JSON.stringify(passationManifest, null, 2), 'application/json');
    showToast('🔑 Kit de Passation Autonome Mairie téléchargé (0 clé privée, 0 facture) !');
  };

  // Initialisation au démarrage
  const ovEl = document.getElementById('adminOverlay');
  if (ovEl) {
    ovEl.addEventListener('click', (e) => {
      if (e.target.id === 'adminOverlay') closeAdminOverlay();
    });
  }

  applyAdminOverridesToApp();
  syncNemaEngineBadge();
  if (typeof render === 'function') render();
})();
