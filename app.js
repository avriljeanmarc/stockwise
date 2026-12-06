import { SUPPORTED_LANGS, detectInitialLang, saveLang, getLocale, translate } from './i18n.js';

(function () {
  'use strict';

  const TOKEN_KEY = 'stockledger_session_token';
  const LOCAL_DB_KEY = 'stockledger_local_db_v2';
  const SELECTED_COMP_KEY = 'stockledger_selected_company';

  const ICONS = {
    companies: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>',
    dashboard: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/></svg>',
    inventory: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16.5 9.4 7.55 4.24"/><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.29 7 12 12 20.71 7"/><line x1="12" x2="12" y1="22" y2="12"/></svg>',
    sales: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M14 8H8"/><path d="M16 12H8"/><path d="M13 16H8"/></svg>',
    purchases: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg>',
    suppliers: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/><path d="M10 6h4"/><path d="M10 10h4"/><path d="M10 14h4"/><path d="M10 18h4"/></svg>',
    users: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    history: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/></svg>',
    backup: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/></svg>',
    logout: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/></svg>',
    menu: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="18" y2="18"/></svg>',
    plus: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="M12 5v14"/></svg>',
    minus: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/></svg>',
    search: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>',
    edit: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/></svg>',
    trash: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>',
    close: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>',
    print: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 9V3h12v6"/><rect width="12" height="8" x="6" y="14"/></svg>',
    refresh: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg>',
    alert: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>',
    check: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
    download: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>',
    upload: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/></svg>',
    lock: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
    arrowRight: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>',
  };

  const NAV_ITEMS = [
    { id: 'companies', labelKey: 'nav.companies', shortLabelKey: 'nav.companiesShort', masterOnly: true, adminOnly: false, icon: 'companies' },
    { id: 'dashboard', labelKey: 'nav.dashboard', shortLabelKey: 'nav.dashboardShort', masterOnly: false, adminOnly: false, icon: 'dashboard' },
    { id: 'inventory', labelKey: 'nav.inventory', shortLabelKey: 'nav.inventoryShort', masterOnly: false, adminOnly: false, icon: 'inventory' },
    { id: 'sales', labelKey: 'nav.sales', shortLabelKey: 'nav.salesShort', masterOnly: false, adminOnly: false, icon: 'sales' },
    { id: 'purchases', labelKey: 'nav.purchases', shortLabelKey: 'nav.purchasesShort', masterOnly: false, adminOnly: true, icon: 'purchases' },
    { id: 'suppliers', labelKey: 'nav.suppliers', shortLabelKey: 'nav.suppliersShort', masterOnly: false, adminOnly: true, icon: 'suppliers' },
    { id: 'users', labelKey: 'nav.users', shortLabelKey: 'nav.usersShort', masterOnly: false, adminOnly: true, icon: 'users' },
    { id: 'history', labelKey: 'nav.history', shortLabelKey: 'nav.historyShort', masterOnly: false, adminOnly: false, icon: 'history' },
    { id: 'backup', labelKey: 'nav.backup', shortLabelKey: 'nav.backupShort', masterOnly: false, adminOnly: true, icon: 'backup' },
  ];

  const initialLang = detectInitialLang();
  document.documentElement.lang = initialLang;

  const state = {
    lang: initialLang,
    user: null,
    section: 'dashboard',
    moreOpen: false,
    banner: null,
    useLocalFallback: false,
    phpDirectMode: false,
    // Multi-company state
    companies: [],
    selectedCompanyId: null,
    compSearch: '',
    // View states
    dashboard: null,
    products: [],
    suppliers: [],
    sales: [],
    purchases: [],
    users: [],
    movements: [],
    activities: [],
    // Filters & drafts
    invSearch: '',
    invCategory: 'all',
    invStockFilter: 'all',
    salesMobileTab: 'create',
    salesSearch: '',
    cart: [],
    saleCustomerName: translate(initialLang, 'sales.walkInDefault'),
    saleCustomerPhone: '',
    salePaymentMethod: 'Cash',
    saleDiscount: '0',
    saleNotes: '',
    poSupplierId: '',
    poReference: '',
    poNotes: '',
    poLines: [{ productId: '', quantity: '10', unitCost: '0.00' }],
    supSearch: '',
    usersCompanyFilter: 'all',
    histTab: 'movements',
    histType: 'all',
    histSearch: '',
    backupPreview: null,
    backupFileName: '',
    modal: null,
  };

  function esc(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function t(key, vars) {
    return translate(state.lang, key, vars);
  }

  function setLanguage(lang) {
    const prevWalkIn = translate(state.lang, 'sales.walkInDefault');
    state.lang = saveLang(lang);
    document.documentElement.lang = state.lang;
    if (state.saleCustomerName === prevWalkIn || state.saleCustomerName === 'Walk-in Customer') {
      state.saleCustomerName = t('sales.walkInDefault');
    }
    render();
  }

  function renderLangSelectHtml(id, extraClass = '') {
    return `
      <select id="${esc(id)}" class="lang-select ${extraClass}" aria-label="${esc(t('app.switchLanguage'))}">
        ${SUPPORTED_LANGS.map(
          (l) => `<option value="${l.code}" ${state.lang === l.code ? 'selected' : ''}>${esc(l.short)} · ${esc(l.label)}</option>`
        ).join('')}
      </select>
    `;
  }

  function fmtCurrency(n) {
    const num = Number(n);
    return new Intl.NumberFormat(getLocale(state.lang), { style: 'currency', currency: 'USD' }).format(
      Number.isFinite(num) ? num : 0
    );
  }

  function fmtNum(n) {
    const num = Number(n);
    return new Intl.NumberFormat(getLocale(state.lang), { maximumFractionDigits: 0 }).format(
      Number.isFinite(num) ? num : 0
    );
  }

  function fmtDateTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleString(getLocale(state.lang), {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function fmtShortDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString(getLocale(state.lang), { month: 'short', day: 'numeric' });
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function getToken() {
    try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
  }

  function setToken(t) {
    try {
      if (t) localStorage.setItem(TOKEN_KEY, t);
      else localStorage.removeItem(TOKEN_KEY);
    } catch {}
  }

  function getStoredCompanyId() {
    try {
      const v = localStorage.getItem(SELECTED_COMP_KEY);
      return v ? Number(v) : null;
    } catch {
      return null;
    }
  }

  function setStoredCompanyId(id) {
    try {
      if (id) localStorage.setItem(SELECTED_COMP_KEY, String(id));
      else localStorage.removeItem(SELECTED_COMP_KEY);
    } catch {}
  }

  function isMaster() {
    return Boolean(state.user && state.user.role === 'master_admin');
  }

  function isAdmin() {
    return Boolean(state.user && (state.user.role === 'administrator' || state.user.role === 'master_admin'));
  }

  function roleLabel(role) {
    if (role === 'master_admin') return t('role.master_admin');
    if (role === 'administrator') return t('role.administrator');
    return t('role.cashier');
  }

  function paymentMethodLabel(method) {
    const key = 'pay.' + method;
    const translated = t(key);
    return translated === key ? String(method || '') : translated;
  }

  function movementTypeLabel(type) {
    const key = 'mov.' + type;
    const translated = t(key);
    return translated === key ? String(type || '') : translated;
  }

  function getActiveCompany() {
    if (isMaster()) {
      return state.companies.find((c) => Number(c.id) === Number(state.selectedCompanyId)) || state.companies[0] || null;
    }
    if (state.user && state.user.companyId) {
      return {
        id: state.user.companyId,
        name: state.user.companyName || t('nav.companyWorkspace'),
        code: state.user.companyCode || '',
        active: true,
      };
    }
    return null;
  }

  function canSeeNavItem(item) {
    if (item.masterOnly) return isMaster();
    if (item.adminOnly) return isAdmin();
    return true;
  }

  function setBanner(type, text) {
    state.banner = text ? { type, text } : null;
  }

  // Standalone multi-company localStorage fallback engine when opened without a Node or PHP backend
  function ensureLocalDb() {
    const raw = localStorage.getItem(LOCAL_DB_KEY);
    if (raw) return JSON.parse(raw);
    const daysAgo = (d) => {
      const dt = new Date();
      dt.setDate(dt.getDate() - d);
      return dt.toISOString();
    };
    const db = {
      companies: [
        { id: 1, name: 'Apex Retail & Hardware', code: 'APEX', email: 'ops@apexretail.local', phone: '+1 (415) 555-0100', address: '480 Market St, San Francisco, CA', active: true, createdAt: daysAgo(14) },
        { id: 2, name: 'BlueWave Pharmacy & Care', code: 'BLUEWAVE', email: 'hello@bluewavecare.local', phone: '+1 (206) 555-0240', address: '210 Pine St, Seattle, WA', active: true, createdAt: daysAgo(14) },
      ],
      users: [
        { id: 1, companyId: null, username: 'master', fullName: 'Elena Vance', email: 'master@stockledger.local', password: 'master123', role: 'master_admin', active: true, createdAt: daysAgo(14) },
        { id: 2, companyId: 1, username: 'admin', fullName: 'Daniel Brooks', email: 'daniel@apexretail.local', password: 'admin123', role: 'administrator', active: true, createdAt: daysAgo(14) },
        { id: 3, companyId: 1, username: 'cashier', fullName: 'Marcus Chen', email: 'marcus@apexretail.local', password: 'cashier123', role: 'cashier', active: true, createdAt: daysAgo(12) },
        { id: 4, companyId: 2, username: 'blueadmin', fullName: 'Sophia Patel', email: 'sophia@bluewavecare.local', password: 'blue123', role: 'administrator', active: true, createdAt: daysAgo(13) },
        { id: 5, companyId: 2, username: 'bluecashier', fullName: 'Noah Alvarez', email: 'noah@bluewavecare.local', password: 'blue123', role: 'cashier', active: true, createdAt: daysAgo(11) },
      ],
      suppliers: [
        { id: 1, companyId: 1, name: 'Pacific Hardware Supply', contactPerson: 'David Park', phone: '+1 (415) 555-0142', email: 'orders@pacifichardware.com', address: '480 Industrial Way, Oakland, CA', notes: 'Net-30 terms', createdAt: daysAgo(14) },
        { id: 2, companyId: 1, name: 'Apex Packaging Co.', contactPerson: 'Sonia Alvarez', phone: '+1 (312) 555-0198', email: 'sales@apexpackaging.io', address: '920 Commerce Blvd, Chicago, IL', notes: 'Boxes & labels', createdAt: daysAgo(14) },
        { id: 3, companyId: 2, name: 'MedCore Wholesale', contactPerson: 'Claire Lin', phone: '+1 (503) 555-0188', email: 'orders@medcore.co', address: '88 Cedar Ave, Portland, OR', notes: 'Clinic consumables', createdAt: daysAgo(13) },
        { id: 4, companyId: 2, name: 'Cascade Pharma Logistics', contactPerson: 'Owen Reid', phone: '+1 (206) 555-0162', email: 'supply@cascadepharma.io', address: '14 Harbor Blvd, Tacoma, WA', notes: 'OTC packaging', createdAt: daysAgo(13) },
      ],
      products: [
        { id: 1, companyId: 1, sku: 'ELC-1042', name: 'Wireless 2D Barcode Scanner', category: 'Electronics', unit: 'unit', costPrice: 42, salePrice: 79, quantity: 18, minStock: 6, supplierId: 1, updatedAt: daysAgo(2), createdAt: daysAgo(10) },
        { id: 2, companyId: 1, sku: 'ELC-1088', name: 'Thermal Receipt Printer 80mm', category: 'Electronics', unit: 'unit', costPrice: 88, salePrice: 149, quantity: 4, minStock: 5, supplierId: 1, updatedAt: daysAgo(3), createdAt: daysAgo(10) },
        { id: 3, companyId: 1, sku: 'PKG-2010', name: 'Thermal Label Roll (1000ct)', category: 'Packaging', unit: 'roll', costPrice: 6.5, salePrice: 14, quantity: 64, minStock: 15, supplierId: 2, updatedAt: daysAgo(4), createdAt: daysAgo(10) },
        { id: 4, companyId: 1, sku: 'HDW-3077', name: 'Heavy-Duty Utility Knife Set', category: 'Hardware', unit: 'set', costPrice: 7.5, salePrice: 16, quantity: 3, minStock: 8, supplierId: 1, updatedAt: daysAgo(1), createdAt: daysAgo(10) },
        { id: 5, companyId: 1, sku: 'OFF-4090', name: 'Carbonless Invoice Book (3-Part)', category: 'Office', unit: 'book', costPrice: 4.8, salePrice: 11.5, quantity: 0, minStock: 10, supplierId: 2, updatedAt: daysAgo(5), createdAt: daysAgo(10) },
        { id: 6, companyId: 1, sku: 'ELC-1120', name: 'Digital Bench Scale 30kg', category: 'Electronics', unit: 'unit', costPrice: 54, salePrice: 98, quantity: 9, minStock: 4, supplierId: 1, updatedAt: daysAgo(3), createdAt: daysAgo(10) },
        { id: 7, companyId: 2, sku: 'MED-5001', name: 'Digital Infrared Thermometer', category: 'Diagnostics', unit: 'unit', costPrice: 16, salePrice: 34, quantity: 22, minStock: 6, supplierId: 3, updatedAt: daysAgo(1), createdAt: daysAgo(9) },
        { id: 8, companyId: 2, sku: 'MED-5014', name: 'Nitrile Exam Gloves (Box 100)', category: 'Supplies', unit: 'box', costPrice: 5.5, salePrice: 13, quantity: 4, minStock: 10, supplierId: 3, updatedAt: daysAgo(2), createdAt: daysAgo(9) },
        { id: 9, companyId: 2, sku: 'OTC-6020', name: 'Sterile First Aid Kit Pro', category: 'First Aid', unit: 'kit', costPrice: 19, salePrice: 42, quantity: 15, minStock: 5, supplierId: 4, updatedAt: daysAgo(2), createdAt: daysAgo(9) },
        { id: 10, companyId: 2, sku: 'OTC-6055', name: 'Antiseptic Hand Gel 500ml', category: 'Hygiene', unit: 'bottle', costPrice: 3.2, salePrice: 8.5, quantity: 0, minStock: 12, supplierId: 4, updatedAt: daysAgo(3), createdAt: daysAgo(9) },
      ],
      sales: [
        {
          id: 1, companyId: 1, invoiceNumber: 'INV-2026-0001', customerName: 'Bayfront Roasters', customerPhone: '+1 (415) 555-0821',
          paymentMethod: 'Card', subtotal: 377, discount: 0, total: 377, notes: 'Counter pickup', createdBy: 3, createdByName: 'Marcus Chen', createdAt: daysAgo(2),
          items: [
            { id: 1, productId: 2, productName: 'Thermal Receipt Printer 80mm', sku: 'ELC-1088', quantity: 2, unitPrice: 149, lineTotal: 298 },
            { id: 2, productId: 1, productName: 'Wireless 2D Barcode Scanner', sku: 'ELC-1042', quantity: 1, unitPrice: 79, lineTotal: 79 },
          ],
        },
        {
          id: 2, companyId: 2, invoiceNumber: 'INV-2026-0001', customerName: 'Northside Clinic', customerPhone: '+1 (206) 555-0911',
          paymentMethod: 'Transfer', subtotal: 152, discount: 0, total: 152, notes: 'Same-day courier', createdBy: 5, createdByName: 'Noah Alvarez', createdAt: daysAgo(1),
          items: [
            { id: 3, productId: 7, productName: 'Digital Infrared Thermometer', sku: 'MED-5001', quantity: 2, unitPrice: 34, lineTotal: 68 },
            { id: 4, productId: 9, productName: 'Sterile First Aid Kit Pro', sku: 'OTC-6020', quantity: 2, unitPrice: 42, lineTotal: 84 },
          ],
        },
      ],
      purchases: [
        {
          id: 1, companyId: 1, referenceNumber: 'PO-2026-0001', supplierId: 1, supplierName: 'Pacific Hardware Supply',
          totalCost: 420, notes: 'Scanner replenishment', createdBy: 2, createdByName: 'Daniel Brooks', createdAt: daysAgo(3),
          items: [{ id: 1, productId: 1, productName: 'Wireless 2D Barcode Scanner', sku: 'ELC-1042', quantity: 10, unitCost: 42, lineTotal: 420 }],
        },
      ],
      movements: [
        { id: 1, companyId: 1, productId: 2, productName: 'Thermal Receipt Printer 80mm', sku: 'ELC-1088', movementType: 'sale', quantityChange: -2, previousQty: 6, newQty: 4, reference: 'INV-2026-0001', note: 'Sold to Bayfront Roasters', userId: 3, userName: 'Marcus Chen', createdAt: daysAgo(2) },
        { id: 2, companyId: 1, productId: 1, productName: 'Wireless 2D Barcode Scanner', sku: 'ELC-1042', movementType: 'purchase', quantityChange: 10, previousQty: 8, newQty: 18, reference: 'PO-2026-0001', note: 'Received from Pacific Hardware Supply', userId: 2, userName: 'Daniel Brooks', createdAt: daysAgo(3) },
        { id: 3, companyId: 2, productId: 7, productName: 'Digital Infrared Thermometer', sku: 'MED-5001', movementType: 'sale', quantityChange: -2, previousQty: 24, newQty: 22, reference: 'INV-2026-0001', note: 'Sold to Northside Clinic', userId: 5, userName: 'Noah Alvarez', createdAt: daysAgo(1) },
      ],
      activities: [
        { id: 1, companyId: 1, userId: 3, userName: 'Marcus Chen', userRole: 'cashier', action: 'Create Sale', entityType: 'sale', entityId: 'INV-2026-0001', details: 'Invoiced Bayfront Roasters for $377.00', createdAt: daysAgo(2) },
        { id: 2, companyId: 2, userId: 5, userName: 'Noah Alvarez', userRole: 'cashier', action: 'Create Sale', entityType: 'sale', entityId: 'INV-2026-0001', details: 'Invoiced Northside Clinic for $152.00', createdAt: daysAgo(1) },
      ],
      seq: { company: 3, user: 6, supplier: 5, product: 11, sale: 3, purchase: 2, movement: 4, activity: 3 },
    };
    localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(db));
    return db;
  }

  function saveLocalDb(db) {
    localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(db));
  }

  function resolveApiUrl(path) {
    if (!state.phpDirectMode) return path;
    const stripped = path.replace(/^\/api\/?/, '');
    const [routePart, queryPart] = stripped.split('?');
    return `./api.php?route=${encodeURIComponent(routePart)}${queryPart ? '&' + queryPart : ''}`;
  }

  async function api(path, options = {}) {
    if (!state.useLocalFallback) {
      const token = getToken();
      const headers = Object.assign({}, options.headers || {});
      if (options.body && typeof options.body === 'string' && !headers['Content-Type']) {
        headers['Content-Type'] = 'application/json';
      }
      if (token) headers['Authorization'] = 'Bearer ' + token;
      if (isMaster() && state.selectedCompanyId && !headers['X-Company-Id']) {
        headers['X-Company-Id'] = String(state.selectedCompanyId);
      }

      try {
        const res = await fetch(resolveApiUrl(path), Object.assign({}, options, { headers }));
        if (res.status === 401 && path !== '/api/auth/login') {
          setToken(null);
          state.user = null;
          render();
          throw new Error(t('common.sessionExpired'));
        }
        const ct = res.headers.get('content-type') || '';
        if (!res.ok) {
          const errBody = ct.includes('application/json') ? await res.json().catch(() => ({})) : {};
          throw new Error(errBody.error || t('common.requestFailed', { status: res.status }));
        }
        if (ct.includes('application/json')) return await res.json();
        return await res.text();
      } catch (err) {
        if (err instanceof TypeError && path === '/api/health') {
          state.useLocalFallback = true;
        } else {
          throw err;
        }
      }
    }
    return localApi(path, options);
  }

  function localApi(path, options = {}) {
    const db = ensureLocalDb();
    const method = (options.method || 'GET').toUpperCase();
    const body = options.body ? JSON.parse(options.body) : {};
    const now = new Date().toISOString();
    const token = getToken();
    const rawUser = token ? db.users.find((u) => 'local-' + u.id === token) : null;
    const enrichUser = (u) => {
      const comp = u.companyId ? db.companies.find((c) => c.id === u.companyId) : null;
      return {
        id: u.id,
        companyId: u.companyId ?? null,
        companyName: comp ? comp.name : null,
        companyCode: comp ? comp.code : null,
        username: u.username,
        fullName: u.fullName,
        email: u.email || '',
        role: u.role,
        active: Boolean(u.active),
        createdAt: u.createdAt,
      };
    };

    const [cleanPath, queryStr] = path.split('?');
    const query = new URLSearchParams(queryStr || '');

    if (cleanPath === '/api/auth/login' && method === 'POST') {
      const ident = String(body.username || '').trim().toLowerCase();
      const u = db.users.find(
        (x) => (x.username.toLowerCase() === ident || x.email.toLowerCase() === ident) && x.password === body.password
      );
      if (!u) throw new Error('Invalid username or password.');
      if (!u.active) throw new Error('This user account is inactive.');
      if (u.role !== 'master_admin' && u.companyId) {
        const comp = db.companies.find((c) => c.id === u.companyId);
        if (comp && !comp.active) throw new Error('This company workspace is currently suspended.');
      }
      const t = 'local-' + u.id;
      setToken(t);
      return { token: t, user: enrichUser(u) };
    }
    if (cleanPath === '/api/auth/logout') {
      setToken(null);
      return { ok: true };
    }
    if (!rawUser) throw new Error('Authentication required');
    if (!rawUser.active) throw new Error('Account is deactivated.');
    if (rawUser.role !== 'master_admin' && rawUser.companyId) {
      const comp = db.companies.find((c) => c.id === rawUser.companyId);
      if (comp && !comp.active) throw new Error('Your company workspace is deactivated.');
    }

    const currentUser = enrichUser(rawUser);
    const userIsMaster = currentUser.role === 'master_admin';
    const userIsAdmin = currentUser.role === 'administrator' || userIsMaster;

    const resolveCid = () => {
      if (!userIsMaster) return currentUser.companyId;
      const reqCid = query.get('companyId') || (options.headers && options.headers['X-Company-Id']) || state.selectedCompanyId;
      if (reqCid && db.companies.some((c) => c.id === Number(reqCid))) return Number(reqCid);
      if (db.companies.length === 0) throw new Error('No companies exist yet. Create a company first.');
      return db.companies[0].id;
    };

    if (cleanPath === '/api/auth/me') {
      return { user: currentUser };
    }

    // Companies (Master only)
    if (cleanPath === '/api/companies' && method === 'GET') {
      if (!userIsMaster) throw new Error('Master Administrator permission required.');
      const companies = db.companies
        .map((c) => {
          const prods = db.products.filter((p) => p.companyId === c.id);
          const sales = db.sales.filter((s) => s.companyId === c.id);
          return {
            ...c,
            userCount: db.users.filter((u) => u.companyId === c.id).length,
            productCount: prods.length,
            inventoryValue: prods.reduce((sum, p) => sum + p.quantity * p.salePrice, 0),
            salesRevenue: sales.reduce((sum, s) => sum + s.total, 0),
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name));
      return { companies };
    }
    if (cleanPath === '/api/companies' && method === 'POST') {
      if (!userIsMaster) throw new Error('Master Administrator permission required.');
      const name = String(body.name || '').trim();
      const code = String(body.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      if (!name || !code) throw new Error('Company name and code are required.');
      if (db.companies.some((c) => c.code.toUpperCase() === code)) throw new Error(`Company code "${code}" already exists.`);
      const adminUsername = String(body.adminUsername || '').trim().toLowerCase();
      const adminFullName = String(body.adminFullName || '').trim();
      const adminPassword = String(body.adminPassword || '');
      const createAdmin = adminUsername !== '' || adminFullName !== '' || adminPassword !== '';
      if (createAdmin && (!adminUsername || !adminFullName || adminPassword.length < 4)) {
        throw new Error('Initial administrator requires username, full name, and password (min 4 chars).');
      }
      if (createAdmin && db.users.some((u) => u.username.toLowerCase() === adminUsername)) {
        throw new Error(`Username "${adminUsername}" is already taken.`);
      }
      const cid = db.seq.company++;
      db.companies.push({
        id: cid,
        name,
        code,
        email: String(body.email || '').trim(),
        phone: String(body.phone || '').trim(),
        address: String(body.address || '').trim(),
        active: true,
        createdAt: now,
      });
      if (createAdmin) {
        db.users.push({
          id: db.seq.user++,
          companyId: cid,
          username: adminUsername,
          fullName: adminFullName,
          email: String(body.email || '').trim(),
          password: adminPassword,
          role: 'administrator',
          active: true,
          createdAt: now,
        });
      }
      saveLocalDb(db);
      return { ok: true, id: cid };
    }
    if (cleanPath.startsWith('/api/companies/') && method === 'PUT') {
      if (!userIsMaster) throw new Error('Master Administrator permission required.');
      const cid = Number(cleanPath.split('/').pop());
      const c = db.companies.find((x) => x.id === cid);
      if (!c) throw new Error('Company not found.');
      if (body.name !== undefined) c.name = String(body.name).trim();
      if (body.code !== undefined) c.code = String(body.code).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      if (body.email !== undefined) c.email = String(body.email).trim();
      if (body.phone !== undefined) c.phone = String(body.phone).trim();
      if (body.address !== undefined) c.address = String(body.address).trim();
      if (body.active !== undefined) c.active = Boolean(body.active);
      saveLocalDb(db);
      return { ok: true };
    }
    if (cleanPath.startsWith('/api/companies/') && method === 'DELETE') {
      if (!userIsMaster) throw new Error('Master Administrator permission required.');
      const cid = Number(cleanPath.split('/').pop());
      db.companies = db.companies.filter((x) => x.id !== cid);
      db.users = db.users.filter((x) => x.companyId !== cid);
      db.suppliers = db.suppliers.filter((x) => x.companyId !== cid);
      db.products = db.products.filter((x) => x.companyId !== cid);
      db.sales = db.sales.filter((x) => x.companyId !== cid);
      db.purchases = db.purchases.filter((x) => x.companyId !== cid);
      db.movements = db.movements.filter((x) => x.companyId !== cid);
      db.activities = db.activities.filter((x) => x.companyId !== cid);
      saveLocalDb(db);
      return { ok: true };
    }

    if (cleanPath === '/api/dashboard') {
      const cid = resolveCid();
      const sups = db.suppliers.filter((s) => s.companyId === cid);
      const products = db.products
        .filter((p) => p.companyId === cid)
        .map((p) => ({
          ...p,
          supplierName: (sups.find((s) => s.id === p.supplierId) || {}).name || null,
        }));
      const sales = db.sales.filter((s) => s.companyId === cid);
      const purchases = db.purchases.filter((p) => p.companyId === cid);
      const movements = db.movements.filter((m) => m.companyId === cid);
      const alerts = products.filter((p) => p.quantity <= p.minStock).sort((a, b) => a.quantity - b.quantity);
      const metrics = {
        totalProducts: products.length,
        totalStockUnits: products.reduce((s, p) => s + p.quantity, 0),
        inventoryRetailValue: products.reduce((s, p) => s + p.quantity * p.salePrice, 0),
        inventoryCostValue: products.reduce((s, p) => s + p.quantity * p.costPrice, 0),
        lowStockCount: products.filter((p) => p.quantity > 0 && p.quantity <= p.minStock).length,
        outOfStockCount: products.filter((p) => p.quantity <= 0).length,
        totalSalesCount: sales.length,
        totalSalesRevenue: sales.reduce((s, x) => s + x.total, 0),
        recentPurchasesCount: purchases.length,
      };
      const dailySeries = [];
      for (let i = 6; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const prefix = d.toISOString().slice(0, 10);
        dailySeries.push({
          date: prefix,
          salesTotal: sales.filter((s) => s.createdAt.startsWith(prefix)).reduce((a, b) => a + b.total, 0),
          purchasesTotal: purchases.filter((p) => p.createdAt.startsWith(prefix)).reduce((a, b) => a + b.totalCost, 0),
        });
      }
      return {
        companyId: cid,
        metrics,
        alerts: alerts.slice(0, 12),
        recentSales: sales.slice(0, 5),
        recentMovements: movements.slice(0, 6),
        dailySeries,
      };
    }

    if (cleanPath === '/api/products' && method === 'GET') {
      const cid = resolveCid();
      const sups = db.suppliers.filter((s) => s.companyId === cid);
      return {
        products: db.products
          .filter((p) => p.companyId === cid)
          .map((p) => ({
            ...p,
            supplierName: (sups.find((s) => s.id === p.supplierId) || {}).name || null,
          })),
      };
    }
    if (cleanPath === '/api/products' && method === 'POST') {
      if (!userIsAdmin) throw new Error('Administrator permission required.');
      const cid = resolveCid();
      const sku = String(body.sku).toUpperCase();
      if (db.products.some((p) => p.companyId === cid && p.sku.toUpperCase() === sku)) {
        throw new Error(`SKU "${sku}" already exists in this company.`);
      }
      const prod = {
        id: db.seq.product++,
        companyId: cid,
        sku,
        name: body.name,
        category: body.category || 'General',
        unit: body.unit || 'unit',
        costPrice: Number(body.costPrice || 0),
        salePrice: Number(body.salePrice || 0),
        quantity: Math.max(0, Math.floor(Number(body.quantity || 0))),
        minStock: Math.max(0, Math.floor(Number(body.minStock || 5))),
        supplierId: body.supplierId ? Number(body.supplierId) : null,
        updatedAt: now,
        createdAt: now,
      };
      db.products.push(prod);
      if (prod.quantity > 0) {
        db.movements.unshift({ id: db.seq.movement++, companyId: cid, productId: prod.id, productName: prod.name, sku: prod.sku, movementType: 'initial', quantityChange: prod.quantity, previousQty: 0, newQty: prod.quantity, reference: 'NEW-SKU', note: 'Initial stock', userId: currentUser.id, userName: currentUser.fullName, createdAt: now });
      }
      db.activities.unshift({ id: db.seq.activity++, companyId: cid, userId: currentUser.id, userName: currentUser.fullName, userRole: currentUser.role, action: 'Create Product', entityType: 'product', entityId: String(prod.id), details: `Added ${prod.name}`, createdAt: now });
      saveLocalDb(db);
      return { ok: true, id: prod.id };
    }
    if (cleanPath.startsWith('/api/products/') && method === 'PUT') {
      if (!userIsAdmin) throw new Error('Administrator permission required.');
      const cid = resolveCid();
      const id = Number(cleanPath.split('/').pop());
      const p = db.products.find((x) => x.id === id && x.companyId === cid);
      if (!p) throw new Error('Product not found in this company.');
      const prevQty = p.quantity;
      Object.assign(p, {
        sku: String(body.sku).toUpperCase(),
        name: body.name,
        category: body.category || 'General',
        unit: body.unit || 'unit',
        costPrice: Number(body.costPrice || 0),
        salePrice: Number(body.salePrice || 0),
        quantity: Math.max(0, Math.floor(Number(body.quantity || 0))),
        minStock: Math.max(0, Math.floor(Number(body.minStock || 0))),
        supplierId: body.supplierId ? Number(body.supplierId) : null,
        updatedAt: now,
      });
      if (p.quantity !== prevQty) {
        db.movements.unshift({ id: db.seq.movement++, companyId: cid, productId: p.id, productName: p.name, sku: p.sku, movementType: 'adjustment', quantityChange: p.quantity - prevQty, previousQty: prevQty, newQty: p.quantity, reference: 'MANUAL-ADJ', note: body.adjustmentNote || 'Manual adjustment', userId: currentUser.id, userName: currentUser.fullName, createdAt: now });
      }
      db.activities.unshift({ id: db.seq.activity++, companyId: cid, userId: currentUser.id, userName: currentUser.fullName, userRole: currentUser.role, action: 'Update Product', entityType: 'product', entityId: String(p.id), details: `Updated ${p.name}`, createdAt: now });
      saveLocalDb(db);
      return { ok: true };
    }
    if (cleanPath.startsWith('/api/products/') && method === 'DELETE') {
      if (!userIsAdmin) throw new Error('Administrator permission required.');
      const cid = resolveCid();
      const id = Number(cleanPath.split('/').pop());
      db.products = db.products.filter((x) => !(x.id === id && x.companyId === cid));
      saveLocalDb(db);
      return { ok: true };
    }

    if (cleanPath === '/api/sales' && method === 'GET') {
      const cid = resolveCid();
      return { sales: db.sales.filter((s) => s.companyId === cid) };
    }
    if (cleanPath === '/api/sales' && method === 'POST') {
      const cid = resolveCid();
      const compSalesCount = db.sales.filter((s) => s.companyId === cid).length;
      const inv = `INV-${new Date().getFullYear()}-${String(compSalesCount + 1).padStart(4, '0')}`;
      let subtotal = 0;
      const items = [];
      for (const it of body.items || []) {
        const p = db.products.find((x) => x.id === Number(it.productId) && x.companyId === cid);
        if (!p) throw new Error('Product not found in this company.');
        if (p.quantity < it.quantity) throw new Error(`Insufficient stock for ${p.name}`);
        const prev = p.quantity;
        p.quantity -= it.quantity;
        p.updatedAt = now;
        const lineTotal = Number((p.salePrice * it.quantity).toFixed(2));
        subtotal += lineTotal;
        items.push({ id: items.length + 1, productId: p.id, productName: p.name, sku: p.sku, quantity: it.quantity, unitPrice: p.salePrice, lineTotal });
        db.movements.unshift({ id: db.seq.movement++, companyId: cid, productId: p.id, productName: p.name, sku: p.sku, movementType: 'sale', quantityChange: -it.quantity, previousQty: prev, newQty: p.quantity, reference: inv, note: `Sold to ${body.customerName}`, userId: currentUser.id, userName: currentUser.fullName, createdAt: now });
      }
      const discount = Math.min(Math.max(0, Number(body.discount || 0)), subtotal);
      const sale = { id: db.seq.sale++, companyId: cid, invoiceNumber: inv, customerName: body.customerName || 'Walk-in Customer', customerPhone: body.customerPhone || '', paymentMethod: body.paymentMethod || 'Cash', subtotal, discount, total: Number((subtotal - discount).toFixed(2)), notes: body.notes || '', createdBy: currentUser.id, createdByName: currentUser.fullName, createdAt: now, items };
      db.sales.unshift(sale);
      db.activities.unshift({ id: db.seq.activity++, companyId: cid, userId: currentUser.id, userName: currentUser.fullName, userRole: currentUser.role, action: 'Create Sale', entityType: 'sale', entityId: inv, details: `Invoiced ${sale.customerName} for ${fmtCurrency(sale.total)}`, createdAt: now });
      saveLocalDb(db);
      return { sale };
    }

    if (cleanPath === '/api/purchases' && method === 'GET') {
      if (!userIsAdmin) throw new Error('Administrator permission required.');
      const cid = resolveCid();
      return { purchases: db.purchases.filter((p) => p.companyId === cid) };
    }
    if (cleanPath === '/api/purchases' && method === 'POST') {
      if (!userIsAdmin) throw new Error('Administrator permission required.');
      const cid = resolveCid();
      const compPoCount = db.purchases.filter((p) => p.companyId === cid).length;
      const ref = body.referenceNumber || `PO-${new Date().getFullYear()}-${String(compPoCount + 1).padStart(4, '0')}`;
      const sup = db.suppliers.find((s) => s.id === Number(body.supplierId) && s.companyId === cid);
      const supplierName = sup ? sup.name : 'Direct Stock Receipt';
      let totalCost = 0;
      const items = [];
      for (const it of body.items || []) {
        const p = db.products.find((x) => x.id === Number(it.productId) && x.companyId === cid);
        if (!p) throw new Error('Product not found in this company.');
        const prev = p.quantity;
        p.quantity += Number(it.quantity);
        p.costPrice = Number(it.unitCost);
        p.updatedAt = now;
        const lineTotal = Number((Number(it.quantity) * Number(it.unitCost)).toFixed(2));
        totalCost += lineTotal;
        items.push({ id: items.length + 1, productId: p.id, productName: p.name, sku: p.sku, quantity: Number(it.quantity), unitCost: Number(it.unitCost), lineTotal });
        db.movements.unshift({ id: db.seq.movement++, companyId: cid, productId: p.id, productName: p.name, sku: p.sku, movementType: 'purchase', quantityChange: Number(it.quantity), previousQty: prev, newQty: p.quantity, reference: ref, note: `Received from ${supplierName}`, userId: currentUser.id, userName: currentUser.fullName, createdAt: now });
      }
      const purchase = { id: db.seq.purchase++, companyId: cid, referenceNumber: ref, supplierId: sup ? sup.id : null, supplierName, totalCost, notes: body.notes || '', createdBy: currentUser.id, createdByName: currentUser.fullName, createdAt: now, items };
      db.purchases.unshift(purchase);
      db.activities.unshift({ id: db.seq.activity++, companyId: cid, userId: currentUser.id, userName: currentUser.fullName, userRole: currentUser.role, action: 'Record Purchase', entityType: 'purchase', entityId: ref, details: `Received stock from ${supplierName}`, createdAt: now });
      saveLocalDb(db);
      return { purchase };
    }

    if (cleanPath === '/api/suppliers' && method === 'GET') {
      if (!userIsAdmin) throw new Error('Administrator permission required.');
      const cid = resolveCid();
      return {
        suppliers: db.suppliers
          .filter((s) => s.companyId === cid)
          .map((s) => ({ ...s, productCount: db.products.filter((p) => p.companyId === cid && p.supplierId === s.id).length })),
      };
    }
    if (cleanPath === '/api/suppliers' && method === 'POST') {
      if (!userIsAdmin) throw new Error('Administrator permission required.');
      const cid = resolveCid();
      const sup = { id: db.seq.supplier++, companyId: cid, ...body, createdAt: now };
      db.suppliers.push(sup);
      saveLocalDb(db);
      return { ok: true, id: sup.id };
    }
    if (cleanPath.startsWith('/api/suppliers/') && method === 'PUT') {
      if (!userIsAdmin) throw new Error('Administrator permission required.');
      const cid = resolveCid();
      const id = Number(cleanPath.split('/').pop());
      const s = db.suppliers.find((x) => x.id === id && x.companyId === cid);
      if (!s) throw new Error('Supplier not found in this company.');
      Object.assign(s, body);
      saveLocalDb(db);
      return { ok: true };
    }
    if (cleanPath.startsWith('/api/suppliers/') && method === 'DELETE') {
      if (!userIsAdmin) throw new Error('Administrator permission required.');
      const cid = resolveCid();
      const id = Number(cleanPath.split('/').pop());
      db.suppliers = db.suppliers.filter((x) => !(x.id === id && x.companyId === cid));
      saveLocalDb(db);
      return { ok: true };
    }

    if (cleanPath === '/api/users' && method === 'GET') {
      if (!userIsAdmin) throw new Error('Administrator permission required.');
      if (userIsMaster) {
        const fCid = query.get('companyId');
        const list = fCid && fCid !== 'all' ? db.users.filter((u) => u.companyId === Number(fCid)) : db.users;
        return { users: list.map(enrichUser) };
      }
      return { users: db.users.filter((u) => u.companyId === currentUser.companyId).map(enrichUser) };
    }
    if (cleanPath === '/api/users' && method === 'POST') {
      if (!userIsAdmin) throw new Error('Administrator permission required.');
      const uname = String(body.username || '').trim().toLowerCase();
      if (db.users.some((u) => u.username.toLowerCase() === uname)) throw new Error(`Username "${uname}" is already taken.`);
      let role = 'cashier';
      let targetCid = currentUser.companyId;
      if (userIsMaster) {
        role = ['master_admin', 'administrator', 'cashier'].includes(body.role) ? body.role : 'cashier';
        targetCid = role === 'master_admin' ? null : (body.companyId ? Number(body.companyId) : resolveCid());
      } else {
        if (body.role === 'master_admin') throw new Error('Only a Master Administrator can create Master accounts.');
        role = body.role === 'administrator' ? 'administrator' : 'cashier';
      }
      const u = { id: db.seq.user++, companyId: targetCid, username: uname, fullName: body.fullName, email: body.email || '', password: body.password, role, active: true, createdAt: now };
      db.users.push(u);
      saveLocalDb(db);
      return { ok: true, id: u.id };
    }
    if (cleanPath.startsWith('/api/users/') && method === 'PUT') {
      if (!userIsAdmin) throw new Error('Administrator permission required.');
      const id = Number(cleanPath.split('/').pop());
      const u = db.users.find((x) => x.id === id);
      if (!u) throw new Error('User not found.');
      if (!userIsMaster && (u.companyId !== currentUser.companyId || u.role === 'master_admin')) {
        throw new Error('Access denied for this user account.');
      }
      if (!userIsMaster && body.role === 'master_admin') throw new Error('Cannot assign Master Administrator role.');
      u.fullName = body.fullName ?? u.fullName;
      u.email = body.email ?? u.email;
      if (body.role) u.role = userIsMaster ? body.role : (body.role === 'administrator' ? 'administrator' : 'cashier');
      if (userIsMaster) {
        u.companyId = u.role === 'master_admin' ? null : (body.companyId ? Number(body.companyId) : u.companyId);
      }
      if (body.active !== undefined) u.active = Boolean(body.active);
      if (body.password) u.password = body.password;
      saveLocalDb(db);
      return { ok: true };
    }
    if (cleanPath.startsWith('/api/users/') && method === 'DELETE') {
      if (!userIsAdmin) throw new Error('Administrator permission required.');
      const id = Number(cleanPath.split('/').pop());
      if (id === currentUser.id) throw new Error('Cannot delete your own active account.');
      const u = db.users.find((x) => x.id === id);
      if (!u) throw new Error('User not found.');
      if (!userIsMaster && (u.companyId !== currentUser.companyId || u.role === 'master_admin')) {
        throw new Error('Access denied for this user account.');
      }
      db.users = db.users.filter((x) => x.id !== id);
      saveLocalDb(db);
      return { ok: true };
    }

    if (cleanPath === '/api/history') {
      const cid = resolveCid();
      return {
        movements: db.movements.filter((m) => m.companyId === cid),
        activities: userIsMaster ? db.activities.filter((a) => a.companyId === cid) : [],
      };
    }

    if (cleanPath.startsWith('/api/backup/export')) {
      if (!userIsAdmin) throw new Error('Administrator permission required.');
      const cid = resolveCid();
      const suppliers = db.suppliers.filter((s) => s.companyId === cid);
      const products = db.products.filter((p) => p.companyId === cid);
      const sales = db.sales.filter((s) => s.companyId === cid);
      const purchases = db.purchases.filter((p) => p.companyId === cid);
      const stockMovements = db.movements.filter((m) => m.companyId === cid);
      const activityLogs = userIsMaster ? db.activities.filter((a) => a.companyId === cid) : [];
      if (path.includes('format=sql')) {
        return `-- StockLedger Company #${cid} SQL Backup\n-- Exported at: ${now}\n-- Products: ${products.length}\n`;
      }
      const data = userIsMaster
        ? { suppliers, products, sales, purchases, stockMovements, activityLogs }
        : { suppliers, products, sales, purchases, stockMovements };
      return {
        version: 2,
        companyId: cid,
        exportedAt: now,
        exportedBy: currentUser.fullName,
        data,
      };
    }

    if (cleanPath === '/api/backup/restore' && method === 'POST') {
      if (!userIsAdmin) throw new Error('Administrator permission required.');
      const cid = resolveCid();
      const data = body.data;
      if (!data || !Array.isArray(data.products) || !Array.isArray(data.suppliers)) {
        throw new Error('Invalid backup file format.');
      }
      db.suppliers = db.suppliers.filter((s) => s.companyId !== cid);
      db.products = db.products.filter((p) => p.companyId !== cid);
      db.sales = db.sales.filter((s) => s.companyId !== cid);
      db.purchases = db.purchases.filter((p) => p.companyId !== cid);
      db.movements = db.movements.filter((m) => m.companyId !== cid);
      db.activities = db.activities.filter((a) => a.companyId !== cid);

      const supMap = new Map();
      for (const s of data.suppliers) {
        const nid = db.seq.supplier++;
        supMap.set(s.id, nid);
        db.suppliers.push({
          id: nid,
          companyId: cid,
          name: s.name,
          contactPerson: s.contactPerson ?? s.contact_person ?? '',
          phone: s.phone ?? '',
          email: s.email ?? '',
          address: s.address ?? '',
          notes: s.notes ?? '',
          createdAt: s.createdAt ?? s.created_at ?? now,
        });
      }
      const prodMap = new Map();
      for (const p of data.products) {
        const nid = db.seq.product++;
        prodMap.set(p.id, nid);
        const origSup = p.supplierId ?? p.supplier_id;
        db.products.push({
          id: nid,
          companyId: cid,
          sku: p.sku,
          name: p.name,
          category: p.category || 'General',
          unit: p.unit || 'unit',
          costPrice: Number(p.costPrice ?? p.cost_price ?? 0),
          salePrice: Number(p.salePrice ?? p.sale_price ?? 0),
          quantity: Number(p.quantity ?? 0),
          minStock: Number(p.minStock ?? p.min_stock ?? 5),
          supplierId: origSup ? supMap.get(origSup) ?? null : null,
          updatedAt: p.updatedAt ?? p.updated_at ?? now,
          createdAt: p.createdAt ?? p.created_at ?? now,
        });
      }
      for (const s of data.sales || []) {
        const nid = db.seq.sale++;
        db.sales.push({
          id: nid,
          companyId: cid,
          invoiceNumber: s.invoiceNumber ?? s.invoice_number,
          customerName: s.customerName ?? s.customer_name ?? 'Walk-in Customer',
          customerPhone: s.customerPhone ?? s.customer_phone ?? '',
          paymentMethod: s.paymentMethod ?? s.payment_method ?? 'Cash',
          subtotal: Number(s.subtotal ?? 0),
          discount: Number(s.discount ?? 0),
          total: Number(s.total ?? 0),
          notes: s.notes ?? '',
          createdBy: currentUser.id,
          createdByName: s.createdByName ?? s.created_by_name ?? currentUser.fullName,
          createdAt: s.createdAt ?? s.created_at ?? now,
          items: s.items || [],
        });
      }
      for (const p of data.purchases || []) {
        const nid = db.seq.purchase++;
        const origSup = p.supplierId ?? p.supplier_id;
        db.purchases.push({
          id: nid,
          companyId: cid,
          referenceNumber: p.referenceNumber ?? p.reference_number,
          supplierId: origSup ? supMap.get(origSup) ?? null : null,
          supplierName: p.supplierName ?? p.supplier_name ?? 'Direct Stock Receipt',
          totalCost: Number(p.totalCost ?? p.total_cost ?? 0),
          notes: p.notes ?? '',
          createdBy: currentUser.id,
          createdByName: p.createdByName ?? p.created_by_name ?? currentUser.fullName,
          createdAt: p.createdAt ?? p.created_at ?? now,
          items: p.items || [],
        });
      }
      saveLocalDb(db);
      return {
        ok: true,
        restored: {
          products: data.products.length,
          suppliers: data.suppliers.length,
          sales: (data.sales || []).length,
          purchases: (data.purchases || []).length,
        },
      };
    }

    throw new Error('Unknown route');
  }

  async function syncMasterCompanies() {
    if (!isMaster()) return;
    const res = await api('/api/companies');
    state.companies = res.companies || [];
    const stillExists = state.companies.some((c) => Number(c.id) === Number(state.selectedCompanyId));
    if (!stillExists) {
      const stored = getStoredCompanyId();
      const storedExists = stored && state.companies.some((c) => Number(c.id) === Number(stored));
      state.selectedCompanyId = storedExists ? stored : (state.companies[0]?.id ?? null);
      setStoredCompanyId(state.selectedCompanyId);
    }
  }

  async function loadSectionData(section) {
    setBanner(null, '');
    try {
      if (isMaster() && (section === 'companies' || state.companies.length === 0)) {
        await syncMasterCompanies();
      }

      if (section === 'companies' && isMaster()) {
        // Already synced above
      } else if (section === 'users' && isAdmin()) {
        if (isMaster()) await syncMasterCompanies();
        const uRes = await api('/api/users');
        state.users = uRes.users || [];
      } else if (isMaster() && !state.selectedCompanyId) {
        // Master admin has not created any company yet
        state.dashboard = null;
        state.products = [];
        state.suppliers = [];
        state.sales = [];
        state.purchases = [];
        state.movements = [];
        state.activities = [];
      } else if (section === 'dashboard') {
        state.dashboard = await api('/api/dashboard');
      } else if (section === 'inventory') {
        const [pRes, sRes] = await Promise.all([
          api('/api/products'),
          isAdmin() ? api('/api/suppliers') : Promise.resolve({ suppliers: [] }),
        ]);
        state.products = pRes.products || [];
        state.suppliers = sRes.suppliers || [];
      } else if (section === 'sales') {
        const [pRes, saRes] = await Promise.all([api('/api/products'), api('/api/sales')]);
        state.products = pRes.products || [];
        state.sales = saRes.sales || [];
      } else if (section === 'purchases' && isAdmin()) {
        const [pRes, sRes, puRes] = await Promise.all([
          api('/api/products'),
          api('/api/suppliers'),
          api('/api/purchases'),
        ]);
        state.products = pRes.products || [];
        state.suppliers = sRes.suppliers || [];
        state.purchases = puRes.purchases || [];
        if (state.products.length && state.poLines.length === 1 && !state.poLines[0].productId) {
          state.poLines[0] = {
            productId: String(state.products[0].id),
            quantity: '10',
            unitCost: Number(state.products[0].costPrice).toFixed(2),
          };
        }
      } else if (section === 'suppliers' && isAdmin()) {
        const sRes = await api('/api/suppliers');
        state.suppliers = sRes.suppliers || [];
      } else if (section === 'history') {
        if (!isMaster()) state.histTab = 'movements';
        const hRes = await api('/api/history');
        state.movements = hRes.movements || [];
        state.activities = isMaster() ? (hRes.activities || []) : [];
      }
    } catch (err) {
      setBanner('error', err.message || t('common.loadFailed'));
    }
    render();
  }

  async function navigate(section) {
    const item = NAV_ITEMS.find((n) => n.id === section);
    if (!item || !canSeeNavItem(item)) {
      state.section = isMaster() ? 'companies' : 'dashboard';
    } else {
      state.section = section;
    }
    state.moreOpen = false;
    state.modal = null;
    render();
    await loadSectionData(state.section);
  }

  function renderBannerHtml() {
    if (!state.banner) return '';
    const cls = state.banner.type === 'error' ? 'banner--error' : 'banner--success';
    const icon = state.banner.type === 'error' ? ICONS.alert : ICONS.check;
    return `
      <div class="banner ${cls}" role="status">
        <div class="banner-left">${icon}<span>${esc(state.banner.text)}</span></div>
        <button type="button" class="link-btn" data-action="dismiss-banner">${esc(t('common.dismiss'))}</button>
      </div>
    `;
  }

  function renderNoCompanyPrompt() {
    return `
      <div class="card card-pad stack-md" style="text-align:center;padding:48px 24px">
        <h3 class="section-title" style="justify-content:center">${esc(t('common.noCompanyTitle'))}</h3>
        <p class="page-subtitle">${esc(t('common.noCompanyBody'))}</p>
        <div>
          <button type="button" class="btn btn-primary" data-nav="companies">${ICONS.companies}<span>${esc(t('common.goToCompanies'))}</span></button>
        </div>
      </div>
    `;
  }

  function renderLogin() {
    return `
      <main class="login-page">
        <div class="login-wrap">
          <div class="login-top-row">
            <div class="brand-row">
              <div class="brand-mark">SL</div>
              <span class="brand-title">${esc(t('app.brand'))}</span>
            </div>
            ${renderLangSelectHtml('login-lang-select')}
          </div>
          <h1 class="login-heading">${esc(t('login.heading'))}</h1>
          <p class="login-subtitle">${esc(t('login.subtitle'))}</p>

          <div class="card login-card">
            <form id="login-form" class="stack-md">
              ${renderBannerHtml()}
              <div>
                <label class="field-label" for="login-username">${esc(t('login.usernameLabel'))}</label>
                <input id="login-username" name="username" type="text" required autocomplete="username" class="input" placeholder="${esc(t('login.usernamePlaceholder'))}" />
              </div>
              <div>
                <label class="field-label" for="login-password">${esc(t('login.passwordLabel'))}</label>
                <div class="password-wrap">
                  <input id="login-password" name="password" type="password" required autocomplete="current-password" class="input" placeholder="${esc(t('login.passwordPlaceholder'))}" />
                  <button type="button" id="toggle-pw-btn" class="password-toggle" aria-label="${esc(t('login.showPassword'))}">${esc(t('common.show'))}</button>
                </div>
              </div>
              <button type="submit" class="btn btn-primary btn-full">${ICONS.lock}<span>${esc(t('login.signIn'))}</span></button>
            </form>

            <div class="demo-divider">
              <div class="kpi-label">${esc(t('login.demoTitle'))}</div>
              <div class="demo-grid">
                <button type="button" class="demo-btn" data-demo="master">
                  <div class="demo-btn-title">${esc(t('login.demoMaster'))}</div>
                  <div class="demo-btn-sub">master / master123</div>
                </button>
                <button type="button" class="demo-btn" data-demo="apex-admin">
                  <div class="demo-btn-title">${esc(t('login.demoApexAdmin'))}</div>
                  <div class="demo-btn-sub">admin / admin123</div>
                </button>
                <button type="button" class="demo-btn" data-demo="apex-cashier">
                  <div class="demo-btn-title">${esc(t('login.demoApexCashier'))}</div>
                  <div class="demo-btn-sub">cashier / cashier123</div>
                </button>
                <button type="button" class="demo-btn" data-demo="blue-admin">
                  <div class="demo-btn-title">${esc(t('login.demoBlueAdmin'))}</div>
                  <div class="demo-btn-sub">blueadmin / blue123</div>
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>
    `;
  }

  function renderCompaniesListHtml() {
    const q = state.compSearch.trim().toLowerCase();
    const list = state.companies.filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q)
    );
    if (list.length === 0) {
      return `<div class="card empty-state">${esc(t('companies.empty'))}</div>`;
    }

    return `
      <div class="grid-2">
        ${list
          .map((c) => {
            const isSelected = Number(state.selectedCompanyId) === Number(c.id);
            return `
              <div class="card card-pad stack-sm">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px">
                  <div style="min-width:0">
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                      <h3 class="section-title">${esc(c.name)}</h3>
                      <span class="mono" style="font-size:12px;color:var(--ink-muted)">${esc(c.code)}</span>
                    </div>
                    <div class="row-meta">
                      <span class="${c.active ? 'text-ok' : 'text-danger'}" style="font-weight:700">${esc(c.active ? t('common.active') : t('common.suspended'))}</span>
                      ${isSelected ? `<span>·</span><span class="text-blue" style="font-weight:700">${esc(t('companies.selectedWorkspace'))}</span>` : ''}
                    </div>
                  </div>
                  <div style="display:flex;gap:4px;flex-shrink:0">
                    <button type="button" class="btn-icon" data-edit-company="${c.id}" aria-label="${esc(t('common.edit'))} ${esc(c.name)}">${ICONS.edit}</button>
                    <button type="button" class="btn-icon btn-icon--danger" data-del-company="${c.id}" aria-label="${esc(t('common.delete'))} ${esc(c.name)}">${ICONS.trash}</button>
                  </div>
                </div>

                ${
                  c.email || c.phone || c.address
                    ? `<div style="font-size:12px;color:var(--ink-secondary)">
                        ${c.email ? `<span>${esc(c.email)}</span>` : ''}
                        ${c.email && c.phone ? ' · ' : ''}
                        ${c.phone ? `<span class="mono">${esc(c.phone)}</span>` : ''}
                        ${c.address ? `<div style="color:var(--ink-muted);margin-top:2px">${esc(c.address)}</div>` : ''}
                      </div>`
                    : ''
                }

                <div class="company-card-metrics">
                  <div>
                    <div class="kpi-label">${esc(t('companies.staffUsers'))}</div>
                    <div class="mono tabular" style="font-weight:600">${fmtNum(c.userCount)}</div>
                  </div>
                  <div>
                    <div class="kpi-label">${esc(t('companies.products'))}</div>
                    <div class="mono tabular" style="font-weight:600">${esc(t('companies.skusCount', { count: fmtNum(c.productCount) }))}</div>
                  </div>
                  <div>
                    <div class="kpi-label">${esc(t('companies.inventorySales'))}</div>
                    <div class="mono tabular" style="font-weight:600">${fmtCurrency(c.inventoryValue)}</div>
                  </div>
                </div>

                <div class="mobile-card-actions">
                  <button type="button" class="btn ${isSelected ? 'btn-blue' : 'btn-primary'} btn-sm" style="flex:1" data-open-company="${c.id}">
                    <span>${esc(t('companies.openWorkspace'))}</span>${ICONS.arrowRight}
                  </button>
                  <button type="button" class="btn btn-secondary btn-sm" data-toggle-company="${c.id}">
                    ${esc(c.active ? t('common.suspend') : t('common.activate'))}
                  </button>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  function renderCompanies() {
    const activeCount = state.companies.filter((c) => c.active).length;
    const totalUsers = state.companies.reduce((s, c) => s + Number(c.userCount || 0), 0);
    const totalValue = state.companies.reduce((s, c) => s + Number(c.inventoryValue || 0), 0);

    return `
      <div class="stack-lg">
        <div class="page-header">
          <div>
            <h2 class="page-title">${esc(t('companies.title'))}</h2>
            <p class="page-subtitle">${esc(t('companies.subtitle'))}</p>
          </div>
          <div class="header-actions">
            <button type="button" class="btn btn-secondary" data-action="refresh-section">${ICONS.refresh}<span>${esc(t('common.refresh'))}</span></button>
            <button type="button" class="btn btn-primary" data-action="open-add-company">${ICONS.plus}<span>${esc(t('companies.addBtn'))}</span></button>
          </div>
        </div>

        ${renderBannerHtml()}

        <div class="kpi-grid">
          <div class="kpi-card">
            <div class="kpi-label">${esc(t('companies.kpiRegistered'))}</div>
            <div class="kpi-value">${fmtNum(state.companies.length)}</div>
            <div class="kpi-sub">${esc(t('companies.kpiRegisteredSub', { active: fmtNum(activeCount), suspended: fmtNum(state.companies.length - activeCount) }))}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">${esc(t('companies.kpiStaff'))}</div>
            <div class="kpi-value">${fmtNum(totalUsers)}</div>
            <div class="kpi-sub">${esc(t('companies.kpiStaffSub'))}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">${esc(t('companies.kpiStockValue'))}</div>
            <div class="kpi-value">${fmtCurrency(totalValue)}</div>
            <div class="kpi-sub">${esc(t('companies.kpiStockValueSub'))}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">${esc(t('companies.kpiSales'))}</div>
            <div class="kpi-value">${fmtCurrency(state.companies.reduce((s, c) => s + Number(c.salesRevenue || 0), 0))}</div>
            <div class="kpi-sub">${esc(t('companies.kpiSalesSub'))}</div>
          </div>
        </div>

        <div class="card card-pad">
          <div class="input-with-icon">
            <span class="input-icon">${ICONS.search}</span>
            <input id="comp-search-input" type="search" class="input" value="${esc(state.compSearch)}" placeholder="${esc(t('companies.searchPlaceholder'))}" />
          </div>
        </div>

        <div id="companies-list-container">${renderCompaniesListHtml()}</div>
      </div>
    `;
  }

  function renderDashboard() {
    if (isMaster() && !state.selectedCompanyId) return renderNoCompanyPrompt();
    if (!state.dashboard) {
      return `<div class="card card-pad empty-state">${esc(t('dashboard.loading'))}</div>`;
    }
    const comp = getActiveCompany();
    const { metrics, alerts, recentSales, recentMovements, dailySeries } = state.dashboard;
    const totalAlerts = metrics.lowStockCount + metrics.outOfStockCount;
    const maxDay = Math.max(1, ...dailySeries.map((d) => Math.max(d.salesTotal, d.purchasesTotal)));

    return `
      <div class="stack-lg">
        <div class="page-header">
          <div>
            <h2 class="page-title">${comp ? esc(comp.name) : esc(t('dashboard.defaultTitle'))}</h2>
            <p class="page-subtitle">${esc(t('dashboard.subtitle'))}</p>
          </div>
          <div class="header-actions">
            <button type="button" class="btn btn-secondary" data-action="refresh-section">${ICONS.refresh}<span>${esc(t('common.refresh'))}</span></button>
            <button type="button" class="btn btn-primary" data-nav="sales"><span>${esc(t('dashboard.createInvoice'))}</span></button>
          </div>
        </div>

        ${renderBannerHtml()}

        <div class="kpi-grid">
          <div class="kpi-card">
            <div class="kpi-label">${esc(t('dashboard.kpiProducts'))}</div>
            <div class="kpi-value">${fmtNum(metrics.totalProducts)}</div>
            <div class="kpi-sub">${esc(t('dashboard.kpiInvoicesSub', { count: fmtNum(metrics.totalSalesCount) }))}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">${esc(t('dashboard.kpiStockQty'))}</div>
            <div class="kpi-value">${fmtNum(metrics.totalStockUnits)}</div>
            <div class="kpi-sub">${esc(t('dashboard.kpiStockQtySub'))}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">${esc(t('dashboard.kpiInventoryValue'))}</div>
            <div class="kpi-value">${fmtCurrency(metrics.inventoryRetailValue)}</div>
            <div class="kpi-sub">${esc(t('dashboard.kpiCostBasis', { amount: fmtCurrency(metrics.inventoryCostValue) }))}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">${esc(t('dashboard.kpiAlerts'))}</div>
            <div class="kpi-value ${totalAlerts > 0 ? 'text-warn' : 'text-ok'}">${fmtNum(totalAlerts)}</div>
            <div class="kpi-sub">${esc(t('dashboard.kpiAlertsSub', { out: fmtNum(metrics.outOfStockCount), low: fmtNum(metrics.lowStockCount) }))}</div>
          </div>
        </div>

        <div class="grid-12">
          <section class="card span-7">
            <div class="section-header">
              <h3 class="section-title">${ICONS.alert}<span>${esc(t('dashboard.alertsTitle'))}</span></h3>
              <button type="button" class="link-btn" data-nav="${isAdmin() ? 'purchases' : 'inventory'}">
                ${esc(isAdmin() ? t('dashboard.receiveStock') : t('dashboard.viewInventory'))}
              </button>
            </div>
            ${
              alerts.length === 0
                ? `<div class="empty-state">${esc(t('dashboard.alertsEmpty'))}</div>`
                : `<div class="list-divide">${alerts
                    .map((p) => {
                      const out = p.quantity <= 0;
                      return `
                        <div class="list-row">
                          <div style="min-width:0">
                            <div class="row-title truncate">${esc(p.name)}</div>
                            <div class="row-meta">
                              <span class="mono">${esc(p.sku)}</span><span>·</span>
                              <span>${esc(p.category)}</span>
                              ${p.supplierName ? `<span>·</span><span>${esc(p.supplierName)}</span>` : ''}
                            </div>
                          </div>
                          <div class="text-right" style="flex-shrink:0">
                            <div style="font-size:12px;font-weight:700" class="${out ? 'text-danger' : 'text-warn'}">
                              ${esc(out ? t('dashboard.outOfStock') : t('dashboard.lowStock'))}
                            </div>
                            <div class="mono tabular" style="font-size:12px;color:var(--ink-secondary)">
                              ${esc(t('dashboard.minUnit', { qty: p.quantity, min: p.minStock, unit: p.unit }))}
                            </div>
                          </div>
                        </div>
                      `;
                    })
                    .join('')}</div>`
            }
          </section>

          <section class="card card-pad span-5 stack-md">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <div>
                <h3 class="section-title">${esc(t('dashboard.cashflowTitle'))}</h3>
                <p style="font-size:12px;color:var(--ink-muted);margin-top:2px">${esc(t('dashboard.cashflowSub'))}</p>
              </div>
              <span class="mono tabular" style="font-size:12px;color:var(--ink-muted)">${esc(t('dashboard.revPrefix', { amount: fmtCurrency(metrics.totalSalesRevenue) }))}</span>
            </div>

            <div class="stack-sm">
              ${dailySeries
                .map((d) => {
                  const sPct = d.salesTotal > 0 ? Math.max(4, Math.round((d.salesTotal / maxDay) * 100)) : 0;
                  const pPct = d.purchasesTotal > 0 ? Math.max(4, Math.round((d.purchasesTotal / maxDay) * 100)) : 0;
                  return `
                    <div>
                      <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px">
                        <span class="mono tabular" style="color:var(--ink-secondary)">${fmtShortDate(d.date + 'T12:00:00Z')}</span>
                        <span class="mono tabular">${esc(t('dashboard.barLine', { sales: fmtCurrency(d.salesTotal), purchases: fmtCurrency(d.purchasesTotal) }))}</span>
                      </div>
                      <div class="bar-track">
                        ${sPct ? `<div class="bar-sales" style="width:${sPct}%"></div>` : ''}
                        ${pPct ? `<div class="bar-purch" style="width:${pPct}%"></div>` : ''}
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>

            <div style="display:flex;gap:16px;font-size:12px;color:var(--ink-secondary);padding-top:10px;border-top:1px solid #f1f5f9">
              <span style="display:inline-flex;align-items:center;gap:6px"><span class="legend-dot" style="background:#2563eb"></span>${esc(t('dashboard.legendSales'))}</span>
              <span style="display:inline-flex;align-items:center;gap:6px"><span class="legend-dot" style="background:#94a3b8"></span>${esc(t('dashboard.legendPurchases'))}</span>
            </div>
          </section>
        </div>

        <div class="grid-2">
          <section class="card">
            <div class="section-header">
              <h3 class="section-title">${esc(t('dashboard.recentInvoices'))}</h3>
              <button type="button" class="link-btn" data-nav="sales">${esc(t('dashboard.viewAll'))}</button>
            </div>
            ${
              recentSales.length === 0
                ? `<div class="empty-state">${esc(t('dashboard.noInvoices'))}</div>`
                : `<div class="list-divide">${recentSales
                    .map(
                      (s) => `
                        <div class="list-row">
                          <div style="min-width:0">
                            <div class="row-title truncate">${esc(s.invoiceNumber)} · ${esc(s.customerName)}</div>
                            <div class="row-meta">${esc(paymentMethodLabel(s.paymentMethod))} · ${esc(s.createdByName)} · ${fmtDateTime(s.createdAt)}</div>
                          </div>
                          <div class="mono tabular" style="font-weight:600;flex-shrink:0">${fmtCurrency(s.total)}</div>
                        </div>
                      `
                    )
                    .join('')}</div>`
            }
          </section>

          <section class="card">
            <div class="section-header">
              <h3 class="section-title">${esc(t('dashboard.recentMovements'))}</h3>
              <button type="button" class="link-btn" data-nav="history">${esc(t('dashboard.fullHistory'))}</button>
            </div>
            ${
              recentMovements.length === 0
                ? `<div class="empty-state">${esc(t('dashboard.noMovements'))}</div>`
                : `<div class="list-divide">${recentMovements
                    .map((m) => {
                      const pos = m.quantityChange >= 0;
                      return `
                        <div class="list-row">
                          <div style="min-width:0">
                            <div class="row-title truncate">${esc(m.productName)}</div>
                            <div class="row-meta">${esc(movementTypeLabel(m.movementType))} · ${esc(m.reference || t('common.manual'))} · ${esc(m.userName)}</div>
                          </div>
                          <div class="text-right" style="flex-shrink:0">
                            <div class="mono tabular ${pos ? 'text-ok' : 'text-danger'}" style="font-weight:700">${pos ? '+' + m.quantityChange : m.quantityChange}</div>
                            <div class="mono tabular" style="font-size:11px;color:var(--ink-muted)">${m.previousQty} → ${m.newQty}</div>
                          </div>
                        </div>
                      `;
                    })
                    .join('')}</div>`
            }
          </section>
        </div>
      </div>
    `;
  }

  function getFilteredProducts() {
    const q = state.invSearch.trim().toLowerCase();
    return state.products.filter((p) => {
      if (q) {
        const hit =
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          (p.supplierName || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (state.invCategory !== 'all' && p.category !== state.invCategory) return false;
      if (state.invStockFilter === 'out' && p.quantity > 0) return false;
      if (state.invStockFilter === 'low' && !(p.quantity > 0 && p.quantity <= p.minStock)) return false;
      if (state.invStockFilter === 'in' && p.quantity <= p.minStock) return false;
      return true;
    });
  }

  function renderInventoryListHtml() {
    const rows = getFilteredProducts();
    if (rows.length === 0) {
      return `<div class="card empty-state">${esc(t('inventory.empty'))}</div>`;
    }
    const statusOf = (p) =>
      p.quantity <= 0
        ? { label: t('dashboard.outOfStock'), cls: 'text-danger' }
        : p.quantity <= p.minStock
        ? { label: t('dashboard.lowStock'), cls: 'text-warn' }
        : { label: t('inventory.inStock'), cls: 'text-ok' };

    return `
      <div class="card desktop-only">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>${esc(t('inventory.colSku'))}</th>
                <th>${esc(t('inventory.colProduct'))}</th>
                <th>${esc(t('inventory.colCategory'))}</th>
                <th class="text-right">${esc(t('inventory.colCost'))}</th>
                <th class="text-right">${esc(t('inventory.colSalePrice'))}</th>
                <th class="text-right">${esc(t('inventory.colOnHand'))}</th>
                <th>${esc(t('common.status'))}</th>
                ${isAdmin() ? `<th class="text-right">${esc(t('common.actions'))}</th>` : ''}
              </tr>
            </thead>
            <tbody>
              ${rows
                .map((p) => {
                  const st = statusOf(p);
                  return `
                    <tr>
                      <td class="mono" style="font-size:12px;color:var(--ink-secondary)">${esc(p.sku)}</td>
                      <td>
                        <div style="font-weight:600">${esc(p.name)}</div>
                        ${p.supplierName ? `<div style="font-size:12px;color:var(--ink-muted)">${esc(p.supplierName)}</div>` : ''}
                      </td>
                      <td style="color:var(--ink-secondary)">${esc(p.category)}</td>
                      <td class="text-right mono tabular" style="color:var(--ink-secondary)">${fmtCurrency(p.costPrice)}</td>
                      <td class="text-right mono tabular" style="font-weight:600">${fmtCurrency(p.salePrice)}</td>
                      <td class="text-right mono tabular">${fmtNum(p.quantity)} <span style="font-size:11px;color:var(--ink-muted)">${esc(p.unit)}</span></td>
                      <td class="${st.cls}" style="font-size:12px;font-weight:700;white-space:nowrap">${esc(st.label)}</td>
                      ${
                        isAdmin()
                          ? `<td class="text-right" style="white-space:nowrap">
                              <button type="button" class="btn-icon" data-edit-product="${p.id}" aria-label="${esc(t('common.edit'))} ${esc(p.name)}">${ICONS.edit}</button>
                              <button type="button" class="btn-icon btn-icon--danger" data-del-product="${p.id}" aria-label="${esc(t('common.delete'))} ${esc(p.name)}">${ICONS.trash}</button>
                            </td>`
                          : ''
                      }
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="mobile-only stack-sm">
        ${rows
          .map((p) => {
            const st = statusOf(p);
            return `
              <div class="card card-pad">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px">
                  <div style="min-width:0">
                    <div class="row-title">${esc(p.name)}</div>
                    <div class="row-meta"><span class="mono">${esc(p.sku)}</span><span>·</span><span>${esc(p.category)}</span></div>
                  </div>
                  <div class="${st.cls}" style="font-size:12px;font-weight:700;flex-shrink:0">${esc(st.label)}</div>
                </div>
                <div class="mobile-card-metrics">
                  <div><div class="kpi-label">${esc(t('inventory.colSalePrice'))}</div><div class="mono tabular" style="font-weight:600">${fmtCurrency(p.salePrice)}</div></div>
                  <div><div class="kpi-label">${esc(t('inventory.colCost'))}</div><div class="mono tabular">${fmtCurrency(p.costPrice)}</div></div>
                  <div><div class="kpi-label">${esc(t('inventory.colOnHand'))}</div><div class="mono tabular" style="font-weight:600">${fmtNum(p.quantity)} ${esc(p.unit)}</div></div>
                </div>
                ${
                  isAdmin()
                    ? `<div class="mobile-card-actions">
                        <button type="button" class="btn btn-secondary" style="flex:1" data-edit-product="${p.id}">${ICONS.edit}<span>${esc(t('common.edit'))}</span></button>
                        <button type="button" class="btn btn-danger-outline" data-del-product="${p.id}">${ICONS.trash}<span>${esc(t('common.delete'))}</span></button>
                      </div>`
                    : ''
                }
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  function renderInventory() {
    if (isMaster() && !state.selectedCompanyId) return renderNoCompanyPrompt();
    const categories = Array.from(new Set(state.products.map((p) => p.category).filter(Boolean))).sort();
    return `
      <div class="stack-md">
        <div class="page-header">
          <div>
            <h2 class="page-title">${esc(t('inventory.title'))}</h2>
            <p class="page-subtitle">${esc(isAdmin() ? t('inventory.subtitleAdmin') : t('inventory.subtitleCashier'))}</p>
          </div>
          ${
            isAdmin()
              ? `<button type="button" class="btn btn-primary" data-action="open-add-product">${ICONS.plus}<span>${esc(t('inventory.addBtn'))}</span></button>`
              : ''
          }
        </div>

        ${renderBannerHtml()}

        <div class="card card-pad stack-sm">
          <div class="form-grid-2">
            <div class="input-with-icon">
              <span class="input-icon">${ICONS.search}</span>
              <input id="inv-search-input" type="search" class="input" value="${esc(state.invSearch)}" placeholder="${esc(t('inventory.searchPlaceholder'))}" />
            </div>
            <select id="inv-cat-select" class="select">
              <option value="all">${esc(t('inventory.allCategories'))}</option>
              ${categories.map((c) => `<option value="${esc(c)}" ${state.invCategory === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
            </select>
          </div>
          <div>
            <div class="segmented">
              ${[
                { id: 'all', label: t('inventory.filterAll') },
                { id: 'in', label: t('inventory.filterIn') },
                { id: 'low', label: t('inventory.filterLow') },
                { id: 'out', label: t('inventory.filterOut') },
              ]
                .map((btn) => `<button type="button" class="seg-btn ${state.invStockFilter === btn.id ? 'is-active' : ''}" data-inv-stock="${btn.id}">${esc(btn.label)}</button>`)
                .join('')}
            </div>
          </div>
        </div>

        <div id="inventory-list-container">${renderInventoryListHtml()}</div>
      </div>
    `;
  }

  function renderSalesGridHtml() {
    const q = state.salesSearch.trim().toLowerCase();
    const list = state.products.filter(
      (p) => !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)
    );
    if (list.length === 0) {
      return `<div class="empty-state" style="grid-column:1/-1">${esc(t('sales.emptyProducts'))}</div>`;
    }
    return list
      .map((p) => {
        const out = p.quantity <= 0;
        const inCart = state.cart.find((c) => c.product.id === p.id);
        return `
          <button type="button" class="pos-item-btn ${inCart ? 'in-cart' : ''}" data-add-cart="${p.id}" ${out ? 'disabled' : ''}>
            <div style="min-width:0">
              <div class="row-title truncate">${esc(p.name)}</div>
              <div class="row-meta">
                <span class="mono">${esc(p.sku)}</span><span>·</span>
                <span class="${out ? 'text-danger' : 'tabular'}">${esc(out ? t('sales.outOfStock') : t('sales.leftCount', { count: fmtNum(p.quantity) }))}</span>
              </div>
            </div>
            <div class="text-right" style="flex-shrink:0">
              <div class="mono tabular" style="font-weight:700">${fmtCurrency(p.salePrice)}</div>
              ${inCart ? `<div class="text-blue tabular" style="font-size:11px;font-weight:700">${esc(t('sales.inCartCount', { count: fmtNum(inCart.quantity) }))}</div>` : ''}
            </div>
          </button>
        `;
      })
      .join('');
  }

  function renderSales() {
    if (isMaster() && !state.selectedCompanyId) return renderNoCompanyPrompt();
    const subtotal = state.cart.reduce((s, l) => s + l.product.salePrice * l.quantity, 0);
    const disc = Math.min(Math.max(0, Number(state.saleDiscount) || 0), subtotal);
    const total = Math.max(0, subtotal - disc);

    return `
      <div class="stack-md">
        <div class="page-header">
          <div>
            <h2 class="page-title">${esc(t('sales.title'))}</h2>
            <p class="page-subtitle">${esc(t('sales.subtitle'))}</p>
          </div>
          <div class="mobile-only">
            <div class="segmented">
              <button type="button" class="seg-btn ${state.salesMobileTab === 'create' ? 'is-active' : ''}" data-sales-tab="create">${esc(t('sales.tabNew', { count: state.cart.length }))}</button>
              <button type="button" class="seg-btn ${state.salesMobileTab === 'invoices' ? 'is-active' : ''}" data-sales-tab="invoices">${esc(t('sales.tabInvoices', { count: state.sales.length }))}</button>
            </div>
          </div>
        </div>

        ${renderBannerHtml()}

        <div class="grid-12">
          <div class="span-7 stack-md ${state.salesMobileTab === 'create' ? '' : 'desktop-only'}">
            <div class="card card-pad stack-sm">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <h3 class="section-title">${esc(t('sales.step1'))}</h3>
                <span style="font-size:12px;color:var(--ink-muted)" class="tabular">${esc(t('sales.itemsCount', { count: fmtNum(state.products.length) }))}</span>
              </div>
              <div class="input-with-icon">
                <span class="input-icon">${ICONS.search}</span>
                <input id="sales-search-input" type="search" class="input" value="${esc(state.salesSearch)}" placeholder="${esc(t('sales.searchPlaceholder'))}" />
              </div>
              <div id="sales-pos-grid" class="pos-grid">${renderSalesGridHtml()}</div>
            </div>

            <form id="sales-checkout-form" class="card card-pad stack-md">
              <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #f1f5f9;padding-bottom:10px">
                <h3 class="section-title">${esc(t('sales.step2'))}</h3>
                ${state.cart.length ? `<button type="button" class="link-btn" data-action="clear-cart" style="color:var(--status-danger)">${esc(t('sales.clearCart'))}</button>` : ''}
              </div>

              ${
                state.cart.length === 0
                  ? `<div class="empty-state" style="padding:20px">${esc(t('sales.emptyCart'))}</div>`
                  : `<div class="list-divide">${state.cart
                      .map(
                        ({ product, quantity }) => `
                          <div style="padding:10px 0;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px">
                            <div style="min-width:0;flex:1">
                              <div class="row-title truncate">${esc(product.name)}</div>
                              <div class="mono tabular" style="font-size:12px;color:var(--ink-muted)">${esc(t('sales.eachAvailable', { price: fmtCurrency(product.salePrice), qty: fmtNum(product.quantity) }))}</div>
                            </div>
                            <div style="display:flex;align-items:center;gap:10px">
                              <div class="stepper">
                                <button type="button" class="stepper-btn" data-cart-dec="${product.id}" aria-label="${esc(t('sales.decrease'))}">${ICONS.minus}</button>
                                <input type="number" class="stepper-input tabular" min="1" max="${product.quantity}" value="${quantity}" data-cart-qty="${product.id}" />
                                <button type="button" class="stepper-btn" data-cart-inc="${product.id}" aria-label="${esc(t('sales.increase'))}">${ICONS.plus}</button>
                              </div>
                              <div class="mono tabular" style="width:76px;text-align:right;font-weight:700">${fmtCurrency(product.salePrice * quantity)}</div>
                              <button type="button" class="btn-icon btn-icon--danger" data-cart-del="${product.id}" aria-label="${esc(t('sales.remove'))}">${ICONS.trash}</button>
                            </div>
                          </div>
                        `
                      )
                      .join('')}</div>`
              }

              <div class="form-grid-2">
                <div>
                  <label class="field-label" for="sale-customer">${esc(t('sales.customerName'))}</label>
                  <input id="sale-customer" class="input" value="${esc(state.saleCustomerName)}" />
                </div>
                <div>
                  <label class="field-label" for="sale-phone">${esc(t('sales.customerPhone'))}</label>
                  <input id="sale-phone" type="tel" class="input" value="${esc(state.saleCustomerPhone)}" placeholder="${esc(t('common.optional'))}" />
                </div>
              </div>

              <div class="form-grid-2">
                <div>
                  <label class="field-label">${esc(t('sales.paymentMethod'))}</label>
                  <div class="segmented segmented--full">
                    ${['Cash', 'Card', 'Transfer']
                      .map((m) => `<button type="button" class="seg-btn ${state.salePaymentMethod === m ? 'is-active' : ''}" data-pay-method="${m}">${esc(paymentMethodLabel(m))}</button>`)
                      .join('')}
                  </div>
                </div>
                <div>
                  <label class="field-label" for="sale-discount">${esc(t('sales.discount'))}</label>
                  <input id="sale-discount" type="number" min="0" step="0.01" class="input mono tabular" value="${esc(state.saleDiscount)}" />
                </div>
              </div>

              <div>
                <label class="field-label" for="sale-notes">${esc(t('sales.notes'))}</label>
                <input id="sale-notes" class="input" value="${esc(state.saleNotes)}" placeholder="${esc(t('sales.notesPlaceholder'))}" />
              </div>

              <div class="totals-box">
                <div class="totals-row"><span>${esc(t('sales.subtotal'))}</span><span class="mono tabular">${fmtCurrency(subtotal)}</span></div>
                <div class="totals-row"><span>${esc(t('sales.discount').replace(' ($)', ''))}</span><span class="mono tabular">-${fmtCurrency(disc)}</span></div>
                <div class="totals-row totals-row--grand"><span>${esc(t('sales.totalDue'))}</span><span class="mono tabular">${fmtCurrency(total)}</span></div>
              </div>

              <button type="submit" class="btn btn-blue btn-full" ${state.cart.length === 0 ? 'disabled' : ''}>
                ${esc(t('sales.completeSale', { total: fmtCurrency(total) }))}
              </button>
            </form>
          </div>

          <section class="card span-5 ${state.salesMobileTab === 'invoices' ? '' : 'desktop-only'}">
            <div class="section-header">
              <h3 class="section-title">${esc(t('sales.completedInvoices'))}</h3>
              <span class="tabular" style="font-size:12px;color:var(--ink-muted)">${esc(t('sales.totalCount', { count: fmtNum(state.sales.length) }))}</span>
            </div>
            ${
              state.sales.length === 0
                ? `<div class="empty-state">${esc(t('sales.emptyInvoices'))}</div>`
                : `<div class="list-divide" style="max-height:680px;overflow-y:auto">${state.sales
                    .map(
                      (s) => `
                        <button type="button" class="list-row-btn" data-open-invoice="${s.id}">
                          <div style="min-width:0">
                            <div class="row-title truncate"><span class="mono">${esc(s.invoiceNumber)}</span> · ${esc(s.customerName)}</div>
                            <div class="row-meta">${s.items.length} ${esc(s.items.length === 1 ? t('sales.itemSingular') : t('sales.itemPlural'))} · ${esc(paymentMethodLabel(s.paymentMethod))} · ${fmtDateTime(s.createdAt)}</div>
                          </div>
                          <div class="mono tabular" style="font-weight:700;flex-shrink:0">${fmtCurrency(s.total)}</div>
                        </button>
                      `
                    )
                    .join('')}</div>`
            }
          </section>
        </div>
      </div>
    `;
  }

  function renderPurchases() {
    if (isMaster() && !state.selectedCompanyId) return renderNoCompanyPrompt();
    const orderTotal = state.poLines.reduce(
      (s, l) => s + Math.max(0, Number(l.quantity) || 0) * Math.max(0, Number(l.unitCost) || 0),
      0
    );

    return `
      <div class="stack-lg">
        <div>
          <h2 class="page-title">${esc(t('purchases.title'))}</h2>
          <p class="page-subtitle">${esc(t('purchases.subtitle'))}</p>
        </div>

        ${renderBannerHtml()}

        <div class="grid-12">
          <form id="purchase-form" class="card card-pad span-7 stack-md">
            <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #f1f5f9;padding-bottom:12px">
              <h3 class="section-title">${esc(t('purchases.recordHeading'))}</h3>
              <span class="mono tabular" style="font-weight:700">${esc(t('common.total'))} ${fmtCurrency(orderTotal)}</span>
            </div>

            <div class="form-grid-2">
              <div>
                <label class="field-label" for="po-supplier">${esc(t('purchases.supplier'))}</label>
                <select id="po-supplier" class="select">
                  <option value="">${esc(t('purchases.directReceipt'))}</option>
                  ${state.suppliers.map((s) => `<option value="${s.id}" ${String(state.poSupplierId) === String(s.id) ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="field-label" for="po-ref">${esc(t('purchases.refLabel'))}</label>
                <input id="po-ref" class="input mono" style="text-transform:uppercase" value="${esc(state.poReference)}" placeholder="${esc(t('purchases.refPlaceholder'))}" />
              </div>
            </div>

            <div class="stack-sm">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <span class="field-label" style="margin:0">${esc(t('purchases.lineItems'))}</span>
                <button type="button" class="btn btn-secondary btn-sm" data-action="add-po-line">${ICONS.plus}<span>${esc(t('purchases.addRow'))}</span></button>
              </div>

              ${state.poLines
                .map(
                  (line, idx) => `
                    <div class="po-line">
                      <div>
                        <label class="field-label">${esc(t('purchases.product'))}</label>
                        <select class="select" data-po-prod="${idx}" required>
                          <option value="">${esc(t('purchases.selectProduct'))}</option>
                          ${state.products
                            .map(
                              (p) => `<option value="${p.id}" ${String(line.productId) === String(p.id) ? 'selected' : ''}>${esc(p.sku)} · ${esc(p.name)} (${esc(t('purchases.stockPrefix', { qty: p.quantity }))})</option>`
                            )
                            .join('')}
                        </select>
                      </div>
                      <div>
                        <label class="field-label">${esc(t('purchases.qty'))}</label>
                        <input type="number" min="1" step="1" class="input mono tabular" data-po-qty="${idx}" value="${esc(line.quantity)}" required />
                      </div>
                      <div>
                        <label class="field-label">${esc(t('purchases.unitCost'))}</label>
                        <input type="number" min="0" step="0.01" class="input mono tabular" data-po-cost="${idx}" value="${esc(line.unitCost)}" required />
                      </div>
                      <div>
                        <button type="button" class="btn-icon btn-icon--danger" data-po-del="${idx}" ${state.poLines.length <= 1 ? 'disabled' : ''} aria-label="${esc(t('purchases.removeRow'))}">${ICONS.trash}</button>
                      </div>
                    </div>
                  `
                )
                .join('')}
            </div>

            <div>
              <label class="field-label" for="po-notes">${esc(t('purchases.notes'))}</label>
              <input id="po-notes" class="input" value="${esc(state.poNotes)}" placeholder="${esc(t('purchases.notesPlaceholder'))}" />
            </div>

            <button type="submit" class="btn btn-primary btn-full">${esc(t('purchases.submitBtn', { total: fmtCurrency(orderTotal) }))}</button>
          </form>

          <section class="card span-5">
            <div class="section-header">
              <h3 class="section-title">${esc(t('purchases.historyTitle'))}</h3>
              <span class="tabular" style="font-size:12px;color:var(--ink-muted)">${esc(t('purchases.ordersCount', { count: fmtNum(state.purchases.length) }))}</span>
            </div>
            ${
              state.purchases.length === 0
                ? `<div class="empty-state">${esc(t('purchases.empty'))}</div>`
                : `<div class="list-divide" style="max-height:640px;overflow-y:auto">${state.purchases
                    .map(
                      (p) => `
                        <div style="padding:16px 20px" class="stack-sm">
                          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px">
                            <div style="min-width:0">
                              <div class="mono" style="font-size:12px;font-weight:700">${esc(p.referenceNumber)}</div>
                              <div class="row-title truncate">${esc(p.supplierName)}</div>
                              <div class="row-meta">${esc(p.createdByName)} · ${fmtDateTime(p.createdAt)}</div>
                            </div>
                            <div class="mono tabular" style="font-weight:700">${fmtCurrency(p.totalCost)}</div>
                          </div>
                          <div style="border-top:1px solid #f1f5f9;padding-top:8px;font-size:12px;color:var(--ink-secondary)">
                            ${p.items
                              .map(
                                (it) => `<div style="display:flex;justify-content:space-between;gap:8px"><span>+${it.quantity} × ${esc(it.productName)}</span><span class="mono tabular">${fmtCurrency(it.lineTotal)}</span></div>`
                              )
                              .join('')}
                          </div>
                        </div>
                      `
                    )
                    .join('')}</div>`
            }
          </section>
        </div>
      </div>
    `;
  }

  function renderSuppliersListHtml() {
    const q = state.supSearch.trim().toLowerCase();
    const list = state.suppliers.filter(
      (s) =>
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.contactPerson.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q)
    );
    if (list.length === 0) return `<div class="card empty-state">${esc(t('suppliers.empty'))}</div>`;

    return `
      <div class="grid-2">
        ${list
          .map(
            (s) => `
              <div class="card card-pad stack-sm">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px">
                  <div>
                    <h3 class="section-title">${esc(s.name)}</h3>
                    <div class="row-meta">${esc(s.contactPerson || t('suppliers.noContact'))} · ${s.productCount || 0} ${esc(s.productCount === 1 ? t('suppliers.linkedSkuSingular') : t('suppliers.linkedSkuPlural'))}</div>
                  </div>
                  <div style="display:flex;gap:4px">
                    <button type="button" class="btn-icon" data-edit-supplier="${s.id}" aria-label="${esc(t('common.edit'))} ${esc(s.name)}">${ICONS.edit}</button>
                    <button type="button" class="btn-icon btn-icon--danger" data-del-supplier="${s.id}" aria-label="${esc(t('common.delete'))} ${esc(s.name)}">${ICONS.trash}</button>
                  </div>
                </div>
                <div style="font-size:12px;color:var(--ink-secondary)" class="stack-sm">
                  ${s.phone ? `<div class="mono">${esc(s.phone)}</div>` : ''}
                  ${s.email ? `<div>${esc(s.email)}</div>` : ''}
                  ${s.address ? `<div style="color:var(--ink-muted)">${esc(s.address)}</div>` : ''}
                  ${s.notes ? `<div style="color:var(--ink-muted)">${esc(s.notes)}</div>` : ''}
                </div>
              </div>
            `
          )
          .join('')}
      </div>
    `;
  }

  function renderSuppliers() {
    if (isMaster() && !state.selectedCompanyId) return renderNoCompanyPrompt();
    return `
      <div class="stack-md">
        <div class="page-header">
          <div>
            <h2 class="page-title">${esc(t('suppliers.title'))}</h2>
            <p class="page-subtitle">${esc(t('suppliers.subtitle'))}</p>
          </div>
          <button type="button" class="btn btn-primary" data-action="open-add-supplier">${ICONS.plus}<span>${esc(t('suppliers.addBtn'))}</span></button>
        </div>
        ${renderBannerHtml()}
        <div class="card card-pad">
          <div class="input-with-icon">
            <span class="input-icon">${ICONS.search}</span>
            <input id="sup-search-input" type="search" class="input" value="${esc(state.supSearch)}" placeholder="${esc(t('suppliers.searchPlaceholder'))}" />
          </div>
        </div>
        <div id="suppliers-list-container">${renderSuppliersListHtml()}</div>
      </div>
    `;
  }

  function getFilteredUsers() {
    if (!isMaster() || state.usersCompanyFilter === 'all') return state.users;
    if (state.usersCompanyFilter === 'master') return state.users.filter((u) => u.role === 'master_admin' || !u.companyId);
    return state.users.filter((u) => String(u.companyId) === String(state.usersCompanyFilter));
  }

  function renderUsers() {
    const filteredUsers = getFilteredUsers();
    return `
      <div class="stack-lg">
        <div class="page-header">
          <div>
            <h2 class="page-title">${esc(t('users.title'))}</h2>
            <p class="page-subtitle">${esc(isMaster() ? t('users.subtitleMaster') : t('users.subtitleAdmin'))}</p>
          </div>
          <button type="button" class="btn btn-primary" data-action="open-add-user">${ICONS.plus}<span>${esc(t('users.createBtn'))}</span></button>
        </div>

        ${renderBannerHtml()}

        <section class="card">
          <div class="section-header" style="flex-wrap:wrap">
            <div style="display:flex;align-items:center;gap:10px">
              <h3 class="section-title">${esc(t('users.staffAccounts'))}</h3>
              <span class="tabular" style="font-size:12px;color:var(--ink-muted)">${esc(t('users.accountsCount', { count: fmtNum(filteredUsers.length) }))}</span>
            </div>
            ${
              isMaster()
                ? `<select id="users-company-filter" class="company-select" aria-label="${esc(t('users.filterLabel'))}">
                    <option value="all" ${state.usersCompanyFilter === 'all' ? 'selected' : ''}>${esc(t('users.filterAll', { count: fmtNum(state.users.length) }))}</option>
                    <option value="master" ${state.usersCompanyFilter === 'master' ? 'selected' : ''}>${esc(t('users.filterMaster'))}</option>
                    ${state.companies.map((c) => `<option value="${c.id}" ${String(state.usersCompanyFilter) === String(c.id) ? 'selected' : ''}>${esc(c.name)} (${esc(c.code)})</option>`).join('')}
                  </select>`
                : ''
            }
          </div>
          ${
            filteredUsers.length === 0
              ? `<div class="empty-state">${esc(t('users.empty'))}</div>`
              : `<div class="list-divide">
                  ${filteredUsers
                    .map((u) => {
                      const self = state.user && u.id === state.user.id;
                      const compDisplay = u.role === 'master_admin' ? t('users.platformWide') : (u.companyName ? `${u.companyName} (${u.companyCode})` : t('users.unassigned'));
                      return `
                        <div class="list-row">
                          <div style="min-width:0">
                            <div class="row-title">${esc(u.fullName)} ${self ? `<span class="text-blue" style="font-size:12px">${esc(t('users.you'))}</span>` : ''}</div>
                            <div class="row-meta">
                              <span class="mono">@${esc(u.username)}</span><span>·</span>
                              <span style="font-weight:600;color:var(--ink-primary)">${esc(roleLabel(u.role))}</span><span>·</span>
                              <span class="${u.active ? 'text-ok' : 'text-danger'}" style="font-weight:600">${esc(u.active ? t('common.active') : t('common.inactive'))}</span>
                              ${isMaster() ? `<span>·</span><span>${esc(compDisplay)}</span>` : ''}
                            </div>
                            <div style="font-size:11px;color:var(--ink-muted);margin-top:2px">${esc(u.email || t('users.noEmail'))} · ${esc(t('users.addedPrefix', { date: fmtDateTime(u.createdAt) }))}</div>
                          </div>
                          <div style="display:flex;gap:4px;flex-shrink:0">
                            <button type="button" class="btn-icon" data-edit-user="${u.id}" aria-label="${esc(t('common.edit'))} ${esc(u.username)}">${ICONS.edit}</button>
                            ${!self ? `<button type="button" class="btn-icon btn-icon--danger" data-del-user="${u.id}" aria-label="${esc(t('common.delete'))} ${esc(u.username)}">${ICONS.trash}</button>` : ''}
                          </div>
                        </div>
                      `;
                    })
                    .join('')}
                </div>`
          }
        </section>
      </div>
    `;
  }

  function renderHistoryContentHtml() {
    const q = state.histSearch.trim().toLowerCase();
    if (!isMaster() || state.histTab === 'movements') {
      const list = state.movements.filter((m) => {
        if (state.histType !== 'all' && m.movementType !== state.histType) return false;
        if (!q) return true;
        return (
          m.productName.toLowerCase().includes(q) ||
          m.sku.toLowerCase().includes(q) ||
          m.reference.toLowerCase().includes(q) ||
          m.userName.toLowerCase().includes(q)
        );
      });
      if (list.length === 0) return `<div class="card empty-state">${esc(t('history.emptyMovements'))}</div>`;

      return `
        <div class="card">
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>${esc(t('history.colTimestamp'))}</th>
                  <th>${esc(t('history.colProduct'))}</th>
                  <th>${esc(t('history.colType'))}</th>
                  <th class="text-right">${esc(t('history.colChange'))}</th>
                  <th class="text-right">${esc(t('history.colBalance'))}</th>
                  <th>${esc(t('history.colRefNote'))}</th>
                  <th>${esc(t('history.colStaff'))}</th>
                </tr>
              </thead>
              <tbody>
                ${list
                  .map((m) => {
                    const pos = m.quantityChange >= 0;
                    return `
                      <tr>
                        <td class="mono tabular" style="font-size:12px;color:var(--ink-muted);white-space:nowrap">${fmtDateTime(m.createdAt)}</td>
                        <td><div style="font-weight:600">${esc(m.productName)}</div><div class="mono" style="font-size:11px;color:var(--ink-muted)">${esc(m.sku)}</div></td>
                        <td>${esc(movementTypeLabel(m.movementType))}</td>
                        <td class="text-right mono tabular ${pos ? 'text-ok' : 'text-danger'}" style="font-weight:700">${pos ? '+' + m.quantityChange : m.quantityChange}</td>
                        <td class="text-right mono tabular" style="white-space:nowrap">${m.previousQty} → <strong>${m.newQty}</strong></td>
                        <td><div class="mono" style="font-size:12px">${esc(m.reference || '—')}</div><div style="font-size:12px;color:var(--ink-muted)">${esc(m.note)}</div></td>
                        <td style="white-space:nowrap">${esc(m.userName)}</td>
                      </tr>
                    `;
                  })
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    const acts = state.activities.filter(
      (a) =>
        !q ||
        a.userName.toLowerCase().includes(q) ||
        a.action.toLowerCase().includes(q) ||
        a.details.toLowerCase().includes(q)
    );
    if (acts.length === 0) return `<div class="card empty-state">${esc(t('history.emptyActivities'))}</div>`;

    return `
      <div class="card list-divide">
        ${acts
          .map(
            (a) => `
              <div class="list-row">
                <div style="min-width:0">
                  <div class="row-title">${esc(a.action)} ${a.entityId ? `<span class="mono" style="font-size:12px;color:var(--ink-muted)">#${esc(a.entityId)}</span>` : ''}</div>
                  <div style="font-size:12px;color:var(--ink-secondary);margin-top:2px">${esc(a.details)}</div>
                </div>
                <div class="text-right" style="flex-shrink:0">
                  <div style="font-size:12px;font-weight:600">${esc(a.userName)} · ${esc(roleLabel(a.userRole))}</div>
                  <div class="mono tabular" style="font-size:11px;color:var(--ink-muted)">${fmtDateTime(a.createdAt)}</div>
                </div>
              </div>
            `
          )
          .join('')}
      </div>
    `;
  }

  function renderHistory() {
    if (isMaster() && !state.selectedCompanyId) return renderNoCompanyPrompt();
    const showActivitiesTab = isMaster();
    const activeTab = showActivitiesTab ? state.histTab : 'movements';
    return `
      <div class="stack-md">
        <div>
          <h2 class="page-title">${esc(showActivitiesTab ? t('history.title') : t('history.titleMovements'))}</h2>
          <p class="page-subtitle">${esc(showActivitiesTab ? t('history.subtitle') : t('history.subtitleMovements'))}</p>
        </div>

        ${renderBannerHtml()}

        <div class="card card-pad stack-sm">
          <div class="form-grid-2" style="align-items:center">
            ${
              showActivitiesTab
                ? `<div class="segmented">
                    <button type="button" class="seg-btn ${activeTab === 'movements' ? 'is-active' : ''}" data-hist-tab="movements">${esc(t('history.tabMovements', { count: fmtNum(state.movements.length) }))}</button>
                    <button type="button" class="seg-btn ${activeTab === 'activities' ? 'is-active' : ''}" data-hist-tab="activities">${esc(t('history.tabActivities', { count: fmtNum(state.activities.length) }))}</button>
                  </div>`
                : `<div class="section-title" style="font-size:14px">${esc(t('history.tabMovements', { count: fmtNum(state.movements.length) }))}</div>`
            }
            <div class="input-with-icon">
              <span class="input-icon">${ICONS.search}</span>
              <input id="hist-search-input" type="search" class="input" value="${esc(state.histSearch)}" placeholder="${esc(t('history.searchPlaceholder'))}" />
            </div>
          </div>

          ${
            activeTab === 'movements'
              ? `<div><div class="segmented">
                  ${[
                    { id: 'all', label: t('history.typeAll') },
                    { id: 'sale', label: t('history.typeSales') },
                    { id: 'purchase', label: t('history.typePurchases') },
                    { id: 'adjustment', label: t('history.typeAdjustments') },
                    { id: 'initial', label: t('history.typeOpening') },
                  ]
                    .map((btn) => `<button type="button" class="seg-btn ${state.histType === btn.id ? 'is-active' : ''}" data-hist-type="${btn.id}">${esc(btn.label)}</button>`)
                    .join('')}
                </div></div>`
              : ''
          }
        </div>

        <div id="history-content-container">${renderHistoryContentHtml()}</div>
      </div>
    `;
  }

  function renderBackup() {
    if (isMaster() && !state.selectedCompanyId) return renderNoCompanyPrompt();
    const comp = getActiveCompany();
    const compName = comp ? comp.name : t('backup.thisCompany');
    const compCodeOrName = comp ? (comp.code || comp.name) : t('backup.thisCompany');
    return `
      <div class="stack-lg">
        <div>
          <h2 class="page-title">${esc(t('backup.title'))}</h2>
          <p class="page-subtitle">${esc(t('backup.subtitle', { company: compName }))}</p>
        </div>

        ${renderBannerHtml()}

        <div class="grid-2">
          <section class="card card-pad stack-md">
            <div>
              <h3 class="section-title">${esc(t('backup.exportTitle'))}</h3>
              <p class="page-subtitle" style="margin-top:4px">${esc(t('backup.exportSub', { company: compCodeOrName }))}</p>
            </div>

            <button type="button" class="btn btn-primary btn-full" style="justify-content:space-between;min-height:54px" data-action="export-json">
              <span><strong>${esc(t('backup.downloadJson'))}</strong><br><span style="font-size:12px;font-weight:400;opacity:0.8">${esc(t('backup.downloadJsonSub'))}</span></span>
              ${ICONS.download}
            </button>

            <button type="button" class="btn btn-secondary btn-full" style="justify-content:space-between;min-height:54px" data-action="export-sql">
              <span><strong>${esc(t('backup.downloadSql'))}</strong><br><span style="font-size:12px;font-weight:400;color:var(--ink-muted)">${esc(t('backup.downloadSqlSub'))}</span></span>
              ${ICONS.download}
            </button>
          </section>

          <section class="card card-pad stack-md">
            <div>
              <h3 class="section-title">${esc(t('backup.restoreTitle'))}</h3>
              <p class="page-subtitle" style="margin-top:4px">${esc(t('backup.restoreSub', { company: compName }))}</p>
            </div>

            <div class="dropzone stack-sm">
              <div style="color:var(--ink-muted)">${ICONS.upload}</div>
              <div>
                <input id="backup-file-input" type="file" accept=".json,application/json" class="hidden" />
                <label for="backup-file-input" class="btn btn-secondary">${esc(t('backup.chooseFile'))}</label>
              </div>
              ${state.backupFileName ? `<div class="mono" style="font-size:12px;color:var(--ink-secondary)">${esc(state.backupFileName)}</div>` : ''}
            </div>

            ${
              state.backupPreview
                ? `
                  <div class="banner banner--warn" style="flex-direction:column;align-items:stretch">
                    <div style="font-size:12px">
                      <strong>${esc(t('backup.readyTitle', { company: compName }))}</strong><br>
                      ${esc(t('backup.exportedMeta', { date: fmtDateTime(state.backupPreview.exportedAt), user: state.backupPreview.exportedBy || t('role.administrator') }))}<br>
                      <span class="mono tabular">${esc(t('backup.previewCounts', { products: fmtNum(state.backupPreview.data.products.length), suppliers: fmtNum(state.backupPreview.data.suppliers.length), sales: fmtNum((state.backupPreview.data.sales || []).length) }))}</span>
                    </div>
                    <div style="display:flex;gap:8px;margin-top:8px">
                      <button type="button" class="btn btn-primary" style="flex:1" data-action="confirm-restore">${esc(t('backup.confirmRestore'))}</button>
                      <button type="button" class="btn btn-secondary" data-action="cancel-restore">${esc(t('common.cancel'))}</button>
                    </div>
                  </div>
                `
                : ''
            }
          </section>
        </div>
      </div>
    `;
  }

  function renderModalHtml() {
    if (!state.modal) return '';
    const { type, payload } = state.modal;

    if (type === 'company-form') {
      const c = payload;
      return `
        <div class="modal-backdrop" data-close-backdrop="1">
          <div class="modal-panel">
            <div class="modal-header">
              <h3 class="section-title">${esc(c ? t('modal.editCompany') : t('modal.createCompany'))}</h3>
              <button type="button" class="btn-icon" data-action="close-modal" aria-label="${esc(t('common.close'))}">${ICONS.close}</button>
            </div>
            <form id="company-modal-form" class="modal-body stack-md">
              <div class="form-grid-2">
                <div><label class="field-label">${esc(t('modal.companyName'))}</label><input name="name" class="input" required value="${esc(c ? c.name : '')}" placeholder="Acme Retail Corp" /></div>
                <div><label class="field-label">${esc(t('modal.companyCode'))}</label><input name="code" class="input mono" style="text-transform:uppercase" required value="${esc(c ? c.code : '')}" placeholder="ACME" /></div>
              </div>
              <div class="form-grid-2">
                <div><label class="field-label">${esc(t('modal.contactEmail'))}</label><input name="email" type="email" class="input" value="${esc(c ? c.email : '')}" placeholder="ops@company.com" /></div>
                <div><label class="field-label">${esc(t('modal.phone'))}</label><input name="phone" class="input" value="${esc(c ? c.phone : '')}" /></div>
              </div>
              <div><label class="field-label">${esc(t('modal.address'))}</label><input name="address" class="input" value="${esc(c ? c.address : '')}" /></div>
              ${
                c
                  ? `<label style="display:flex;align-items:center;gap:10px;min-height:44px;font-size:14px"><input type="checkbox" name="active" ${c.active ? 'checked' : ''} style="width:18px;height:18px" /><span>${esc(t('modal.companyActive'))}</span></label>`
                  : `<div style="border-top:1px solid var(--border-color);padding-top:14px" class="stack-sm">
                      <div class="kpi-label">${esc(t('modal.initialAdmin'))}</div>
                      <div class="form-grid-2">
                        <div><label class="field-label">${esc(t('modal.adminFullName'))}</label><input name="adminFullName" class="input" placeholder="Jane Smith" /></div>
                        <div><label class="field-label">${esc(t('modal.adminUsername'))}</label><input name="adminUsername" class="input mono" placeholder="janeadmin" /></div>
                      </div>
                      <div><label class="field-label">${esc(t('modal.adminPassword'))}</label><input name="adminPassword" type="password" minlength="4" class="input" placeholder="${esc(t('modal.min4Chars'))}" /></div>
                    </div>`
              }
              <div class="modal-footer">
                <button type="button" class="btn btn-secondary" data-action="close-modal">${esc(t('common.cancel'))}</button>
                <button type="submit" class="btn btn-primary">${esc(c ? t('modal.saveCompany') : t('modal.createCompanyBtn'))}</button>
              </div>
            </form>
          </div>
        </div>
      `;
    }

    if (type === 'product-form') {
      const p = payload;
      return `
        <div class="modal-backdrop" data-close-backdrop="1">
          <div class="modal-panel">
            <div class="modal-header">
              <h3 class="section-title">${esc(p ? t('modal.editProduct') : t('modal.addProduct'))}</h3>
              <button type="button" class="btn-icon" data-action="close-modal" aria-label="${esc(t('common.close'))}">${ICONS.close}</button>
            </div>
            <form id="product-modal-form" class="modal-body stack-md">
              <div class="form-grid-2">
                <div><label class="field-label">${esc(t('modal.sku'))}</label><input name="sku" class="input mono" style="text-transform:uppercase" required value="${esc(p ? p.sku : '')}" placeholder="ELC-1099" /></div>
                <div><label class="field-label">${esc(t('modal.category'))}</label><input name="category" class="input" value="${esc(p ? p.category : 'General')}" /></div>
              </div>
              <div><label class="field-label">${esc(t('modal.productName'))}</label><input name="name" class="input" required value="${esc(p ? p.name : '')}" /></div>
              <div class="form-grid-4">
                <div><label class="field-label">${esc(t('modal.cost'))}</label><input name="costPrice" type="number" min="0" step="0.01" class="input mono tabular" required value="${p ? Number(p.costPrice).toFixed(2) : '0.00'}" /></div>
                <div><label class="field-label">${esc(t('modal.salePrice'))}</label><input name="salePrice" type="number" min="0" step="0.01" class="input mono tabular" required value="${p ? Number(p.salePrice).toFixed(2) : '0.00'}" /></div>
                <div><label class="field-label">${esc(t('modal.stockQty'))}</label><input name="quantity" type="number" min="0" step="1" class="input mono tabular" required value="${p ? p.quantity : 0}" /></div>
                <div><label class="field-label">${esc(t('modal.minAlert'))}</label><input name="minStock" type="number" min="0" step="1" class="input mono tabular" required value="${p ? p.minStock : 5}" /></div>
              </div>
              <div class="form-grid-2">
                <div><label class="field-label">${esc(t('modal.unit'))}</label><input name="unit" class="input" value="${esc(p ? p.unit : 'unit')}" /></div>
                <div>
                  <label class="field-label">${esc(t('modal.primarySupplier'))}</label>
                  <select name="supplierId" class="select">
                    <option value="">${esc(t('modal.noneAssigned'))}</option>
                    ${state.suppliers.map((s) => `<option value="${s.id}" ${p && String(p.supplierId) === String(s.id) ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
                  </select>
                </div>
              </div>
              ${p ? `<div><label class="field-label">${esc(t('modal.adjustmentNote'))}</label><input name="adjustmentNote" class="input" placeholder="${esc(t('modal.adjustmentPlaceholder'))}" /></div>` : ''}
              <div class="modal-footer">
                <button type="button" class="btn btn-secondary" data-action="close-modal">${esc(t('common.cancel'))}</button>
                <button type="submit" class="btn btn-primary">${esc(p ? t('common.saveChanges') : t('modal.createProduct'))}</button>
              </div>
            </form>
          </div>
        </div>
      `;
    }

    if (type === 'supplier-form') {
      const s = payload;
      return `
        <div class="modal-backdrop" data-close-backdrop="1">
          <div class="modal-panel">
            <div class="modal-header">
              <h3 class="section-title">${esc(s ? t('modal.editSupplier') : t('modal.addSupplier'))}</h3>
              <button type="button" class="btn-icon" data-action="close-modal" aria-label="${esc(t('common.close'))}">${ICONS.close}</button>
            </div>
            <form id="supplier-modal-form" class="modal-body stack-md">
              <div><label class="field-label">${esc(t('modal.supplierName'))}</label><input name="name" class="input" required value="${esc(s ? s.name : '')}" /></div>
              <div class="form-grid-2">
                <div><label class="field-label">${esc(t('modal.contactPerson'))}</label><input name="contactPerson" class="input" value="${esc(s ? s.contactPerson : '')}" /></div>
                <div><label class="field-label">${esc(t('modal.phone'))}</label><input name="phone" class="input" value="${esc(s ? s.phone : '')}" /></div>
              </div>
              <div><label class="field-label">${esc(t('modal.email'))}</label><input name="email" type="email" class="input" value="${esc(s ? s.email : '')}" /></div>
              <div><label class="field-label">${esc(t('modal.address'))}</label><input name="address" class="input" value="${esc(s ? s.address : '')}" /></div>
              <div><label class="field-label">${esc(t('modal.notesTerms'))}</label><textarea name="notes" class="textarea">${esc(s ? s.notes : '')}</textarea></div>
              <div class="modal-footer">
                <button type="button" class="btn btn-secondary" data-action="close-modal">${esc(t('common.cancel'))}</button>
                <button type="submit" class="btn btn-primary">${esc(s ? t('common.saveChanges') : t('modal.createSupplier'))}</button>
              </div>
            </form>
          </div>
        </div>
      `;
    }

    if (type === 'user-form') {
      const u = payload;
      const isSelf = u && state.user && u.id === state.user.id;
      const selectedRole = u ? u.role : 'cashier';
      const selectedCid = u ? u.companyId : state.selectedCompanyId;
      return `
        <div class="modal-backdrop" data-close-backdrop="1">
          <div class="modal-panel">
            <div class="modal-header">
              <h3 class="section-title">${esc(u ? t('modal.editAccount') : t('modal.createAccount'))}</h3>
              <button type="button" class="btn-icon" data-action="close-modal" aria-label="${esc(t('common.close'))}">${ICONS.close}</button>
            </div>
            <form id="user-modal-form" class="modal-body stack-md">
              <div><label class="field-label">${esc(t('modal.username'))}</label><input name="username" class="input mono" required ${u ? 'disabled' : ''} value="${esc(u ? u.username : '')}" placeholder="jdoe" /></div>
              <div><label class="field-label">${esc(t('modal.fullName'))}</label><input name="fullName" class="input" required value="${esc(u ? u.fullName : '')}" /></div>
              <div><label class="field-label">${esc(t('modal.email'))}</label><input name="email" type="email" class="input" value="${esc(u ? u.email : '')}" /></div>
              <div>
                <label class="field-label">${esc(t('modal.role'))}</label>
                <select id="user-modal-role" name="role" class="select" ${isSelf ? 'disabled' : ''}>
                  <option value="cashier" ${selectedRole === 'cashier' ? 'selected' : ''}>${esc(t('role.cashier'))}</option>
                  <option value="administrator" ${selectedRole === 'administrator' ? 'selected' : ''}>${esc(t('role.administrator'))}</option>
                  ${isMaster() ? `<option value="master_admin" ${selectedRole === 'master_admin' ? 'selected' : ''}>${esc(t('modal.roleMasterFull'))}</option>` : ''}
                </select>
              </div>
              ${
                isMaster()
                  ? `<div id="user-modal-company-wrap" class="${selectedRole === 'master_admin' ? 'hidden' : ''}">
                      <label class="field-label">${esc(t('modal.assignedCompany'))}</label>
                      <select id="user-modal-company" name="companyId" class="select" ${selectedRole === 'master_admin' ? 'disabled' : ''}>
                        ${state.companies.map((c) => `<option value="${c.id}" ${Number(selectedCid) === Number(c.id) ? 'selected' : ''}>${esc(c.name)} (${esc(c.code)})</option>`).join('')}
                      </select>
                    </div>`
                  : ''
              }
              <div>
                <label class="field-label">${esc(u ? t('modal.resetPassword') : t('modal.passwordRequired'))}</label>
                <input name="password" type="password" class="input" ${u ? '' : 'required minlength="4"'} placeholder="${esc(u ? t('modal.leaveBlank') : t('modal.min4Chars'))}" />
              </div>
              ${
                u && !isSelf
                  ? `<label style="display:flex;align-items:center;gap:10px;min-height:44px;font-size:14px"><input type="checkbox" name="active" ${u.active ? 'checked' : ''} style="width:18px;height:18px" /><span>${esc(t('modal.accountActive'))}</span></label>`
                  : ''
              }
              <div class="modal-footer">
                <button type="button" class="btn btn-secondary" data-action="close-modal">${esc(t('common.cancel'))}</button>
                <button type="submit" class="btn btn-primary">${esc(u ? t('common.saveChanges') : t('modal.createAccount'))}</button>
              </div>
            </form>
          </div>
        </div>
      `;
    }

    if (type === 'invoice') {
      const inv = payload;
      const comp = getActiveCompany();
      return `
        <div class="modal-backdrop" data-close-backdrop="1">
          <div class="modal-panel">
            <div class="modal-header no-print">
              <h3 class="section-title">${esc(t('modal.invoiceReceipt'))}</h3>
              <div style="display:flex;gap:8px;align-items:center">
                <button type="button" class="btn btn-primary btn-sm" data-action="print-invoice">${ICONS.print}<span>${esc(t('common.print'))}</span></button>
                <button type="button" class="btn-icon" data-action="close-modal" aria-label="${esc(t('common.close'))}">${ICONS.close}</button>
              </div>
            </div>
            <div class="modal-body print-area stack-md">
              <div style="display:flex;justify-content:space-between;border-bottom:1px solid var(--border-color);padding-bottom:14px">
                <div>
                  <div class="brand-title">${comp ? esc(comp.name) : esc(t('app.brand'))}</div>
                  <div style="font-size:12px;color:var(--ink-muted)">${comp && comp.code ? `${esc(comp.code)} · ` : ''}${esc(t('modal.salesInvoice'))}</div>
                </div>
                <div class="text-right"><div class="mono" style="font-weight:700">${esc(inv.invoiceNumber)}</div><div style="font-size:12px;color:var(--ink-muted)">${fmtDateTime(inv.createdAt)}</div></div>
              </div>
              <div class="form-grid-2" style="font-size:12px">
                <div><div style="color:var(--ink-muted)">${esc(t('modal.customer'))}</div><strong>${esc(inv.customerName)}</strong>${inv.customerPhone ? `<div>${esc(inv.customerPhone)}</div>` : ''}</div>
                <div class="text-right"><div style="color:var(--ink-muted)">${esc(t('modal.servedBy'))}</div><strong>${esc(inv.createdByName)}</strong><div>${esc(t('modal.paidVia', { method: paymentMethodLabel(inv.paymentMethod) }))}</div></div>
              </div>
              <table class="data-table">
                <thead><tr><th>${esc(t('modal.colItem'))}</th><th class="text-right">${esc(t('modal.colQty'))}</th><th class="text-right">${esc(t('modal.colPrice'))}</th><th class="text-right">${esc(t('modal.colTotal'))}</th></tr></thead>
                <tbody>
                  ${inv.items
                    .map(
                      (it) => `<tr><td><strong>${esc(it.productName)}</strong><div class="mono" style="font-size:11px;color:var(--ink-muted)">${esc(it.sku)}</div></td><td class="text-right mono tabular">${it.quantity}</td><td class="text-right mono tabular">${fmtCurrency(it.unitPrice)}</td><td class="text-right mono tabular"><strong>${fmtCurrency(it.lineTotal)}</strong></td></tr>`
                    )
                    .join('')}
                </tbody>
              </table>
              <div class="totals-box" style="font-size:13px">
                <div class="totals-row"><span>${esc(t('sales.subtotal'))}</span><span class="mono tabular">${fmtCurrency(inv.subtotal)}</span></div>
                ${inv.discount > 0 ? `<div class="totals-row"><span>${esc(t('sales.discount').replace(' ($)', ''))}</span><span class="mono tabular">-${fmtCurrency(inv.discount)}</span></div>` : ''}
                <div class="totals-row totals-row--grand"><span>${esc(t('modal.totalPaid'))}</span><span class="mono tabular">${fmtCurrency(inv.total)}</span></div>
              </div>
            </div>
          </div>
        </div>
      `;
    }

    if (type === 'confirm-delete') {
      return `
        <div class="modal-backdrop" data-close-backdrop="1">
          <div class="modal-panel modal-panel--sm card-pad stack-md">
            <h3 class="section-title">${esc(payload.title)}</h3>
            <p style="font-size:14px;color:var(--ink-secondary)">${esc(payload.message)}</p>
            <div class="modal-footer">
              <button type="button" class="btn btn-secondary" data-action="close-modal">${esc(t('common.cancel'))}</button>
              <button type="button" class="btn btn-danger" data-action="confirm-delete">${esc(t('common.delete'))}</button>
            </div>
          </div>
        </div>
      `;
    }
    return '';
  }

  function renderMoreSheetHtml(primaryIds) {
    if (!state.moreOpen) return '';
    const secondary = NAV_ITEMS.filter(
      (n) => canSeeNavItem(n) && !primaryIds.includes(n.id)
    );
    const comp = getActiveCompany();
    return `
      <div class="modal-backdrop" data-close-more="1">
        <div class="modal-panel">
          <div class="sheet-handle"></div>
          <div class="modal-header">
            <div>
              <div style="font-weight:700">${esc(state.user.fullName)}</div>
              <div class="role-label">${esc(roleLabel(state.user.role))} · @${esc(state.user.username)}${comp ? ` · ${esc(comp.code || comp.name)}` : ''}</div>
            </div>
            <button type="button" class="btn-icon" data-action="close-more" aria-label="${esc(t('common.close'))}">${ICONS.close}</button>
          </div>
          <div class="modal-body stack-sm">
            ${secondary
              .map(
                (item) => `
                  <button type="button" class="btn ${state.section === item.id ? 'btn-primary' : 'btn-secondary'} btn-full" style="justify-content:flex-start" data-nav="${item.id}">
                    ${ICONS[item.icon]}<span>${esc(t(item.labelKey))}</span>
                  </button>
                `
              )
              .join('')}
            <div style="margin-top:8px;padding-top:10px;border-top:1px solid var(--border-color)">
              <div class="field-label">${esc(t('app.language'))}</div>
              <div class="segmented segmented--full">
                ${SUPPORTED_LANGS.map(
                  (l) => `<button type="button" class="seg-btn ${state.lang === l.code ? 'is-active' : ''}" data-set-lang="${l.code}">${esc(l.label)}</button>`
                ).join('')}
              </div>
            </div>
            <button type="button" class="btn btn-danger-outline btn-full" style="justify-content:flex-start;margin-top:8px" data-action="logout">
              ${ICONS.logout}<span>${esc(t('nav.signOut'))}</span>
            </button>
          </div>
        </div>
      </div>
    `;
  }

  function renderApp() {
    const visibleItems = NAV_ITEMS.filter((n) => canSeeNavItem(n));
    const currentConfig = NAV_ITEMS.find((n) => n.id === state.section) || visibleItems[0];
    const primaryIds = isMaster() ? ['companies', 'dashboard', 'sales'] : ['dashboard', 'inventory', 'sales'];
    const primaryMobile = visibleItems.filter((n) => primaryIds.includes(n.id));
    const secondaryActive = visibleItems.some(
      (n) => !primaryIds.includes(n.id) && n.id === state.section
    );
    const activeCompany = getActiveCompany();

    let mainHtml = '';
    if (state.section === 'companies' && isMaster()) mainHtml = renderCompanies();
    else if (state.section === 'dashboard') mainHtml = renderDashboard();
    else if (state.section === 'inventory') mainHtml = renderInventory();
    else if (state.section === 'sales') mainHtml = renderSales();
    else if (state.section === 'purchases') mainHtml = renderPurchases();
    else if (state.section === 'suppliers') mainHtml = renderSuppliers();
    else if (state.section === 'users') mainHtml = renderUsers();
    else if (state.section === 'history') mainHtml = renderHistory();
    else if (state.section === 'backup') mainHtml = renderBackup();

    const companyOptionsHtml = state.companies
      .map(
        (c) =>
          `<option value="${c.id}" ${Number(state.selectedCompanyId) === Number(c.id) ? 'selected' : ''}>${esc(c.name)} (${esc(c.code)})${c.active ? '' : ` [${esc(t('common.suspended'))}]`}</option>`
      )
      .join('');

    const mobileLangSelectHtml = `
      <select id="mobile-lang-select" class="lang-select lang-select--compact" aria-label="${esc(t('app.switchLanguage'))}">
        ${SUPPORTED_LANGS.map(
          (l) => `<option value="${l.code}" ${state.lang === l.code ? 'selected' : ''}>${esc(l.short)}</option>`
        ).join('')}
      </select>
    `;

    return `
      <div class="app-shell">
        <aside class="sidebar no-print">
          <div class="sidebar-header">
            <div class="brand-mark brand-mark--sm">SL</div>
            <span class="brand-title" style="font-size:16px">${esc(t('app.brand'))}</span>
          </div>
          ${
            activeCompany
              ? `<div class="sidebar-company">
                  <div class="sidebar-company-label">${esc(isMaster() ? t('nav.inspectingCompany') : t('nav.companyWorkspace'))}</div>
                  <div class="sidebar-company-name truncate">${esc(activeCompany.name)}</div>
                  ${activeCompany.code ? `<div class="sidebar-company-code">${esc(activeCompany.code)}</div>` : ''}
                </div>`
              : ''
          }
          <nav class="sidebar-nav" aria-label="Primary navigation">
            ${visibleItems
              .map(
                (item) => `
                  <button type="button" class="sidebar-link ${state.section === item.id ? 'is-active' : ''}" data-nav="${item.id}">
                    ${ICONS[item.icon]}<span>${esc(t(item.labelKey))}</span>
                  </button>
                `
              )
              .join('')}
          </nav>
          <div class="sidebar-footer">
            <div class="sidebar-user-name truncate">${esc(state.user.fullName)}</div>
            <div class="sidebar-user-meta">${esc(roleLabel(state.user.role))} · <span class="mono">@${esc(state.user.username)}</span></div>
            <button type="button" class="btn btn-secondary btn-sm btn-full" data-action="logout">${ICONS.logout}<span>${esc(t('nav.signOut'))}</span></button>
          </div>
        </aside>

        <div class="main-col">
          <header class="topbar-desktop no-print">
            <div class="topbar-breadcrumb">
              <span class="truncate" style="color:var(--ink-muted)">${activeCompany ? esc(activeCompany.name) : esc(t('nav.platform'))}</span>
              <span style="color:var(--border-strong)">/</span>
              <strong class="font-display">${esc(t(currentConfig.labelKey))}</strong>
            </div>
            <div class="topbar-actions">
              ${
                isMaster() && state.companies.length > 0
                  ? `<select id="topbar-company-select" class="company-select" aria-label="${esc(t('nav.switchCompany'))}">${companyOptionsHtml}</select>`
                  : ''
              }
              ${renderLangSelectHtml('topbar-lang-select', 'lang-select--compact')}
              <span style="font-size:12px;color:var(--ink-muted)">${esc(state.user.fullName)} · <strong style="color:var(--ink-primary)">${esc(roleLabel(state.user.role))}</strong></span>
              ${state.section !== 'sales' && (!isMaster() || state.selectedCompanyId) ? `<button type="button" class="btn btn-blue btn-sm" data-nav="sales">${ICONS.plus}<span>${esc(t('nav.newSale'))}</span></button>` : ''}
            </div>
          </header>

          <header class="topbar-mobile no-print">
            <div class="topbar-mobile-left">
              <div class="brand-mark brand-mark--sm">SL</div>
              <span class="topbar-mobile-title truncate">${esc(t(currentConfig.labelKey))}</span>
            </div>
            <div class="topbar-mobile-right">
              ${mobileLangSelectHtml}
              <span class="role-label">${esc(roleLabel(state.user.role))}</span>
              <button type="button" class="btn-icon" data-action="logout" aria-label="${esc(t('nav.signOut'))}">${ICONS.logout}</button>
            </div>
          </header>

          ${
            isMaster() && state.companies.length > 0
              ? `<div class="mobile-company-bar no-print">
                  <span style="font-size:12px;font-weight:600;color:var(--ink-muted);white-space:nowrap">${esc(t('nav.companyLabel'))}</span>
                  <select id="mobile-company-select" class="company-select" aria-label="${esc(t('nav.switchCompany'))}">${companyOptionsHtml}</select>
                </div>`
              : activeCompany
              ? `<div class="mobile-company-bar no-print">
                  <span style="font-size:12px;font-weight:600;color:var(--ink-primary)" class="truncate">${esc(activeCompany.name)}</span>
                  <span class="mono" style="font-size:11px;color:var(--ink-muted)">${esc(activeCompany.code)}</span>
                </div>`
              : ''
          }

          <main class="main-viewport">${mainHtml}</main>
        </div>

        <nav class="bottom-nav no-print" aria-label="Mobile navigation">
          ${primaryMobile
            .map(
              (item) => `
                <button type="button" class="bottom-nav-btn ${state.section === item.id ? 'is-active' : ''}" data-nav="${item.id}">
                  ${ICONS[item.icon]}<span>${esc(t(item.shortLabelKey))}</span>
                </button>
              `
            )
            .join('')}
          <button type="button" class="bottom-nav-btn ${secondaryActive || state.moreOpen ? 'is-active' : ''}" data-action="open-more">
            ${ICONS.menu}<span>${esc(t('nav.more'))}</span>
          </button>
        </nav>

        ${renderMoreSheetHtml(primaryIds)}
        ${renderModalHtml()}
      </div>
    `;
  }

  function render() {
    const root = document.getElementById('app');
    if (!root) return;
    root.innerHTML = state.user ? renderApp() : renderLogin();
  }

  async function switchCompanyContext(companyId) {
    state.selectedCompanyId = Number(companyId);
    setStoredCompanyId(state.selectedCompanyId);
    state.cart = [];
    state.poSupplierId = '';
    state.poLines = [{ productId: '', quantity: '10', unitCost: '0.00' }];
    state.backupPreview = null;
    state.backupFileName = '';
    await loadSectionData(state.section);
  }

  // Event delegation across entire app
  document.addEventListener('click', async (e) => {
    const target = e.target;
    if (!(target instanceof Element)) return;

    if (target.dataset.closeBackdrop) {
      state.modal = null;
      render();
      return;
    }
    if (target.dataset.closeMore) {
      state.moreOpen = false;
      render();
      return;
    }

    const demoBtn = target.closest('[data-demo]');
    if (demoBtn) {
      const key = demoBtn.dataset.demo;
      const u = document.getElementById('login-username');
      const p = document.getElementById('login-password');
      if (u && p) {
        if (key === 'master') { u.value = 'master'; p.value = 'master123'; }
        else if (key === 'apex-admin') { u.value = 'admin'; p.value = 'admin123'; }
        else if (key === 'apex-cashier') { u.value = 'cashier'; p.value = 'cashier123'; }
        else if (key === 'blue-admin') { u.value = 'blueadmin'; p.value = 'blue123'; }
      }
      return;
    }

    if (target.closest('#toggle-pw-btn')) {
      const p = document.getElementById('login-password');
      const btn = document.getElementById('toggle-pw-btn');
      if (p && btn) {
        const show = p.type === 'password';
        p.type = show ? 'text' : 'password';
        btn.textContent = show ? t('common.hide') : t('common.show');
        btn.setAttribute('aria-label', show ? t('login.hidePassword') : t('login.showPassword'));
      }
      return;
    }

    const langBtn = target.closest('[data-set-lang]');
    if (langBtn) {
      setLanguage(langBtn.dataset.setLang);
      return;
    }

    const navEl = target.closest('[data-nav]');
    if (navEl) {
      await navigate(navEl.dataset.nav);
      return;
    }

    const actionEl = target.closest('[data-action]');
    if (actionEl) {
      const act = actionEl.dataset.action;
      if (act === 'dismiss-banner') { setBanner(null, ''); render(); }
      else if (act === 'refresh-section') { await loadSectionData(state.section); }
      else if (act === 'open-more') { state.moreOpen = true; render(); }
      else if (act === 'close-more') { state.moreOpen = false; render(); }
      else if (act === 'close-modal') { state.modal = null; render(); }
      else if (act === 'print-invoice') { window.print(); }
      else if (act === 'logout') {
        try { await api('/api/auth/logout', { method: 'POST' }); } catch {}
        setToken(null);
        setStoredCompanyId(null);
        state.user = null;
        state.companies = [];
        state.selectedCompanyId = null;
        state.section = 'dashboard';
        state.histTab = 'movements';
        state.movements = [];
        state.activities = [];
        state.cart = [];
        state.moreOpen = false;
        render();
      }
      else if (act === 'open-add-company') { state.modal = { type: 'company-form', payload: null }; render(); }
      else if (act === 'open-add-product') { state.modal = { type: 'product-form', payload: null }; render(); }
      else if (act === 'open-add-supplier') { state.modal = { type: 'supplier-form', payload: null }; render(); }
      else if (act === 'open-add-user') { state.modal = { type: 'user-form', payload: null }; render(); }
      else if (act === 'clear-cart') { state.cart = []; render(); }
      else if (act === 'add-po-line') {
        const first = state.products[0];
        state.poLines.push({ productId: first ? String(first.id) : '', quantity: '5', unitCost: first ? Number(first.costPrice).toFixed(2) : '0.00' });
        render();
      }
      else if (act === 'export-json') {
        try {
          const comp = getActiveCompany();
          const slug = comp && comp.code ? comp.code.toLowerCase() : 'company';
          const snap = await api('/api/backup/export?format=json');
          downloadFile(`stockledger-${slug}-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(snap, null, 2), 'application/json');
          setBanner('success', t('backup.jsonDownloaded', { count: fmtNum(snap.data.products.length) }));
        } catch (err) { setBanner('error', err.message); }
        render();
      }
      else if (act === 'export-sql') {
        try {
          const comp = getActiveCompany();
          const slug = comp && comp.code ? comp.code.toLowerCase() : 'company';
          const sql = await api('/api/backup/export?format=sql');
          downloadFile(`stockledger-${slug}-backup-${new Date().toISOString().slice(0, 10)}.sql`, sql, 'application/sql');
          setBanner('success', t('backup.sqlDownloaded'));
        } catch (err) { setBanner('error', err.message); }
        render();
      }
      else if (act === 'cancel-restore') {
        state.backupPreview = null;
        state.backupFileName = '';
        render();
      }
      else if (act === 'confirm-restore' && state.backupPreview) {
        try {
          const res = await api('/api/backup/restore', { method: 'POST', body: JSON.stringify(state.backupPreview) });
          state.backupPreview = null;
          state.backupFileName = '';
          setBanner('success', t('backup.restoredMsg', { products: fmtNum(res.restored.products), suppliers: fmtNum(res.restored.suppliers), sales: fmtNum(res.restored.sales) }));
        } catch (err) { setBanner('error', err.message); }
        render();
      }
      else if (act === 'confirm-delete' && state.modal?.type === 'confirm-delete') {
        const { endpoint } = state.modal.payload;
        try {
          await api(endpoint, { method: 'DELETE' });
          state.modal = null;
          setBanner('success', t('common.recordDeleted'));
          await loadSectionData(state.section);
        } catch (err) {
          state.modal = null;
          setBanner('error', err.message);
          render();
        }
      }
      return;
    }

    // Companies actions
    const openCompBtn = target.closest('[data-open-company]');
    if (openCompBtn) {
      state.selectedCompanyId = Number(openCompBtn.dataset.openCompany);
      setStoredCompanyId(state.selectedCompanyId);
      state.cart = [];
      state.poSupplierId = '';
      state.poLines = [{ productId: '', quantity: '10', unitCost: '0.00' }];
      state.backupPreview = null;
      await navigate('dashboard');
      return;
    }

    const toggleCompBtn = target.closest('[data-toggle-company]');
    if (toggleCompBtn) {
      const c = state.companies.find((x) => x.id === Number(toggleCompBtn.dataset.toggleCompany));
      if (c) {
        try {
          await api(`/api/companies/${c.id}`, { method: 'PUT', body: JSON.stringify({ active: !c.active }) });
          setBanner('success', t('companies.statusChanged', { name: c.name, status: c.active ? t('companies.statusSuspended') : t('companies.statusActivated') }));
          await loadSectionData('companies');
        } catch (err) {
          setBanner('error', err.message);
          render();
        }
      }
      return;
    }

    const editCompBtn = target.closest('[data-edit-company]');
    if (editCompBtn) {
      const c = state.companies.find((x) => x.id === Number(editCompBtn.dataset.editCompany));
      if (c) { state.modal = { type: 'company-form', payload: c }; render(); }
      return;
    }

    const delCompBtn = target.closest('[data-del-company]');
    if (delCompBtn) {
      const c = state.companies.find((x) => x.id === Number(delCompBtn.dataset.delCompany));
      if (c) {
        state.modal = {
          type: 'confirm-delete',
          payload: {
            title: t('companies.deleteTitle'),
            message: t('companies.deleteMsg', { name: c.name, code: c.code }),
            endpoint: `/api/companies/${c.id}`,
          },
        };
        render();
      }
      return;
    }

    // Inventory filters & edit/delete
    const invStockBtn = target.closest('[data-inv-stock]');
    if (invStockBtn) { state.invStockFilter = invStockBtn.dataset.invStock; render(); return; }

    const editProd = target.closest('[data-edit-product]');
    if (editProd) {
      const p = state.products.find((x) => x.id === Number(editProd.dataset.editProduct));
      if (p) { state.modal = { type: 'product-form', payload: p }; render(); }
      return;
    }

    const delProd = target.closest('[data-del-product]');
    if (delProd) {
      const p = state.products.find((x) => x.id === Number(delProd.dataset.delProduct));
      if (p) {
        state.modal = { type: 'confirm-delete', payload: { title: t('inventory.deleteTitle'), message: t('inventory.deleteMsg', { name: p.name, sku: p.sku }), endpoint: `/api/products/${p.id}` } };
        render();
      }
      return;
    }

    // Sales POS actions
    const salesTabBtn = target.closest('[data-sales-tab]');
    if (salesTabBtn) { state.salesMobileTab = salesTabBtn.dataset.salesTab; render(); return; }

    const addCartBtn = target.closest('[data-add-cart]');
    if (addCartBtn) {
      const p = state.products.find((x) => x.id === Number(addCartBtn.dataset.addCart));
      if (!p || p.quantity <= 0) return;
      const existing = state.cart.find((c) => c.product.id === p.id);
      if (existing) {
        if (existing.quantity >= p.quantity) {
          setBanner('error', t('sales.stockLimit', { qty: fmtNum(p.quantity), unit: p.unit, name: p.name }));
        } else {
          existing.quantity += 1;
          setBanner(null, '');
        }
      } else {
        state.cart.push({ product: p, quantity: 1 });
        setBanner(null, '');
      }
      render();
      return;
    }

    const decCart = target.closest('[data-cart-dec]');
    if (decCart) {
      const id = Number(decCart.dataset.cartDec);
      const item = state.cart.find((c) => c.product.id === id);
      if (item) {
        if (item.quantity <= 1) state.cart = state.cart.filter((c) => c.product.id !== id);
        else item.quantity -= 1;
        render();
      }
      return;
    }

    const incCart = target.closest('[data-cart-inc]');
    if (incCart) {
      const id = Number(incCart.dataset.cartInc);
      const item = state.cart.find((c) => c.product.id === id);
      if (item && item.quantity < item.product.quantity) {
        item.quantity += 1;
        render();
      }
      return;
    }

    const delCart = target.closest('[data-cart-del]');
    if (delCart) {
      const id = Number(delCart.dataset.cartDel);
      state.cart = state.cart.filter((c) => c.product.id !== id);
      render();
      return;
    }

    const payBtn = target.closest('[data-pay-method]');
    if (payBtn) { state.salePaymentMethod = payBtn.dataset.payMethod; render(); return; }

    const invRow = target.closest('[data-open-invoice]');
    if (invRow) {
      const s = state.sales.find((x) => x.id === Number(invRow.dataset.openInvoice));
      if (s) { state.modal = { type: 'invoice', payload: s }; render(); }
      return;
    }

    // Purchases remove row
    const poDel = target.closest('[data-po-del]');
    if (poDel) {
      const idx = Number(poDel.dataset.poDel);
      if (state.poLines.length > 1) {
        state.poLines.splice(idx, 1);
        render();
      }
      return;
    }

    // Suppliers edit/delete
    const editSup = target.closest('[data-edit-supplier]');
    if (editSup) {
      const s = state.suppliers.find((x) => x.id === Number(editSup.dataset.editSupplier));
      if (s) { state.modal = { type: 'supplier-form', payload: s }; render(); }
      return;
    }
    const delSup = target.closest('[data-del-supplier]');
    if (delSup) {
      const s = state.suppliers.find((x) => x.id === Number(delSup.dataset.delSupplier));
      if (s) {
        state.modal = { type: 'confirm-delete', payload: { title: t('suppliers.deleteTitle'), message: t('suppliers.deleteMsg', { name: s.name }), endpoint: `/api/suppliers/${s.id}` } };
        render();
      }
      return;
    }

    // Users edit/delete
    const editUser = target.closest('[data-edit-user]');
    if (editUser) {
      const u = state.users.find((x) => x.id === Number(editUser.dataset.editUser));
      if (u) { state.modal = { type: 'user-form', payload: u }; render(); }
      return;
    }
    const delUser = target.closest('[data-del-user]');
    if (delUser) {
      const u = state.users.find((x) => x.id === Number(delUser.dataset.delUser));
      if (u) {
        state.modal = { type: 'confirm-delete', payload: { title: t('users.deleteTitle'), message: t('users.deleteMsg', { name: u.fullName, username: u.username }), endpoint: `/api/users/${u.id}` } };
        render();
      }
      return;
    }

    // History tabs & type filters
    const histTab = target.closest('[data-hist-tab]');
    if (histTab) {
      if (histTab.dataset.histTab === 'activities' && !isMaster()) return;
      state.histTab = histTab.dataset.histTab;
      render();
      return;
    }
    const histType = target.closest('[data-hist-type]');
    if (histType) { state.histType = histType.dataset.histType; render(); return; }
  });

  // Live input updates without losing focus
  document.addEventListener('input', (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;

    if (t.id === 'comp-search-input') {
      state.compSearch = t.value;
      const box = document.getElementById('companies-list-container');
      if (box) box.innerHTML = renderCompaniesListHtml();
    } else if (t.id === 'inv-search-input') {
      state.invSearch = t.value;
      const box = document.getElementById('inventory-list-container');
      if (box) box.innerHTML = renderInventoryListHtml();
    } else if (t.id === 'sales-search-input') {
      state.salesSearch = t.value;
      const grid = document.getElementById('sales-pos-grid');
      if (grid) grid.innerHTML = renderSalesGridHtml();
    } else if (t.id === 'sup-search-input') {
      state.supSearch = t.value;
      const box = document.getElementById('suppliers-list-container');
      if (box) box.innerHTML = renderSuppliersListHtml();
    } else if (t.id === 'hist-search-input') {
      state.histSearch = t.value;
      const box = document.getElementById('history-content-container');
      if (box) box.innerHTML = renderHistoryContentHtml();
    } else if (t.id === 'sale-customer') {
      state.saleCustomerName = t.value;
    } else if (t.id === 'sale-phone') {
      state.saleCustomerPhone = t.value;
    } else if (t.id === 'sale-discount') {
      state.saleDiscount = t.value;
    } else if (t.id === 'sale-notes') {
      state.saleNotes = t.value;
    } else if (t.id === 'po-ref') {
      state.poReference = t.value;
    } else if (t.id === 'po-notes') {
      state.poNotes = t.value;
    } else if (t.dataset.poQty !== undefined) {
      state.poLines[Number(t.dataset.poQty)].quantity = t.value;
    } else if (t.dataset.poCost !== undefined) {
      state.poLines[Number(t.dataset.poCost)].unitCost = t.value;
    }
  });

  document.addEventListener('change', async (e) => {
    const el = e.target;
    if (!(el instanceof Element)) return;

    if (el.id === 'login-lang-select' || el.id === 'topbar-lang-select' || el.id === 'mobile-lang-select') {
      setLanguage(el.value);
    } else if (el.id === 'topbar-company-select' || el.id === 'mobile-company-select') {
      await switchCompanyContext(el.value);
    } else if (el.id === 'users-company-filter') {
      state.usersCompanyFilter = el.value;
      render();
    } else if (el.id === 'user-modal-role') {
      const wrap = document.getElementById('user-modal-company-wrap');
      const sel = document.getElementById('user-modal-company');
      if (wrap && sel) {
        const masterSelected = el.value === 'master_admin';
        wrap.classList.toggle('hidden', masterSelected);
        sel.disabled = masterSelected;
      }
    } else if (el.id === 'inv-cat-select') {
      state.invCategory = el.value;
      const box = document.getElementById('inventory-list-container');
      if (box) box.innerHTML = renderInventoryListHtml();
    } else if (el.id === 'po-supplier') {
      state.poSupplierId = el.value;
    } else if (el.dataset.poProd !== undefined) {
      const idx = Number(el.dataset.poProd);
      const prod = state.products.find((p) => String(p.id) === el.value);
      state.poLines[idx].productId = el.value;
      if (prod) state.poLines[idx].unitCost = Number(prod.costPrice).toFixed(2);
      render();
    } else if (el.dataset.cartQty !== undefined) {
      const id = Number(el.dataset.cartQty);
      const val = Math.floor(Number(el.value) || 0);
      if (val <= 0) state.cart = state.cart.filter((c) => c.product.id !== id);
      else {
        const item = state.cart.find((c) => c.product.id === id);
        if (item) item.quantity = Math.min(val, item.product.quantity);
      }
      render();
    } else if (el.id === 'sale-discount') {
      render();
    } else if (el.id === 'backup-file-input') {
      const file = el.files && el.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || ''));
          if (!parsed?.data || !Array.isArray(parsed.data.products) || !Array.isArray(parsed.data.suppliers)) {
            setBanner('error', t('backup.invalidFile'));
            state.backupPreview = null;
          } else {
            state.backupPreview = parsed;
            state.backupFileName = file.name;
            setBanner(null, '');
          }
        } catch {
          setBanner('error', t('backup.parseError'));
          state.backupPreview = null;
        }
        render();
      };
      reader.readAsText(file);
    }
  });

  document.addEventListener('submit', async (e) => {
    const form = e.target;
    if (!(form instanceof HTMLFormElement)) return;
    e.preventDefault();

    if (form.id === 'login-form') {
      const fd = new FormData(form);
      try {
        const res = await api('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ username: fd.get('username'), password: fd.get('password') }),
        });
        setToken(res.token);
        state.user = res.user;
        state.selectedCompanyId = null;
        state.companies = [];
        state.histTab = 'movements';
        state.movements = [];
        state.activities = [];
        setBanner(null, '');
        if (isMaster()) {
          await syncMasterCompanies();
          await navigate('companies');
        } else {
          await navigate('dashboard');
        }
      } catch (err) {
        setBanner('error', err.message || t('login.failed'));
        render();
      }
      return;
    }

    if (form.id === 'company-modal-form') {
      const fd = new FormData(form);
      const editing = state.modal?.payload;
      const payload = {
        name: String(fd.get('name') || '').trim(),
        code: String(fd.get('code') || '').trim().toUpperCase(),
        email: String(fd.get('email') || '').trim(),
        phone: String(fd.get('phone') || '').trim(),
        address: String(fd.get('address') || '').trim(),
      };
      if (editing) {
        payload.active = form.querySelector('[name="active"]')?.checked ?? true;
      } else {
        payload.adminFullName = String(fd.get('adminFullName') || '').trim();
        payload.adminUsername = String(fd.get('adminUsername') || '').trim().toLowerCase();
        payload.adminPassword = String(fd.get('adminPassword') || '');
      }
      try {
        if (editing) {
          await api(`/api/companies/${editing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        } else {
          const created = await api('/api/companies', { method: 'POST', body: JSON.stringify(payload) });
          if (created?.id) {
            state.selectedCompanyId = Number(created.id);
            setStoredCompanyId(state.selectedCompanyId);
          }
        }
        state.modal = null;
        setBanner('success', editing ? t('companies.updated') : t('companies.created'));
        await loadSectionData('companies');
      } catch (err) {
        setBanner('error', err.message);
        render();
      }
      return;
    }

    if (form.id === 'product-modal-form') {
      const fd = new FormData(form);
      const payload = {
        sku: String(fd.get('sku') || '').trim().toUpperCase(),
        name: String(fd.get('name') || '').trim(),
        category: String(fd.get('category') || 'General').trim(),
        unit: String(fd.get('unit') || 'unit').trim(),
        costPrice: Number(fd.get('costPrice') || 0),
        salePrice: Number(fd.get('salePrice') || 0),
        quantity: Number(fd.get('quantity') || 0),
        minStock: Number(fd.get('minStock') || 0),
        supplierId: fd.get('supplierId') ? Number(fd.get('supplierId')) : null,
        adjustmentNote: String(fd.get('adjustmentNote') || '').trim(),
      };
      try {
        const editing = state.modal?.payload;
        if (editing) await api(`/api/products/${editing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        else await api('/api/products', { method: 'POST', body: JSON.stringify(payload) });
        state.modal = null;
        setBanner('success', editing ? t('inventory.updated') : t('inventory.added'));
        await loadSectionData('inventory');
      } catch (err) {
        setBanner('error', err.message);
        render();
      }
      return;
    }

    if (form.id === 'supplier-modal-form') {
      const fd = new FormData(form);
      const payload = {
        name: String(fd.get('name') || '').trim(),
        contactPerson: String(fd.get('contactPerson') || '').trim(),
        phone: String(fd.get('phone') || '').trim(),
        email: String(fd.get('email') || '').trim(),
        address: String(fd.get('address') || '').trim(),
        notes: String(fd.get('notes') || '').trim(),
      };
      try {
        const editing = state.modal?.payload;
        if (editing) await api(`/api/suppliers/${editing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        else await api('/api/suppliers', { method: 'POST', body: JSON.stringify(payload) });
        state.modal = null;
        setBanner('success', editing ? t('suppliers.updated') : t('suppliers.added'));
        await loadSectionData('suppliers');
      } catch (err) {
        setBanner('error', err.message);
        render();
      }
      return;
    }

    if (form.id === 'user-modal-form') {
      const fd = new FormData(form);
      const editing = state.modal?.payload;
      const roleVal = editing && state.user && editing.id === state.user.id ? editing.role : String(fd.get('role') || 'cashier');
      const payload = {
        username: editing ? editing.username : String(fd.get('username') || '').trim().toLowerCase(),
        fullName: String(fd.get('fullName') || '').trim(),
        email: String(fd.get('email') || '').trim(),
        role: roleVal,
        active: editing ? (state.user && editing.id === state.user.id ? true : form.querySelector('[name="active"]')?.checked ?? true) : true,
      };
      if (isMaster() && roleVal !== 'master_admin') {
        const cid = fd.get('companyId');
        if (cid) payload.companyId = Number(cid);
      }
      const pw = String(fd.get('password') || '');
      if (pw) payload.password = pw;

      try {
        if (editing) await api(`/api/users/${editing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        else await api('/api/users', { method: 'POST', body: JSON.stringify(payload) });
        state.modal = null;
        setBanner('success', editing ? t('users.updated') : t('users.created'));
        await loadSectionData('users');
      } catch (err) {
        setBanner('error', err.message);
        render();
      }
      return;
    }

    if (form.id === 'sales-checkout-form') {
      if (state.cart.length === 0) return;
      try {
        const res = await api('/api/sales', {
          method: 'POST',
          body: JSON.stringify({
            customerName: state.saleCustomerName.trim() || t('sales.walkInDefault'),
            customerPhone: state.saleCustomerPhone.trim(),
            paymentMethod: state.salePaymentMethod,
            discount: Number(state.saleDiscount || 0),
            notes: state.saleNotes.trim(),
            items: state.cart.map((c) => ({ productId: c.product.id, quantity: c.quantity })),
          }),
        });
        state.cart = [];
        state.saleCustomerName = t('sales.walkInDefault');
        state.saleCustomerPhone = '';
        state.saleDiscount = '0';
        state.saleNotes = '';
        state.modal = { type: 'invoice', payload: res.sale };
        setBanner('success', t('sales.invoiceCreated', { inv: res.sale.invoiceNumber }));
        await loadSectionData('sales');
      } catch (err) {
        setBanner('error', err.message);
        render();
      }
      return;
    }

    if (form.id === 'purchase-form') {
      const validItems = state.poLines
        .filter((l) => l.productId && Number(l.quantity) > 0)
        .map((l) => ({ productId: Number(l.productId), quantity: Math.floor(Number(l.quantity)), unitCost: Number(l.unitCost) || 0 }));
      if (validItems.length === 0) {
        setBanner('error', t('purchases.selectOneAlert'));
        render();
        return;
      }
      try {
        const res = await api('/api/purchases', {
          method: 'POST',
          body: JSON.stringify({
            supplierId: state.poSupplierId ? Number(state.poSupplierId) : null,
            referenceNumber: state.poReference.trim(),
            notes: state.poNotes.trim(),
            items: validItems,
          }),
        });
        state.poReference = '';
        state.poNotes = '';
        setBanner('success', t('purchases.recorded', { ref: res.purchase.referenceNumber }));
        await loadSectionData('purchases');
      } catch (err) {
        setBanner('error', err.message);
        render();
      }
    }
  });

  async function detectBackend() {
    try {
      const res = await fetch('/api/health');
      const ct = res.headers.get('content-type') || '';
      if (res.ok && ct.includes('application/json')) {
        const data = await res.json();
        if (data && data.ok) return;
      }
    } catch {}

    try {
      const res = await fetch('./api.php?route=health');
      const ct = res.headers.get('content-type') || '';
      if (res.ok && ct.includes('application/json')) {
        const data = await res.json();
        if (data && data.ok) {
          state.phpDirectMode = true;
          return;
        }
      }
    } catch {}

    state.useLocalFallback = true;
  }

  async function init() {
    await detectBackend();

    const token = getToken();
    if (token) {
      try {
        const res = await api('/api/auth/me');
        state.user = res.user;
        if (isMaster()) {
          await syncMasterCompanies();
          state.section = 'companies';
        } else {
          state.section = 'dashboard';
        }
        await loadSectionData(state.section);
        return;
      } catch {
        setToken(null);
      }
    }
    render();
  }

  init();
})();
