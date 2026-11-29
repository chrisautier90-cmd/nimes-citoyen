(() => {
  'use strict';

  const STORAGE_KEYS = {
    proposals: 'nimes_citoyen_proposals_v1',
    supported: 'nimes_citoyen_supported_v1',
    poll: 'nimes_citoyen_poll_v1',
    reports: 'nimes_citoyen_reports_v1',
  };

  const CATEGORY_LABELS = {
    mobilite: 'Mobilité',
    ecologie: 'Écologie',
    culture: 'Culture & Patrimoine',
    quartier: 'Vie de quartier',
    solidarite: 'Solidarité',
  };

  const DEFAULT_PROPOSALS = [
    {
      id: 'prop-1',
      title: 'Îlots de fraîcheur végétalisés dans l’Écusson et autour des Arènes',
      category: 'ecologie',
      district: 'Écusson',
      author: 'Claire M.',
      body: 'Installer des pergolas végétalisées, des arbres d’essences méditerranéennes et des points d’eau potable gratuits sur les axes les plus exposés au soleil en été.',
      votes: 142,
      createdAt: 1732700000000,
    },
    {
      id: 'prop-2',
      title: 'Navettes électriques gratuites entre la gare SNCF, Costières et le centre',
      category: 'mobilite',
      district: 'Costières',
      author: 'Julien T.',
      body: 'Renforcer la desserte en centre-ville avec des navettes régulières toutes les 10 minutes reliées aux parkings relais pour désengorger les boulevards.',
      votes: 118,
      createdAt: 1732620000000,
    },
    {
      id: 'prop-3',
      title: 'Ouverture en soirée des maisons de quartier et médiathèques',
      category: 'solidarite',
      district: 'Pissevin / Valdegour',
      author: 'Collectif Quartiers Vivants',
      body: 'Étendre les horaires jusqu’à 20h30 deux soirs par semaine pour l’aide aux devoirs, les permanences numériques et les réunions associatives.',
      votes: 96,
      createdAt: 1732550000000,
    },
    {
      id: 'prop-4',
      title: 'Parcours patrimonial gratuit pour les écoles et habitants du Gard',
      category: 'culture',
      district: 'Toute la ville',
      author: 'Nadia B.',
      body: 'Créer des balades commentées mensuelles autour de la Maison Carrée, de la Tour Magne et du patrimoine textile nîmois, animées avec des guides locaux.',
      votes: 84,
      createdAt: 1732480000000,
    },
    {
      id: 'prop-5',
      title: 'Marché de producteurs du Gard le vendredi soir sur l’esplanade',
      category: 'quartier',
      district: 'Écusson',
      author: 'Marc D.',
      body: 'Proposer un marché hebdomadaire en circuit court en fin d’après-midi pour permettre aux actifs d’acheter directement aux agriculteurs locaux.',
      votes: 109,
      createdAt: 1732400000000,
    },
    {
      id: 'prop-6',
      title: 'Continuité cyclable sécurisée le long du boulevard Jean-Jaurès',
      category: 'mobilite',
      district: 'Jean-Jaurès',
      author: 'Sophie L.',
      body: 'Séparer clairement la piste cyclable de la circulation automobile et ajouter des arceaux sécurisés à proximité des commerces et écoles.',
      votes: 127,
      createdAt: 1732320000000,
    },
  ];

  const DEFAULT_POLL = {
    selectedOption: null,
    options: [
      { id: 'shade', label: 'Végétalisation et lutte contre les îlots de chaleur', votes: 68 },
      { id: 'transit', label: 'Transports en commun et pistes cyclables sécurisées', votes: 54 },
      { id: 'services', label: 'Maisons de quartier, écoles et services de proximité', votes: 41 },
      { id: 'culture', label: 'Vie culturelle gratuite et mise en valeur du patrimoine', votes: 29 },
    ],
  };

  const DEFAULT_REPORTS = [
    {
      id: 'rep-1',
      district: 'Jean-Jaurès',
      type: 'Espaces verts & Ombrage',
      title: 'Fontaine d’eau potable hors service près des Jardins de la Fontaine',
      details: 'La borne située à l’entrée sud ne délivre plus d’eau depuis plusieurs jours, très utile pour les promeneurs et sportifs.',
      status: 'Partagé',
      date: 'Il y a 2 jours',
    },
    {
      id: 'rep-2',
      district: 'Gambetta',
      type: 'Mobilité & Vélo',
      title: 'Manque d’arceaux vélos devant la médiathèque de quartier',
      details: 'Les vélos s’attachent actuellement sur les barrières piétonnes, gênant le passage des poussettes.',
      status: 'Partagé',
      date: 'Il y a 4 jours',
    },
  ];

  function loadStorage(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return structuredClone(fallback);
      return JSON.parse(raw);
    } catch {
      return structuredClone(fallback);
    }
  }

  function saveStorage(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore storage quota or private-mode restrictions
    }
  }

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  let proposals = loadStorage(STORAGE_KEYS.proposals, DEFAULT_PROPOSALS);
  let supportedIds = new Set(loadStorage(STORAGE_KEYS.supported, []));
  let pollState = loadStorage(STORAGE_KEYS.poll, DEFAULT_POLL);
  let reports = loadStorage(STORAGE_KEYS.reports, DEFAULT_REPORTS);

  let activeCategory = 'all';
  let searchQuery = '';
  let sortBy = 'votes';
  let toastTimeout = null;

  // DOM Elements
  const proposalsGrid = document.getElementById('proposals-grid');
  const categoryFilters = document.getElementById('category-filters');
  const searchInput = document.getElementById('proposal-search');
  const sortSelect = document.getElementById('proposal-sort');

  const metricProposals = document.getElementById('metric-proposals');
  const metricSupports = document.getElementById('metric-supports');
  const metricReports = document.getElementById('metric-reports');

  const pollOptionsContainer = document.getElementById('poll-options');
  const pollFootnote = document.getElementById('poll-footnote');

  const reportForm = document.getElementById('report-form');
  const reportList = document.getElementById('report-list');

  const modal = document.getElementById('proposal-modal');
  const proposalForm = document.getElementById('proposal-form');
  const openModalButtons = [
    document.getElementById('open-proposal-modal-header'),
    document.getElementById('open-proposal-modal-hero'),
    document.getElementById('open-proposal-modal-section'),
  ].filter(Boolean);
  const closeModalButton = document.getElementById('close-proposal-modal');
  const cancelModalButton = document.getElementById('cancel-proposal-modal');

  const menuToggle = document.getElementById('menu-toggle');
  const navLinks = document.getElementById('nav-links');
  const toastEl = document.getElementById('toast');

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.add('is-visible');
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
      toastEl.classList.remove('is-visible');
    }, 3200);
  }

  function updateMetrics() {
    const totalVotes = proposals.reduce((sum, item) => sum + item.votes, 0);
    metricProposals.textContent = String(proposals.length);
    metricSupports.textContent = totalVotes.toLocaleString('fr-FR');
    metricReports.textContent = String(reports.length);
  }

  function renderProposals() {
    const query = searchQuery.trim().toLowerCase();

    const filtered = proposals
      .filter((item) => {
        const matchesCat = activeCategory === 'all' || item.category === activeCategory;
        const matchesQuery =
          !query ||
          item.title.toLowerCase().includes(query) ||
          item.body.toLowerCase().includes(query) ||
          item.district.toLowerCase().includes(query);
        return matchesCat && matchesQuery;
      })
      .sort((a, b) => {
        if (sortBy === 'recent') return b.createdAt - a.createdAt;
        return b.votes - a.votes;
      });

    if (filtered.length === 0) {
      proposalsGrid.innerHTML = `
        <div class="empty-state">
          <p>Aucune proposition ne correspond à votre recherche pour le moment.</p>
        </div>
      `;
      return;
    }

    proposalsGrid.innerHTML = filtered
      .map((item) => {
        const isSupported = supportedIds.has(item.id);
        const categoryLabel = CATEGORY_LABELS[item.category] || item.category;
        return `
          <article class="proposal-card" data-id="${escapeHtml(item.id)}">
            <div>
              <div class="proposal-meta">
                <span class="tag tag-${escapeHtml(item.category)}">${escapeHtml(categoryLabel)}</span>
                <span class="proposal-district">${escapeHtml(item.district)}</span>
              </div>
              <h3 class="proposal-title">${escapeHtml(item.title)}</h3>
              <p class="proposal-body">${escapeHtml(item.body)}</p>
            </div>
            <div class="proposal-footer">
              <span class="proposal-author">Par ${escapeHtml(item.author)}</span>
              <button
                type="button"
                class="support-btn ${isSupported ? 'is-supported' : ''}"
                data-support-id="${escapeHtml(item.id)}"
                aria-pressed="${isSupported ? 'true' : 'false'}"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
                  <path d="M12 19V5M5 12l7-7 7 7" />
                </svg>
                <span>${isSupported ? 'Soutenu' : 'Soutenir'}</span>
                <strong>${item.votes}</strong>
              </button>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function renderPoll() {
    const totalVotes = pollState.options.reduce((sum, opt) => sum + opt.votes, 0);

    pollOptionsContainer.innerHTML = pollState.options
      .map((opt) => {
        const pct = totalVotes > 0 ? Math.round((opt.votes / totalVotes) * 100) : 0;
        const isSelected = pollState.selectedOption === opt.id;
        return `
          <button
            type="button"
            class="poll-option ${isSelected ? 'is-selected' : ''}"
            data-poll-id="${escapeHtml(opt.id)}"
            role="radio"
            aria-checked="${isSelected ? 'true' : 'false'}"
          >
            <span class="poll-bar" style="width: ${pollState.selectedOption ? pct : 0}%"></span>
            <span class="poll-option-row">
              <span>${escapeHtml(opt.label)}</span>
              <span class="poll-pct">${pollState.selectedOption ? `${pct} %` : ''}</span>
            </span>
          </button>
        `;
      })
      .join('');

    pollFootnote.textContent = pollState.selectedOption
      ? `Merci pour votre participation · ${totalVotes} avis recueillis.`
      : `Cliquez sur une priorité pour voter (${totalVotes} avis recueillis).`;
  }

  function renderReports() {
    reportList.innerHTML = reports
      .map(
        (rep) => `
          <article class="report-item">
            <div class="report-item-top">
              <span class="proposal-district">${escapeHtml(rep.district)} · ${escapeHtml(rep.type)}</span>
              <span class="report-status">${escapeHtml(rep.status)}</span>
            </div>
            <h4>${escapeHtml(rep.title)}</h4>
            <p>${escapeHtml(rep.details)}</p>
            <p class="report-meta">${escapeHtml(rep.date)}</p>
          </article>
        `
      )
      .join('');
  }

  function openModal() {
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    const firstInput = document.getElementById('proposal-title-input');
    if (firstInput) firstInput.focus();
  }

  function closeModal() {
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }

  // Event Listeners
  categoryFilters.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-category]');
    if (!button) return;
    activeCategory = button.dataset.category;
    categoryFilters.querySelectorAll('.filter-btn').forEach((btn) => {
      btn.classList.toggle('is-active', btn === button);
    });
    renderProposals();
  });

  searchInput.addEventListener('input', (event) => {
    searchQuery = event.target.value;
    renderProposals();
  });

  sortSelect.addEventListener('change', (event) => {
    sortBy = event.target.value;
    renderProposals();
  });

  proposalsGrid.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-support-id]');
    if (!btn) return;
    const id = btn.dataset.supportId;
    const target = proposals.find((p) => p.id === id);
    if (!target) return;

    if (supportedIds.has(id)) {
      supportedIds.delete(id);
      target.votes = Math.max(0, target.votes - 1);
      showToast('Soutien retiré.');
    } else {
      supportedIds.add(id);
      target.votes += 1;
      showToast('Merci pour votre soutien !');
    }

    saveStorage(STORAGE_KEYS.proposals, proposals);
    saveStorage(STORAGE_KEYS.supported, Array.from(supportedIds));
    updateMetrics();
    renderProposals();
  });

  pollOptionsContainer.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-poll-id]');
    if (!btn) return;
    const chosenId = btn.dataset.pollId;

    if (pollState.selectedOption === chosenId) return;

    if (pollState.selectedOption) {
      const previous = pollState.options.find((o) => o.id === pollState.selectedOption);
      if (previous && previous.votes > 0) previous.votes -= 1;
    }

    const chosen = pollState.options.find((o) => o.id === chosenId);
    if (chosen) {
      chosen.votes += 1;
      pollState.selectedOption = chosenId;
      saveStorage(STORAGE_KEYS.poll, pollState);
      renderPoll();
      showToast('Votre priorité a bien été prise en compte.');
    }
  });

  proposalForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const title = document.getElementById('proposal-title-input').value.trim();
    const category = document.getElementById('proposal-category-input').value;
    const district = document.getElementById('proposal-district-input').value;
    const author = document.getElementById('proposal-author-input').value.trim();
    const body = document.getElementById('proposal-body-input').value.trim();

    if (!title || !author || !body) return;

    const newProposal = {
      id: `prop-${Date.now()}`,
      title,
      category,
      district,
      author,
      body,
      votes: 1,
      createdAt: Date.now(),
    };

    proposals.unshift(newProposal);
    supportedIds.add(newProposal.id);
    saveStorage(STORAGE_KEYS.proposals, proposals);
    saveStorage(STORAGE_KEYS.supported, Array.from(supportedIds));

    activeCategory = 'all';
    sortBy = 'recent';
    sortSelect.value = 'recent';
    categoryFilters.querySelectorAll('.filter-btn').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.category === 'all');
    });

    proposalForm.reset();
    closeModal();
    updateMetrics();
    renderProposals();
    showToast('Votre proposition a été publiée !');
  });

  reportForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const district = document.getElementById('report-district').value;
    const type = document.getElementById('report-type').value;
    const title = document.getElementById('report-title').value.trim();
    const details = document.getElementById('report-details').value.trim();

    if (!title || !details) return;

    reports.unshift({
      id: `rep-${Date.now()}`,
      district,
      type,
      title,
      details,
      status: 'Enregistré',
      date: 'À l’instant',
    });

    saveStorage(STORAGE_KEYS.reports, reports);
    reportForm.reset();
    updateMetrics();
    renderReports();
    showToast('Signalement enregistré pour votre quartier.');
  });

  openModalButtons.forEach((btn) => btn.addEventListener('click', openModal));
  closeModalButton.addEventListener('click', closeModal);
  cancelModalButton.addEventListener('click', closeModal);

  modal.addEventListener('click', (event) => {
    if (event.target === modal) closeModal();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && modal.classList.contains('is-open')) {
      closeModal();
    }
  });

  menuToggle.addEventListener('click', () => {
    const isOpen = navLinks.classList.toggle('is-open');
    menuToggle.setAttribute('aria-expanded', String(isOpen));
  });

  navLinks.addEventListener('click', (event) => {
    if (event.target.tagName === 'A' && navLinks.classList.contains('is-open')) {
      navLinks.classList.remove('is-open');
      menuToggle.setAttribute('aria-expanded', 'false');
    }
  });

  // Initial Render
  updateMetrics();
  renderProposals();
  renderPoll();
  renderReports();
})();
