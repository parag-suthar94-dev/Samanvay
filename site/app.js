(() => {
  'use strict';

  /* ========================================================================
     16 Official Product Screenshots Catalog
     ======================================================================== */
  const SCREENSHOTS = [
    {
      num: '01',
      src: './screenshots/01-login-portal.png',
      title: 'Login & Self-Service Activation',
      category: 'core',
      categoryLabel: 'Core & Branding',
      caption: 'Unified 4-loop operations overview, automatic role & organization detection, email/Google sign-in, and self-service invitation & password recovery.'
    },
    {
      num: '02',
      src: './screenshots/02-executive-dashboard.png',
      title: 'Executive Operations Dashboard',
      category: 'core',
      categoryLabel: 'Core & Branding',
      caption: 'Organization announcements, birthday & work anniversary reminders, Company Founding Day milestones, live telemetry cards, and pending approvals inbox.'
    },
    {
      num: '03',
      src: './screenshots/03-stock-inventory.png',
      title: 'Real-Time Stock & Inventory',
      category: 'stock',
      categoryLabel: 'Stock & Billing',
      caption: 'Custom stock category labels (Pantry, Stationery, Housekeeping, Printing), low/out-of-stock alerts, 1-click Stock In/Out ledger, vendor bills, and CSV import/export.'
    },
    {
      num: '04',
      src: './screenshots/04-employees-workforce.png',
      title: 'Employee Directory & Workforce',
      category: 'hr',
      categoryLabel: 'HR & Assets',
      caption: 'Multi-organization staff roster, contract CTC & hourly breakdowns, free leave quotas, bank/PAN details, profile drawer, and Horilla card/table views.'
    },
    {
      num: '05',
      src: './screenshots/05-company-calendar.png',
      title: 'Company Calendar & Festive Holidays',
      category: 'hr',
      categoryLabel: 'HR & Assets',
      caption: 'Interactive calendar uniting Employee Birthdays, Work Anniversaries, festive holidays (Diwali, Dhanteras, Kali Chaudas, Padatar Divas, Gujarati New Year, Labh Pancham), Working Day badges & Founding Day.'
    },
    {
      num: '06',
      src: './screenshots/06-payroll-and-loans-esign.png',
      title: 'Employee Loans & E-Sign EMI Ledger',
      category: 'payroll',
      categoryLabel: 'Payroll & Finance',
      caption: 'Role-scoped 6-stage loan workflow: Request → Admin Proposal → Employee E-Sign Sanction Letter → UTR Disbursement → Auto-adjusting EMI & penalty ledger → Automatic Closure NOC.'
    },
    {
      num: '07',
      src: './screenshots/07-invoices-billing.png',
      title: 'Indian GST Tax Invoice & Credit Note Hub',
      category: 'stock',
      categoryLabel: 'Stock & Billing',
      caption: 'Indian GST Tax Invoice (INV) & Credit Note (CRN) with Rule 46 validation, NIC IRP v1.1 JSON export, GST/No-GST toggle, Signature & Stamp Studio, and Multi-Agency Directory.'
    },
    {
      num: '08',
      src: './screenshots/08-documents-letterhead-vault.png',
      title: 'Smart Document & Letterhead Studio',
      category: 'payroll',
      categoryLabel: 'Payroll & Finance',
      caption: '14 dynamic HR/Legal/Loan templates with Bulk Issue, Direct Email, 1-Click Placeholder Chips, Full-Screen Config Popup, Draft Auto-Save, Revision History & Employee E-Sign Vault.'
    },
    {
      num: '09',
      src: './screenshots/09-org-branding-customization.png',
      title: 'Unified Settings & Brand Studio',
      category: 'core',
      categoryLabel: 'Core & Branding',
      caption: '7-tab Settings Center with Sticky Save Bar, separate GSTIN/TAN/CIN & Multi-Role Contacts, dynamic Browser Tab Favicon, B/I/U + Multi-Color typography, and 12 Live Portal Themes.'
    },
    {
      num: '10',
      src: './screenshots/10-salary-slips-payslip-studio.png',
      title: 'Salary Slips & Custom Payslip Studio',
      category: 'payroll',
      categoryLabel: 'Payroll & Finance',
      caption: 'Generate print-ready A4 salary slips with custom header/body/footer layouts, effective-month increment/decrement breakdown, and bulk payslip printing.'
    },
    {
      num: '11',
      src: './screenshots/11-stock-expenses-petty-cash.png',
      title: 'Stock Expense & Petty Cash Manager',
      category: 'stock',
      categoryLabel: 'Stock & Billing',
      caption: 'Track Direct Office Expenses and Staff Imprest / Petty Cash Advances with itemized daily spend logs, mid-cycle top-ups, returned cash settlement, voucher attachments, and CSV export.'
    },
    {
      num: '12',
      src: './screenshots/12-payroll-increments-revisions.png',
      title: 'Salary Increment & Decrement Tracker',
      category: 'payroll',
      categoryLabel: 'Payroll & Finance',
      caption: 'Record percentage or flat salary revisions with effective dates, automatic CTC/hourly rate/FY 2025-26 TDS/PF/contract updates, and effective-month-only Salary Slip increment/decrement line.'
    },
    {
      num: '13',
      src: './screenshots/13-assets-condition-lifecycle.png',
      title: 'Company Asset Register & Repair History',
      category: 'hr',
      categoryLabel: 'HR & Assets',
      caption: 'Manage company hardware and office assets across 6 Condition statuses, separate Purchased vs. Assigned lifecycle dates, Purchase Bill uploads, and Per-Asset Repair Cost & Voucher History.'
    },
    {
      num: '14',
      src: './screenshots/14-onboarding-offboarding-checklists.png',
      title: 'Onboarding & Offboarding Checklists',
      category: 'hr',
      categoryLabel: 'HR & Assets',
      caption: 'Joiner & exit document checklists with Company-Issued Letterhead View & Send + Edit in Studio, Employee Upload, HR Reminders, Employee Dashboard Checklist, and Allocated Assets Clearance.'
    },
    {
      num: '15',
      src: './screenshots/15-multi-os-downloads.png',
      title: 'Multi-OS Desktop & Mobile Download Hub',
      category: 'apps',
      categoryLabel: 'Apps',
      caption: 'Auto-detects the visitor’s operating system with a Recommended badge for the standalone Desktop Check-In Companion (Windows, macOS, Linux) and Mobile Full Portal (Android / iOS / PWA).'
    },
    {
      num: '16',
      src: './screenshots/16-multi-org-nexora-switch.png',
      title: 'Live Multi-Organization Switch (Nexora Labs)',
      category: 'core',
      categoryLabel: 'Core & Branding',
      caption: 'Switching from Samanvay to Nexora Labs dynamically transforms the logo, browser favicon, Emerald/Slate portal theme, GSTIN/CIN letterhead defaults, and org-scoped data.'
    }
  ];

  /* ========================================================================
     1. Sticky Header Scroll State & Mobile Slide-Down Menu
     ======================================================================== */
  const header = document.getElementById('site-header');
  const mobileMenuBtn = document.getElementById('mobile-menu-btn');
  const mobileDrawer = document.getElementById('mobile-nav-drawer');

  const updateHeaderScroll = () => {
    if (!header) return;
    header.classList.toggle('is-scrolled', window.scrollY > 16);
  };
  window.addEventListener('scroll', updateHeaderScroll, { passive: true });
  updateHeaderScroll();

  const closeMobileMenu = () => {
    if (!mobileMenuBtn || !mobileDrawer) return;
    mobileMenuBtn.setAttribute('aria-expanded', 'false');
    mobileDrawer.hidden = true;
  };

  if (mobileMenuBtn && mobileDrawer) {
    mobileMenuBtn.addEventListener('click', () => {
      const isOpen = mobileMenuBtn.getAttribute('aria-expanded') === 'true';
      mobileMenuBtn.setAttribute('aria-expanded', String(!isOpen));
      mobileDrawer.hidden = isOpen;
    });

    mobileDrawer.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', closeMobileMenu);
    });

    window.addEventListener('resize', () => {
      if (window.innerWidth > 900) closeMobileMenu();
    });
  }

  /* ========================================================================
     2. Interactive 4-Loop Modules Tabs
     ======================================================================== */
  const loopTabs = document.querySelectorAll('[data-loop-tab]');
  const loopPanels = document.querySelectorAll('[data-loop-panel]');

  loopTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const target = tab.getAttribute('data-loop-tab');

      loopTabs.forEach((t) => {
        const active = t === tab;
        t.classList.toggle('is-active', active);
        t.setAttribute('aria-selected', String(active));
      });

      loopPanels.forEach((panel) => {
        const match = panel.getAttribute('data-loop-panel') === target;
        panel.hidden = !match;
        panel.classList.toggle('is-active', match);
      });
    });
  });

  /* ========================================================================
     3. Filterable 16-Screenshot Gallery + Lightbox Modal
     ======================================================================== */
  const galleryGrid = document.getElementById('gallery-grid');
  const filterButtons = document.querySelectorAll('[data-filter]');
  let activeFilter = 'all';

  const renderGallery = (filter) => {
    if (!galleryGrid) return;
    activeFilter = filter;
    const filtered = SCREENSHOTS.map((item, idx) => ({ ...item, idx })).filter(
      (item) => filter === 'all' || item.category === filter
    );

    galleryGrid.innerHTML = filtered
      .map(
        (item) => `
        <button
          type="button"
          class="gallery-card"
          data-lightbox-index="${item.idx}"
          aria-label="Open ${item.title} screenshot in full-screen lightbox"
        >
          <div class="gallery-thumb">
            <img src="${item.src}" alt="${item.title}" loading="lazy" />
            <span class="gallery-num">${item.num}</span>
            <span class="gallery-zoom-pill">Inspect ⤢</span>
          </div>
          <div class="gallery-body">
            <span class="gallery-badge" data-cat="${item.category}">${item.categoryLabel}</span>
            <h3 class="gallery-title">${item.title}</h3>
            <p class="gallery-caption">${item.caption}</p>
          </div>
        </button>
      `
      )
      .join('');
  };

  filterButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const filter = btn.getAttribute('data-filter') || 'all';
      filterButtons.forEach((b) => b.classList.toggle('is-active', b === btn));
      renderGallery(filter);
    });
  });

  renderGallery('all');

  /* Lightbox Logic */
  const lightbox = document.getElementById('lightbox-modal');
  const lightboxImg = document.getElementById('lightbox-img');
  const lightboxTitle = document.getElementById('lightbox-title');
  const lightboxCaption = document.getElementById('lightbox-caption');
  const lightboxCounter = document.getElementById('lightbox-counter');
  const lightboxCategory = document.getElementById('lightbox-category');
  const lightboxPrev = document.getElementById('lightbox-prev');
  const lightboxNext = document.getElementById('lightbox-next');
  const lightboxCloseBtn = document.getElementById('lightbox-close-btn');

  let currentLightboxIdx = 0;
  let lastFocusedTrigger = null;

  const updateLightboxSlide = (index) => {
    const total = SCREENSHOTS.length;
    currentLightboxIdx = ((index % total) + total) % total;
    const item = SCREENSHOTS[currentLightboxIdx];

    if (lightboxImg) {
      lightboxImg.src = item.src;
      lightboxImg.alt = item.title;
    }
    if (lightboxTitle) lightboxTitle.textContent = `${item.num}. ${item.title}`;
    if (lightboxCaption) lightboxCaption.textContent = item.caption;
    if (lightboxCounter) lightboxCounter.textContent = `${currentLightboxIdx + 1} / ${total}`;
    if (lightboxCategory) lightboxCategory.textContent = item.categoryLabel;
  };

  const openLightbox = (index, triggerEl) => {
    if (!lightbox) return;
    lastFocusedTrigger = triggerEl || document.activeElement;
    updateLightboxSlide(index);
    lightbox.hidden = false;
    document.body.classList.add('modal-open');
    if (lightboxCloseBtn) lightboxCloseBtn.focus();
  };

  const closeLightbox = () => {
    if (!lightbox || lightbox.hidden) return;
    lightbox.hidden = true;
    document.body.classList.remove('modal-open');
    if (lastFocusedTrigger && typeof lastFocusedTrigger.focus === 'function') {
      lastFocusedTrigger.focus();
    }
  };

  // Delegate clicks for any [data-lightbox-index] trigger across the page
  document.addEventListener('click', (e) => {
    const trigger = e.target.closest('[data-lightbox-index]');
    if (trigger) {
      const idx = Number.parseInt(trigger.getAttribute('data-lightbox-index') || '0', 10);
      openLightbox(Number.isNaN(idx) ? 0 : idx, trigger);
      return;
    }

    if (e.target.closest('[data-lightbox-close]')) {
      closeLightbox();
    }
  });

  if (lightboxPrev) {
    lightboxPrev.addEventListener('click', () => updateLightboxSlide(currentLightboxIdx - 1));
  }
  if (lightboxNext) {
    lightboxNext.addEventListener('click', () => updateLightboxSlide(currentLightboxIdx + 1));
  }

  document.addEventListener('keydown', (e) => {
    if (!lightbox || lightbox.hidden) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      closeLightbox();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      updateLightboxSlide(currentLightboxIdx - 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      updateLightboxSlide(currentLightboxIdx + 1);
    }
  });

  /* ========================================================================
     4. Dynamic White-Labeling Comparison Switcher
     ======================================================================== */
  const wlTabs = document.querySelectorAll('[data-wl-mode]');
  const wlPreviewImg = document.getElementById('wl-preview-img');
  const wlPreviewBtn = document.getElementById('wl-preview-btn');
  const wlAddressBar = document.getElementById('wl-address-bar');
  const wlCaption = document.getElementById('wl-caption');

  const WL_MODES = {
    default: {
      src: './screenshots/02-executive-dashboard.png',
      alt: 'Samanvay Official Default',
      lightboxIndex: '1',
      address: 'samanvay-delta.vercel.app/dashboard',
      caption:
        "Samanvay's official workspace displays the Midnight Navy (#0F1035) sidebar, SAMANVAY wordmark, UNIFIED OPERATIONS PORTAL tagline, and live operational telemetry."
    },
    studio: {
      src: './screenshots/09-org-branding-customization.png',
      alt: 'Brand & Theme Studio',
      lightboxIndex: '8',
      address: 'samanvay-delta.vercel.app/settings?tab=organization',
      caption:
        'Configure custom logos, browser tab favicons, multi-color B/I/U & gradient typography, sidebar masthead layouts, statutory GSTIN/TAN/CIN fields, and 12 live portal themes from one unified studio.'
    },
    nexora: {
      src: './screenshots/16-multi-org-nexora-switch.png',
      alt: 'Live Multi-Org Switch (Nexora Labs)',
      lightboxIndex: '15',
      address: 'samanvay-delta.vercel.app/dashboard · Active Org: Nexora Labs',
      caption:
        'Switching from Samanvay to Nexora Digital Labs Pvt. Ltd. (Nexora Labs) dynamically transforms the logo, browser favicon, Emerald/Slate portal theme, GSTIN/CIN letterhead defaults, and org-scoped data.'
    }
  };

  wlTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const modeKey = tab.getAttribute('data-wl-mode') || 'default';
      const config = WL_MODES[modeKey] || WL_MODES.default;

      wlTabs.forEach((t) => {
        const active = t === tab;
        t.classList.toggle('is-active', active);
        t.setAttribute('aria-selected', String(active));
      });

      if (wlPreviewImg) {
        wlPreviewImg.src = config.src;
        wlPreviewImg.alt = config.alt;
      }
      if (wlPreviewBtn) {
        wlPreviewBtn.setAttribute('data-lightbox-index', config.lightboxIndex);
      }
      if (wlAddressBar) {
        wlAddressBar.innerHTML = `<span>${config.address}</span>`;
      }
      if (wlCaption) {
        wlCaption.textContent = config.caption;
      }
    });
  });

  /* ========================================================================
     5. Client-Side OS Detection for Desktop & Mobile Apps
     ======================================================================== */
  const detectVisitorOS = () => {
    const ua = navigator.userAgent || '';
    const platform = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '';
    const combined = `${ua} ${platform}`.toLowerCase();

    if (/android/.test(combined)) return 'android';
    if (/iphone|ipad|ipod/.test(combined) || (/macintosh/.test(combined) && navigator.maxTouchPoints > 1)) {
      return 'ios';
    }
    if (/win/.test(combined)) return 'windows';
    if (/mac/.test(combined)) return 'macos';
    if (/linux|x11/.test(combined)) return 'linux';
    return 'macos';
  };

  const detectedOS = detectVisitorOS();
  const targetOsCard = document.querySelector(`.os-card[data-os="${detectedOS}"]`);
  if (targetOsCard) {
    targetOsCard.classList.add('is-recommended');
    const badge = document.createElement('span');
    badge.className = 'os-recommended-badge';
    badge.textContent = 'Recommended for your device';
    targetOsCard.prepend(badge);
  }

  /* ========================================================================
     6. 1-Click Copy Demo Credentials
     ======================================================================== */
  const copyText = async (text) => {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  };

  document.querySelectorAll('[data-copy]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const value = btn.getAttribute('data-copy');
      if (!value) return;
      try {
        await copyText(value);
        const originalText = btn.textContent;
        btn.textContent = 'Copied!';
        btn.classList.add('is-copied');
        window.setTimeout(() => {
          btn.textContent = originalText;
          btn.classList.remove('is-copied');
        }, 1600);
      } catch {
        btn.textContent = 'Failed';
        window.setTimeout(() => {
          btn.textContent = 'Copy';
        }, 1600);
      }
    });
  });

  /* Footer Year */
  const yearEl = document.getElementById('footer-year');
  if (yearEl) {
    yearEl.textContent = String(new Date().getFullYear());
  }
})();
