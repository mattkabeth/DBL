import { supabase } from "./src/supabase.js";

import darkHeroImage from "./assets/dbl-hero-dark.svg?url";

const SUBMISSION_FILES_BUCKET = "submission-files";
const MAX_SUBMISSION_FILE_BYTES = 10 * 1024 * 1024;
const SUBMISSION_FILE_TYPES = {
  pdf: { mime: "application/pdf", accepted: ["application/pdf"] },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", accepted: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"] },
  xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", accepted: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"] },
  txt: { mime: "text/plain", accepted: ["text/plain"] },
  md: { mime: "text/markdown", accepted: ["text/markdown", "text/plain"] },
  csv: { mime: "text/csv", accepted: ["text/csv", "application/vnd.ms-excel"] },
  json: { mime: "application/json", accepted: ["application/json", "text/json"] },
  png: { mime: "image/png", accepted: ["image/png"] },
  jpg: { mime: "image/jpeg", accepted: ["image/jpeg"] },
  jpeg: { mime: "image/jpeg", accepted: ["image/jpeg"] },
  webp: { mime: "image/webp", accepted: ["image/webp"] },
  html: { mime: "text/html", accepted: ["text/html"] },
  css: { mime: "text/css", accepted: ["text/css"] },
  js: { mime: "text/javascript", accepted: ["text/javascript", "application/javascript"] },
  ts: { mime: "text/plain", accepted: ["text/plain", "video/mp2t"] },
};

let projects = [];
let projectsLoadError = null;
let currentUser = null;
let currentProfile = null;
let currentBusiness = null;
let memberExperience = [];
let memberPortfolio = null;
let memberPortfolioItems = [];
let memberResumePath = null;
let talentWorkspaceData = { userId: null, loaded: false, loading: null, error: null, applications: [], memberships: [] };
let businessWorkspaceData = { userId: null, businessId: null, loaded: false, loading: null, error: null, projects: [], applications: [], applicants: [], collaborations: [], membership: null };
let postAuthRoute = null;
let authMode = "signup";
let passwordRecoveryPending = sessionStorage.getItem("dbble-password-recovery") === "true";
let authStateReady = false;
let pendingAuthVerification = (() => {
  try {
    const pending = JSON.parse(sessionStorage.getItem("dbble-pending-auth-verification") || "null");
    const age = Date.now() - Number(pending?.createdAt || 0);
    const validTypes = ["signup", "email", "recovery"];
    const validModes = ["signup", "signin", "recovery"];
    if (pending && typeof pending.email === "string" &&
        validTypes.includes(pending.type) && validModes.includes(pending.mode) &&
        Number.isFinite(age) && age >= 0 && age < 55 * 60 * 1000) return pending;
  } catch {}
  sessionStorage.removeItem("dbble-pending-auth-verification");
  return null;
})();
let authRequestInFlight = false;
let otpResendInterval = null;


let app;
let activeRoute = null;
const appearanceModes = new Set(["light", "contrast", "dark"]);
let currentTheme = "light";
const textSizeLevels = new Set(["medium", "large", "extra-large"]);
let currentTextSize = "medium";
let initializationStarted = false;
let searchPlaceholderContext;
let modalReturnFocus = null;
let state = {
  search: "",
  category: "All",
  type: "All",
  sort: "Featured",
  difficulties: [],
  positions: [],
};

function titleCase(value) {
  if (!value) return "Not specified";
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function formatEstimatedHours(value) {
  if (value === null || value === undefined || value === "") {
    return "Not specified";
  }
  const hours = Number(value);
  if (!Number.isFinite(hours)) return "Not specified";
  return `${Number(hours.toFixed(2))} hrs`;
}

function mapProjectRecord(row) {
  const compensationType = row.compensation_type;
  const compensationLabels = {
    experience: "Experience",
    paid: "Paid",
    hybrid: "Hybrid",
  };
  const business = Array.isArray(row.business)
    ? row.business[0]
    : row.business;
  const compensationDetails =
    typeof row.compensation_details === "string"
      ? row.compensation_details.trim()
      : "";

  return {
    id: row.id,
    businessId: row.business_id,
    title: row.title,
    description: row.description || "",
    deliverables: Array.isArray(row.deliverables) ? row.deliverables : [],
    acceptanceCriteria: Array.isArray(row.acceptance_criteria) ? row.acceptance_criteria : [],
    business: business?.name || "Business",
    // The current schema has no business-verification field, so do not imply verification.
    verified: false,
    type: compensationLabels[compensationType] || titleCase(compensationType),
    pay:
      compensationType === "experience"
        ? "Experience"
        : compensationDetails || "Not specified",
    hours: formatEstimatedHours(row.estimated_hours),
    difficulty: titleCase(row.difficulty),
    category: row.category || "Other",
    participation: titleCase(row.opportunity_type),
    positions: row.max_contributors ?? 1,
    skills: Array.isArray(row.skills) ? row.skills : [],
    featured: Boolean(row.featured),
    status: row.status === "published" ? "Open" : titleCase(row.status),
    createdAt: row.created_at,
  };
}

async function loadProjects() {
  projectsLoadError = null;

  const { data, error } = await supabase
    .from("projects")
    .select(`
      id,
      business_id,
      title,
      description,
      deliverables,
      acceptance_criteria,
      category,
      opportunity_type,
      compensation_type,
      compensation_details,
      skills,
      difficulty,
      estimated_hours,
      max_contributors,
      featured,
      status,
      created_at,
      business:businesses!projects_business_id_fkey(name)
    `)
    .eq("status", "published")
    .order("created_at", { ascending: false });

  if (error) {
    projects = [];
    projectsLoadError = error;
    console.error("Unable to load published DBBLE projects:", error);
    return;
  }

  projects = (data ?? []).map(mapProjectRecord);
  console.info(`Loaded ${projects.length} published DBBLE project(s).`);
}

function makeProjectStatusMessage(message) {
  const element = document.createElement("p");
  element.className = "empty project-data-message";
  element.setAttribute("role", "status");
  element.style.gridColumn = "1 / -1";
  element.textContent = message;
  return element;
}

function syncSearchPlaceholder() {
  const search = document.querySelector("#searchInput");
  if (!search) return;
  if (!searchPlaceholderContext) {
    searchPlaceholderContext = document
      .createElement("canvas")
      .getContext("2d");
  }
  if (!searchPlaceholderContext) {
    throw new Error("Unable to measure the marketplace search placeholder.");
  }
  const style = getComputedStyle(search);
  searchPlaceholderContext.font = style.font;
  const availableWidth =
    search.clientWidth -
    parseFloat(style.paddingLeft) -
    parseFloat(style.paddingRight);
  const fullPlaceholder = search.dataset.fullPlaceholder;
  search.placeholder =
    searchPlaceholderContext.measureText(fullPlaceholder).width > availableWidth
      ? search.dataset.compactPlaceholder
      : fullPlaceholder;
}
function cloneTemplate(id) {
  const template = document.getElementById(id);
  if (!(template instanceof HTMLTemplateElement)) {
    throw new Error(`Missing HTML template: ${id}`);
  }
  return template.content.cloneNode(true);
}
function makeProjectCard(project) {
  const card = cloneTemplate("project-card-template").firstElementChild;
  card.querySelector("[data-project-category]").textContent = project.category;
  card.querySelector("[data-project-featured]").hidden = !project.featured;
  card.querySelector("[data-project-type]").textContent = project.type;
  card.querySelector("[data-project-title]").textContent = project.title;
  card.querySelector("[data-project-business]").textContent = project.business;
  card.querySelector("[data-project-verified]").hidden = !project.verified;
  card.querySelector("[data-project-hours]").textContent = project.hours;
  card.querySelector("[data-project-pay]").textContent = project.pay;
  card.querySelector("[data-project-positions]").textContent =
    `${project.positions} position${project.positions === 1 ? "" : "s"}`;
  card.querySelector("[data-project-link]").href = `#project/${project.id}`;
  card.querySelector("[data-project-skills]").replaceChildren(
    ...project.skills.map((skill) => {
      const element = document.createElement("span");
      element.className = "skill";
      element.textContent = skill;
      return element;
    }),
  );
  return card;
}
function populateHome() {
  const featured = document.querySelector("[data-featured-projects]");
  const featuredProjects = projects
    .filter((project) => project.featured)
    .slice(0, 3);

  featured.replaceChildren(
    ...(featuredProjects.length
      ? featuredProjects.map(makeProjectCard)
      : [
          makeProjectStatusMessage(
            projectsLoadError
              ? "Projects couldn't be loaded. Please refresh and try again."
              : "No featured projects yet. Check back soon.",
          ),
        ]),
  );
}
function populateMarketplace() {
  const categorySelect = document.querySelector("#categorySelect");
  [...new Set(projects.map((project) => project.category))].forEach(
    (category) => {
      const option = document.createElement("option");
      option.value = category;
      option.textContent = category;
      categorySelect.append(option);
    },
  );
  document.querySelector("#searchInput").value = state.search;
  categorySelect.value = state.category;
  document.querySelector("#typeSelect").value = state.type;
  document.querySelector("#sortSelect").value =
    state.sort === "Hours" ? "Hours" : state.sort;
  document.querySelectorAll('input[name="quickType"]').forEach((input) => {
    const selected = input.value === state.type;
    input.checked = selected;
    input
      .closest(".opportunity-type-option")
      .classList.toggle("selected", selected);
  });
  document.querySelectorAll("[data-filter-difficulty]").forEach((input) => {
    input.checked = state.difficulties.includes(input.value);
  });
  document.querySelectorAll("[data-filter-position]").forEach((input) => {
    input.checked = state.positions.includes(input.value);
  });
}

function renderProjectTextList(target, items, emptyMessage) {
  if (!target) return;
  target.replaceChildren();
  const safeItems = Array.isArray(items)
    ? items.map((item) => String(item ?? "").trim()).filter(Boolean)
    : [];
  if (!safeItems.length) {
    const empty = document.createElement("p");
    empty.className = "prototype-note";
    empty.textContent = emptyMessage;
    target.append(empty);
    return;
  }
  const list = document.createElement("ul");
  list.className = "project-requirement-list";
  safeItems.forEach((item) => {
    const entry = document.createElement("li");
    entry.textContent = item;
    list.append(entry);
  });
  target.append(list);
}

function parseProjectLines(value) {
  return String(value ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 30);
}

function makeProjectSlug(title) {
  const base = String(title ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 70);
  return (base || "project") + "-" + Date.now().toString(36);
}

function populateProjectDetail(id) {
  const project = projects.find((item) => item.id === id);
  if (!project) {
    throw new Error(`Unknown project ID: ${id}`);
  }
  const detail = document.querySelector("[data-project-detail]");
  detail.querySelector("[data-project-title]").textContent = project.title;
  const description = detail.querySelector("[data-project-description]");
  if (description) {
    description.textContent = project.description || "The business has not added a project description yet.";
  }
  renderProjectTextList(
    detail.querySelector("[data-project-deliverables]"),
    project.deliverables,
    "No deliverables have been listed yet.",
  );
  renderProjectTextList(
    detail.querySelector("[data-project-acceptance]"),
    project.acceptanceCriteria,
    "No acceptance criteria have been listed yet.",
  );
  detail.querySelector("[data-project-business]").textContent =
    project.business;
  detail.querySelector("[data-verified-business]").textContent =
    project.verified ? "· Verified business" : "";
  detail.querySelector("[data-project-pay]").textContent = project.pay;
  detail.querySelector("[data-project-hours]").textContent = project.hours;
  detail.querySelector("[data-project-difficulty]").textContent =
    project.difficulty;
  detail.querySelector("[data-project-category]").textContent =
    project.category;
  detail.querySelector("[data-project-type]").textContent = project.type;
  detail.querySelector("[data-project-positions]").textContent =
    `${project.positions} · ${project.participation}`;
  detail.querySelector("[data-business-name]").textContent = project.business;
  detail.querySelector("[data-required-skills]").replaceChildren(
    ...project.skills.map((skill) => {
      const element = document.createElement("span");
      element.className = "skill";
      element.textContent = skill;
      return element;
    }),
  );
}
function profileOnboardingRequired() {
  if (!currentUser) return false;
  if (!currentProfile || !currentProfile.onboarding_completed_at) return true;
  if (!String(currentProfile.username || "").trim()) return true;
  return currentProfile.account_type === "Business" && !currentBusiness;
}
function routeFor(hash) {
  if (!hash || hash === "#home" || hash === "#home-how") return "#home";
  if (hash.startsWith("#collaboration/")) {
    const collaborationId = hash.slice("#collaboration/".length);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(collaborationId)) return "#not-found";
    if (!currentUser) { postAuthRoute = hash; return "#auth"; }
    if (profileOnboardingRequired()) { postAuthRoute = hash; return "#onboarding"; }
    return hash;
  }

  if (hash.startsWith("#profile/")) {
    const username = hash.slice("#profile/".length);
    return /^[a-z0-9_]{3,24}$/.test(username) ? hash : "#not-found";
  }

  if (hash.startsWith("#portfolio/")) {
    const slug = hash.slice("#portfolio/".length);
    return /^[a-z0-9][a-z0-9-]{2,48}$/.test(slug) ? hash : "#not-found";
  }

  if (hash.startsWith("#project/")) {
    const projectId = hash.slice("#project/".length);
    return projects.some((project) => project.id === projectId)
      ? hash
      : "#not-found";
  }

  if (["#talent", "#business"].includes(hash)) {
    if (!currentUser) {
      postAuthRoute = hash;
      return "#auth";
    }
    if (profileOnboardingRequired()) {
      postAuthRoute = hash;
      return "#onboarding";
    }
    return preferredWorkspaceRoute();
  }

  if (hash === "#onboarding") {
    if (!currentUser) return "#auth";
    return profileOnboardingRequired()
      ? "#onboarding"
      : preferredWorkspaceRoute();
  }

  if (
    ["#marketplace", "#auth", "#accessibility"].includes(hash)
  ) {
    return hash;
  }
  return "#not-found";
}
function templateForRoute(route) {
  if (route === "#marketplace") return "marketplace-template";
  if (route.startsWith("#collaboration/")) return "collaboration-template";
  if (route.startsWith("#project/")) return "project-detail-template";
  if (route.startsWith("#portfolio/") || route.startsWith("#profile/")) return "portfolio-public-template";
  if (route === "#talent") return "talent-template";
  if (route === "#business") return "business-template";
  if (route === "#onboarding") return "onboarding-template";
  if (route === "#auth") return "auth-template";
  if (route === "#accessibility") return "accessibility-template";
  if (route === "#home") return "home-template";
  return "not-found-template";
}
function scrollToTop(behavior = "smooth") {
  window.scrollTo({ top: 0, behavior });
}
function updateAppearanceButtons() {
  const contrastButton = app.querySelector("#contrastModeBtn");
  if (contrastButton) {
    const enabled = currentTheme === "contrast";
    contrastButton.setAttribute("aria-pressed", enabled);
    contrastButton.title = enabled
      ? "Disable contrast mode"
      : "Enable contrast mode";
    contrastButton.querySelector("[data-contrast-state]").textContent =
      enabled ? "On" : "Off";
  }
  const navThemeButton = app.querySelector("#navThemeBtn");
  if (navThemeButton) {
    navThemeButton.setAttribute("aria-pressed", currentTheme !== "light");
    const switchToLight = currentTheme !== "light";
    navThemeButton.title = switchToLight
      ? "Switch to light mode"
      : "Switch to dark mode";
    navThemeButton.setAttribute(
      "aria-label",
      switchToLight ? "Switch to light mode" : "Switch to dark mode",
    );
    const themeIcon = navThemeButton.querySelector("[data-theme-icon]");
    if (themeIcon) themeIcon.textContent = switchToLight ? "light_mode" : "dark_mode";
  }
  const darkButton = app.querySelector("#darkModeBtn");
  if (darkButton) {
    const enabled = currentTheme === "dark";
    darkButton.setAttribute("aria-pressed", enabled);
    darkButton.title = enabled ? "Disable dark mode" : "Enable dark mode";
    darkButton.querySelector("[data-dark-mode-state]").textContent = enabled
      ? "On"
      : "Off";
  }
}
function applyTextSize() {
  const level = textSizeLevels.has(currentTextSize) ? currentTextSize : "medium";
  document.documentElement.dataset.textSize = level;
  document.documentElement.style.setProperty(
    "--text-scale",
    level === "extra-large" ? "1.25" : level === "large" ? "1.125" : "1",
  );
  const textSize = document.querySelector('#textSize[name="textSize"]');
  if (textSize && textSize.value !== level) textSize.value = level;
}
function applyTheme() {
  document.documentElement.dataset.theme = currentTheme;
  document.querySelector('meta[name="theme-color"]').content =
    currentTheme === "light"
      ? "#F5F2EC"
      : currentTheme === "contrast"
        ? "#111215"
        : "#050505";
  const hero = app.querySelector(".hero-image");
  const darkImage = hero?.querySelector(".hero-material-art-dark");
  if (hero && darkImage) {
    if (currentTheme === "light") {
      hero.dataset.theme = "light";
    } else {
      const revealDarkImage = () => {
        if (hero.isConnected && currentTheme !== "light") {
          hero.dataset.theme = "dark";
        }
      };
      const reportImageError = () => {
        console.error("Failed to load dark hero image:", darkImage.currentSrc);
      };

      if (darkImage.hasAttribute("src") && darkImage.complete) {
        if (darkImage.naturalWidth > 0) revealDarkImage();
        else reportImageError();
      } else {
        darkImage.onload = revealDarkImage;
        darkImage.onerror = reportImageError;
        if (!darkImage.hasAttribute("src")) {
          darkImage.src = darkHeroImage;
        }
      }
    }
  }
  updateAppearanceButtons();
}
function updateActiveNavigation(hash, route) {
  const activeHref =
    hash === "#home-how"
      ? "#home-how"
      : route.startsWith("#project/")
        ? "#marketplace"
        : route;
  app
    .querySelectorAll(".nav-links a, .nav-mobile a, .footer-links a")
    .forEach((link) => {
      const active = link.getAttribute("href") === activeHref;
      link.classList.toggle("active", active);
      if (active) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
}
function preferredWorkspaceRoute(user = currentUser) {
  // Account type is a profile preference; workspace permissions still come from RLS.
  const accountType =
    currentProfile?.account_type || user?.user_metadata?.preferred_account_type;
  return accountType === "Business" ? "#business" : "#talent";
}
function updateAuthNavigation() {
  if (!app) return;
  const signedIn = Boolean(currentUser);
  const displayName =
    currentProfile?.display_name ||
    currentUser?.user_metadata?.display_name ||
    currentUser?.email?.split("@")[0] ||
    "Account";
  const accountHref = profileOnboardingRequired()
    ? "#onboarding"
    : preferredWorkspaceRoute();
  const desktopSignIn = app.querySelector(".sign-in");
  const desktopGetStarted = app.querySelector(".get-started");
  const desktopAccount = app.querySelector("#navAccountLink");
  const desktopSignOut = app.querySelector("#navSignOutBtn");
  const mobileSignIn = app.querySelector("#mobileSignInLink");
  const mobileGetStarted = app.querySelector("#mobileGetStartedLink");
  const mobileAccount = app.querySelector("#mobileAccountLink");
  const mobileSignOut = app.querySelector("#mobileSignOutBtn");

  if (desktopSignIn) desktopSignIn.hidden = signedIn;
  if (desktopGetStarted) desktopGetStarted.hidden = signedIn;
  if (desktopAccount) {
    desktopAccount.hidden = !signedIn;
    desktopAccount.textContent = currentBusiness ? "Business dashboard" : "Talent dashboard";
    desktopAccount.href = accountHref;
  }
  if (desktopSignOut) desktopSignOut.hidden = !signedIn;

  if (mobileSignIn) mobileSignIn.hidden = signedIn;
  if (mobileGetStarted) mobileGetStarted.hidden = signedIn;
  if (mobileAccount) {
    mobileAccount.hidden = !signedIn;
    mobileAccount.textContent = currentBusiness ? "Business dashboard" : "Talent dashboard";
    mobileAccount.href = accountHref;
  }
  if (mobileSignOut) mobileSignOut.hidden = !signedIn;
}
function render(scrollTarget = null) {
  const hash = location.hash || "#home";
  const route = routeFor(hash);
  const shell = cloneTemplate("app-shell-template");
  const shellElement = shell.querySelector(".shell");
  shell
    .querySelector("[data-route-content]")
    .replaceWith(cloneTemplate(templateForRoute(route)));
  activeRoute = route;
  app.replaceChildren(shell);
  void shellElement.offsetWidth;
  shellElement.classList.add("page-enter");
  updateActiveNavigation(hash, route);
  applyTheme();
  applyTextSize();
  updateAuthNavigation();
  initializeActiveRoute(route);
  scrollToTop("instant");
  if (scrollTarget) {
    requestAnimationFrame(() =>
      document.getElementById(scrollTarget)?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      }),
    );
  }
}
function swapPanel(element, templateId) {
  element.classList.remove("panel-enter");
  element.replaceChildren(cloneTemplate(templateId));
  void element.offsetWidth;
  element.classList.add("panel-enter");
}
function toast(message) {
  const el = document.querySelector("#toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(window.toastTimer);
  window.toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}
function closeProjectModal() {
  const modal = document.querySelector("#projectModal");
  if (!modal) return;
  app.querySelector(".shell").inert = false;
  modal.remove();
  document.body.classList.remove("modal-open");
  modalReturnFocus?.focus();
  modalReturnFocus = null;
}
function openProjectModal() {
  if (document.querySelector("#projectModal")) return;
  if (!currentUser?.id || !currentBusiness?.id) {
    toast("A signed-in business account is required to create a project.");
    return;
  }

  modalReturnFocus = document.activeElement;
  const backdrop = cloneTemplate("project-modal-template").firstElementChild;
  document.body.append(backdrop);
  app.querySelector(".shell").inert = true;
  document.body.classList.add("modal-open");
  const modal = document.querySelector("#projectModal");
  const form = modal.querySelector("#projectForm");
  const compensationType = modal.querySelector("#newProjectCompensationType");
  const compensationDetails = modal.querySelector("#newProjectCompensationDetails");
  const opportunityType = modal.querySelector("#newProjectOpportunityType");
  const maxContributors = modal.querySelector("#newProjectMaxContributors");
  const preview = modal.querySelector("#projectPreview");
  const notice = modal.querySelector("#projectFormNotice");
  const saveDraftButton = modal.querySelector("#saveProjectDraft");
  const publishButton = modal.querySelector("#publishProject");

  modal.querySelector("#closeModal").onclick = closeProjectModal;
  modal.onclick = (event) => {
    if (event.target === modal) closeProjectModal();
  };

  const syncProjectFields = () => {
    const isIndividual = opportunityType.value === "individual";
    maxContributors.disabled = isIndividual;
    if (isIndividual) maxContributors.value = "1";
    else if (Number(maxContributors.value) < 2) maxContributors.value = "2";
    compensationDetails.placeholder =
      compensationType.value === "experience"
        ? "Optional context about the experience"
        : "Describe the compensation clearly";
  };
  opportunityType.onchange = syncProjectFields;
  compensationType.onchange = syncProjectFields;
  syncProjectFields();

  form.onsubmit = (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const description = modal.querySelector("#newProjectDescription").value.trim();
    const deliverables = parseProjectLines(
      modal.querySelector("#newProjectDeliverables").value,
    );
    const acceptance = parseProjectLines(
      modal.querySelector("#newProjectAcceptanceCriteria").value,
    );
    modal.querySelector("[data-preview-title]").textContent =
      modal.querySelector("#newProjectTitle").value.trim();
    modal.querySelector("[data-preview-category]").textContent =
      modal.querySelector("#newProjectCategory").value;
    modal.querySelector("[data-preview-description]").textContent = description;
    modal.querySelector("[data-preview-deliverables]").textContent =
      deliverables.length ? deliverables.join(" · ") : "Not added yet";
    modal.querySelector("[data-preview-acceptance]").textContent =
      acceptance.length ? acceptance.join(" · ") : "Not added yet";
    modal.querySelector("[data-preview-workload]").textContent =
      modal.querySelector("#newProjectEstimatedHours").value
        ? modal.querySelector("#newProjectEstimatedHours").value + " hours"
        : "Not specified";
    preview.hidden = false;
    modal.querySelector("#projectPreviewTitle").focus();
    if (notice) {
      notice.textContent = "Preview only. Choose Save draft or Publish project to store this listing.";
      notice.hidden = false;
      notice.dataset.state = "info";
    }
  };

  const createProject = async (status) => {
    if (saveDraftButton.disabled || publishButton.disabled) return;
    modal.querySelector("#newProjectDeliverables").setCustomValidity("");
    modal.querySelector("#newProjectAcceptanceCriteria").setCustomValidity("");
    compensationDetails.setCustomValidity("");
    if (!form.reportValidity()) return;

    const title = modal.querySelector("#newProjectTitle").value.trim();
    const description = modal.querySelector("#newProjectDescription").value.trim();
    const deliverables = parseProjectLines(
      modal.querySelector("#newProjectDeliverables").value,
    );
    const acceptanceCriteria = parseProjectLines(
      modal.querySelector("#newProjectAcceptanceCriteria").value,
    );
    const selectedCompensationType = compensationType.value;
    const selectedCompensationDetails = compensationDetails.value.trim();

    if (status === "published") {
      if (!deliverables.length || !acceptanceCriteria.length) {
        const missingField = !deliverables.length
          ? modal.querySelector("#newProjectDeliverables")
          : modal.querySelector("#newProjectAcceptanceCriteria");
        missingField.setCustomValidity(
          "Add at least one item before publishing this project.",
        );
        missingField.reportValidity();
        missingField.addEventListener("input", () => missingField.setCustomValidity(""), { once: true });
        return;
      }
      if (
        selectedCompensationType !== "experience" &&
        !selectedCompensationDetails
      ) {
        compensationDetails.setCustomValidity(
          "Add clear compensation details before publishing.",
        );
        compensationDetails.reportValidity();
        compensationDetails.addEventListener("input", () => compensationDetails.setCustomValidity(""), { once: true });
        return;
      }
    }

    const estimatedHoursInput = modal.querySelector("#newProjectEstimatedHours");
    const maxContributorInput = modal.querySelector("#newProjectMaxContributors");
    const isIndividual = opportunityType.value === "individual";
    const applicationDeadline = modal.querySelector("#newProjectApplicationDeadline").value;
    const skills = parseSkills(modal.querySelector("#newProjectSkills").value);
    const payload = {
      business_id: currentBusiness.id,
      created_by: currentUser.id,
      title,
      slug: makeProjectSlug(title),
      description,
      objectives: description,
      category: modal.querySelector("#newProjectCategory").value,
      opportunity_type: opportunityType.value,
      compensation_type: selectedCompensationType,
      compensation_details: selectedCompensationDetails || null,
      skills,
      difficulty: modal.querySelector("#newProjectDifficulty").value,
      estimated_hours: estimatedHoursInput.value
        ? Number(estimatedHoursInput.value)
        : null,
      max_contributors: isIndividual ? 1 : Math.max(2, Number(maxContributorInput.value) || 2),
      deliverables,
      acceptance_criteria: acceptanceCriteria,
      application_deadline: applicationDeadline
        ? new Date(applicationDeadline + "T23:59:59").toISOString()
        : null,
      status,
      featured: false,
    };

    saveDraftButton.disabled = true;
    publishButton.disabled = true;
    saveDraftButton.textContent = status === "draft" ? "Saving…" : "Save draft";
    publishButton.textContent = status === "published" ? "Publishing…" : "Publish project";
    if (notice) {
      notice.textContent = status === "draft" ? "Saving your draft…" : "Publishing your project…";
      notice.hidden = false;
      notice.dataset.state = "info";
    }

    try {
      const { data, error } = await supabase
        .from("projects")
        .insert(payload)
        .select("id, title, slug, description, status, category, opportunity_type, compensation_type, compensation_details, skills, difficulty, estimated_hours, max_contributors, deliverables, acceptance_criteria, created_at")
        .single();
      if (error) throw error;

      closeProjectModal();

      // The insert is already committed. A refresh failure must not make a
      // successful save look like a failed write to the business owner.
      try {
        businessWorkspaceData.loaded = false;
        businessWorkspaceData.error = null;
        businessWorkspaceData.loading = null;
        await loadBusinessWorkspaceData();

        if (status === "published") {
          await loadProjects();
        }

        const content = document.querySelector("#businessWorkspaceContent");
        const selectedTab = content?.querySelector("[data-business-tab][aria-selected='true']");
        if (content && selectedTab) {
          renderBusinessWorkspaceTab(selectedTab.dataset.businessTab, content);
        }
      } catch (refreshError) {
        console.error("Project saved, but workspace refresh failed:", refreshError);
      }

      toast(
        status === "published"
          ? "Project published and added to the marketplace."
          : "Project draft saved to your business workspace.",
      );
      return data;
    } catch (error) {
      console.error("Unable to save DBBLE project:", error);
      if (notice?.isConnected) {
        notice.textContent =
          error?.message || "We couldn't save this project. Please review your details and try again.";
        notice.hidden = false;
        notice.dataset.state = "error";
      } else {
        toast(error?.message || "We couldn't save this project. Please try again.");
      }
    } finally {
      if (saveDraftButton.isConnected) {
        saveDraftButton.disabled = false;
        saveDraftButton.textContent = "Save draft";
      }
      if (publishButton.isConnected) {
        publishButton.disabled = false;
        publishButton.textContent = "Publish project";
      }
    }
  };

  saveDraftButton.onclick = () => void createProject("draft");
  publishButton.onclick = () => void createProject("published");
  modal.querySelector("#newProjectTitle").focus();
}

function handleDocumentKeydown(event) {
  const modal = document.querySelector("#projectModal");
  if (!modal) return;
  if (event.key === "Escape") {
    event.preventDefault();
    closeProjectModal();
    return;
  }
  if (event.key !== "Tab") return;
  const focusable = [
    ...modal.querySelectorAll(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  ];
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (!modal.contains(document.activeElement)) {
    event.preventDefault();
    first.focus();
  } else if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}
function initializeHomeRoute() {
  populateHome();
}
function getFilteredProjects() {
  const term = state.search.trim().toLowerCase();
  let items = projects.filter((project) => {
    const searchableText = [
      project.title,
      project.business,
      project.category,
      project.type,
      ...project.skills,
    ]
      .join(" ")
      .toLowerCase();
    return searchableText.includes(term);
  });
  if (state.category !== "All") {
    items = items.filter((project) => project.category === state.category);
  }
  if (state.type !== "All") {
    items = items.filter((project) => project.type === state.type);
  }
  if (state.difficulties.length) {
    items = items.filter((project) =>
      state.difficulties.includes(project.difficulty),
    );
  }
  if (state.positions.length) {
    items = items.filter((project) =>
      state.positions.includes(project.participation),
    );
  }
  if (state.sort === "Newest") {
    items.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  } else if (state.sort === "Hours") {
    items.sort((a, b) => parseInt(a.hours, 10) - parseInt(b.hours, 10));
  } else {
    items.sort(
      (a, b) =>
        Number(b.featured) - Number(a.featured) ||
        Date.parse(b.createdAt) - Date.parse(a.createdAt),
    );
  }
  return items;
}
function initializeMarketplaceRoute() {
  populateMarketplace();
  const search = document.querySelector("#searchInput");
  syncSearchPlaceholder();
  const renderGrid = () => {
    state.search = search.value;
    const items = getFilteredProjects();
    const grid = document.querySelector("#marketGrid");
    document.querySelector("#resultCount").textContent =
      `${items.length} project${items.length === 1 ? "" : "s"}`;
    const emptyState =
      projects.length === 0
        ? makeProjectStatusMessage(
            projectsLoadError
              ? "Projects couldn't be loaded. Please refresh and try again."
              : "No published projects yet. Check back soon.",
          )
        : cloneTemplate("empty-projects-template");

    grid.replaceChildren(
      ...(items.length ? items.map(makeProjectCard) : [emptyState]),
    );
  };
  search.oninput = renderGrid;
  document.querySelector("#categorySelect").onchange = (event) => {
    state.category = event.target.value;
    renderGrid();
  };
  document.querySelector("#typeSelect").onchange = (event) => {
    state.type = event.target.value;
    document.querySelectorAll('input[name="quickType"]').forEach((input) => {
      const selected = input.value === state.type;
      input.checked = selected;
      input
        .closest(".opportunity-type-option")
        .classList.toggle("selected", selected);
    });
    renderGrid();
  };
  document.querySelector("#sortSelect").onchange = (event) => {
    state.sort = event.target.value;
    renderGrid();
  };
  document.querySelectorAll('input[name="quickType"]').forEach((input) => {
    input.onchange = () => {
      state.type = input.value;
      document.querySelector("#typeSelect").value = state.type;
      document.querySelectorAll('input[name="quickType"]').forEach((option) => {
        const selected = option === input;
        option.checked = selected;
        option
          .closest(".opportunity-type-option")
          .classList.toggle("selected", selected);
      });
      renderGrid();
    };
  });
  document.querySelectorAll("[data-filter-difficulty]").forEach((input) => {
    input.onchange = () => {
      state.difficulties = [
        ...document.querySelectorAll("[data-filter-difficulty]:checked"),
      ].map((selected) => selected.value);
      renderGrid();
    };
  });
  document.querySelectorAll("[data-filter-position]").forEach((input) => {
    input.onchange = () => {
      state.positions = [
        ...document.querySelectorAll("[data-filter-position]:checked"),
      ].map((selected) => selected.value);
      renderGrid();
    };
  });
  renderGrid();
}

function setProjectApplicationNotice(message, kind = "info") {
  const notice = document.querySelector("#applyNotice");
  if (!notice) return;
  notice.textContent = message;
  notice.dataset.state = kind;
  notice.hidden = false;
}

function setProjectApplicationFormEnabled(form, enabled) {
  if (!form) return;
  form.querySelectorAll("input, textarea, button").forEach((field) => {
    field.disabled = !enabled;
  });
}

async function loadCurrentProjectApplication(projectId, form) {
  const submit = form?.querySelector('[type="submit"]');
  if (!currentUser?.id || !form) return;

  if (currentProfile?.account_type !== "Talent") {
    setProjectApplicationFormEnabled(form, false);
    setProjectApplicationNotice(
      "Applications are available to Talent accounts. Business accounts cannot apply to projects.",
      "info",
    );
    return;
  }

  if (submit) submit.disabled = true;
  const { data, error } = await supabase
    .from("applications")
    .select("id, status, created_at")
    .eq("project_id", projectId)
    .eq("applicant_id", currentUser.id)
    .maybeSingle();

  if (error) {
    console.error("Unable to check existing project application:", error);
    if (submit) submit.disabled = false;
    setProjectApplicationNotice(
      "We couldn't check your application status. Refresh the page before submitting.",
      "error",
    );
    return;
  }

  if (data) {
    setProjectApplicationFormEnabled(form, false);
    if (submit) submit.textContent = "Already applied";
    setProjectApplicationNotice(
      "You've already applied to this project. Current status: " +
        titleCase(data.status) +
        ".",
      data.status === "rejected" ? "error" : "success",
    );
    return;
  }

  if (submit) submit.disabled = false;
  setProjectApplicationNotice(
    "Your portfolio URL and short pitch will be shared with the business reviewing this application.",
    "info",
  );
}

async function submitProjectApplication(event, route, project) {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector('[type="submit"]');

  if (!currentUser?.id) {
    postAuthRoute = route;
    history.replaceState(null, "", "#auth");
    render();
    toast("Sign in or create a Talent account to apply.");
    return;
  }

  if (profileOnboardingRequired()) {
    postAuthRoute = route;
    history.replaceState(null, "", "#onboarding");
    render();
    return;
  }

  if (!form.reportValidity()) return;

  if (currentProfile?.account_type !== "Talent") {
    setProjectApplicationNotice(
      "Only Talent accounts can apply to projects. Your business account has not been changed.",
      "error",
    );
    return;
  }

  if (currentBusiness?.id && currentBusiness.id === project.businessId) {
    setProjectApplicationNotice(
      "You can't apply to a project posted by your own business.",
      "error",
    );
    return;
  }

  if (project.status !== "Open") {
    setProjectApplicationNotice(
      "This project is no longer accepting applications.",
      "error",
    );
    return;
  }

  const portfolioUrl = form.querySelector("#portfolio").value.trim();
  const proposedApproach = form.querySelector("#pitch").value.trim();
  let parsedPortfolioUrl;
  try {
    parsedPortfolioUrl = new URL(portfolioUrl);
  } catch {
    setProjectApplicationNotice("Enter a valid portfolio URL.", "error");
    return;
  }
  if (!["http:", "https:"].includes(parsedPortfolioUrl.protocol)) {
    setProjectApplicationNotice("Portfolio links must use http or https.", "error");
    return;
  }

  if (submit) {
    submit.disabled = true;
    submit.textContent = "Submitting…";
  }
  setProjectApplicationNotice("Submitting your application…", "info");

  try {
    const { data, error } = await supabase
      .from("applications")
      .insert({
        project_id: project.id,
        applicant_id: currentUser.id,
        portfolio_url: parsedPortfolioUrl.toString(),
        proposed_approach: proposedApproach,
      })
      .select("id, status, created_at")
      .single();

    if (error) {
      if (error.code === "23505") {
        setProjectApplicationFormEnabled(form, false);
        if (submit) submit.textContent = "Already applied";
        setProjectApplicationNotice(
          "You've already applied to this project. Your existing application was not duplicated.",
          "success",
        );
        return;
      }
      throw error;
    }

    talentWorkspaceData.loaded = false;
    talentWorkspaceData.error = null;
    setProjectApplicationFormEnabled(form, false);
    if (submit) submit.textContent = "Application submitted";
    setProjectApplicationNotice(
      "Application submitted successfully. You can track its status in your Talent workspace.",
      "success",
    );
    toast("Your project application was submitted.");
    return data;
  } catch (error) {
    console.error("Unable to submit DBBLE project application:", error);
    setProjectApplicationNotice(
      error?.message || "We couldn't submit your application. Please try again.",
      "error",
    );
  } finally {
    if (submit?.isConnected && !submit.disabled) {
      submit.textContent = "Submit Application";
    } else if (submit?.isConnected && form.querySelector("#applyNotice")?.dataset.state === "error") {
      submit.disabled = false;
      submit.textContent = "Submit Application";
    }
  }
}

function initializeProjectRoute(route) {
  const projectId = route.split("/")[1];
  const project = projects.find((item) => item.id === projectId);
  populateProjectDetail(projectId);
  const apply = document.querySelector("#applyForm");
  const submit = apply?.querySelector('[type="submit"]');
  if (!apply) return;

  apply.onsubmit = (event) => {
    void submitProjectApplication(event, route, project);
  };

  if (!currentUser) {
    if (submit) submit.disabled = false;
    setProjectApplicationNotice(
      "Sign in with a Talent account to submit your application.",
      "info",
    );
    return;
  }

  if (submit) submit.disabled = true;
  void loadCurrentProjectApplication(projectId, apply);
}
function setSelectedTab(tab, tabs, panel) {
  tabs.forEach((item) => {
    const selected = item === tab;
    item.classList.toggle("active", selected);
    item.setAttribute("aria-selected", selected);
    item.tabIndex = selected ? 0 : -1;
  });
  panel.setAttribute("aria-labelledby", tab.id);
}
function handleTabKeydown(event, tabs) {
  const index = tabs.indexOf(event.currentTarget);
  let nextIndex;
  if (event.key === "ArrowRight") nextIndex = (index + 1) % tabs.length;
  else if (event.key === "ArrowLeft")
    nextIndex = (index - 1 + tabs.length) % tabs.length;
  else if (event.key === "Home") nextIndex = 0;
  else if (event.key === "End") nextIndex = tabs.length - 1;
  else return;
  event.preventDefault();
  tabs[nextIndex].focus();
  tabs[nextIndex].click();
}

function relatedRecord(value) {
  return Array.isArray(value) ? value[0] ?? null : value ?? null;
}

function formatWorkspaceDate(value) {
  if (!value) return "Date not set";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date not set";
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function makeWorkspaceRow(title, details, status) {
  const row = document.createElement("article");
  row.className = "milestone";
  const information = document.createElement("div");
  const heading = document.createElement("b");
  heading.textContent = title || "Untitled record";
  information.append(heading);

  if (details) {
    const detail = document.createElement("p");
    detail.className = "business";
    detail.textContent = details;
    information.append(detail);
  }

  const stateLabel = document.createElement("span");
  stateLabel.className = "status";
  stateLabel.textContent = titleCase(status || "Not specified");
  row.append(information, stateLabel);
  return row;
}

function appendCollaborationLink(row, collaborationId) {
  if (!row || !collaborationId) return;
  const link = document.createElement("a");
  link.className = "text-link collaboration-open-link";
  link.href = "#collaboration/" + collaborationId;
  link.textContent = "Open collaboration space →";
  row.append(link);
}

function renderWorkspaceRows(list, records, emptyMessage) {
  if (!list) return;
  list.replaceChildren();
  if (!records.length) {
    const empty = document.createElement("p");
    empty.className = "prototype-note";
    empty.textContent = emptyMessage;
    list.append(empty);
    return;
  }
  list.append(...records);
}

function setWorkspaceSummary(content, message) {
  const summary = content.querySelector("[data-workspace-summary]");
  if (summary) summary.textContent = message;
}

function renderWorkspaceLoadState(content, message) {
  const list = content.querySelector("[data-workspace-list]");
  if (!list) return;
  const loading = document.createElement("p");
  loading.className = "prototype-note";
  loading.setAttribute("role", "status");
  loading.textContent = message;
  list.replaceChildren(loading);
}

async function loadTalentWorkspaceData() {
  const userId = currentUser?.id;
  if (!userId) throw new Error("Your signed-in account could not be identified.");
  if (talentWorkspaceData.userId === userId && talentWorkspaceData.loaded) return;
  if (talentWorkspaceData.userId === userId && talentWorkspaceData.loading) {
    return talentWorkspaceData.loading;
  }

  talentWorkspaceData = {
    userId,
    loaded: false,
    loading: null,
    error: null,
    applications: [],
    memberships: [],
  };

  const pending = (async () => {
    const [applicationsResult, membershipsResult] = await Promise.all([
      supabase
        .from("applications")
        .select(`
          id, project_id, portfolio_url, status, cover_message, proposed_approach, created_at, reviewed_at,
          project:projects!applications_project_id_fkey(
            id, title, category, status,
            business:businesses!projects_business_id_fkey(name)
          )
        `)
        .eq("applicant_id", userId)
        .order("created_at", { ascending: false }),
      supabase
        .from("collaboration_members")
        .select(`
          id, role, status, joined_at,
          collaboration:collaborations!collaboration_members_collaboration_id_fkey(
            id, status, started_at, completed_at,
            project:projects!collaborations_project_id_fkey(title, category),
            business:businesses!collaborations_business_id_fkey(name)
          )
        `)
        .eq("user_id", userId)
        .order("joined_at", { ascending: false }),
    ]);

    if (applicationsResult.error) throw applicationsResult.error;
    if (membershipsResult.error) throw membershipsResult.error;

    talentWorkspaceData.applications = applicationsResult.data ?? [];
    talentWorkspaceData.memberships = membershipsResult.data ?? [];
    talentWorkspaceData.loaded = true;
  })();

  talentWorkspaceData.loading = pending;
  try {
    await pending;
  } catch (error) {
    talentWorkspaceData.error = error;
    throw error;
  } finally {
    talentWorkspaceData.loading = null;
  }
}

function renderTalentWorkspaceTab(tabName, content) {
  if (tabName === "profile") {
    const profileName = content.querySelector("#talentProfileName");
    const profileBio = content.querySelector("#talentProfileBio");
    const skillRow = content.querySelector("#talentProfileSkills");
    if (profileName) profileName.textContent = currentProfile?.display_name || "Your profile";
    if (profileBio) {
      profileBio.textContent =
        currentProfile?.bio || "Add a short introduction to tell businesses what you are interested in.";
    }
    if (skillRow) {
      skillRow.replaceChildren(
        ...(currentProfile?.skills || []).map((skill) => {
          const chip = document.createElement("span");
          chip.className = "skill";
          chip.textContent = skill;
          return chip;
        }),
      );
      if (!currentProfile?.skills?.length) {
        const empty = document.createElement("span");
        empty.className = "prototype-note";
        empty.textContent = "No skills added yet.";
        skillRow.append(empty);
      }
    }
    const portfolioSummary = content.querySelector("[data-profile-summary]");
    if (portfolioSummary) {
      portfolioSummary.textContent = "Your profile, bio, and skills are saved to your DBBLE account.";
    }
    return;
  }

  const list = content.querySelector("[data-workspace-list]");
  if (talentWorkspaceData.error) {
    renderWorkspaceRows(list, [], "Workspace data couldn't be loaded. Refresh the page and try again.");
    setWorkspaceSummary(content, "Live workspace data is temporarily unavailable.");
    return;
  }
  if (!talentWorkspaceData.loaded) {
    renderWorkspaceLoadState(content, "Loading your workspace…");
    return;
  }

  const memberships = talentWorkspaceData.memberships
    .map((membership) => ({
      membership,
      collaboration: relatedRecord(membership.collaboration),
    }))
    .filter(({ membership, collaboration }) =>
      collaboration &&
      membership.status !== "removed" &&
      collaboration.status !== "cancelled" &&
      collaboration.status !== "disputed",
    );

  if (tabName === "active") {
    const active = memberships.filter(({ membership, collaboration }) =>
      collaboration.status === "active" &&
      ["active", "invited"].includes(membership.status),
    );
    renderWorkspaceRows(
      list,
      active.map(({ membership, collaboration }) => {
        const project = relatedRecord(collaboration.project);
        const business = relatedRecord(collaboration.business);
        const row = makeWorkspaceRow(
          project?.title || "Project details unavailable",
          [
            business?.name || "Business details unavailable",
            "Joined " + formatWorkspaceDate(membership.joined_at),
            "Role: " + titleCase(membership.role),
          ].join(" · "),
          membership.status === "invited" ? "Invited" : collaboration.status,
        );
        appendCollaborationLink(row, collaboration.id);
        return row;
      }),
      "You don't have a collaboration yet. When a business accepts your application, the shared project space will appear here.",
    );
    setWorkspaceSummary(
      content,
      active.length + " active collaboration" + (active.length === 1 ? "" : "s") + ". Open one to check milestones, deliverables, and submission status.",
    );
    return;
  }

  if (tabName === "applications") {
    const applications = talentWorkspaceData.applications;
    renderWorkspaceRows(
      list,
      applications.map((application) => {
        const project = relatedRecord(application.project);
        const business = relatedRecord(project?.business);
        const row = makeWorkspaceRow(
          project?.title || "Project details unavailable",
          [
            business?.name || "Business",
            "Applied " + formatWorkspaceDate(application.created_at),
            application.proposed_approach || application.cover_message || null,
          ].filter(Boolean).join(" · "),
          application.status,
        );
        if (application.portfolio_url) {
          try {
            const portfolioUrl = new URL(application.portfolio_url);
            if (["http:", "https:"].includes(portfolioUrl.protocol)) {
              const link = document.createElement("a");
              link.className = "text-link";
              link.href = portfolioUrl.toString();
              link.target = "_blank";
              link.rel = "noopener noreferrer";
              link.textContent = "View submitted portfolio ↗";
              row.append(link);
            }
          } catch {
            // Ignore malformed legacy portfolio URLs.
          }
        }
        return row;
      }),
      "You haven't applied to a project yet. Browse the marketplace and open a project to see its requirements before applying.",
    );
    setWorkspaceSummary(
      content,
      applications.length + " application" + (applications.length === 1 ? "" : "s") + " on your account. Pending applications are awaiting a response; reviewing applications are being considered.",
    );
    return;
  }

  if (tabName === "completed") {
    const completed = memberships.filter(({ membership, collaboration }) =>
      collaboration.status === "completed" || membership.status === "completed",
    );
    renderWorkspaceRows(
      list,
      completed.map(({ membership, collaboration }) => {
        const project = relatedRecord(collaboration.project);
        const business = relatedRecord(collaboration.business);
        return makeWorkspaceRow(
          project?.title || "Completed project",
          [
            business?.name || "Business",
            "Started " + formatWorkspaceDate(collaboration.started_at),
            collaboration.completed_at
              ? "Completed " + formatWorkspaceDate(collaboration.completed_at)
              : null,
          ].filter(Boolean).join(" · "),
          "Completed",
        );
      }),
      "Completed projects will appear here after a collaboration is closed out.",
    );
    setWorkspaceSummary(
      content,
      completed.length + " completed collaboration" + (completed.length === 1 ? "" : "s") + ".",
    );
  }
}

async function loadBusinessWorkspaceData() {
  const userId = currentUser?.id;
  const businessId = currentBusiness?.id;
  if (!userId || !businessId) {
    throw new Error("Your business workspace could not be identified.");
  }
  if (
    businessWorkspaceData.userId === userId &&
    businessWorkspaceData.businessId === businessId &&
    businessWorkspaceData.loaded
  ) return;
  if (
    businessWorkspaceData.userId === userId &&
    businessWorkspaceData.businessId === businessId &&
    businessWorkspaceData.loading
  ) return businessWorkspaceData.loading;

  businessWorkspaceData = {
    userId,
    businessId,
    loaded: false,
    loading: null,
    error: null,
    projects: [],
    applications: [],
    applicants: [],
    collaborations: [],
    membership: null,
  };

  const pending = (async () => {
    const [projectsResult, membershipResult, collaborationsResult] = await Promise.all([
      supabase
        .from("projects")
        .select("id, title, status, category, opportunity_type, compensation_type, created_at, application_deadline")
        .eq("business_id", businessId)
        .order("created_at", { ascending: false }),
      supabase
        .from("business_members")
        .select("id, user_id, role, joined_at")
        .eq("business_id", businessId)
        .eq("user_id", userId)
        .maybeSingle(),
      supabase
        .from("collaborations")
        .select("id, status, started_at, project:projects!collaborations_project_id_fkey(title)")
        .eq("business_id", businessId)
        .order("started_at", { ascending: false }),
    ]);

    if (projectsResult.error) throw projectsResult.error;
    if (membershipResult.error) throw membershipResult.error;
    if (collaborationsResult.error) throw collaborationsResult.error;

    businessWorkspaceData.projects = projectsResult.data ?? [];
    businessWorkspaceData.membership = membershipResult.data ?? null;
    businessWorkspaceData.collaborations = collaborationsResult.data ?? [];

    const projectIds = businessWorkspaceData.projects.map((project) => project.id);
    if (!projectIds.length) {
      businessWorkspaceData.applications = [];
      businessWorkspaceData.applicants = [];
      businessWorkspaceData.loaded = true;
      return;
    }

    const { data: applications, error: applicationsError } = await supabase
      .from("applications")
      .select("id, project_id, applicant_id, portfolio_url, status, cover_message, proposed_approach, created_at, reviewed_at")
      .in("project_id", projectIds)
      .order("created_at", { ascending: false });
    if (applicationsError) throw applicationsError;

    businessWorkspaceData.applications = applications ?? [];
    const applicantIds = [...new Set((applications ?? []).map((application) => application.applicant_id))];
    if (applicantIds.length) {
      const { data: applicants, error: applicantsError } = await supabase
        .from("profiles")
        .select("id, display_name, username, bio, skills, avatar_url, headline, profile_visibility")
        .in("id", applicantIds);
      if (applicantsError) throw applicantsError;
      businessWorkspaceData.applicants = applicants ?? [];
    } else {
      businessWorkspaceData.applicants = [];
    }

    businessWorkspaceData.loaded = true;
  })();

  businessWorkspaceData.loading = pending;
  try {
    await pending;
  } catch (error) {
    businessWorkspaceData.error = error;
    throw error;
  } finally {
    businessWorkspaceData.loading = null;
  }
}


function makeBusinessApplicationCard(application, project, applicant, canReview) {
  const card = document.createElement("article");
  card.className = "panel application-card";

  const header = document.createElement("div");
  header.className = "application-card-head";
  const identity = document.createElement("div");
  identity.className = "application-applicant-identity";
  if (applicant?.avatar_url) {
    const avatar = document.createElement("img");
    avatar.className = "application-applicant-avatar";
    avatar.src = applicant.avatar_url;
    avatar.alt = "";
    avatar.loading = "lazy";
    identity.append(avatar);
  }
  const identityCopy = document.createElement("div");
  const heading = document.createElement("h3");
  heading.textContent = applicant?.display_name || (applicant?.username ? "@" + applicant.username : "Applicant");
  if (applicant?.username && applicant?.profile_visibility === "public") {
    const profileLink = document.createElement("a");
    profileLink.className = "application-profile-link";
    profileLink.href = "#profile/" + encodeURIComponent(applicant.username);
    profileLink.textContent = heading.textContent;
    heading.replaceChildren(profileLink);
  }
  identityCopy.append(heading);
  if (applicant?.headline) {
    const headline = document.createElement("p");
    headline.className = "application-applicant-headline";
    headline.textContent = applicant.headline;
    identityCopy.append(headline);
  }
  identity.append(identityCopy);

  const projectLine = document.createElement("p");
  projectLine.className = "business";
  projectLine.textContent =
    (project?.title || "Project") +
    " · Applied " + formatWorkspaceDate(application.created_at);
  identity.append(projectLine);

  const status = document.createElement("span");
  status.className = "status application-status";
  status.textContent = titleCase(application.status);
  header.append(identity, status);
  card.append(header);

  if (applicant?.bio) {
    const bio = document.createElement("p");
    bio.textContent = applicant.bio;
    card.append(bio);
  }

  const approach = application.proposed_approach || application.cover_message;
  if (approach) {
    const approachBlock = document.createElement("div");
    approachBlock.className = "application-approach";
    const label = document.createElement("b");
    label.textContent = "Application pitch";
    const text = document.createElement("p");
    text.textContent = approach;
    approachBlock.append(label, text);
    card.append(approachBlock);
  }

  if (application.portfolio_url) {
    try {
      const portfolioUrl = new URL(application.portfolio_url);
      if (["http:", "https:"].includes(portfolioUrl.protocol)) {
        const portfolio = document.createElement("a");
        portfolio.className = "text-link application-portfolio";
        portfolio.href = portfolioUrl.toString();
        portfolio.target = "_blank";
        portfolio.rel = "noopener noreferrer";
        portfolio.textContent = "View portfolio ↗";
        card.append(portfolio);
      }
    } catch {
      // Ignore malformed legacy portfolio URLs rather than rendering unsafe links.
    }
  }

  if (Array.isArray(applicant?.skills) && applicant.skills.length) {
    const skills = document.createElement("div");
    skills.className = "skill-row application-skills";
    applicant.skills.slice(0, 12).forEach((skill) => {
      const chip = document.createElement("span");
      chip.className = "skill";
      chip.textContent = skill;
      skills.append(chip);
    });
    card.append(skills);
  }

  if (canReview && ["pending", "reviewing"].includes(application.status)) {
    const actions = document.createElement("div");
    actions.className = "application-actions";
    const projectCanAccept = project?.status === "published";

    if (application.status === "pending" && projectCanAccept) {
      const reviewButton = document.createElement("button");
      reviewButton.type = "button";
      reviewButton.className = "btn btn-secondary";
      reviewButton.textContent = "Mark as reviewing";
      reviewButton.onclick = () =>
        void handleBusinessApplicationDecision(application, "reviewing", card);
      actions.append(reviewButton);
    }

    const rejectButton = document.createElement("button");
    rejectButton.type = "button";
    rejectButton.className = "btn btn-secondary";
    rejectButton.textContent = "Reject application";
    rejectButton.onclick = () =>
      void handleBusinessApplicationDecision(application, "rejected", card);
    actions.append(rejectButton);

    if (projectCanAccept) {
      const acceptButton = document.createElement("button");
      acceptButton.type = "button";
      acceptButton.className = "btn btn-primary";
      acceptButton.textContent = "Accept & start collaboration";
      acceptButton.onclick = () =>
        void handleBusinessApplicationDecision(application, "accepted", card);
      actions.append(acceptButton);
    } else {
      const closedNote = document.createElement("p");
      closedNote.className = "prototype-note";
      closedNote.textContent = "This project is closed. New collaborators cannot be accepted.";
      actions.append(closedNote);
    }

    const actionHint = document.createElement("p");
    actionHint.className = "application-action-hint";
    actionHint.textContent = projectCanAccept
      ? "Accepting creates a shared collaboration workspace for you and this talent."
      : "This project is closed, so you can no longer accept another collaborator.";
    actions.prepend(actionHint);
    card.append(actions);
  } else if (!canReview && ["pending", "reviewing"].includes(application.status)) {
    const readOnly = document.createElement("p");
    readOnly.className = "prototype-note";
    readOnly.textContent = "You can view applicants, but only a business owner, admin, project manager, or reviewer can make application decisions.";
    card.append(readOnly);
  } else {
    const reviewed = document.createElement("p");
    reviewed.className = "prototype-note";
    reviewed.textContent = application.reviewed_at
      ? "Reviewed " + formatWorkspaceDate(application.reviewed_at)
      : "This application is no longer awaiting review.";
    card.append(reviewed);
  }

  return card;
}

async function handleBusinessApplicationDecision(application, decision, card) {
  if (!currentUser?.id || !card) return;
  const buttons = [...card.querySelectorAll("button")];
  buttons.forEach((button) => {
    button.disabled = true;
    if (
      (decision === "accepted" && button.textContent === "Accept & start collaboration") ||
      (decision === "rejected" && button.textContent === "Reject application") ||
      (decision === "reviewing" && button.textContent === "Mark as reviewing")
    ) {
      button.textContent = "Saving…";
    }
  });

  try {
    const { data, error } = await supabase
      .from("applications")
      .update({ status: decision })
      .eq("id", application.id)
      .in("status", ["pending", "reviewing"])
      .select("id, status")
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      throw new Error("This application has already changed. Refresh the workspace and review its current status.");
    }

    if (decision === "accepted") {
      const { data: membership, error: membershipError } = await supabase
        .from("collaboration_members")
        .select("collaboration_id")
        .eq("source_application_id", application.id)
        .eq("user_id", application.applicant_id)
        .maybeSingle();
      if (membershipError) throw membershipError;
      if (!membership?.collaboration_id) {
        throw new Error("The application was updated but its collaboration membership could not be confirmed. Refresh the workspace before taking another action.");
      }
    }

    businessWorkspaceData.loaded = false;
    businessWorkspaceData.error = null;
    businessWorkspaceData.loading = null;
    await loadBusinessWorkspaceData();
    if (decision === "accepted") {
      await loadProjects();
    }

    const content = document.querySelector("#businessWorkspaceContent");
    const selectedTab = content?.querySelector(
      "[data-business-tab][aria-selected='true']",
    );
    if (activeRoute === "#business" && content && selectedTab) {
      renderBusinessWorkspaceTab(selectedTab.dataset.businessTab, content);
    }

    if (decision === "accepted") {
      toast("Application accepted. A collaboration and contributor membership were created.");
    } else if (decision === "rejected") {
      toast("Application rejected.");
    } else {
      toast("Application marked as reviewing.");
    }
    return data;
  } catch (error) {
    console.error("Unable to review DBBLE application:", error);
    toast(error?.message || "We couldn't update this application. Please try again.");
    buttons.forEach((button) => {
      button.disabled = false;
      if (button.textContent === "Saving…") {
        button.textContent =
          decision === "accepted"
            ? "Accept & start collaboration"
            : decision === "rejected"
              ? "Reject application"
              : "Mark as reviewing";
      }
    });
  }
}

function renderBusinessWorkspaceTab(tabName, content) {
  const list = content.querySelector("[data-workspace-list]");
  if (businessWorkspaceData.error) {
    renderWorkspaceRows(list, [], "Business data couldn't be loaded. Refresh the page and try again.");
    setWorkspaceSummary(content, "Live business workspace data is temporarily unavailable.");
    return;
  }
  if (!businessWorkspaceData.loaded) {
    renderWorkspaceLoadState(content, "Loading your business workspace…");
    return;
  }

  if (tabName === "published") {
    const applicationsByProject = new Map();
    businessWorkspaceData.applications.forEach((application) => {
      applicationsByProject.set(
        application.project_id,
        (applicationsByProject.get(application.project_id) ?? 0) + 1,
      );
    });
    const projects = businessWorkspaceData.projects;
    renderWorkspaceRows(
      list,
      projects.map((project) => {
        const applicationCount = applicationsByProject.get(project.id) ?? 0;
        return makeWorkspaceRow(
          project.title,
          [
            project.category || "Uncategorized",
            titleCase(project.opportunity_type),
            applicationCount + " application" + (applicationCount === 1 ? "" : "s"),
            "Created " + formatWorkspaceDate(project.created_at),
          ].join(" · "),
          project.status,
        );
      }),
      "You haven't posted a project yet. Choose Post a project to create your first opportunity and invite talent to apply.",
    );
    setWorkspaceSummary(
      content,
      projects.length + " project" + (projects.length === 1 ? "" : "s") + " · " +
      businessWorkspaceData.applications.length + " application" +
      (businessWorkspaceData.applications.length === 1 ? "" : "s") + ".",
    );
    return;
  }

  if (tabName === "collaborations") {
    const records = businessWorkspaceData.collaborations ?? [];
    renderWorkspaceRows(
      list,
      records.map((collaboration) => {
        const project = relatedRecord(collaboration.project);
        const row = makeWorkspaceRow(project?.title || "Project details unavailable", "Started " + formatWorkspaceDate(collaboration.started_at), collaboration.status);
        appendCollaborationLink(row, collaboration.id);
        return row;
      }),
      "Accepted applicants will appear here once a collaboration is created.",
    );
    setWorkspaceSummary(content, records.length + " collaboration" + (records.length === 1 ? "" : "s") + " across your business.");
    return;
  }

  if (tabName === "applications") {
    const projectById = new Map(
      businessWorkspaceData.projects.map((project) => [project.id, project]),
    );
    const applicantById = new Map(
      businessWorkspaceData.applicants.map((applicant) => [applicant.id, applicant]),
    );
    const reviewRoles = new Set(["owner", "admin", "project_manager", "reviewer"]);
    const canReview = reviewRoles.has(businessWorkspaceData.membership?.role);
    const applications = businessWorkspaceData.applications;

    renderWorkspaceRows(
      list,
      applications.map((application) =>
        makeBusinessApplicationCard(
          application,
          projectById.get(application.project_id),
          applicantById.get(application.applicant_id),
          canReview,
        ),
      ),
      "No applications have been submitted to this business's projects yet.",
    );

    const pendingCount = applications.filter((application) =>
      ["pending", "reviewing"].includes(application.status),
    ).length;
    setWorkspaceSummary(
      content,
      applications.length + " application" +
        (applications.length === 1 ? "" : "s") +
        " across your projects · " + pendingCount + " awaiting a decision.",
    );
    return;
  }

  if (tabName === "team") {
    const membership = businessWorkspaceData.membership;
    renderWorkspaceRows(
      list,
      membership
        ? [
            makeWorkspaceRow(
              "Your account",
              "Joined " + formatWorkspaceDate(membership.joined_at),
              membership.role,
            ),
          ]
        : [],
      "No membership record was found for your account in this business.",
    );
    setWorkspaceSummary(
      content,
      "Your current business role is " + titleCase(membership?.role || "not assigned") + ". Inviting and managing other team members isn't available yet.",
    );
  }
}

async function loadCollaborationWorkspaceData(collaborationId) {
  const [collaborationResult, membersResult, milestonesResult, deliverablesResult, checklistResult] = await Promise.all([
    supabase.from("collaborations").select(
      "id, project_id, business_id, status, started_at, completed_at, project:projects!collaborations_project_id_fkey(id, title, description, deliverables, acceptance_criteria), business:businesses!collaborations_business_id_fkey(id, name)"
    ).eq("id", collaborationId).maybeSingle(),
    supabase.from("collaboration_members").select(
      "id, user_id, role, status, joined_at, profile:profiles!collaboration_members_user_id_fkey(display_name, username, avatar_url)"
    ).eq("collaboration_id", collaborationId).order("joined_at", { ascending: true }),
    supabase.from("milestones").select(
      "id, title, description, status, due_date, completed_at, sort_order, created_at"
    ).eq("collaboration_id", collaborationId).order("sort_order", { ascending: true }).order("created_at", { ascending: true }),
    supabase.from("deliverables").select(
      "id, collaboration_id, title, description, acceptance_criteria, due_date, status, created_at"
    ).eq("collaboration_id", collaborationId).order("created_at", { ascending: true }),
    supabase.from("collaboration_checklist_items").select("id, collaboration_id, deliverable_id, parent_id, title, sort_order, is_complete, completed_by, completed_at, claimed_by, claimed_at, claim_expires_at, category").eq("collaboration_id", collaborationId).order("sort_order", { ascending: true }).order("created_at", { ascending: true }),
  ]);
  if (collaborationResult.error) throw collaborationResult.error;
  if (membersResult.error) throw membersResult.error;
  if (milestonesResult.error) throw milestonesResult.error;
  if (deliverablesResult.error) throw deliverablesResult.error;
  if (checklistResult.error) throw checklistResult.error;
  if (!collaborationResult.data) throw new Error("This collaboration space isn't available to your account.");

  const collaboration = collaborationResult.data;
  const deliverables = deliverablesResult.data ?? [];
  let checklist = checklistResult.data ?? [];
  if (deliverables.length && currentUser?.id) {
    for (const [index, source] of deliverables.entries()) {
      let { data: root, error: lookupError } = await supabase.from("collaboration_checklist_items")
        .select("id, collaboration_id, deliverable_id, parent_id, title, sort_order, is_complete, completed_by, completed_at, claimed_by, claimed_at, claim_expires_at, category")
        .eq("deliverable_id", source.id).maybeSingle();
      if (lookupError) throw lookupError;
      let createdHere = false;
      if (!root) {
        const { data: inserted, error: insertError } = await supabase.from("collaboration_checklist_items")
          .insert({ collaboration_id: collaborationId, deliverable_id: source.id, title: source.title || `Item ${index + 1}`, sort_order: index, created_by: currentUser.id })
          .select("id, collaboration_id, deliverable_id, parent_id, title, sort_order, is_complete, completed_by, completed_at, claimed_by, claimed_at, claim_expires_at, category").maybeSingle();
        if (insertError && insertError.code !== "23505") throw insertError;
        if (inserted) { root = inserted; createdHere = true; }
        else {
          const { data: racedRoot, error: racedLookupError } = await supabase.from("collaboration_checklist_items")
            .select("id, collaboration_id, deliverable_id, parent_id, title, sort_order, is_complete, completed_by, completed_at, claimed_by, claimed_at, claim_expires_at, category")
            .eq("deliverable_id", source.id).maybeSingle();
          if (racedLookupError) throw racedLookupError;
          root = racedRoot;
        }
      }
      if (!root) throw new Error(`Couldn't initialize checklist item: ${source.title || `Item ${index + 1}`}`);
      if (createdHere && Array.isArray(source.acceptance_criteria) && source.acceptance_criteria.length) {
        const children = source.acceptance_criteria.map((criterion, childIndex) => ({
          collaboration_id: collaborationId, deliverable_id: source.id, parent_id: root.id,
          title: typeof criterion === "string" ? criterion : criterion?.title || criterion?.description || `Subitem ${childIndex + 1}`,
          sort_order: childIndex, created_by: currentUser.id,
        }));
        const { error: childError } = await supabase.from("collaboration_checklist_items").insert(children);
        if (childError) throw childError;
      }
    }
    const { data: refreshedChecklist, error: refreshError } = await supabase.from("collaboration_checklist_items")
      .select("id, collaboration_id, deliverable_id, parent_id, title, sort_order, is_complete, completed_by, completed_at, claimed_by, claimed_at, claim_expires_at, category")
      .eq("collaboration_id", collaborationId).order("sort_order", { ascending: true }).order("created_at", { ascending: true });
    if (refreshError) throw refreshError;
    checklist = refreshedChecklist ?? [];
  }
  const deliverableIds = deliverables.map((item) => item.id);
  let submissions = [];
  let reviews = [];
  let revisionRequests = [];
  let contributions = [];

  if (deliverableIds.length) {
    const submissionsResult = await supabase.from("submissions").select(
      "id, deliverable_id, submitted_by, version, submission_text, file_urls, storage_paths, external_url, status, submitted_at, collaboration_id"
    ).in("deliverable_id", deliverableIds).order("version", { ascending: false });
    if (submissionsResult.error) throw submissionsResult.error;
    submissions = submissionsResult.data ?? [];

    const submissionIds = submissions.map((item) => item.id);
    if (submissionIds.length) {
      const [reviewsResult, revisionResult, contributionsResult] = await Promise.all([
        supabase.from("submission_reviews").select(
          "id, submission_id, reviewer_id, decision, feedback, created_at"
        ).in("submission_id", submissionIds).order("created_at", { ascending: false }),
        supabase.from("revision_requests").select(
          "id, submission_id, instructions, status, created_at, addressed_at"
        ).in("submission_id", submissionIds).order("created_at", { ascending: false }),
        supabase.from("contribution_records").select(
          "id, collaboration_id, collaboration_member_id, deliverable_id, submission_id, title, description, contribution_type, evidence, status, submitted_at, verified_at"
        ).in("submission_id", submissionIds).order("submitted_at", { ascending: false }),
      ]);
      if (reviewsResult.error) throw reviewsResult.error;
      if (revisionResult.error) throw revisionResult.error;
      if (contributionsResult.error) throw contributionsResult.error;
      reviews = reviewsResult.data ?? [];
      revisionRequests = revisionResult.data ?? [];
      contributions = contributionsResult.data ?? [];
    }
  }

  let businessRole = null;
  if (currentBusiness?.id === collaboration.business_id) {
    const { data, error } = await supabase.from("business_members").select("role")
      .eq("business_id", collaboration.business_id).eq("user_id", currentUser.id).maybeSingle();
    if (error) throw error;
    businessRole = data?.role ?? null;
  }

  const members = membersResult.data ?? [];
  const roles = ["owner", "admin", "project_manager", "reviewer"];
  const isBusinessReviewer = roles.includes(businessRole);
  const myMembership = members.find((member) =>
    member.user_id === currentUser?.id && member.status === "active"
  ) ?? null;

  return {
    collaboration,
    members,
    milestones: milestonesResult.data ?? [],
    deliverables,
    checklist,
    submissions,
    reviews,
    revisionRequests,
    contributions,
    businessRole,
    myMembership,
    canManage: collaboration.status === "active" &&
      ["owner", "admin", "project_manager"].includes(businessRole),
    canReview: collaboration.status === "active" && isBusinessReviewer,
    canVerify: ["active", "completed"].includes(collaboration.status) && isBusinessReviewer,
    canSubmit: collaboration.status === "active" && Boolean(myMembership),
  };
}

function makeCollaborationMilestoneCard(milestone, canManage, collaborationId) {
  const card = document.createElement("article");
  card.className = "milestone collaboration-milestone";
  const content = document.createElement("div");
  content.className = "collaboration-milestone-content";
  const title = document.createElement("h3");
  title.textContent = milestone.title || "Untitled milestone";
  content.append(title);
  if (milestone.description) {
    const description = document.createElement("p");
    description.className = "business";
    description.textContent = milestone.description;
    content.append(description);
  }
  const due = document.createElement("p");
  due.className = "collaboration-meta";
  due.textContent = milestone.due_date ? "Due " + formatWorkspaceDate(milestone.due_date) : "No due date";
  content.append(due);
  const status = document.createElement("span");
  status.className = "status";
  status.textContent = titleCase(milestone.status);
  card.append(content, status);
  if (canManage && ["upcoming", "delayed", "in_progress"].includes(milestone.status)) {
    const action = document.createElement("button");
    action.type = "button";
    action.className = "btn btn-secondary collaboration-milestone-action";
    const nextStatus = milestone.status === "in_progress" ? "completed" : "in_progress";
    action.textContent = nextStatus === "completed" ? "Mark complete" :
      milestone.status === "delayed" ? "Resume milestone" : "Start milestone";
    action.onclick = () => void updateCollaborationMilestone(collaborationId, milestone, nextStatus, action);
    card.append(action);
  }
  return card;
}

async function updateSharedChecklistItem(item, isComplete, collaborationId) {
  const rows = window.__dbbleChecklist || [];
  const ids = [item.id];
  const collect = (parentId) => rows.filter((row) => row.parent_id === parentId).forEach((child) => { ids.push(child.id); collect(child.id); });
  collect(item.id);
  const payload = { is_complete: isComplete, completed_by: isComplete ? currentUser?.id : null, completed_at: isComplete ? new Date().toISOString() : null, updated_at: new Date().toISOString() };
  const { error } = await supabase.from("collaboration_checklist_items").update(payload).in("id", ids);
  if (error) { showToast(error.message || "Couldn't update checklist.", "error"); return; }
  await refreshCollaborationWorkspace(collaborationId);
}

async function addSharedChecklistSubitem(parent, collaborationId, button) {
  const title = window.prompt("What needs to be done?");
  if (!title?.trim()) return;
  button.disabled = true;
  const siblings = (window.__dbbleChecklist || []).filter((item) => item.parent_id === parent.id);
  const { error } = await supabase.from("collaboration_checklist_items").insert({ collaboration_id: collaborationId, deliverable_id: parent.deliverable_id, parent_id: parent.id, title: title.trim(), sort_order: siblings.length, created_by: currentUser.id });
  button.disabled = false;
  if (error) { showToast(error.message || "Couldn't add subitem.", "error"); return; }
  await refreshCollaborationWorkspace(collaborationId);
}

async function addSharedChecklistRoot(collaborationId, button) {
  const title = window.prompt("Name this work-plan step:");
  if (!title?.trim()) return;
  const category = window.prompt("Category for this step (e.g. Research, Design, Build):", "General");
  if (category === null) return;
  button.disabled = true;
  const roots = (window.__dbbleChecklist || []).filter((item) => !item.parent_id);
  const { error } = await supabase.from("collaboration_checklist_items").insert({ collaboration_id: collaborationId, title: title.trim(), category: category.trim() || "General", sort_order: roots.length, created_by: currentUser.id });
  button.disabled = false;
  if (error) { showToast(error.message || "Couldn't add work-plan step.", "error"); return; }
  await refreshCollaborationWorkspace(collaborationId);
}

async function moveSharedChecklistItem(item, direction, collaborationId) {
  const rows = window.__dbbleChecklist || [];
  const siblings = rows.filter((row) => (row.parent_id || null) === (item.parent_id || null)).sort((a,b) => a.sort_order - b.sort_order);
  const index = siblings.findIndex((row) => row.id === item.id);
  const neighbor = siblings[index + direction];
  if (!neighbor) return;
  const { error } = await supabase.from("collaboration_checklist_items").update({ sort_order: neighbor.sort_order, updated_at: new Date().toISOString() }).eq("id", item.id);
  if (error) { showToast(error.message || "Couldn't reorder step.", "error"); return; }
  const { error: neighborError } = await supabase.from("collaboration_checklist_items").update({ sort_order: item.sort_order, updated_at: new Date().toISOString() }).eq("id", neighbor.id);
  if (neighborError) { showToast(neighborError.message || "Couldn't finish reordering.", "error"); }
  await refreshCollaborationWorkspace(collaborationId);
}

async function categorizeSharedChecklistItem(item, category, collaborationId) {
  const nextCategory = category.trim().slice(0, 60) || "General";
  const { error } = await supabase.from("collaboration_checklist_items").update({ category: nextCategory, updated_at: new Date().toISOString() }).eq("id", item.id);
  if (error) { showToast(error.message || "Couldn't update category.", "error"); return; }
  await refreshCollaborationWorkspace(collaborationId);
}

async function claimSharedChecklistItem(item, collaborationId) {
  const { error } = await supabase.rpc("claim_collaboration_checklist_item", { p_item_id: item.id });
  if (error) { showToast(error.message || "This item is already claimed.", "error"); await refreshCollaborationWorkspace(collaborationId); return; }
  await refreshCollaborationWorkspace(collaborationId);
}

async function releaseSharedChecklistItem(item, collaborationId) {
  const { error } = await supabase.rpc("release_collaboration_checklist_item", { p_item_id: item.id });
  if (error) { showToast(error.message || "Couldn't release this item.", "error"); return; }
  await refreshCollaborationWorkspace(collaborationId);
}

function renderSharedChecklist(data, container) {
  const rows = data.checklist || [];
  window.__dbbleChecklist = rows;
  container.classList.add("shared-checklist-tree");
  container.replaceChildren();
  const memberName = (userId) => {
    const member = data.members.find((entry) => entry.user_id === userId);
    const profile = relatedRecord(member?.profile);
    return profile?.display_name || (profile?.username ? "@" + profile.username : "Teammate");
  };
  const childrenOf = (id) => rows.filter((row) => row.parent_id === id).sort((a,b) => a.sort_order - b.sort_order);
  const roots = rows.filter((row) => !row.parent_id).sort((a,b) => a.sort_order - b.sort_order);
  const completed = rows.filter((row) => row.is_complete).length;
  const summary = document.createElement("div"); summary.className = "checklist-summary";
  const summaryLabel = document.createElement("strong"); summaryLabel.textContent = "Shared work plan";
  const summaryCount = document.createElement("span"); summaryCount.textContent = `${completed} of ${rows.length} steps complete`;
  summary.append(summaryLabel, summaryCount);
  const progressTrack = document.createElement("span"); progressTrack.className = "checklist-progress-track";
  progressTrack.setAttribute("role", "progressbar"); progressTrack.setAttribute("aria-label", "Shared checklist completion");
  progressTrack.setAttribute("aria-valuemin", "0"); progressTrack.setAttribute("aria-valuemax", String(rows.length)); progressTrack.setAttribute("aria-valuenow", String(completed));
  const progressFill = document.createElement("span"); progressFill.className = "checklist-progress-fill";
  progressFill.style.width = `${rows.length ? (completed / rows.length) * 100 : 0}%`; progressTrack.append(progressFill);
  container.append(summary, progressTrack);
  if (data.canManage) {
    const tools = document.createElement("div"); tools.className = "checklist-plan-tools";
    const addRoot = document.createElement("button"); addRoot.type = "button"; addRoot.className = "checklist-add-step"; addRoot.textContent = "+ Add step";
    addRoot.addEventListener("click", () => void addSharedChecklistRoot(data.collaboration.id, addRoot));
    tools.append(addRoot); container.append(tools);
  }
  const tree = document.createElement("ul"); tree.className = "checklist-tree checklist-root-list";
  const renderItem = (item, depth = 0) => {
    const node = document.createElement("li"); node.className = "checklist-node"; node.dataset.depth = String(depth);
    const row = document.createElement("div"); row.className = "checklist-row";
    const check = document.createElement("input"); check.type = "checkbox"; check.checked = item.is_complete;
    check.setAttribute("aria-label", `Mark ${item.title} ${item.is_complete ? "incomplete" : "complete"}`);
    check.addEventListener("change", () => void updateSharedChecklistItem(item, check.checked, data.collaboration.id));
    const childRows = childrenOf(item.id);
    const toggle = document.createElement("button"); toggle.type = "button"; toggle.className = "checklist-expand";
    toggle.textContent = childRows.length ? "▾" : "·"; toggle.setAttribute("aria-label", `Toggle subitems for ${item.title}`);
    const title = document.createElement("span"); title.className = "checklist-item-title"; title.textContent = item.title;
    if (item.is_complete) title.classList.add("is-complete");
    const category = document.createElement("span"); category.className = "checklist-category"; category.textContent = item.category || "General";
    row.append(check, toggle, title, category);
    const activeClaim = item.claimed_by && item.claim_expires_at && new Date(item.claim_expires_at).getTime() > Date.now();
    const claim = document.createElement("button"); claim.type = "button"; claim.className = "checklist-claim";
    if (activeClaim) {
      claim.textContent = item.claimed_by === currentUser?.id ? "Release" : `Working · ${memberName(item.claimed_by)}`;
      claim.disabled = item.claimed_by !== currentUser?.id;
      if (!claim.disabled) claim.addEventListener("click", () => void releaseSharedChecklistItem(item, data.collaboration.id));
    } else { claim.textContent = "Claim"; claim.addEventListener("click", () => void claimSharedChecklistItem(item, data.collaboration.id)); }
    row.append(claim);
    if (data.canManage) {
      const siblings = item.parent_id ? childrenOf(item.parent_id) : roots;
      const position = siblings.findIndex((entry) => entry.id === item.id);
      const moveUp = document.createElement("button"); moveUp.type = "button"; moveUp.className = "checklist-order"; moveUp.textContent = "↑"; moveUp.title = "Move up"; moveUp.disabled = position === 0;
      moveUp.addEventListener("click", () => void moveSharedChecklistItem(item, -1, data.collaboration.id));
      const moveDown = document.createElement("button"); moveDown.type = "button"; moveDown.className = "checklist-order"; moveDown.textContent = "↓"; moveDown.title = "Move down"; moveDown.disabled = position === siblings.length - 1;
      moveDown.addEventListener("click", () => void moveSharedChecklistItem(item, 1, data.collaboration.id));
      const categorySelect = document.createElement("select"); categorySelect.className = "checklist-category-select"; categorySelect.setAttribute("aria-label", `Categorize ${item.title}`);
      const categories = [...new Set(rows.map((entry) => entry.category || "General").concat(["General"]))].sort();
      categories.forEach((value) => { const option = document.createElement("option"); option.value = value; option.textContent = value; categorySelect.append(option); });
      const customOption = document.createElement("option"); customOption.value = "__new_category__"; customOption.textContent = "+ New category…"; categorySelect.append(customOption);
      categorySelect.value = categories.includes(item.category || "General") ? (item.category || "General") : "General";
      categorySelect.addEventListener("change", () => {
        if (categorySelect.value === "__new_category__") { const value = window.prompt("Name this category:"); categorySelect.value = item.category || "General"; if (value?.trim()) void categorizeSharedChecklistItem(item, value, data.collaboration.id); }
        else void categorizeSharedChecklistItem(item, categorySelect.value, data.collaboration.id);
      });
      row.append(moveUp, moveDown, categorySelect);
    }
    const add = document.createElement("button"); add.type = "button"; add.className = "checklist-add-subitem"; add.textContent = "+ Item";
    add.addEventListener("click", () => void addSharedChecklistSubitem(item, data.collaboration.id, add)); row.append(add);
    node.append(row);
    if (childRows.length) {
      const nested = document.createElement("ol"); nested.className = "checklist-children";
      childRows.forEach((child) => nested.append(renderItem(child, depth + 1)));
      toggle.addEventListener("click", () => { nested.hidden = !nested.hidden; toggle.textContent = nested.hidden ? "▸" : "▾"; toggle.setAttribute("aria-expanded", String(!nested.hidden)); });
      toggle.setAttribute("aria-expanded", "true"); node.append(nested);
    } else { toggle.disabled = true; toggle.setAttribute("aria-expanded", "false"); }
    if (depth === 0) {
      const deliverable = data.deliverables.find((entry) => entry.id === item.deliverable_id);
      if (deliverable) {
        const detail = makeCollaborationDeliverableCard(deliverable, data); detail.classList.add("checklist-submission-detail");
        const detailsToggle = document.createElement("button"); detailsToggle.type = "button"; detailsToggle.className = "checklist-detail-link"; detailsToggle.textContent = "Submission & review details";
        detailsToggle.addEventListener("click", () => { detail.hidden = !detail.hidden; detailsToggle.textContent = detail.hidden ? "Submission & review details" : "Hide submission details"; });
        detail.hidden = true; node.append(detailsToggle, detail);
      }
    }
    return node;
  };
  roots.forEach((item) => tree.append(renderItem(item)));
  container.append(tree);
}

function renderCollaborationWorkspace(data) {
  const project = relatedRecord(data.collaboration.project);
  if (window.__dbbleChecklistSync) clearInterval(window.__dbbleChecklistSync);
  const syncCollaborationId = data.collaboration.id;
  window.__dbbleChecklistSync = setInterval(async () => {
    if (!activeRoute.includes(syncCollaborationId)) return;
    try {
      await supabase.rpc("renew_collaboration_checklist_claims", { p_collaboration_id: syncCollaborationId });
      const latest = await loadCollaborationWorkspaceData(syncCollaborationId);
      if (activeRoute.includes(syncCollaborationId)) renderCollaborationWorkspace(latest);
    } catch (error) { console.warn("Shared checklist sync paused:", error); }
  }, 15000);
  const business = relatedRecord(data.collaboration.business);
  const title = document.querySelector("[data-collaboration-title]");
  const businessLine = document.querySelector("[data-collaboration-business]");
  const status = document.querySelector("[data-collaboration-status]");
  const milestonesList = document.querySelector("[data-collaboration-milestones]");
  const deliverablesList = document.querySelector("[data-collaboration-deliverables]");
  const teamList = document.querySelector("[data-collaboration-team]");
  const manager = document.querySelector("#milestoneManager");
  const form = document.querySelector("#milestoneForm");
  const back = document.querySelector("[data-collaboration-back]");
  if (title) title.textContent = project?.title || "Collaboration workspace";
  if (businessLine) businessLine.textContent = (business?.name || "Business") + " · Started " + formatWorkspaceDate(data.collaboration.started_at);
  if (status) status.textContent = titleCase(data.collaboration.status);
  if (back) {
    back.href = currentProfile?.account_type === "Business" ? "#business" : "#talent";
    back.textContent = currentProfile?.account_type === "Business" ? "← Business workspace" : "← Talent workspace";
  }

  if (milestonesList) {
    milestonesList.replaceChildren();
    if (data.milestones.length) {
      milestonesList.append(...data.milestones.map((item) => makeCollaborationMilestoneCard(item, data.canManage, data.collaboration.id)));
    } else {
      const empty = document.createElement("p");
      empty.className = "prototype-note";
      empty.textContent = data.canManage ? "No milestones yet. Add the first checkpoint for this collaboration." : "The business hasn't added milestones yet.";
      milestonesList.append(empty);
    }
  }

  if (deliverablesList) {
    if (data.checklist?.length) renderSharedChecklist(data, deliverablesList);
    else { deliverablesList.replaceChildren(); const empty = document.createElement("p"); empty.className = "prototype-note"; empty.textContent = "No work items have been defined yet."; deliverablesList.append(empty); }
  }

  if (teamList) {
    teamList.replaceChildren();
    data.members.forEach((member) => {
      const profile = relatedRecord(member.profile);
      const row = document.createElement("div");
      row.className = "collaboration-team-member";
      const identity = document.createElement("div");
      identity.className = "collaboration-team-identity";
      const avatar = document.createElement("span");
      avatar.className = "collaboration-team-avatar";
      const displayName = profile?.display_name || (profile?.username ? "@" + profile.username : "Collaborator");
      avatar.textContent = displayName.replace(/^@/, "").split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "C";
      avatar.setAttribute("aria-hidden", "true");
      const name = document.createElement("strong");
      name.textContent = displayName;
      const details = document.createElement("p");
      details.className = "business";
      details.textContent = titleCase(member.role) + " · " + titleCase(member.status);
      identity.append(avatar, Object.assign(document.createElement("div"), { className: "collaboration-team-copy" }));
      identity.lastElementChild.append(name, details);
      row.append(identity);
      teamList.append(row);
    });
    if (!data.members.length) {
      const empty = document.createElement("p");
      empty.className = "prototype-note";
      empty.textContent = "Team membership isn't available.";
      teamList.append(empty);
    }
  }

  if (manager) manager.hidden = !data.canManage;
  if (form && data.canManage) form.onsubmit = (event) => void createCollaborationMilestone(event, data.collaboration.id, data.milestones);
  const note = document.querySelector("[data-collaboration-access-note]");
  if (note) note.textContent = data.canReview
    ? "You can review submissions, request revisions, and verify approved contributions. Every decision is recorded."
    : data.canSubmit
      ? "Submit notes, external links, or private attachments against each deliverable. Business feedback and verification decisions will appear here."
      : "Milestones, deliverables, and project progress are shared with this collaboration.";
}

function appendSafeHttpsLink(container, rawUrl, label) {
  if (!rawUrl || typeof rawUrl !== "string") return;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) return;
    const link = document.createElement("a");
    link.className = "text-link collaboration-submission-link";
    link.href = parsed.toString();
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = label;
    container.append(link);
  } catch {
    // Do not render malformed or unsafe submitted links.
  }
}

function makeCollaborationActionButton(label, variant, handler) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn " + variant;
  button.textContent = label;
  button.onclick = handler;
  return button;
}

function makeContributionVerificationPanel(contribution, data) {
  const panel = document.createElement("div");
  panel.className = "contribution-verification-panel";
  const status = document.createElement("span");
  status.className = "status";
  status.textContent = "Contribution: " + titleCase(contribution.status);
  panel.append(status);

  if (data.canVerify && ["submitted", "under_review", "challenged"].includes(contribution.status)) {
    const notesLabel = document.createElement("label");
    const notes = document.createElement("textarea");
    notes.id = "verification-notes-" + contribution.id;
    notesLabel.htmlFor = notes.id;
    notesLabel.textContent = "Verification notes";
    notes.className = "field textarea contribution-verification-notes";
    notes.rows = 2;
    notes.maxLength = 1000;
    notes.placeholder = "Optional for verification; required for clarification or dispute.";
    panel.append(notesLabel, notes);
    const actions = document.createElement("div");
    actions.className = "application-actions";
    actions.append(
      makeCollaborationActionButton("Verify contribution", "btn-primary", () =>
        void recordContributionVerification(contribution, "verified", notes, actions, data.collaboration.id)
      ),
      makeCollaborationActionButton("Request clarification", "btn-secondary", () =>
        void recordContributionVerification(contribution, "needs_clarification", notes, actions, data.collaboration.id)
      ),
      makeCollaborationActionButton("Dispute", "btn-secondary", () =>
        void recordContributionVerification(contribution, "disputed", notes, actions, data.collaboration.id)
      ),
    );
    panel.append(actions);
  } else if (contribution.status === "verified" && contribution.verified_at) {
    const verified = document.createElement("p");
    verified.className = "prototype-note";
    verified.textContent = "Verified " + formatWorkspaceDate(contribution.verified_at);
    panel.append(verified);
  }
  return panel;
}

function appendPrivateSubmissionAttachment(container, path, index) {
  const row = document.createElement("div");
  row.className = "submission-private-attachment";
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn btn-secondary";
  button.textContent = "Prepare private attachment " + (index + 1);
  const status = document.createElement("span");
  status.className = "provider-setup-note";
  status.textContent = "Secure link expires after five minutes.";
  button.addEventListener("click", async () => {
    button.disabled = true;
    button.textContent = "Preparing secure link…";
    try {
      const { data, error } = await supabase.storage
        .from(SUBMISSION_FILES_BUCKET)
        .createSignedUrl(path, 300, { download: true });
      if (error) throw error;
      if (!data?.signedUrl) throw new Error("A secure attachment link could not be created.");
      const link = document.createElement("a");
      link.className = "collaboration-submission-link";
      link.href = data.signedUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Download private attachment " + (index + 1) + " ↗";
      row.replaceChildren(link, status);
    } catch (error) {
      console.error("Unable to create private attachment link:", error);
      status.textContent = error?.message || "You do not have access to this attachment.";
      button.disabled = false;
      button.textContent = "Retry secure link";
      row.replaceChildren(button, status);
    }
  });
  row.append(button, status);
  container.append(row);
}

function makeCollaborationSubmissionCard(submission, data) {
  const card = document.createElement("article");
  card.className = "collaboration-submission-card";
  const header = document.createElement("div");
  header.className = "application-card-head";
  const identity = document.createElement("div");
  const heading = document.createElement("h4");
  heading.textContent = "Version " + submission.version;
  const member = data.members.find((item) => item.id === submission.submitted_by);
  const profile = relatedRecord(member?.profile);
  const author = document.createElement("p");
  author.className = "business";
  author.textContent = (profile?.display_name || (profile?.username ? "@" + profile.username : "Collaborator")) +
    " · Submitted " + formatWorkspaceDate(submission.submitted_at);
  identity.append(heading, author);
  const status = document.createElement("span");
  status.className = "status";
  status.textContent = titleCase(submission.status);
  header.append(identity, status);
  card.append(header);

  if (submission.submission_text) {
    const notes = document.createElement("p");
    notes.className = "submission-notes";
    notes.textContent = submission.submission_text;
    card.append(notes);
  }
  appendSafeHttpsLink(card, submission.external_url, "Open submitted work ↗");
  (Array.isArray(submission.file_urls) ? submission.file_urls : []).forEach((url, index) =>
    appendSafeHttpsLink(card, url, "Open external file link " + (index + 1) + " ↗")
  );
  const privatePaths = Array.isArray(submission.storage_paths) ? submission.storage_paths : [];
  privatePaths.forEach((path, index) => appendPrivateSubmissionAttachment(card, path, index));

  const feedback = data.reviews.filter((review) => review.submission_id === submission.id);
  feedback.forEach((review) => {
    if (!review.feedback) return;
    const reviewNote = document.createElement("div");
    reviewNote.className = "submission-review-note";
    const label = document.createElement("strong");
    label.textContent = titleCase(review.decision) + " · " + formatWorkspaceDate(review.created_at);
    const message = document.createElement("p");
    message.textContent = review.feedback;
    reviewNote.append(label, message);
    card.append(reviewNote);
  });

  const contribution = data.contributions.find((item) => item.submission_id === submission.id);
  if (contribution) card.append(makeContributionVerificationPanel(contribution, data));

  if (data.canReview && submission.status === "submitted") {
    const review = document.createElement("section");
    review.className = "submission-review-controls";
    const label = document.createElement("label");
    const feedbackInput = document.createElement("textarea");
    feedbackInput.id = "review-feedback-" + submission.id;
    label.htmlFor = feedbackInput.id;
    label.textContent = "Review feedback";
    feedbackInput.className = "field textarea submission-review-feedback";
    feedbackInput.rows = 3;
    feedbackInput.maxLength = 2000;
    feedbackInput.placeholder = "Give actionable feedback. Required for revisions and rejection.";
    review.append(label, feedbackInput);
    const actions = document.createElement("div");
    actions.className = "application-actions";
    actions.append(
      makeCollaborationActionButton("Approve", "btn-primary", () =>
        void submitCollaborationReview(submission, "approved", feedbackInput, actions, data.collaboration.id)
      ),
      makeCollaborationActionButton("Request revision", "btn-secondary", () =>
        void submitCollaborationReview(submission, "revision_requested", feedbackInput, actions, data.collaboration.id)
      ),
      makeCollaborationActionButton("Reject", "btn-secondary", () =>
        void submitCollaborationReview(submission, "rejected", feedbackInput, actions, data.collaboration.id)
      ),
    );
    review.append(actions);
    card.append(review);
  }
  return card;
}

function makeCollaborationDeliverableCard(deliverable, data) {
  const card = document.createElement("article");
  card.className = "panel collaboration-deliverable-card";
  const header = document.createElement("button");
  header.type = "button";
  header.className = "deliverable-toggle";
  header.setAttribute("aria-expanded", "false");
  const headingCopy = document.createElement("span");
  headingCopy.className = "deliverable-toggle-copy";
  const title = document.createElement("h3");
  title.textContent = deliverable.title || "Deliverable";
  const status = document.createElement("span");
  status.className = "status";
  status.textContent = titleCase(deliverable.status);
  const indicator = document.createElement("span");
  indicator.className = "material-symbols-outlined deliverable-toggle-icon";
  indicator.setAttribute("aria-hidden", "true");
  indicator.textContent = "expand_more";
  headingCopy.append(title, status);
  header.append(headingCopy, indicator);
  const details = document.createElement("div");
  details.className = "deliverable-details";
  details.hidden = true;
  header.addEventListener("click", () => {
    const willOpen = details.hidden;
    const list = card.parentElement;
    list?.querySelectorAll(":scope > .collaboration-deliverable-card").forEach((sibling) => {
      if (sibling === card) return;
      const siblingDetails = sibling.querySelector(":scope > .deliverable-details");
      const siblingToggle = sibling.querySelector(":scope > .deliverable-toggle");
      if (siblingDetails) siblingDetails.hidden = true;
      if (siblingToggle) siblingToggle.setAttribute("aria-expanded", "false");
    });
    details.hidden = !willOpen;
    header.setAttribute("aria-expanded", String(willOpen));
  });
  card.append(header, details);

  if (deliverable.description) {
    const description = document.createElement("p");
    description.className = "business";
    description.textContent = deliverable.description;
    details.append(description);
  }
  const criteria = Array.isArray(deliverable.acceptance_criteria) ? deliverable.acceptance_criteria : [];
  if (criteria.length) {
    const criteriaLabel = document.createElement("strong");
    criteriaLabel.className = "collaboration-criteria-label";
    criteriaLabel.textContent = "Acceptance criteria";
    const criteriaList = document.createElement("ul");
    criteriaList.className = "collaboration-criteria";
    criteria.forEach((criterion) => {
      const item = document.createElement("li");
      item.textContent = typeof criterion === "string"
        ? criterion
        : criterion?.title || criterion?.description || "Acceptance criterion";
      criteriaList.append(item);
    });
    details.append(criteriaLabel, criteriaList);
  }

  const submissions = data.submissions
    .filter((submission) => submission.deliverable_id === deliverable.id)
    .sort((a, b) => Number(b.version) - Number(a.version));
  if (submissions.length) {
    const submissionsLabel = document.createElement("h4");
    submissionsLabel.className = "collaboration-section-label";
    submissionsLabel.textContent = "Submission history";
    details.append(submissionsLabel);
    details.append(...submissions.map((submission) => makeCollaborationSubmissionCard(submission, data)));
  } else if (data.canReview && deliverable.status === "submitted") {
    const waiting = document.createElement("p");
    waiting.className = "prototype-note";
    waiting.textContent = "A team member submitted work. It isn't visible to this reviewer account.";
    details.append(waiting);
  }

  const canStartOrRevise = data.canSubmit &&
    ["pending", "in_progress", "revision_requested"].includes(deliverable.status);
  if (canStartOrRevise) {
    const form = document.createElement("form");
    form.className = "deliverable-submission-form";
    const label = document.createElement("h4");
    label.textContent = deliverable.status === "revision_requested" ? "Submit a revision" : "Submit your work";
    const notesLabel = document.createElement("label");
    const notes = document.createElement("textarea");
    notes.id = "submission-notes-" + deliverable.id;
    notesLabel.htmlFor = notes.id;
    notesLabel.textContent = "Work notes";
    notes.className = "field textarea";
    notes.name = "submission_text";
    notes.rows = 3;
    notes.maxLength = 4000;
    notes.placeholder = "Describe what you completed, key decisions, or anything the reviewer should know.";
    const urlLabel = document.createElement("label");
    const url = document.createElement("input");
    url.id = "submission-url-" + deliverable.id;
    urlLabel.htmlFor = url.id;
    urlLabel.textContent = "Link to your work (HTTPS, optional)";
    url.className = "field";
    url.name = "external_url";
    url.type = "url";
    url.placeholder = "https://";
    const fileLabel = document.createElement("label");
    const files = document.createElement("textarea");
    files.id = "submission-files-" + deliverable.id;
    fileLabel.htmlFor = files.id;
    fileLabel.textContent = "External file links (HTTPS, one per line; up to five)";
    files.className = "field textarea";
    files.name = "file_urls";
    files.rows = 2;
    files.placeholder = "https://…";
    const uploadLabel = document.createElement("label");
    const uploads = document.createElement("input");
    uploads.id = "submission-uploads-" + deliverable.id;
    uploadLabel.htmlFor = uploads.id;
    uploadLabel.textContent = "Upload private attachments (up to five)";
    uploads.className = "visually-hidden";
    uploads.name = "attachments";
    uploads.type = "file";
    uploads.multiple = true;
    uploads.accept = ".pdf,.docx,.xlsx,.txt,.md,.csv,.json,.png,.jpg,.jpeg,.webp,.html,.css,.js,.ts";
    const uploadCard = document.createElement("div");
    uploadCard.className = "resume-upload-card submission-upload-card";
    const uploadMain = document.createElement("label");
    uploadMain.className = "resume-upload-main";
    uploadMain.htmlFor = uploads.id;
    const uploadIcon = document.createElement("span");
    uploadIcon.className = "resume-upload-icon";
    uploadIcon.setAttribute("aria-hidden", "true");
    const uploadIconGlyph = document.createElement("span");
    uploadIconGlyph.className = "material-symbols-outlined";
    uploadIconGlyph.textContent = "attach_file";
    uploadIcon.append(uploadIconGlyph);
    const uploadCopy = document.createElement("span");
    uploadCopy.className = "resume-upload-copy";
    const uploadTitle = document.createElement("strong");
    uploadTitle.textContent = "Add private attachments";
    const uploadHint = document.createElement("span");
    uploadHint.textContent = "Up to five files · 10 MB each";
    uploadCopy.append(uploadTitle, uploadHint);
    const uploadAction = document.createElement("span");
    uploadAction.className = "resume-upload-action";
    uploadAction.textContent = "Choose files";
    uploadMain.append(uploadIcon, uploadCopy, uploadAction);
    const uploadMeta = document.createElement("div");
    uploadMeta.className = "resume-upload-meta";
    const uploadPrivacy = document.createElement("span");
    uploadPrivacy.className = "resume-private-note";
    const privacyIcon = document.createElement("span");
    privacyIcon.className = "material-symbols-outlined";
    privacyIcon.setAttribute("aria-hidden", "true");
    privacyIcon.textContent = "lock";
    uploadPrivacy.append(privacyIcon, document.createTextNode(" Private to this collaboration"));
    const uploadHelp = document.createElement("span");
    uploadHelp.className = "prototype-note submission-upload-status";
    uploadHelp.textContent = "PDF, DOCX, XLSX, text, CSV, JSON, images, and source files.";
    uploadMeta.append(uploadPrivacy, uploadHelp);
    uploadCard.append(uploads, uploadMain, uploadMeta);
    uploads.addEventListener("change", () => {
      const chosen = [...(uploads.files || [])];
      if (!chosen.length) {
        uploadTitle.textContent = "Add private attachments";
        uploadHint.textContent = "Up to five files · 10 MB each";
        uploadHelp.textContent = "PDF, DOCX, XLSX, text, CSV, JSON, images, and source files.";
        return;
      }
      uploadTitle.textContent = chosen.length === 1 ? chosen[0].name : `${chosen.length} files selected`;
      uploadHint.textContent = chosen.length === 1 ? `${(chosen[0].size / (1024 * 1024)).toFixed(2)} MB · Ready to submit` : chosen.map(file => file.name).join(" · ");
      uploadHelp.textContent = chosen.length > 5 ? "Choose no more than five files." : "Selected files will be uploaded privately with this submission.";
    });
    const submit = document.createElement("button");
    submit.type = "submit";
    submit.className = "btn btn-primary";
    submit.textContent = deliverable.status === "revision_requested" ? "Submit revision" : "Submit deliverable";
    form.append(label, notesLabel, notes, urlLabel, url, fileLabel, files, uploadCard, submit);
    form.onsubmit = (event) => void submitCollaborationDeliverable(event, deliverable, data, form);
    details.append(form);
  } else if (data.canSubmit && deliverable.status === "submitted") {
    const waiting = document.createElement("p");
    waiting.className = "prototype-note";
    waiting.textContent = "This deliverable has been submitted and is awaiting business review.";
    details.append(waiting);
  } else if (data.canSubmit && ["approved", "rejected"].includes(deliverable.status)) {
    const finalState = document.createElement("p");
    finalState.className = "prototype-note";
    finalState.textContent = deliverable.status === "approved"
      ? "This deliverable was approved. Its contribution record will show separately whether it has been verified."
      : "This deliverable has a final rejection decision.";
    details.append(finalState);
  }
  return card;
}

async function submitCollaborationDeliverable(event, deliverable, data, form) {
  event.preventDefault();
  if (!form?.reportValidity() || !data.myMembership?.id || !currentUser?.id) return;
  const submit = form.querySelector('[type="submit"]');
  const notes = String(form.elements.submission_text.value || "").trim();
  const externalUrl = String(form.elements.external_url.value || "").trim();
  const fileUrls = String(form.elements.file_urls.value || "")
    .split(String.fromCharCode(10))
    .map((value) => value.replaceAll(String.fromCharCode(13), "").trim())
    .filter(Boolean);
  const selectedFiles = [...(form.elements.attachments?.files || [])];

  if (selectedFiles.length > 5) {
    toast("Choose no more than five private attachments.");
    return;
  }

  const safeHttps = (value) => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password;
    } catch { return false; }
  };
  if ((externalUrl && !safeHttps(externalUrl)) || fileUrls.some((url) => !safeHttps(url)) || fileUrls.length > 5) {
    toast("Use valid HTTPS links only, with no more than five external file links.");
    return;
  }

  const uploadPlan = [];
  for (const file of selectedFiles) {
    const extension = String(file.name.split(".").pop() || "").toLowerCase();
    const type = SUBMISSION_FILE_TYPES[extension];
    if (!type) {
      toast("One or more files use an unsupported file type.");
      return;
    }
    if (file.size <= 0 || file.size > MAX_SUBMISSION_FILE_BYTES) {
      toast("Each attachment must be larger than 0 bytes and no larger than 10 MB.");
      return;
    }
    if (file.type && file.type !== "application/octet-stream" && !type.accepted.includes(file.type)) {
      toast("A file's type does not match its extension. Please choose it again.");
      return;
    }
    uploadPlan.push({
      file,
      mime: type.mime,
      path: [
        data.collaboration.id,
        deliverable.id,
        currentUser.id,
        crypto.randomUUID() + "." + extension,
      ].join("/"),
    });
  }

  if (!notes && !externalUrl && !fileUrls.length && !uploadPlan.length) {
    toast("Add work notes, a link, or at least one private attachment before submitting.");
    return;
  }

  submit.disabled = true;
  submit.textContent = "Uploading and submitting…";
  const uploadedPaths = [];
  let submissionCommitted = false;

  try {
    for (const item of uploadPlan) {
      const { error } = await supabase.storage
        .from(SUBMISSION_FILES_BUCKET)
        .upload(item.path, item.file, {
          cacheControl: "0",
          contentType: item.mime,
          upsert: false,
        });
      if (error) throw error;
      uploadedPaths.push(item.path);
    }

    const { data: inserted, error } = await supabase.from("submissions").insert({
      deliverable_id: deliverable.id,
      submitted_by: data.myMembership.id,
      collaboration_id: data.collaboration.id,
      submission_text: notes || null,
      external_url: externalUrl || null,
      file_urls: fileUrls,
      storage_paths: uploadedPaths,
    }).select("id, version, status").single();
    if (error) throw error;
    if (!inserted?.id) throw new Error("The submission wasn't confirmed. Refresh the collaboration and check the history.");

    submissionCommitted = true;
    try {
      await refreshCollaborationWorkspace(data.collaboration.id);
      toast("Deliverable and private attachments submitted for review.");
    } catch (refreshError) {
      console.error("Submission saved, but the collaboration view did not refresh:", refreshError);
      toast("Your submission was saved. Refresh the collaboration to see it.");
    }
  } catch (error) {
    console.error("Unable to submit collaboration deliverable:", error);
    if (!submissionCommitted && uploadedPaths.length) {
      const { error: cleanupError } = await supabase.storage
        .from(SUBMISSION_FILES_BUCKET)
        .remove(uploadedPaths);
      if (cleanupError) console.warn("Could not remove unattached submission files:", cleanupError);
    }
    toast(error?.message || "We couldn't submit this deliverable. Please try again.");
    if (submit.isConnected && !submissionCommitted) {
      submit.disabled = false;
      submit.textContent = deliverable.status === "revision_requested" ? "Submit revision" : "Submit deliverable";
    }
  }
}

async function submitCollaborationReview(submission, decision, feedbackInput, actions, collaborationId) {
  const feedback = String(feedbackInput.value || "").trim();
  if (["revision_requested", "rejected"].includes(decision) && feedback.length < 8) {
    toast("Add at least eight characters of actionable feedback for this decision.");
    feedbackInput.focus();
    return;
  }
  const buttons = [...actions.querySelectorAll("button")];
  buttons.forEach((button) => { button.disabled = true; });
  try {
    const { data, error } = await supabase.from("submission_reviews").insert({
      submission_id: submission.id,
      reviewer_id: currentUser.id,
      decision,
      feedback: feedback || null,
    }).select("id").single();
    if (error) throw error;
    if (!data?.id) throw new Error("The review wasn't confirmed. Refresh the workspace and check the submission.");
    await refreshCollaborationWorkspace(collaborationId);
    toast(decision === "approved" ? "Submission approved. A contribution record was created." :
      decision === "revision_requested" ? "Revision requested and feedback sent to the contributor." :
      "Submission rejected.");
  } catch (error) {
    console.error("Unable to review collaboration submission:", error);
    toast(error?.message || "We couldn't record this review. Please try again.");
    buttons.forEach((button) => { button.disabled = false; });
  }
}

async function recordContributionVerification(contribution, decision, notesInput, actions, collaborationId) {
  const notes = String(notesInput.value || "").trim();
  if (["needs_clarification", "disputed"].includes(decision) && notes.length < 8) {
    toast("Add at least eight characters explaining the clarification or dispute.");
    notesInput.focus();
    return;
  }
  const buttons = [...actions.querySelectorAll("button")];
  buttons.forEach((button) => { button.disabled = true; });
  try {
    const { data, error } = await supabase.from("contribution_verifications").insert({
      contribution_id: contribution.id,
      verified_by: currentUser.id,
      decision,
      notes: notes || null,
    }).select("id").single();
    if (error) throw error;
    if (!data?.id) throw new Error("The verification decision wasn't confirmed. Refresh and check the contribution.");
    await refreshCollaborationWorkspace(collaborationId);
    toast(decision === "verified" ? "Contribution verified." :
      decision === "needs_clarification" ? "Clarification requested." : "Contribution marked as disputed.");
  } catch (error) {
    console.error("Unable to verify contribution:", error);
    toast(error?.message || "We couldn't record the verification. Please try again.");
    buttons.forEach((button) => { button.disabled = false; });
  }
}

async function refreshCollaborationWorkspace(collaborationId) {
  const data = await loadCollaborationWorkspaceData(collaborationId);
  renderCollaborationWorkspace(data);
}

async function createCollaborationMilestone(event, collaborationId, existingMilestones) {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form?.reportValidity() || !currentUser?.id) return;
  const titleInput = form.querySelector("#milestoneTitle");
  const descriptionInput = form.querySelector("#milestoneDescription");
  const dueInput = form.querySelector("#milestoneDueDate");
  const submit = form.querySelector('[type="submit"]');
  const title = titleInput.value.trim();
  if (!title) return;
  submit.disabled = true;
  submit.textContent = "Adding…";
  try {
    const dueDate = dueInput.value ? new Date(dueInput.value + "T12:00:00").toISOString() : null;
    const { error } = await supabase.from("milestones").insert({
      collaboration_id: collaborationId, title,
      description: descriptionInput.value.trim() || null,
      due_date: dueDate,
      sort_order: existingMilestones.reduce((max, item) => Math.max(max, Number(item.sort_order) || 0), -1) + 1,
    });
    if (error) throw error;
    form.reset();
    await refreshCollaborationWorkspace(collaborationId);
    toast("Milestone added to the collaboration.");
  } catch (error) {
    console.error("Unable to create collaboration milestone:", error);
    toast(error?.message || "We couldn't add that milestone. Please try again.");
  } finally {
    if (submit?.isConnected) { submit.disabled = false; submit.textContent = "Add milestone"; }
  }
}

async function updateCollaborationMilestone(collaborationId, milestone, nextStatus, button) {
  if (!button) return;
  button.disabled = true;
  const previousText = button.textContent;
  button.textContent = "Saving…";
  try {
    const { data, error } = await supabase.from("milestones").update({ status: nextStatus })
      .eq("id", milestone.id).eq("collaboration_id", collaborationId)
      .select("id").single();
    if (error) throw error;
    if (!data?.id) throw new Error("The milestone wasn't updated. Refresh the workspace and try again.");
    await refreshCollaborationWorkspace(collaborationId);
    toast("Milestone updated.");
  } catch (error) {
    console.error("Unable to update collaboration milestone:", error);
    toast(error?.message || "We couldn't update that milestone. Please try again.");
    if (button.isConnected) { button.disabled = false; button.textContent = previousText; }
  }
}

function initializeCollaborationRoute(route) {
  const collaborationId = route.slice("#collaboration/".length);
  const milestonesList = document.querySelector("[data-collaboration-milestones]");
  const deliverablesList = document.querySelector("[data-collaboration-deliverables]");
  const teamList = document.querySelector("[data-collaboration-team]");
  const status = document.querySelector("[data-collaboration-status]");
  const title = document.querySelector("[data-collaboration-title]");
  if (title) title.textContent = "Loading collaboration…";
  if (status) status.textContent = "Loading";
  [milestonesList, deliverablesList, teamList].forEach((list) => {
    if (!list) return;
    const loading = document.createElement("p");
    loading.className = "prototype-note";
    loading.setAttribute("role", "status");
    loading.textContent = "Loading shared project details…";
    list.replaceChildren(loading);
  });
  loadCollaborationWorkspaceData(collaborationId).then((data) => {
    if (activeRoute === route) renderCollaborationWorkspace(data);
  }).catch((error) => {
    console.error("Unable to load collaboration workspace:", error);
    if (activeRoute !== route) return;
    if (title) title.textContent = "Collaboration unavailable";
    if (status) status.textContent = "Unavailable";
    [milestonesList, deliverablesList, teamList].forEach((list) => {
      if (!list) return;
      const message = document.createElement("p");
      message.className = "prototype-note";
      message.setAttribute("role", "status");
      message.textContent = error?.message || "This collaboration space couldn't be loaded for your account.";
      list.replaceChildren(message);
    });
    const manager = document.querySelector("#milestoneManager");
    if (manager) manager.hidden = true;
  });
}

function setInlineNotice(target, message, kind = "info") {
  if (!target) return;
  target.textContent = message;
  target.dataset.state = kind;
  target.hidden = false;
}

function safeExternalUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return ["https:", "http:"].includes(url.protocol) ? url.toString() : null;
  } catch { return null; }
}

function makeProfileSlug(value) {
  return String(value || "portfolio").toLowerCase().normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "").slice(0, 49) || "portfolio";
}

async function loadMemberExperience() {
  const { data, error } = await supabase.from("work_experience")
    .select("id, company, role, description, start_date, end_date, is_current, sort_order")
    .eq("user_id", currentUser.id).order("sort_order", { ascending: true })
    .order("start_date", { ascending: false });
  if (error) throw error;
  memberExperience = data || [];
}

function renderMemberExperience(target) {
  if (!target) return;
  target.replaceChildren();
  if (!memberExperience.length) {
    const empty = document.createElement("p"); empty.className = "prototype-note";
    empty.textContent = "Your experience will appear here. Add roles, internships, volunteer work, or meaningful projects.";
    target.append(empty); return;
  }
  memberExperience.forEach((item) => {
    const row = document.createElement("article"); row.className = "experience-entry";
    const heading = document.createElement("div");
    const role = document.createElement("h3"); role.textContent = item.role;
    const company = document.createElement("p"); company.className = "business"; company.textContent = item.company;
    const dates = document.createElement("p"); dates.className = "prototype-note";
    dates.textContent = [item.start_date, item.is_current ? "Present" : item.end_date].filter(Boolean).join(" — ") || "Dates not specified";
    heading.append(role, company, dates); row.append(heading);
    if (item.description) { const desc = document.createElement("p"); desc.textContent = item.description; row.append(desc); }
    const remove = document.createElement("button"); remove.type = "button"; remove.className = "text-link experience-remove"; remove.textContent = "Remove";
    remove.onclick = async () => {
      remove.disabled = true;
      const { error } = await supabase.from("work_experience").delete().eq("id", item.id).eq("user_id", currentUser.id);
      if (error) { toast(error.message || "Couldn't remove experience."); remove.disabled = false; return; }
      memberExperience = memberExperience.filter((entry) => entry.id !== item.id); renderMemberExperience(target);
    };
    row.append(remove); target.append(row);
  });
}

async function initializeMemberProfileEditor(content) {
  const form = content.querySelector("#memberProfileForm");
  if (!form || !currentUser?.id || !currentProfile) return;
  const fields = {
    display_name: currentProfile.display_name || "", headline: currentProfile.headline || "",
    username: currentProfile.username || "", location: currentProfile.location || "",
    bio: currentProfile.bio || "", skills: (currentProfile.skills || []).join(", "),
    website_url: currentProfile.website_url || "", linkedin: currentProfile.social_links?.linkedin || "",
    github: currentProfile.social_links?.github || "", profile_visibility: currentProfile.profile_visibility || "private",
    cover_image_url: currentProfile.cover_image_url || "",
  };
  Object.entries(fields).forEach(([name, value]) => { const field = form.elements.namedItem(name); if (field) field.value = value; });
  const avatar = content.querySelector("#memberAvatarPreview");
  if (currentProfile.avatar_url && avatar) { avatar.src = currentProfile.avatar_url; avatar.hidden = false; }
  const resumeStatus = content.querySelector("#memberResumeStatus");
  if (resumeStatus) {
    const { data: resumeData, error: resumeError } = await supabase.from("member_documents").select("resume_path").eq("user_id", currentUser.id).maybeSingle();
    if (resumeError) throw resumeError;
    memberResumePath = resumeData?.resume_path || null;
    if (memberResumePath) {
      resumeStatus.textContent = "Saved resume available. Upload a new file to replace it.";
      if (resumeFileName) resumeFileName.textContent = "Resume saved";
      if (resumeFileHint) resumeFileHint.textContent = "Your latest resume is stored securely.";
      const download = document.createElement("button"); download.type = "button"; download.className = "text-link"; download.textContent = "Open saved resume";
      download.onclick = async () => { const { data, error } = await supabase.storage.from("member-resumes").createSignedUrl(memberResumePath, 60);
        if (error) { toast(error.message || "Couldn't open resume."); return; } window.open(data.signedUrl, "_blank", "noopener,noreferrer"); };
      resumeStatus.append(download);
    }
  }
  const resumeInput = content.querySelector("#memberResume");
  const resumeFileName = content.querySelector("#memberResumeFileName");
  const resumeFileHint = content.querySelector("#memberResumeFileHint");
  if (resumeInput) resumeInput.onchange = () => {
    const file = resumeInput.files?.[0];
    if (!file) { if (resumeFileName) resumeFileName.textContent = "Add your resume"; return; }
    const validType = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".docx");
    if (!validType || file.size > 10 * 1024 * 1024) {
      resumeInput.value = "";
      if (resumeFileName) resumeFileName.textContent = "Add your resume";
      if (resumeFileHint) resumeFileHint.textContent = "PDF or DOCX · Up to 10 MB";
      setInlineNotice(content.querySelector("#memberProfileNotice"), "Choose a PDF or DOCX resume under 10 MB.", "error");
      return;
    }
    if (resumeFileName) resumeFileName.textContent = file.name;
    if (resumeFileHint) resumeFileHint.textContent = `${(file.size / (1024 * 1024)).toFixed(2)} MB · Ready to save`;
  };
  const publicLink = content.querySelector("#profilePublicLink");
  if (publicLink && currentProfile.username && currentProfile.profile_visibility === "public") {
    publicLink.href = "#profile/" + encodeURIComponent(currentProfile.username); publicLink.hidden = false;
  }
  try { await loadMemberExperience(); renderMemberExperience(content.querySelector("#experienceList")); }
  catch (error) { setInlineNotice(content.querySelector("#experienceNotice"), error.message || "Experience couldn't be loaded.", "error"); }

  const avatarInput = content.querySelector("#memberAvatarFile");
  avatarInput.onchange = () => {
    const file = avatarInput.files?.[0];
    const fileName = content.querySelector("#memberAvatarFileName");
    const fileHint = content.querySelector("#memberAvatarFileHint");
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 5 * 1024 * 1024) {
      avatarInput.value = "";
      if (fileName) fileName.textContent = "Add a profile picture";
      if (fileHint) fileHint.textContent = "JPG, PNG, or WebP · Up to 5 MB";
      setInlineNotice(content.querySelector("#memberProfileNotice"), "Choose a JPG, PNG, or WebP image under 5 MB.", "error");
      return;
    }
    if (fileName) fileName.textContent = file.name;
    if (fileHint) fileHint.textContent = `${(file.size / (1024 * 1024)).toFixed(2)} MB · Ready to save`;
    const preview = content.querySelector("#memberAvatarPreview");
    if (preview) { preview.src = URL.createObjectURL(file); preview.hidden = false; }
  };
  const postForm = content.querySelector("#profilePostForm");
  const postNotice = content.querySelector("#profilePostNotice");
  const recentPosts = content.querySelector("#memberRecentPosts");
  async function refreshOwnPosts() {
    if (!recentPosts) return;
    const { data, error } = await supabase.from("profile_posts").select("id, content, image_url, created_at").eq("user_id", currentUser.id).order("created_at", { ascending: false }).limit(5);
    if (error) throw error;
    recentPosts.replaceChildren();
    if (!data?.length) { const empty = document.createElement("p"); empty.className = "prototype-note"; empty.textContent = "Your updates will appear here after you publish your first post."; recentPosts.append(empty); return; }
    data.forEach((post) => { const card = document.createElement("article"); card.className = "social-post-card"; const body = document.createElement("p"); body.className = "social-post-content"; body.textContent = post.content; const date = document.createElement("time"); date.className = "social-post-date"; date.dateTime = post.created_at; date.textContent = new Date(post.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }); if (post.image_url) { const image = document.createElement("img"); image.className = "social-post-image"; image.src = post.image_url; image.alt = "Image attached to your post"; image.loading = "lazy"; card.append(body,image,date); } else card.append(body,date); const remove = document.createElement("button"); remove.type = "button"; remove.className = "text-link social-post-delete"; remove.textContent = "Delete"; remove.onclick = async () => { remove.disabled = true; const result = await supabase.from("profile_posts").delete().eq("id", post.id).eq("user_id", currentUser.id); if (result.error) { toast(result.error.message); remove.disabled = false; return; } await refreshOwnPosts(); }; card.append(remove); recentPosts.append(card); });
  }
  if (postForm) {
    const imageInput = postForm.querySelector("#profilePostImage");
    const imageName = postForm.querySelector("#profilePostImageName");
    imageInput.onchange = () => { const file = imageInput.files?.[0]; if (!file) { imageName.textContent = "Optional · JPG, PNG, or WebP · 5 MB max"; return; } if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 5 * 1024 * 1024) { imageInput.value = ""; imageName.textContent = "Optional · JPG, PNG, or WebP · 5 MB max"; setInlineNotice(postNotice, "Choose a JPG, PNG, or WebP image under 5 MB.", "error"); return; } imageName.textContent = file.name; };
    void refreshOwnPosts().catch((error) => setInlineNotice(postNotice, error.message || "Posts couldn't be loaded.", "error"));
    postForm.onsubmit = async (event) => { event.preventDefault(); if (!currentUser?.id) return; const submit = postForm.querySelector('[type="submit"]'); const values = new FormData(postForm); const contentText = String(values.get("content") || "").trim(); const imageFile = values.get("image"); if (!contentText) { setInlineNotice(postNotice, "Add a short update to go with your post.", "error"); return; } submit.disabled = true; submit.textContent = "Publishing…";
      try { let imageUrl = null; if (imageFile instanceof File && imageFile.size) { if (!/^image\/(jpeg|png|webp)$/.test(imageFile.type) || imageFile.size > 5 * 1024 * 1024) throw new Error("Choose a JPG, PNG, or WebP image under 5 MB."); const extension = imageFile.type === "image/jpeg" ? "jpg" : imageFile.type.split("/")[1]; const path = `${currentUser.id}/${crypto.randomUUID()}.${extension}`; const { error: uploadError } = await supabase.storage.from("profile-post-media").upload(path, imageFile, { contentType: imageFile.type, upsert: false }); if (uploadError) throw uploadError; imageUrl = supabase.storage.from("profile-post-media").getPublicUrl(path).data.publicUrl; } const { error } = await supabase.from("profile_posts").insert({ user_id: currentUser.id, content: contentText, image_url: imageUrl }); if (error) throw error; postForm.reset(); imageName.textContent = "Optional · JPG, PNG, or WebP · 5 MB max"; setInlineNotice(postNotice, "Your update is live.", "success"); await refreshOwnPosts(); }
      catch (error) { setInlineNotice(postNotice, error.message || "Your post couldn't be published.", "error"); }
      finally { submit.disabled = false; submit.textContent = "Publish post"; }
    };
  }

  form.onsubmit = async (event) => {
    event.preventDefault(); if (!form.reportValidity()) return;
    const submit = content.querySelector("#saveMemberProfile"); const notice = content.querySelector("#memberProfileNotice");
    submit.disabled = true; notice.hidden = true;
    try {
      const values = new FormData(form); let avatarUrl = currentProfile.avatar_url; let resumePath = memberResumePath;
      const avatarFile = values.get("avatar");
      if (avatarFile instanceof File && avatarFile.size) {
        const path = `${currentUser.id}/avatar-${Date.now()}.${avatarFile.name.split(".").pop().toLowerCase()}`;
        const { error } = await supabase.storage.from("profile-avatars").upload(path, avatarFile, { upsert: true, contentType: avatarFile.type });
        if (error) throw error;
        avatarUrl = supabase.storage.from("profile-avatars").getPublicUrl(path).data.publicUrl;
      }
      const resumeFile = values.get("resume");
      if (resumeFile instanceof File && resumeFile.size) {
        const ext = resumeFile.name.toLowerCase().endsWith(".docx") ? "docx" : "pdf";
        if (resumeFile.size > 10 * 1024 * 1024 || (ext === "pdf" && resumeFile.type !== "application/pdf") || (ext === "docx" && !resumeFile.name.toLowerCase().endsWith(".docx"))) throw new Error("Upload a PDF or DOCX resume under 10 MB.");
        const path = `${currentUser.id}/resume-${Date.now()}.${ext}`;
        const { error } = await supabase.storage.from("member-resumes").upload(path, resumeFile, { upsert: true, contentType: resumeFile.type || (ext === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document") });
        if (error) throw error; resumePath = path;
      }
      const payload = {
        display_name: String(values.get("display_name") || "").trim(),
        headline: String(values.get("headline") || "").trim() || null,
        username: String(values.get("username") || "").trim().toLowerCase() || null,
        location: String(values.get("location") || "").trim() || null,
        bio: String(values.get("bio") || "").trim() || null,
        skills: parseSkills(values.get("skills")),
        website_url: safeExternalUrl(values.get("website_url")),
        social_links: { linkedin: safeExternalUrl(values.get("linkedin")), github: safeExternalUrl(values.get("github")) },
        avatar_url: avatarUrl,
        cover_image_url: safeExternalUrl(values.get("cover_image_url")),
        profile_visibility: values.get("profile_visibility") === "public" ? "public" : "private",
        updated_at: new Date().toISOString(),
      };
      if (resumePath && resumePath !== memberResumePath) {
        const { error: resumeMetaError } = await supabase.from("member_documents").upsert({ user_id: currentUser.id, resume_path: resumePath, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
        if (resumeMetaError) throw resumeMetaError;
        memberResumePath = resumePath;
      }
      const { data, error } = await supabase.from("profiles").update(payload).eq("id", currentUser.id)
        .select("id, display_name, username, avatar_url, bio, account_type, skills, headline, location, website_url, social_links, profile_visibility, cover_image_url, onboarding_completed_at").single();
      if (error) { if (error.code === "23505") throw new Error("That username is already in use."); throw error; }
      currentProfile = data;
      if (avatar && data.avatar_url) { avatar.src = data.avatar_url; avatar.hidden = false; }
      if (publicLink && data.username && data.profile_visibility === "public") { publicLink.href = "#profile/" + encodeURIComponent(data.username); publicLink.hidden = false; }
      else if (publicLink) publicLink.hidden = true;
      setInlineNotice(notice, "Profile saved.", "success");
    } catch (error) { console.error("Profile save failed", error); setInlineNotice(notice, error.message || "Couldn't save your profile.", "error"); }
    finally { submit.disabled = false; }
  };

  const experienceForm = content.querySelector("#experienceForm");
  experienceForm.onsubmit = async (event) => {
    event.preventDefault(); if (!experienceForm.reportValidity()) return;
    const values = new FormData(experienceForm); const submit = experienceForm.querySelector('[type="submit"]'); submit.disabled = true;
    try {
      const { data, error } = await supabase.from("work_experience").insert({
        user_id: currentUser.id, role: String(values.get("role") || "").trim(), company: String(values.get("company") || "").trim(),
        start_date: values.get("start_date") || null, end_date: values.get("is_current") === "on" ? null : values.get("end_date") || null,
        is_current: values.get("is_current") === "on", description: String(values.get("description") || "").trim() || null,
        sort_order: memberExperience.length,
      }).select("id, company, role, description, start_date, end_date, is_current, sort_order").single();
      if (error) throw error; memberExperience.push(data); renderMemberExperience(content.querySelector("#experienceList")); experienceForm.reset();
      setInlineNotice(content.querySelector("#experienceNotice"), "Experience added.", "success");
    } catch (error) { setInlineNotice(content.querySelector("#experienceNotice"), error.message || "Couldn't add experience.", "error"); }
    finally { submit.disabled = false; }
  };
  const currentCheckbox = content.querySelector("#experienceCurrent");
  const endDate = content.querySelector("#experienceEnd");
  currentCheckbox.onchange = () => { endDate.disabled = currentCheckbox.checked; if (currentCheckbox.checked) endDate.value = ""; };
}

async function loadMemberPortfolio() {
  const { data, error } = await supabase.from("portfolios").select("id, user_id, slug, title, introduction, theme, layout, published")
    .eq("user_id", currentUser.id).maybeSingle();
  if (error) throw error; memberPortfolio = data;
  if (!data) { memberPortfolioItems = []; return; }
  const result = await supabase.from("portfolio_items").select("id, title, summary, body, external_url, skills, sort_order, featured, published")
    .eq("portfolio_id", data.id).order("sort_order", { ascending: true }).order("created_at", { ascending: false });
  if (result.error) throw result.error; memberPortfolioItems = result.data || [];
}

function renderPortfolioItems(target) {
  if (!target) return; target.replaceChildren();
  if (!memberPortfolioItems.length) { const empty = document.createElement("p"); empty.className = "prototype-note"; empty.textContent = "Your projects and case studies will appear here. Start with one piece of work you are proud of."; target.append(empty); return; }
  memberPortfolioItems.forEach((item) => {
    const card = document.createElement("article"); card.className = "portfolio-item-row";
    const title = document.createElement("h3"); title.textContent = item.title;
    const summary = document.createElement("p"); summary.textContent = item.summary || item.body || "Add a summary to tell the story behind this work.";
    card.append(title, summary);
    if (item.external_url) { const link = document.createElement("a"); link.className = "text-link"; link.href = item.external_url; link.target = "_blank"; link.rel = "noopener noreferrer"; link.textContent = "Open project ↗"; card.append(link); }
    const remove = document.createElement("button"); remove.type = "button"; remove.className = "text-link experience-remove"; remove.textContent = "Remove";
    remove.onclick = async () => { remove.disabled = true; const { error } = await supabase.from("portfolio_items").delete().eq("id", item.id); if (error) { toast(error.message); remove.disabled = false; return; } memberPortfolioItems = memberPortfolioItems.filter((entry) => entry.id !== item.id); renderPortfolioItems(target); renderPortfolioPreview(document.querySelector("#portfolioLivePreview")); };
    card.append(remove); target.append(card);
  });
}

function renderPortfolioPreview(target) {
  if (!target) return; target.replaceChildren();
  const title = document.createElement("h2"); title.textContent = memberPortfolio?.title || "My portfolio";
  const intro = document.createElement("p"); intro.textContent = memberPortfolio?.introduction || "Your introduction will appear here.";
  target.dataset.theme = memberPortfolio?.theme || "editorial"; target.dataset.layout = memberPortfolio?.layout || "grid";
  target.append(title, intro);
  const grid = document.createElement("div"); grid.className = "portfolio-preview-grid";
  memberPortfolioItems.forEach((item) => { const card = document.createElement("article"); card.className = "portfolio-preview-card"; const h = document.createElement("h3"); h.textContent = item.title; const p = document.createElement("p"); p.textContent = item.summary || ""; card.append(h,p); grid.append(card); });
  if (!memberPortfolioItems.length) { const empty = document.createElement("p"); empty.className = "prototype-note"; empty.textContent = "Add a project to see how your portfolio comes together."; grid.append(empty); }
  target.append(grid);
}

async function initializePortfolioStudio(content) {
  if (!currentUser?.id) return;
  const notice = content.querySelector("#portfolioNotice");
  try { await loadMemberPortfolio(); }
  catch (error) { setInlineNotice(notice, error.message || "Portfolio couldn't be loaded.", "error"); return; }
  const settings = content.querySelector("#portfolioSettingsForm");
  if (memberPortfolio) {
    settings.elements.title.value = memberPortfolio.title || "My portfolio";
    settings.elements.slug.value = memberPortfolio.slug;
    settings.elements.introduction.value = memberPortfolio.introduction || "";
    settings.elements.theme.value = memberPortfolio.theme || "editorial";
    settings.elements.layout.value = memberPortfolio.layout || "grid";
    settings.elements.published.checked = Boolean(memberPortfolio.published);
  } else {
    settings.elements.slug.value = makeProfileSlug(currentProfile?.username || currentProfile?.display_name || "my-portfolio");
  }
  const status = content.querySelector("#portfolioStatus"); status.textContent = memberPortfolio?.published ? "Published" : "Draft";
  const shareLink = content.querySelector("#portfolioShareLink");
  if (shareLink && memberPortfolio?.published) { shareLink.href = "#portfolio/" + memberPortfolio.slug; shareLink.hidden = false; }
  settings.onsubmit = async (event) => {
    event.preventDefault(); if (!settings.reportValidity()) return;
    const values = new FormData(settings); const button = content.querySelector("#savePortfolioSettings"); button.disabled = true; notice.hidden = true;
    try {
      const wantsPublished = values.get("published") === "on";
      if (wantsPublished && currentProfile?.profile_visibility !== "public") {
        throw new Error("Make your member profile public before publishing your portfolio. You can change this in the Profile tab.");
      }
      const payload = { user_id: currentUser.id, title: String(values.get("title") || "").trim(), slug: makeProfileSlug(values.get("slug")), introduction: String(values.get("introduction") || "").trim() || null, theme: values.get("theme"), layout: values.get("layout"), published: wantsPublished, updated_at: new Date().toISOString() };
      const query = memberPortfolio ? supabase.from("portfolios").update(payload).eq("id", memberPortfolio.id) : supabase.from("portfolios").insert(payload);
      const { data, error } = await query.select("id, user_id, slug, title, introduction, theme, layout, published").single();
      if (error) { if (error.code === "23505") throw new Error("That portfolio URL is already taken. Choose another slug."); throw error; }
      memberPortfolio = data; status.textContent = data.published ? "Published" : "Draft";
      setInlineNotice(notice, data.published ? "Portfolio saved and published." : "Portfolio saved as a draft.", "success");
      renderPortfolioPreview(content.querySelector("#portfolioLivePreview"));
      const share = content.querySelector("#portfolioShareLink");
      if (share && data.published) { share.href = "#portfolio/" + data.slug; share.hidden = false; }
      else if (share) share.hidden = true;
    } catch (error) { setInlineNotice(notice, error.message || "Couldn't save portfolio.", "error"); }
    finally { button.disabled = false; }
  };
  const itemForm = content.querySelector("#portfolioItemForm");
  itemForm.onsubmit = async (event) => {
    event.preventDefault(); if (!memberPortfolio) { setInlineNotice(content.querySelector("#portfolioItemNotice"), "Save your portfolio settings first.", "error"); return; }
    if (!itemForm.reportValidity()) return;
    const values = new FormData(itemForm); const button = itemForm.querySelector('[type="submit"]'); button.disabled = true;
    try {
      const externalUrl = safeExternalUrl(values.get("external_url"));
      if (values.get("external_url") && !externalUrl) throw new Error("Enter a valid http or https project link.");
      const { data, error } = await supabase.from("portfolio_items").insert({ portfolio_id: memberPortfolio.id, title: String(values.get("title") || "").trim(), summary: String(values.get("summary") || "").trim() || null, body: String(values.get("body") || "").trim() || null, external_url: externalUrl, skills: parseSkills(values.get("skills")), sort_order: memberPortfolioItems.length, published: true }).select("id, title, summary, body, external_url, skills, sort_order, featured, published").single();
      if (error) throw error; memberPortfolioItems.push(data); renderPortfolioItems(content.querySelector("#portfolioItemsList")); renderPortfolioPreview(content.querySelector("#portfolioLivePreview")); itemForm.reset(); setInlineNotice(content.querySelector("#portfolioItemNotice"), "Project added to your portfolio.", "success");
    } catch (error) { setInlineNotice(content.querySelector("#portfolioItemNotice"), error.message || "Couldn't add project.", "error"); }
    finally { button.disabled = false; }
  };
  renderPortfolioItems(content.querySelector("#portfolioItemsList")); renderPortfolioPreview(content.querySelector("#portfolioLivePreview"));
}

async function initializePublicProfileRoute(route) {
  const username = decodeURIComponent(route.slice("#profile/".length));
  const target = document.querySelector("#publicPortfolioContent"); if (!target) return;
  target.replaceChildren(); const loading = document.createElement("p"); loading.className = "prototype-note"; loading.textContent = "Loading profile…"; target.append(loading);
  try {
    const { data: profile, error } = await supabase.from("profiles")
      .select("id, display_name, username, avatar_url, cover_image_url, headline, bio, skills, location, website_url, social_links, profile_visibility")
      .eq("username", username).eq("profile_visibility", "public").maybeSingle();
    if (error) throw error; if (!profile) throw new Error("This profile isn't public or doesn't exist.");
    const [experienceResult, portfolioResult, postsResult, followerResult, followingResult] = await Promise.all([
      supabase.from("work_experience").select("company, role, description, start_date, end_date, is_current, sort_order").eq("user_id", profile.id).order("sort_order", { ascending: true }),
      supabase.from("portfolios").select("slug, title").eq("user_id", profile.id).eq("published", true).maybeSingle(),
      supabase.from("profile_posts").select("id, content, image_url, created_at", { count: "exact" }).eq("user_id", profile.id).order("created_at", { ascending: false }).limit(30),
      supabase.from("profile_follows").select("follower_id", { count: "exact", head: true }).eq("following_id", profile.id),
      supabase.from("profile_follows").select("following_id", { count: "exact", head: true }).eq("follower_id", profile.id),
    ]);
    for (const result of [experienceResult,portfolioResult,postsResult,followerResult,followingResult]) if (result.error) throw result.error;
    const posts = postsResult.data || [];
    const postIds = posts.map(post => post.id);
    let likes = [], comments = [], likedIds = new Set();
    if (postIds.length) {
      const [likesResult,commentsResult] = await Promise.all([
        supabase.from("profile_post_likes").select("post_id,user_id").in("post_id",postIds),
        supabase.from("profile_post_comments").select("id,post_id,user_id,content,created_at").in("post_id",postIds).order("created_at",{ascending:true}),
      ]);
      if (likesResult.error) throw likesResult.error; if (commentsResult.error) throw commentsResult.error;
      likes = likesResult.data || []; comments = commentsResult.data || [];
      likedIds = new Set(likes.filter(item => item.user_id === currentUser?.id).map(item => item.post_id));
    }
    const authorIds = [...new Set(comments.map(item => item.user_id))]; let commentAuthors = {};
    if (authorIds.length) { const {data,error} = await supabase.from("profiles").select("id,display_name,username,avatar_url").in("id",authorIds); if (error) throw error; (data||[]).forEach(item => commentAuthors[item.id]=item); }
    let isFollowing = false;
    if (currentUser?.id && currentUser.id !== profile.id) { const {data,error} = await supabase.from("profile_follows").select("follower_id").eq("follower_id",currentUser.id).eq("following_id",profile.id).maybeSingle(); if (error) throw error; isFollowing = Boolean(data); }
    target.replaceChildren(); target.className = "social-profile-page";
    const cover = document.createElement("div"); cover.className = "social-profile-cover";
    const coverUrl = safeExternalUrl(profile.cover_image_url); if (coverUrl) cover.style.backgroundImage = `url("${coverUrl}")`;
    const header = document.createElement("section"); header.className = "social-profile-header panel";
    const avatar = document.createElement("img"); avatar.className = "social-profile-avatar"; avatar.src = profile.avatar_url || ""; avatar.alt = ""; avatar.hidden = !profile.avatar_url;
    const identity = document.createElement("div"); identity.className = "social-profile-identity";
    const name = document.createElement("h1"); name.textContent = profile.display_name || "DBBLE member";
    const handle = document.createElement("p"); handle.className = "social-profile-handle"; handle.textContent = "@" + profile.username;
    const headline = document.createElement("p"); headline.className = "social-profile-headline"; headline.textContent = profile.headline || "";
    const location = document.createElement("p"); location.className = "social-profile-location"; location.textContent = profile.location || "";
    const bio = document.createElement("p"); bio.className = "social-profile-bio"; bio.textContent = profile.bio || "";
    identity.append(name,handle,headline,location,bio);
    const actions = document.createElement("div"); actions.className = "social-profile-actions";
    if (currentUser?.id && currentUser.id !== profile.id) { const follow = document.createElement("button"); follow.type="button"; follow.className="btn " + (isFollowing ? "btn-secondary" : "btn-primary"); follow.textContent = isFollowing ? "Following" : "Follow"; follow.onclick = async () => { follow.disabled=true; try { if (isFollowing) { const {error}=await supabase.from("profile_follows").delete().eq("follower_id",currentUser.id).eq("following_id",profile.id); if(error) throw error; isFollowing=false; } else { const {error}=await supabase.from("profile_follows").insert({follower_id:currentUser.id,following_id:profile.id}); if(error) throw error; isFollowing=true; } follow.textContent=isFollowing?"Following":"Follow"; follow.className="btn "+(isFollowing?"btn-secondary":"btn-primary"); followerCount.textContent=String(Number(followerCount.textContent)+(isFollowing?1:-1)); } catch(error){toast(error.message||"Follow action failed.");} finally{follow.disabled=false;} }; actions.append(follow); }
    else if (currentUser?.id === profile.id) { const edit=document.createElement("a"); edit.className="btn btn-secondary"; edit.href="#talent"; edit.textContent="Edit profile"; actions.append(edit); }
    const share = document.createElement("button"); share.type = "button"; share.className = "btn btn-secondary social-share-button"; share.textContent = "Share profile"; share.onclick = async () => { const url = `${location.origin}${location.pathname}#profile/${encodeURIComponent(profile.username)}`; try { if (navigator.share) await navigator.share({ title: `${profile.display_name} on DBBLE`, url }); else if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(url); toast("Profile link copied."); } else { toast(url); } } catch (error) { if (error.name !== "AbortError") toast("Couldn't share this profile."); } }; actions.append(share);
    const stats=document.createElement("div"); stats.className="social-profile-stats";
    const followerCount=document.createElement("strong"); followerCount.textContent=String(followerResult.count||0);
    const followingCount=document.createElement("strong"); followingCount.textContent=String(followingResult.count||0);
    const postCount=document.createElement("strong"); postCount.textContent=String(postsResult.count ?? posts.length);
    [[followerCount,"Followers"],[followingCount,"Following"],[postCount,"Posts"]].forEach(([value,label])=>{const item=document.createElement("div");item.className="social-profile-stat";const text=document.createElement("span");text.textContent=label;item.append(value,text);stats.append(item);});
    header.append(avatar,identity,actions,stats); target.append(cover,header);
    const links=document.createElement("nav"); links.className="social-profile-links"; links.setAttribute("aria-label","Professional links");
    [["Website",profile.website_url],["LinkedIn",profile.social_links?.linkedin],["GitHub",profile.social_links?.github]].forEach(([label,value])=>{const url=safeExternalUrl(value);if(!url)return;const a=document.createElement("a");a.className="text-link";a.href=url;a.target="_blank";a.rel="noopener noreferrer";a.textContent=label+" ↗";links.append(a);});
    const tabs=document.createElement("nav");tabs.className="social-profile-tabs";tabs.setAttribute("aria-label","Profile sections");tabs.setAttribute("role","tablist");
    const feed=document.createElement("section");feed.id="social-panel-posts";feed.setAttribute("role","tabpanel");feed.setAttribute("aria-labelledby","social-tab-posts");feed.className="social-profile-feed";
    const sidebar=document.createElement("aside");sidebar.className="social-profile-sidebar";
    const main=document.createElement("div");main.className="social-profile-main";
    const tabPanels={Posts:feed};
    const tabButtons=[];
    ["Posts","About","Projects"].forEach(label=>{const button=document.createElement("button");button.type="button";button.id="social-tab-"+label.toLowerCase();button.setAttribute("role","tab");button.setAttribute("aria-selected",label==="Posts"?"true":"false");button.setAttribute("aria-controls","social-panel-"+label.toLowerCase());button.className="social-profile-tab"+(label==="Posts"?" is-active":"");button.textContent=label;button.onclick=()=>{tabButtons.forEach(b=>{const active=b===button;b.classList.toggle("is-active",active);b.setAttribute("aria-selected",String(active));});[feed,aboutPanel,projectsPanel].forEach(panel=>panel.hidden=panel!==tabPanels[label]);};tabButtons.push(button);tabs.append(button);});
    const aboutPanel=document.createElement("section");aboutPanel.id="social-panel-about";aboutPanel.setAttribute("role","tabpanel");aboutPanel.setAttribute("aria-labelledby","social-tab-about");aboutPanel.className="panel social-about-panel";const aboutTitle=document.createElement("h2");aboutTitle.textContent="About";aboutPanel.append(aboutTitle);if(profile.bio){const p=document.createElement("p");p.textContent=profile.bio;aboutPanel.append(p);}if(profile.skills?.length){const h=document.createElement("h3");h.textContent="Skills";const row=document.createElement("div");row.className="skill-row";profile.skills.forEach(skill=>{const chip=document.createElement("span");chip.className="skill";chip.textContent=skill;row.append(chip);});aboutPanel.append(h,row);}const experienceHeading=document.createElement("h3");experienceHeading.textContent="Experience";aboutPanel.append(experienceHeading);if(experienceResult.data?.length){experienceResult.data.forEach(item=>{const entry=document.createElement("article");entry.className="experience-entry";const title=document.createElement("h4");title.textContent=item.role+" · "+item.company;const desc=document.createElement("p");desc.textContent=item.description||"";entry.append(title,desc);aboutPanel.append(entry);});}else{const empty=document.createElement("p");empty.className="prototype-note";empty.textContent=currentUser?.id===profile.id?"N/A · Add roles, internships, or volunteer work in Talent dashboard → Profile → Experience.":"N/A · This member hasn’t added experience yet.";aboutPanel.append(empty);}
    const projectsPanel=document.createElement("section");projectsPanel.id="social-panel-projects";projectsPanel.setAttribute("role","tabpanel");projectsPanel.setAttribute("aria-labelledby","social-tab-projects");projectsPanel.className="panel social-projects-panel";const projectsTitle=document.createElement("h2");projectsTitle.textContent="Featured work";projectsPanel.append(projectsTitle);if(portfolioResult.data){const a=document.createElement("a");a.className="btn btn-primary";a.href="#portfolio/"+portfolioResult.data.slug;a.textContent="View portfolio";projectsPanel.append(a);}else{const p=document.createElement("p");p.className="prototype-note";p.textContent=currentUser?.id===profile.id?"N/A · Create and publish your work in Talent dashboard → Portfolio studio.":"N/A · This member hasn’t published a portfolio yet.";projectsPanel.append(p);}projectsPanel.hidden=true;aboutPanel.hidden=true;tabPanels.About=aboutPanel;tabPanels.Projects=projectsPanel;
    const feedHeading=document.createElement("div");feedHeading.className="social-feed-heading";const fh=document.createElement("h2");fh.textContent="Posts";feedHeading.append(fh);feed.append(feedHeading);
    if(!posts.length){const empty=document.createElement("div");empty.className="panel social-empty-state";empty.textContent="No posts yet.";feed.append(empty);}
    posts.forEach(post=>{const card=document.createElement("article");card.className="panel social-post-card";const top=document.createElement("div");top.className="social-post-author";if(profile.avatar_url){const img=document.createElement("img");img.src=profile.avatar_url;img.alt="";top.append(img);}const author=document.createElement("div");const authorName=document.createElement("strong");authorName.textContent=profile.display_name||"DBBLE member";const date=document.createElement("time");date.className="social-post-date";date.dateTime=post.created_at;date.textContent=new Date(post.created_at).toLocaleString(undefined,{month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit"});author.append(authorName,date);top.append(author);const body=document.createElement("p");body.className="social-post-content";body.textContent=post.content;card.append(top);if(post.content)card.append(body);if(post.image_url){const image=document.createElement("img");image.className="social-post-image";image.src=post.image_url;image.alt="Image shared by "+(profile.display_name||"this member");image.loading="lazy";card.append(image);}
      const postLikes=likes.filter(item=>item.post_id===post.id);let likeCount=postLikes.length;const actionsRow=document.createElement("div");actionsRow.className="social-post-actions";const like=document.createElement("button");like.type="button";like.className="social-post-action";like.textContent=(likedIds.has(post.id)?"♥ Liked":"♡ Like")+" · "+likeCount;like.disabled=!currentUser?.id;like.onclick=async()=>{like.disabled=true;try{if(likedIds.has(post.id)){const {error}=await supabase.from("profile_post_likes").delete().eq("post_id",post.id).eq("user_id",currentUser.id);if(error)throw error;likedIds.delete(post.id);}else{const {error}=await supabase.from("profile_post_likes").insert({post_id:post.id,user_id:currentUser.id});if(error)throw error;likedIds.add(post.id);}likeCount += likedIds.has(post.id) ? 1 : -1;like.textContent=(likedIds.has(post.id)?"♥ Liked":"♡ Like")+" · "+likeCount;}catch(error){toast(error.message||"Couldn't update like.");}finally{like.disabled=false;}};actionsRow.append(like);const commentCount=document.createElement("span");commentCount.className="social-post-comment-count";commentCount.textContent=comments.filter(item=>item.post_id===post.id).length+" comments";actionsRow.append(commentCount);card.append(actionsRow);
      const thread=document.createElement("div");thread.className="social-post-comments";comments.filter(item=>item.post_id===post.id).forEach(comment=>{const row=document.createElement("p");row.className="social-post-comment";const who=commentAuthors[comment.user_id];const strong=document.createElement("strong");strong.textContent=who?.display_name||who?.username||"Member";const text=document.createElement("span");text.textContent=" "+comment.content;row.append(strong,text);thread.append(row);});
      if(currentUser?.id){const form=document.createElement("form");form.className="social-comment-form";const input=document.createElement("input");input.className="field";input.name="comment";input.maxLength=1200;input.placeholder="Write a comment…";input.required=true;const submit=document.createElement("button");submit.type="submit";submit.className="btn btn-secondary";submit.textContent="Comment";form.append(input,submit);form.onsubmit=async event=>{event.preventDefault();submit.disabled=true;try{const {error}=await supabase.from("profile_post_comments").insert({post_id:post.id,user_id:currentUser.id,content:input.value.trim()});if(error)throw error;await initializePublicProfileRoute(route);}catch(error){toast(error.message||"Couldn't add comment.");submit.disabled=false;}};thread.append(form);}card.append(thread);feed.append(card);
    });
    const sideCard=document.createElement("section");sideCard.className="panel social-profile-info";if(links.childElementCount)sideCard.append(links);if(profile.skills?.length){const h=document.createElement("h3");h.textContent="Core skills";const row=document.createElement("div");row.className="skill-row";profile.skills.slice(0,12).forEach(skill=>{const chip=document.createElement("span");chip.className="skill";chip.textContent=skill;row.append(chip);});sideCard.append(h,row);}if(portfolioResult.data){const a=document.createElement("a");a.className="text-link";a.href="#portfolio/"+portfolioResult.data.slug;a.textContent="View portfolio →";sideCard.append(a);}sidebar.append(sideCard);
    main.append(tabs,feed,aboutPanel,projectsPanel);const columns=document.createElement("div");columns.className="social-profile-columns";columns.append(main,sidebar);target.append(columns);
  } catch (error) { target.replaceChildren(); const message=document.createElement("p");message.className="empty";message.textContent=error.message||"This profile couldn't be loaded.";target.append(message); }
}

async function initializePublicPortfolioRoute(route) {
  const slug = route.slice("#portfolio/".length);
  const target = document.querySelector("#publicPortfolioContent"); if (!target) return;
  target.replaceChildren(); const loading = document.createElement("p"); loading.className = "prototype-note"; loading.textContent = "Loading portfolio…"; target.append(loading);
  try {
    const { data: portfolio, error } = await supabase.from("portfolios").select("id, user_id, slug, title, introduction, theme, layout, published")
      .eq("slug", slug).eq("published", true).maybeSingle();
    if (error) throw error; if (!portfolio) throw new Error("This portfolio isn't available.");
    const [profileResult, itemsResult, experienceResult] = await Promise.all([
      supabase.from("profiles").select("id, display_name, username, avatar_url, headline, bio, skills, location, website_url, social_links")
        .eq("id", portfolio.user_id).eq("profile_visibility", "public").maybeSingle(),
      supabase.from("portfolio_items").select("id, title, summary, body, external_url, skills, sort_order, featured")
        .eq("portfolio_id", portfolio.id).eq("published", true).order("sort_order", { ascending: true }),
      supabase.from("work_experience").select("company, role, description, start_date, end_date, is_current, sort_order")
        .eq("user_id", portfolio.user_id).order("sort_order", { ascending: true }),
    ]);
    if (profileResult.error) throw profileResult.error; if (!profileResult.data) throw new Error("This profile isn't public.");
    if (itemsResult.error) throw itemsResult.error; if (experienceResult.error) throw experienceResult.error;
    const profile = profileResult.data; target.replaceChildren(); target.dataset.theme = portfolio.theme; target.dataset.layout = portfolio.layout;
    const hero = document.createElement("header"); hero.className = "public-profile-hero";
    if (profile.avatar_url) { const avatar = document.createElement("img"); avatar.src = profile.avatar_url; avatar.alt = ""; avatar.className = "public-profile-avatar"; hero.append(avatar); }
    const name = document.createElement("h1"); name.textContent = profile.display_name || "DBBLE member";
    const headline = document.createElement("p"); headline.className = "public-profile-headline"; headline.textContent = profile.headline || "";
    const title = document.createElement("h2"); title.textContent = portfolio.title;
    const intro = document.createElement("p"); intro.className = "public-portfolio-intro"; intro.textContent = portfolio.introduction || profile.bio || "";
    hero.append(name, headline, title, intro); target.append(hero);
    const links = document.createElement("nav"); links.className = "public-profile-links"; links.setAttribute("aria-label", "Professional links");
    const linkValues = [["Website",profile.website_url],["LinkedIn",profile.social_links?.linkedin],["GitHub",profile.social_links?.github]];
    linkValues.forEach(([label,value]) => { const url = safeExternalUrl(value); if (!url) return; const a = document.createElement("a"); a.className = "text-link"; a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer"; a.textContent = label + " ↗"; links.append(a); });
    if (links.childElementCount) target.append(links);
    if (profile.skills?.length) { const section = document.createElement("section"); section.className = "public-portfolio-section"; const h = document.createElement("h2"); h.textContent = "Capabilities"; const row = document.createElement("div"); row.className = "skill-row"; profile.skills.forEach((skill) => { const item = document.createElement("span"); item.className = "skill"; item.textContent = skill; row.append(item); }); section.append(h,row); target.append(section); }
    const work = document.createElement("section"); work.className = "public-portfolio-section"; const workHeading = document.createElement("h2"); workHeading.textContent = "Selected work"; const grid = document.createElement("div"); grid.className = "portfolio-preview-grid";
    (itemsResult.data || []).forEach((item) => { const card = document.createElement("article"); card.className = "portfolio-preview-card"; const h = document.createElement("h3"); h.textContent = item.title; const p = document.createElement("p"); p.textContent = item.summary || item.body || ""; card.append(h,p); if (item.external_url) { const a = document.createElement("a"); a.className = "text-link"; a.href = item.external_url; a.target = "_blank"; a.rel = "noopener noreferrer"; a.textContent = "View project ↗"; card.append(a); } grid.append(card); });
    if (!grid.childElementCount) { const empty = document.createElement("p"); empty.className = "prototype-note"; empty.textContent = "N/A · No projects have been added to this portfolio yet. Add case studies in Talent dashboard → Portfolio studio."; grid.append(empty); } work.append(workHeading,grid); target.append(work);
    const experienceSection = document.createElement("section"); experienceSection.className = "public-portfolio-section"; const experienceTitle = document.createElement("h2"); experienceTitle.textContent = "Experience"; experienceSection.append(experienceTitle); if (experienceResult.data?.length) { experienceResult.data.forEach((item) => { const entry = document.createElement("article"); entry.className = "experience-entry"; const role = document.createElement("h3"); role.textContent = item.role; const company = document.createElement("p"); company.textContent = item.company; const desc = document.createElement("p"); desc.textContent = item.description || ""; entry.append(role,company,desc); experienceSection.append(entry); }); } else { const empty = document.createElement("p"); empty.className = "prototype-note"; empty.textContent = "N/A · No experience has been added yet. Add roles or internships in Talent dashboard → Profile → Experience."; experienceSection.append(empty); } target.append(experienceSection);
  } catch (error) {
    target.replaceChildren(); const message = document.createElement("p"); message.className = "empty"; message.textContent = error.message || "This portfolio couldn't be loaded."; target.append(message);
  }
}

function initializeTalentRoute() {
  const content = document.querySelector("#workspaceContent");
  const name = document.querySelector("#talentWorkspaceName");
  const summary = document.querySelector("#talentWorkspaceBio");
  if (name) {
    name.textContent = "Talent dashboard";
  }
  if (summary) {
    summary.textContent =
      "Track your applications, current collaborations, and completed work in one place.";
  }

  const tabs = [...document.querySelectorAll("[data-workspace-tab]")];
  const templates = {
    active: "workspace-active-template",
    applications: "workspace-applications-template",
    completed: "workspace-completed-template",
    profile: "workspace-profile-template",
    portfolio: "workspace-portfolio-template",
  };
  let selectedTab = tabs[0];
  const showTab = (tab) => {
    selectedTab = tab;
    const tabName = tab.dataset.workspaceTab;
    setSelectedTab(tab, tabs, content);
    swapPanel(content, templates[tabName]);

    if (tabName === "profile") {
      renderTalentWorkspaceTab(tabName, content);
      void initializeMemberProfileEditor(content);
      return;
    }
    if (tabName === "portfolio") {
      void initializePortfolioStudio(content);
      return;
    }

    renderWorkspaceLoadState(content, "Loading your workspace…");
    loadTalentWorkspaceData()
      .then(() => {
        if (activeRoute === "#talent" && selectedTab === tab) {
          renderTalentWorkspaceTab(tabName, content);
        }
      })
      .catch((error) => {
        console.error("Unable to load talent workspace data:", error);
        if (activeRoute === "#talent" && selectedTab === tab) {
          talentWorkspaceData.error = error;
          renderTalentWorkspaceTab(tabName, content);
        }
      });
  };

  tabs.forEach((tab) => {
    tab.onclick = () => showTab(tab);
    tab.onkeydown = (event) => handleTabKeydown(event, tabs);
  });
  showTab(tabs[0]);
}

function initializeBusinessRoute() {
  const content = document.querySelector("#businessWorkspaceContent");
  const heading = document.querySelector("#businessWorkspaceName");
  const summary = document.querySelector("#businessWorkspaceDescription");
  if (heading) heading.textContent = "Business dashboard";
  if (summary) {
    summary.textContent =
      "Post projects, review talent applications, and manage active collaborations.";
  }

  const tabs = [...document.querySelectorAll("[data-business-tab]")];
  const templates = {
    published: "business-published-template",
    applications: "business-applications-template",
    collaborations: "business-collaborations-template",
    team: "business-team-template",
  };
  let selectedTab = tabs[0];
  const showTab = (tab) => {
    selectedTab = tab;
    const tabName = tab.dataset.businessTab;
    setSelectedTab(tab, tabs, content);
    swapPanel(content, templates[tabName]);
    const newButton = content.querySelector("#newProjectBtn");
    if (newButton) newButton.onclick = openProjectModal;

    renderWorkspaceLoadState(content, "Loading your business workspace…");
    loadBusinessWorkspaceData()
      .then(() => {
        if (activeRoute === "#business" && selectedTab === tab) {
          renderBusinessWorkspaceTab(tabName, content);
        }
      })
      .catch((error) => {
        console.error("Unable to load business workspace data:", error);
        if (activeRoute === "#business" && selectedTab === tab) {
          businessWorkspaceData.error = error;
          renderBusinessWorkspaceTab(tabName, content);
        }
      });
  };

  tabs.forEach((tab) => {
    tab.onclick = () => showTab(tab);
    tab.onkeydown = (event) => handleTabKeydown(event, tabs);
  });
  showTab(tabs[0]);
}

function setAuthMode(mode) {
  if (pendingAuthVerification && mode !== authMode) {
    setAuthNotice("Verify the code sent to your email before changing authentication methods.", "info");
    return;
  }
  authMode = mode;
  const signupFields = document.querySelector("#authSignupFields");
  const nameInput = document.querySelector("#accountName");
  const passwordInput = document.querySelector("#accountPassword");
  const passwordLabel = document.querySelector('label[for="accountPassword"]');
  const title = document.querySelector("#authFormTitle");
  const description = document.querySelector("#authFormDescription");
  const submit = document.querySelector("#authSubmitBtn");
  const prompt = document.querySelector("#authModePrompt");
  const toggle = document.querySelector("#authModeToggle");
  const modeSwitch = document.querySelector(".auth-signin");
  const forgotPassword = document.querySelector("#authForgotPassword");
  const otpArea = document.querySelector("#authOtpArea");
  const passwordGroup = document.querySelector("#authPasswordGroup");
  const socialOptions = document.querySelector("#authSocialOptions");
  if (signupFields) signupFields.hidden = mode !== "signup";
  if (nameInput) nameInput.required = mode === "signup";
  if (passwordInput) {
    passwordInput.required = mode === "signup" || mode === "signin" || mode === "recovery";
    passwordInput.autocomplete = mode === "signin" ? "current-password" : "new-password";
  }
  if (passwordLabel) passwordLabel.textContent = mode === "recovery" ? "New password" : "Password";
  if (title) title.textContent = mode === "signup" ? "Create your account" : mode === "recovery" ? "Choose a new password" : "Welcome back";
  if (description) description.textContent = mode === "signup"
    ? "Create your account. We'll email you a one-time code before activating access."
    : mode === "recovery"
      ? "Set a new password for your DBBLE account."
      : "Enter your email and account password. We'll send a one-time code after your password is verified.";
  if (submit) submit.textContent = mode === "signup" ? "Create account" : mode === "recovery" ? "Update password" : "Verify password & send code";
  if (prompt) prompt.textContent = mode === "signup" ? "Already have an account?" : "Don't have an account?";
  if (toggle) {
    toggle.textContent = mode === "signup" ? "Sign in instead" : "Sign up instead";
    toggle.disabled = Boolean(pendingAuthVerification);
  }
  if (modeSwitch) modeSwitch.hidden = mode === "recovery" || Boolean(pendingAuthVerification);
  if (forgotPassword) forgotPassword.hidden = mode !== "signin" || Boolean(pendingAuthVerification);
  if (passwordGroup) passwordGroup.hidden = false;
  if (otpArea && !pendingAuthVerification) otpArea.hidden = true;
  const magicLinkButton = document.querySelector("#authMagicLink");
  if (magicLinkButton) magicLinkButton.hidden = true;
  const passwordFallback = document.querySelector("#authPasswordFallback");
  if (passwordFallback) passwordFallback.hidden = true;
  if (socialOptions) socialOptions.hidden = mode === "recovery" || Boolean(pendingAuthVerification);
}
function setAuthNotice(message, kind = "info") {
  const notice = document.querySelector("#authNotice");
  if (!notice) return;
  notice.textContent = message;
  notice.dataset.state = kind;
  notice.hidden = false;
}
function friendlyAuthErrorMessage(error, fallback = "We couldn't complete that request. Please try again.") {
  const code = String(error?.code || error?.error_code || "").toLowerCase();
  const message = String(error?.message || "").toLowerCase();
  if (code === "over_email_send_rate_limit" || message.includes("email rate limit exceeded")) {
    return "DBBLE has reached its shared email-sending limit. Confirmation and password-reset emails are temporarily unavailable for everyone, regardless of location. Please don't keep retrying; DBBLE needs a dedicated email provider to restore reliable signups.";
  }
  if (code === "over_request_rate_limit") {
    return "Too many sign-in or signup requests were made in a short period. Wait a few minutes before trying again.";
  }
  return error?.message || fallback;
}

async function loadCurrentBusiness(user = currentUser) {
  currentBusiness = null;
  if (!user?.id || currentProfile?.account_type !== "Business") return null;

  const { data, error } = await supabase
    .from("businesses")
    .select("id, name, slug, description, website_url, logo_url")
    .eq("created_by", user.id)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  currentBusiness = data;
  return data;
}

async function ensureProfileExists(user) {
  if (!user?.id) {
    throw new Error("Your account could not be identified. Please sign in again.");
  }

  const oauthContext = readPendingOAuthContext();
  const displayName =
    user.user_metadata?.display_name ||
    user.user_metadata?.full_name ||
    user.user_metadata?.name ||
    user.email?.split("@")[0] ||
    "New member";
  const preferredAccountType =
    oauthContext?.role === "Business" ||
    user.user_metadata?.preferred_account_type === "Business"
      ? "Business"
      : "Talent";

  const { error: createError } = await supabase
    .from("profiles")
    .upsert(
      {
        id: user.id,
        display_name: displayName,
        account_type: preferredAccountType,
      },
      { onConflict: "id", ignoreDuplicates: true },
    );
  if (createError) throw createError;

  const { data, error } = await supabase
    .from("profiles")
    .select(
      "id, display_name, username, avatar_url, bio, account_type, skills, headline, location, website_url, social_links, profile_visibility, cover_image_url, onboarding_completed_at",
    )
    .eq("id", user.id)
    .single();
  if (error) throw error;

  let profile = data;
  // The selected signup type is descriptive only, not an authorization claim.
  if (
    !profile.onboarding_completed_at &&
    profile.account_type !== preferredAccountType
  ) {
    const { data: updatedProfile, error: updateError } = await supabase
      .from("profiles")
      .update({
        account_type: preferredAccountType,
        updated_at: new Date().toISOString(),
      })
      .eq("id", user.id)
      .select(
        "id, display_name, username, avatar_url, bio, account_type, skills, headline, location, website_url, social_links, profile_visibility, cover_image_url, onboarding_completed_at",
      )
      .single();
    if (updateError) throw updateError;
    profile = updatedProfile;
  }

  currentProfile = profile;
  await loadCurrentBusiness(user);
  return profile;
}
function showSignedInAuthPanel() {
  const form = document.querySelector("#authForm");
  const signedInPanel = document.querySelector("#authSignedIn");
  if (!form || !signedInPanel || !currentUser) return;
  form.hidden = true;
  signedInPanel.hidden = false;
  const identity = signedInPanel.querySelector("[data-auth-identity]");
  if (identity) identity.textContent = currentUser.email || "Signed-in account";
  const workspaceLink = signedInPanel.querySelector("#authGoWorkspace");
  if (workspaceLink) {
    workspaceLink.href = profileOnboardingRequired()
      ? "#onboarding"
      : preferredWorkspaceRoute();
    workspaceLink.textContent = profileOnboardingRequired()
      ? "Complete your profile"
      : preferredWorkspaceRoute() === "#business"
        ? "Open business workspace"
        : "Open talent workspace";
  }
  initializeAccountSecurityPanel();
}
function initializeAccountSecurityPanel() {
  const requestButton = document.querySelector("#requestReauthCode");
  const codeArea = document.querySelector("#reauthCodeArea");
  const codeInput = document.querySelector("#reauthCode");
  const notice = document.querySelector("#reauthNotice");
  const emailForm = document.querySelector("#changeEmailForm");
  const passwordForm = document.querySelector("#changePasswordForm");
  if (!requestButton || requestButton.dataset.initialized === "true") return;
  requestButton.dataset.initialized = "true";

  const showNotice = (message, kind = "info") => {
    if (!notice) return;
    notice.textContent = message;
    notice.dataset.state = kind;
    notice.hidden = false;
  };
  const withBusyButton = async (button, action) => {
    if (!button) return;
    button.disabled = true;
    try { await action(); }
    finally {
      if (button.isConnected) button.disabled = false;
      if (button?.id === "requestReauthCode") updateOtpResendButton(currentUser?.email || "");
    }
  };

  requestButton.onclick = async () => withBusyButton(requestButton, async () => {
    try {
      codeInput.value = "";
      await requestAuthOtp("reauth", { email: currentUser?.email || "" });
      startOtpResendCountdown(currentUser.email);
      codeArea.hidden = false;
      codeInput.focus();
      showNotice("A verification code has been sent to your current email address. It expires shortly.", "success");
    } catch (error) {
      console.error("DBBLE reauthentication request failed:", error);
      showNotice(friendlyAuthErrorMessage(error, "We couldn't send a verification code. Please try again."), "error");
    }
  });

  emailForm.onsubmit = async (event) => {
    event.preventDefault();
    if (!emailForm.reportValidity() || !codeInput.reportValidity()) return;
    const email = String(document.querySelector("#newAccountEmail").value || "").trim().toLowerCase();
    const nonce = String(codeInput.value || "").trim();
    const button = emailForm.querySelector('button[type="submit"]');
    await withBusyButton(button, async () => {
      try {
        const { data, error } = await supabase.auth.updateUser({ email, nonce });
        if (error) throw error;
        currentUser = data.user || currentUser;
        codeInput.value = "";
        showNotice("Check your inbox to confirm the new email address. Your current address remains active until verification completes.", "success");
      } catch (error) {
        console.error("DBBLE email change failed:", error);
        showNotice(friendlyAuthErrorMessage(error, "We couldn't update your email address. Check the code and try again."), "error");
      }
    });
  };

  passwordForm.onsubmit = async (event) => {
    event.preventDefault();
    if (!passwordForm.reportValidity() || !codeInput.reportValidity()) return;
    const password = String(document.querySelector("#newAccountPassword").value || "");
    const nonce = String(codeInput.value || "").trim();
    const button = passwordForm.querySelector('button[type="submit"]');
    await withBusyButton(button, async () => {
      try {
        const { data, error } = await supabase.auth.updateUser({ password, nonce });
        if (error) throw error;
        currentUser = data.user || currentUser;
        passwordForm.reset();
        codeInput.value = "";
        showNotice("Your password has been changed.", "success");
      } catch (error) {
        console.error("DBBLE password change failed:", error);
        showNotice(friendlyAuthErrorMessage(error, "We couldn't update your password. Check the code and try again."), "error");
      }
    });
  };
}

function navigateAfterAuthentication(user = currentUser) {
  const onboardingRequired = profileOnboardingRequired();
  const destination = onboardingRequired
    ? "#onboarding"
    : postAuthRoute || preferredWorkspaceRoute(user);
  if (!onboardingRequired) postAuthRoute = null;
  passwordRecoveryPending = false;
  sessionStorage.removeItem("dbble-password-recovery");
  if (!onboardingRequired) sessionStorage.removeItem("dbble-oauth-context");
  history.replaceState(null, "", destination);
  render();
}
async function signOutCurrentUser() {
  // Sign out only this browser; don't revoke the user's other devices.
  const { error } = await supabase.auth.signOut({ scope: "local" });

  // Supabase clears the local session before attempting server-side revocation
  // for local-scope sign-out, so update the UI even when revocation reports an error.
  postAuthRoute = null;
  currentProfile = null;
  currentBusiness = null;
  localStorage.removeItem("dbble-auth-otp-version");
  clearPendingAuthVerification();
  if (otpResendInterval) clearInterval(otpResendInterval);
  otpResendInterval = null;
  passwordRecoveryPending = false;
  sessionStorage.removeItem("dbble-password-recovery");
  sessionStorage.removeItem("dbble-oauth-context");
  history.replaceState(null, "", "#home");
  render();

  if (error) {
    toast("Signed out on this device, but server-side revocation could not be confirmed.");
    return;
  }
  toast("You have been signed out on this device.");
}
const SOCIAL_AUTH_PROVIDERS = new Set(["google", "apple", "github"]);
let oauthOtpHandoffInFlight = false;

function readPendingOAuthContext() {
  const raw = sessionStorage.getItem("dbble-oauth-context");
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    const age = Date.now() - Number(value.createdAt);
    if (!Number.isFinite(age) || age < 0 || age > 15 * 60 * 1000) {
      sessionStorage.removeItem("dbble-oauth-context");
      return null;
    }
    const route = typeof value.route === "string" ? value.route : "";
    const role = value.role === "Business" ? "Business" : "Talent";
    return { route: isSafePostAuthRoute(route) ? route : "#talent", role };
  } catch {
    sessionStorage.removeItem("dbble-oauth-context");
    return null;
  }
}

function isSafePostAuthRoute(route) {
  return ["#talent", "#business", "#marketplace"].includes(route) ||
    /^#collaboration\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(route) ||
    /^#project\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(route);
}

async function startSocialSignIn(provider, button) {
  if (!SOCIAL_AUTH_PROVIDERS.has(provider) || !button || authRequestInFlight || pendingAuthVerification) return;
  const selectedRole = document.querySelector('#authSignupFields input[name="role"]:checked')?.value;
  const role = selectedRole === "Business" ? "Business" :
    currentProfile?.account_type === "Business" ? "Business" : "Talent";
  const routeCandidate = postAuthRoute || (isSafePostAuthRoute(location.hash) ? location.hash : "");
  const route = isSafePostAuthRoute(routeCandidate) ? routeCandidate :
    role === "Business" ? "#business" : "#talent";
  sessionStorage.setItem("dbble-oauth-context", JSON.stringify({
    provider,
    role,
    route,
    createdAt: Date.now(),
  }));
  postAuthRoute = route;

  const socialButtons = [...document.querySelectorAll("[data-oauth-provider]")];
  socialButtons.forEach((item) => { item.disabled = true; });
  const previousText = button.textContent;
  button.textContent = "Redirecting…";
  setAuthNotice("Redirecting to your identity provider…", "info");

  try {
    const redirectTo = new URL(import.meta.env.BASE_URL, window.location.origin);
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: redirectTo.toString() },
    });
    if (error) throw error;
  } catch (error) {
    console.error("DBBLE social sign-in failed:", error);
    sessionStorage.removeItem("dbble-oauth-context");
    postAuthRoute = null;
    setAuthNotice(
      error?.message ||
        "This sign-in provider isn't configured yet. Please use email or choose another provider.",
      "error",
    );
    socialButtons.forEach((item) => { item.disabled = false; });
    if (button.isConnected) button.textContent = previousText;
  }
}

function savePendingAuthVerification(value) {
  pendingAuthVerification = { ...value, createdAt: Date.now() };
  sessionStorage.setItem("dbble-pending-auth-verification", JSON.stringify(pendingAuthVerification));
}

function clearPendingAuthVerification() {
  pendingAuthVerification = null;
  sessionStorage.removeItem("dbble-pending-auth-verification");
}

function otpCooldownStorageKey(email) {
  return "dbble-otp-cooldown:" + String(email || "").trim().toLowerCase();
}

function getOtpCooldownRemaining(email) {
  const expiresAt = Number(localStorage.getItem(otpCooldownStorageKey(email)) || 0);
  return Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
}

function setOtpResendCooldown(email, seconds = 120) {
  const duration = Math.max(1, Math.min(120, Number(seconds) || 120));
  localStorage.setItem(otpCooldownStorageKey(email), String(Date.now() + duration * 1000));
}

function updateOtpResendButton(email) {
  const activeEmail = String(
    pendingAuthVerification?.email ||
    document.querySelector("#accountEmail")?.value ||
    currentUser?.email ||
    email ||
    "",
  ).trim().toLowerCase();
  const remaining = getOtpCooldownRemaining(activeEmail);
  const minutes = Math.floor(remaining / 60);
  const seconds = remaining % 60;
  const countdown = `${minutes}:${String(seconds).padStart(2, "0")}`;
  const resendButton = document.querySelector("#authResendOtp");
  if (resendButton) {
    resendButton.disabled = remaining > 0 || authRequestInFlight;
    resendButton.textContent = remaining > 0 ? `Resend code in ${countdown}` : "Resend code";
  }
  const authSubmit = document.querySelector("#authSubmitBtn");
  if (authSubmit && !pendingAuthVerification && authMode !== "recovery") {
    const idleLabel = authMode === "signup" ? "Create account" : "Send sign-in code";
    authSubmit.disabled = remaining > 0 || authRequestInFlight;
    authSubmit.textContent = remaining > 0 ? `Try again in ${countdown}` : idleLabel;
  }
  const forgotButton = document.querySelector("#authForgotPassword");
  if (forgotButton) {
    if (!forgotButton.dataset.idleLabel) forgotButton.dataset.idleLabel = forgotButton.textContent.trim() || "Forgot password?";
    forgotButton.disabled = remaining > 0 || authRequestInFlight;
    forgotButton.textContent = remaining > 0 ? `Try again in ${countdown}` : forgotButton.dataset.idleLabel;
  }
  const reauthButton = document.querySelector("#requestReauthCode");
  if (reauthButton) {
    if (!reauthButton.dataset.idleLabel) reauthButton.dataset.idleLabel = reauthButton.textContent.trim() || "Send verification code";
    reauthButton.disabled = remaining > 0 || authRequestInFlight;
    reauthButton.textContent = remaining > 0
      ? `Request another code in ${countdown}`
      : reauthButton.dataset.idleLabel;
  }
}

function startOtpResendCountdown(email) {
  if (otpResendInterval) {
    clearInterval(otpResendInterval);
    otpResendInterval = null;
  }
  updateOtpResendButton(email);
  if (getOtpCooldownRemaining(email) <= 0) return;
  otpResendInterval = window.setInterval(() => {
    const activeEmail = pendingAuthVerification?.email ||
      document.querySelector("#accountEmail")?.value ||
      currentUser?.email || email;
    updateOtpResendButton(activeEmail);
    if (getOtpCooldownRemaining(activeEmail) <= 0) {
      clearInterval(otpResendInterval);
      otpResendInterval = null;
    }
  }, 250);
}

async function requestAuthOtp(action, payload) {
  const email = String(payload.email || "").trim().toLowerCase();
  const { data, error } = await supabase.functions.invoke("auth-otp", {
    body: { action, ...payload, email },
  });
  if (error) throw error;

  if (data?.retryAfterSeconds) {
    setOtpResendCooldown(email, data.retryAfterSeconds);
    const limitedError = new Error(data.message || "Please wait before requesting another code.");
    limitedError.retryAfterSeconds = data.retryAfterSeconds;
    throw limitedError;
  }
  if (data?.cooldownSeconds) setOtpResendCooldown(email, data.cooldownSeconds);
  if (data?.authError) {
    const authError = new Error(data.authError.message || "We couldn't send your verification code.");
    authError.code = data.authError.code || "";
    authError.cooldownSeconds = data.cooldownSeconds || 120;
    throw authError;
  }
  if (!data || !data.authData) {
    throw new Error(data?.message || "The verification service returned an unexpected response.");
  }
  return data.authData;
}

async function completeOAuthOtpHandoff(user) {
  if (oauthOtpHandoffInFlight) return;
  oauthOtpHandoffInFlight = true;
  const email = String(user?.email || "").trim().toLowerCase();
  const context = readPendingOAuthContext();
  if (!email) {
    oauthOtpHandoffInFlight = false;
    await supabase.auth.signOut({ scope: "local" });
    sessionStorage.removeItem("dbble-oauth-context");
    history.replaceState(null, "", "#auth");
    render();
    setAuthNotice("This provider did not share an email address. Choose another sign-in method.", "error");
    return;
  }
  postAuthRoute = context?.route || postAuthRoute || "#talent";
  try {
    // Discard the provider session immediately. Only the subsequent email OTP
    // session is accepted by DBBLE's mandatory-authentication gate.
    const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });
    if (signOutError) throw signOutError;
    currentUser = null;
    currentProfile = null;
    currentBusiness = null;
    await requestAuthOtp("oauth", { email });
    savePendingAuthVerification({ email, type: "email", mode: "signin", provider: true });
    authMode = "signin";
    history.replaceState(null, "", "#auth");
    render();
    setAuthNotice("Provider verified. Enter the one-time code sent to your email to finish signing in.", "success");
    document.querySelector("#authOtpCode")?.focus();
  } catch (error) {
    console.error("DBBLE provider email verification handoff failed:", error);
    await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    sessionStorage.removeItem("dbble-oauth-context");
    currentUser = null;
    currentProfile = null;
    currentBusiness = null;
    history.replaceState(null, "", "#auth");
    render();
    setAuthNotice(
      friendlyAuthErrorMessage(error, "We couldn't send your DBBLE verification code. Please try email and password instead."),
      "error",
    );
  } finally {
    oauthOtpHandoffInFlight = false;
    updateAuthNavigation();
  }
}

function initializeAuthRoute() {
  const authForm = document.querySelector("#authForm");
  const signedInPanel = document.querySelector("#authSignedIn");
  if (!authForm || !signedInPanel) return;
  if (currentUser && !passwordRecoveryPending && !pendingAuthVerification) {
    showSignedInAuthPanel();
    return;
  }
  authForm.hidden = false;
  signedInPanel.hidden = true;
  const toggle = document.querySelector("#authModeToggle");
  const forgotPassword = document.querySelector("#authForgotPassword");
  const emailInput = document.querySelector("#accountEmail");
  const otpArea = document.querySelector("#authOtpArea");
  const otpInput = document.querySelector("#authOtpCode");
  const verifyOtpButton = document.querySelector("#authVerifyOtp");
  const resendOtpButton = document.querySelector("#authResendOtp");
  const passwordGroup = document.querySelector("#authPasswordGroup");
  const submit = document.querySelector("#authSubmitBtn");
  const socialOptions = document.querySelector("#authSocialOptions");
  if (pendingAuthVerification) authMode = pendingAuthVerification.mode;
  setAuthMode(passwordRecoveryPending ? "recovery" : pendingAuthVerification?.mode || authMode || "signup");
  if (socialOptions) socialOptions.hidden = Boolean(pendingAuthVerification) || passwordRecoveryPending;
  if (pendingAuthVerification) {
    emailInput.value = pendingAuthVerification.email;
    emailInput.readOnly = true;
    otpArea.hidden = false;
    passwordGroup.hidden = true;
    submit.hidden = true;
    if (toggle) toggle.disabled = true;
    otpInput.required = true;
    startOtpResendCountdown(pendingAuthVerification.email);
  } else {
    emailInput.readOnly = false;
    otpArea.hidden = true;
    if (submit) submit.hidden = false;
  }
  if (toggle) toggle.onclick = () => {
    if (pendingAuthVerification || authRequestInFlight) return;
    setAuthMode(authMode === "signup" ? "signin" : "signup");
  };
  if (forgotPassword) forgotPassword.onclick = async () => {
    if (pendingAuthVerification || authRequestInFlight) return;
    const email = String(emailInput.value || "").trim().toLowerCase();
    if (!emailInput.reportValidity()) return;
    forgotPassword.disabled = true;
    authRequestInFlight = true;
    try {
      await requestAuthOtp("recover", { email });
      authMode = "recovery";
      savePendingAuthVerification({ email, type: "recovery", mode: "recovery" });
      setAuthMode("recovery");
      emailInput.value = email;
      emailInput.readOnly = true;
      otpArea.hidden = false;
      passwordGroup.hidden = true;
      submit.hidden = true;
      otpInput.required = true;
      otpInput.value = "";
      startOtpResendCountdown(email);
      otpInput.focus();
      setAuthNotice("If an account exists for that address, a password-reset code has been sent. Enter it to continue.", "success");
    } catch (error) {
      console.error("DBBLE password reset code request failed:", error);
      if (error?.retryAfterSeconds || error?.cooldownSeconds) {
        setOtpResendCooldown(email, error.retryAfterSeconds || error.cooldownSeconds);
        startOtpResendCountdown(email);
      }
      setAuthNotice(friendlyAuthErrorMessage(error, "We couldn't send a password-reset code. Please try again."), "error");
    } finally {
      authRequestInFlight = false;
      if (forgotPassword.isConnected) updateOtpResendButton(email);
    }
  };
  if (resendOtpButton) resendOtpButton.onclick = async () => {
    if (!pendingAuthVerification || authRequestInFlight) return;
    authRequestInFlight = true;
    resendOtpButton.disabled = true;
    try {
      await requestAuthOtp(
        pendingAuthVerification.type === "signup"
          ? "resend-signup"
          : pendingAuthVerification.type === "recovery"
            ? "resend-recovery"
            : "resend-signin",
        { email: pendingAuthVerification.email },
      );
      otpInput.value = "";
      startOtpResendCountdown(pendingAuthVerification.email);
      setAuthNotice("A new verification code has been requested. Use the newest code in your inbox.", "success");
    } catch (error) {
      console.error("DBBLE verification code resend failed:", error);
      if (error?.retryAfterSeconds || error?.cooldownSeconds) {
        setOtpResendCooldown(pendingAuthVerification.email, error.retryAfterSeconds || error.cooldownSeconds);
        startOtpResendCountdown(pendingAuthVerification.email);
      }
      setAuthNotice(friendlyAuthErrorMessage(error, "We couldn't resend the code. Please wait before trying again."), "error");
    } finally {
      authRequestInFlight = false;
      if (resendOtpButton.isConnected) updateOtpResendButton(pendingAuthVerification?.email || "");
    }
  };
  if (verifyOtpButton) verifyOtpButton.onclick = async () => {
    if (!pendingAuthVerification || authRequestInFlight) return;
    const email = pendingAuthVerification.email;
    const token = String(otpInput.value || "").trim();
    if (!otpInput.reportValidity() || !/^[0-9]{6,8}$/.test(token)) {
      setAuthNotice("Enter the 6–8 digit code from your email.", "error");
      otpInput.focus();
      return;
    }
    authRequestInFlight = true;
    verifyOtpButton.disabled = true;
    try {
      const { data, error } = await supabase.auth.verifyOtp({ email, token, type: pendingAuthVerification.type });
      if (error) throw error;
      if (!data.user || !data.session) throw new Error("Verification did not create an authenticated session.");
      const verifiedType = pendingAuthVerification.type;
      clearPendingAuthVerification();
      localStorage.setItem("dbble-auth-otp-version", data.user.id);
      currentUser = data.user;
      if (verifiedType === "recovery") {
        await ensureProfileExists(data.user);
        passwordRecoveryPending = true;
        sessionStorage.setItem("dbble-password-recovery", "true");
        authMode = "recovery";
        setAuthMode("recovery");
        otpArea.hidden = true;
        passwordGroup.hidden = false;
        submit.hidden = false;
        otpInput.required = false;
        document.querySelector("#accountPassword")?.focus();
        setAuthNotice("Your email is verified. Choose a new password to finish recovery.", "success");
        return;
      }
      await ensureProfileExists(data.user);
      navigateAfterAuthentication(data.user);
      toast(verifiedType === "signup" ? "Your DBBLE account is verified and ready." : "Welcome back.");
    } catch (error) {
      console.error("DBBLE OTP verification failed:", error);
      setAuthNotice(friendlyAuthErrorMessage(error, "That code is invalid or expired. Request a new code and try again."), "error");
    } finally {
      authRequestInFlight = false;
      if (verifyOtpButton.isConnected) verifyOtpButton.disabled = false;
    }
  };
  authForm.onsubmit = async (event) => {
    event.preventDefault();
    if (pendingAuthVerification) {
      setAuthNotice("Verification is required to continue. Enter the code sent to your email.", "error");
      otpInput.focus();
      return;
    }
    if (authRequestInFlight || !authForm.reportValidity()) return;
    const values = new FormData(authForm);
    const email = String(values.get("email") || "").trim().toLowerCase();
    const password = String(values.get("password") || "");
    authRequestInFlight = true;
    if (submit) submit.disabled = true;
    try {
      if (authMode === "recovery") {
        const { data, error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        currentUser = data.user || currentUser;
        navigateAfterAuthentication(currentUser);
        toast("Your password has been updated.");
        return;
      }
      if (authMode === "signin") {
        sessionStorage.removeItem("dbble-oauth-context");
        await requestAuthOtp("signin", { email, password });
        savePendingAuthVerification({ email, type: "email", mode: "signin" });
        startOtpResendCountdown(email);
        emailInput.value = email;
        emailInput.readOnly = true;
        otpArea.hidden = false;
        passwordGroup.hidden = true;
        submit.hidden = true;
        if (toggle) toggle.disabled = true;
        otpInput.required = true;
        otpInput.value = "";
        otpInput.focus();
        setAuthNotice("Password verified. A one-time code has been sent to your email. Verify it to finish signing in.", "success");
        return;
      }
      if (authMode === "signup") {
        sessionStorage.removeItem("dbble-oauth-context");
        const displayName = String(values.get("name") || "").trim();
        const preferredAccountType = String(values.get("role") || "Talent");
        const data = await requestAuthOtp("signup", {
          email,
          password,
          data: { display_name: displayName, preferred_account_type: preferredAccountType },
        });
        if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          setAuthMode("signin");
          setAuthNotice("An account may already be associated with this email. Sign in to request a verification code.", "info");
          return;
        }
        if (data.session) {
          await supabase.auth.signOut({ scope: "local" });
          currentUser = null;
          currentProfile = null;
          currentBusiness = null;
          throw new Error("Email confirmation must be enabled in Supabase before DBBLE can activate a new account.");
        }
        savePendingAuthVerification({ email, type: "signup", mode: "signup" });
        startOtpResendCountdown(email);
        emailInput.value = email;
        emailInput.readOnly = true;
        otpArea.hidden = false;
        passwordGroup.hidden = true;
        submit.hidden = true;
        if (toggle) toggle.disabled = true;
        otpInput.required = true;
        otpInput.value = "";
        otpInput.focus();
        setAuthNotice("Your account is pending verification. Enter the email verification code before accessing DBBLE.", "success");
      }
    } catch (error) {
      console.error("DBBLE authentication failed:", error);
      if (error?.retryAfterSeconds || error?.cooldownSeconds) {
        setOtpResendCooldown(email, error.retryAfterSeconds || error.cooldownSeconds);
        startOtpResendCountdown(email);
      }
      setAuthNotice(friendlyAuthErrorMessage(error), "error");
    } finally {
      authRequestInFlight = false;
      if (submit?.isConnected && !pendingAuthVerification) updateOtpResendButton(email);
    }
  };
}
function setOnboardingNotice(message, kind = "info") {
  const notice = document.querySelector("#onboardingNotice");
  if (!notice) return;
  notice.textContent = message;
  notice.dataset.state = kind;
  notice.hidden = false;
}

function businessSlug(name, userId) {
  const base = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return (base || "business") + "-" + userId.slice(0, 8);
}

function parseSkills(value) {
  const unique = new Map();
  String(value || "")
    .split(/[\n,]/)
    .map((skill) => skill.trim().replace(/\s+/g, " "))
    .filter((skill) => skill.length > 0 && skill.length <= 40)
    .forEach((skill) => {
      const key = skill.toLocaleLowerCase();
      if (!unique.has(key)) unique.set(key, skill);
    });
  return [...unique.values()].slice(0, 20);
}

function initializeOnboardingRoute() {
  const form = document.querySelector("#profileOnboardingForm");
  if (!form) return;

  if (!currentUser) {
    history.replaceState(null, "", "#auth");
    render();
    return;
  }

  if (!currentProfile) {
    setOnboardingNotice(
      "We couldn't load your account details. Refresh the page and try again.",
      "error",
    );
    return;
  }

  if (!profileOnboardingRequired()) {
    history.replaceState(null, "", preferredWorkspaceRoute());
    render();
    return;
  }

  const isBusiness = currentProfile.account_type === "Business";
  const talentFields = document.querySelector("#talentOnboardingFields");
  const businessFields = document.querySelector("#businessOnboardingFields");
  const title = document.querySelector("#onboardingTitle");
  const description = document.querySelector("#onboardingDescription");
  const roleLabel = document.querySelector("#onboardingRoleLabel");
  const displayName = document.querySelector("#onboardingDisplayName");
  const username = document.querySelector("#onboardingUsername");
  const bio = document.querySelector("#onboardingBio");
  const skills = document.querySelector("#onboardingSkills");
  const businessName = document.querySelector("#onboardingBusinessName");
  const website = document.querySelector("#onboardingWebsite");
  const businessDescription = document.querySelector("#onboardingBusinessDescription");
  const submit = document.querySelector("#onboardingSubmit");

  if (talentFields) talentFields.hidden = isBusiness;
  if (businessFields) businessFields.hidden = !isBusiness;
  if (businessName) businessName.required = isBusiness;
  if (username) username.required = true;
  if (title) title.textContent = isBusiness ? "Set up your business" : "Build your talent profile";
  if (description) {
    description.textContent = isBusiness
      ? "Add the details people should see when they discover your projects."
      : "Give businesses a quick picture of who you are, what you can do, and what you want to work on.";
  }
  if (roleLabel) roleLabel.textContent = isBusiness ? "Business account" : "Talent account";

  if (displayName) {
    displayName.value =
      currentProfile.display_name ||
      currentUser.user_metadata?.display_name ||
      "";
  }
  if (username) username.value = currentProfile.username || "";
  if (bio) bio.value = currentProfile.bio || "";
  if (skills) skills.value = (currentProfile.skills || []).join(", ");
  if (businessName) businessName.value = currentBusiness?.name || "";
  if (website) website.value = currentBusiness?.website_url || "";
  if (businessDescription) {
    businessDescription.value = currentBusiness?.description || "";
  }

  form.onsubmit = async (event) => {
    event.preventDefault();
    if (!form.reportValidity() || !currentUser?.id) return;

    const values = new FormData(form);
    const nextDisplayName = String(values.get("display_name") || "").trim();
    const nextUsername = String(values.get("username") || "").trim().toLowerCase();
    const submitButton = submit || form.querySelector('[type="submit"]');
    const notice = document.querySelector("#onboardingNotice");

    if (notice) notice.hidden = true;
    if (submitButton) submitButton.disabled = true;

    try {
      if (isBusiness) {
        const nextBusinessName = String(values.get("business_name") || "").trim();
        const nextWebsite = String(values.get("website_url") || "").trim();
        const nextDescription = String(values.get("business_description") || "").trim();

        const businessPayload = {
          name: nextBusinessName,
          slug: currentBusiness?.slug || businessSlug(nextBusinessName, currentUser.id),
          description: nextDescription || null,
          website_url: nextWebsite || null,
          updated_at: new Date().toISOString(),
        };

        let savedBusiness;
        if (currentBusiness?.id) {
          const { data, error } = await supabase
            .from("businesses")
            .update(businessPayload)
            .eq("id", currentBusiness.id)
            .select("id, name, slug, description, website_url, logo_url")
            .single();
          if (error) throw error;
          savedBusiness = data;
        } else {
          const { data, error } = await supabase
            .from("businesses")
            .insert({
              ...businessPayload,
              created_by: currentUser.id,
            })
            .select("id, name, slug, description, website_url, logo_url")
            .single();
          if (error) throw error;
          savedBusiness = data;
        }
        currentBusiness = savedBusiness;
      }

      const now = new Date().toISOString();
      const profilePayload = {
        display_name: nextDisplayName,
        username: nextUsername || null,
        account_type: isBusiness ? "Business" : "Talent",
        updated_at: now,
        onboarding_completed_at: now,
      };

      if (!isBusiness) {
        profilePayload.bio = String(values.get("bio") || "").trim() || null;
        profilePayload.skills = parseSkills(values.get("skills"));
      }

      const { data: savedProfile, error: profileError } = await supabase
        .from("profiles")
        .update(profilePayload)
        .eq("id", currentUser.id)
        .select(
          "id, display_name, username, avatar_url, bio, account_type, skills, headline, location, website_url, social_links, profile_visibility, cover_image_url, onboarding_completed_at",
        )
        .single();
      if (profileError) {
        if (profileError.code === "23505") {
          throw new Error("That username is already taken. Try another one.");
        }
        throw profileError;
      }

      currentProfile = savedProfile;
      const destination = postAuthRoute || readPendingOAuthContext()?.route || preferredWorkspaceRoute();
      postAuthRoute = null;
      sessionStorage.removeItem("dbble-oauth-context");
      history.replaceState(null, "", destination);
      render();
      toast(isBusiness ? "Your business profile is ready." : "Your talent profile is ready.");
    } catch (error) {
      console.error("DBBLE profile onboarding failed:", error);
      setOnboardingNotice(
        error?.message || "We couldn't save your profile. Please try again.",
        "error",
      );
    } finally {
      if (submitButton?.isConnected) submitButton.disabled = false;
    }
  };
}

function initializeActiveRoute(route) {
  if (route === "#home") initializeHomeRoute();
  else if (route === "#marketplace") initializeMarketplaceRoute();
  else if (route.startsWith("#project/")) initializeProjectRoute(route);
  else if (route.startsWith("#portfolio/")) initializePublicPortfolioRoute(route);
  else if (route.startsWith("#profile/")) initializePublicProfileRoute(route);
  else if (route.startsWith("#collaboration/")) initializeCollaborationRoute(route);
  else if (route === "#talent") initializeTalentRoute();
  else if (route === "#business") initializeBusinessRoute();
  else if (route === "#onboarding") initializeOnboardingRoute();
  else if (route === "#auth") initializeAuthRoute();
}
function syncLocation() {
  const hash = location.hash || "#home";
  const route = routeFor(hash);
  updateActiveNavigation(hash, route);
  if (route !== activeRoute) {
    render(hash === "#home-how" ? "home-how" : null);
  } else if (hash === "#home-how") {
    document.getElementById("home-how")?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  } else {
    scrollToTop();
  }
}
function handleDocumentClick(event) {
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;

  const navThemeButton = target.closest("#navThemeBtn");
  if (navThemeButton) {
    currentTheme = currentTheme === "light" ? "dark" : "light";
    localStorage.setItem("dbl-appearance", currentTheme);
    applyTheme();
    return;
  }

  const appearanceButton = target.closest("#contrastModeBtn, #darkModeBtn");
  if (appearanceButton) {
    const selectedMode =
      appearanceButton.id === "contrastModeBtn" ? "contrast" : "dark";
    currentTheme = currentTheme === selectedMode ? "light" : selectedMode;
    localStorage.setItem("dbl-appearance", currentTheme);
    applyTheme();
    return;
  }

  const menu = target.closest("#menuBtn");
  if (menu) {
    const mobile = app.querySelector("#mobileNav");
    mobile.classList.toggle("open");
    menu.setAttribute("aria-expanded", mobile.classList.contains("open"));
    menu.setAttribute(
      "aria-label",
      mobile.classList.contains("open") ? "Close menu" : "Open menu",
    );
    return;
  }

  const signOutButton = target.closest("[data-sign-out]");
  if (signOutButton) {
    event.preventDefault();
    void signOutCurrentUser();
    return;
  }

  const oauthButton = target.closest("[data-oauth-provider]");
  if (oauthButton) {
    event.preventDefault();
    void startSocialSignIn(oauthButton.dataset.oauthProvider, oauthButton);
    return;
  }

  const unavailableAction = target.closest("[data-unavailable-action]");
  if (unavailableAction) {
    event.preventDefault();
    const provider = unavailableAction.dataset.unavailableAction;
    toast(
      provider === "sign-in"
        ? "Sign-in isn't available in this prototype. No account was accessed."
        : `${provider} sign-in isn't connected in this prototype. No account was accessed.`,
    );
    return;
  }

  if (target.closest(".submit-deliverable")) {
    toast(
      "Deliverable submission isn't available in this prototype. Nothing was sent.",
    );
    return;
  }

  const link = target.closest('a[href^="#"]');
  if (
    !link ||
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    link.target === "_blank"
  ) {
    return;
  }

  const hash = link.getAttribute("href");
  event.preventDefault();
  if (hash === location.hash) {
    if (hash === "#home-how") {
      document.getElementById("home-how")?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    } else {
      scrollToTop();
    }
    return;
  }

  history.pushState(null, "", hash);
  const route = routeFor(hash);
  updateActiveNavigation(hash, route);
  if (route === activeRoute) {
    if (hash === "#home-how") {
      document.getElementById("home-how")?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    } else {
      scrollToTop();
    }
    return;
  }
  render(hash === "#home-how" ? "home-how" : null);
}
function handleDocumentChange(event) {
  const target = event.target;
  if (!(target instanceof HTMLSelectElement) || target.name !== "textSize") {
    return;
  }
  if (!textSizeLevels.has(target.value)) {
    throw new Error(`Unsupported text size: ${target.value}`);
  }
  currentTextSize = target.value;
  localStorage.setItem("dbl-text-size", currentTextSize);
  applyTextSize();
}
function initializeMouseAccent() {
  if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  const accent = document.createElement("div");
  accent.id = "mouse-accent";
  accent.setAttribute("aria-hidden", "true");
  // Mount outside body: body zoom settings must not offset fixed viewport coordinates.
  document.documentElement.append(accent);
  document.addEventListener("pointermove", (event) => {
    if (event.pointerType === "touch") return;
    accent.style.transform = "translate3d(" + event.clientX + "px, " + event.clientY + "px, 0) translate(-50%, -50%)";
    accent.classList.add("is-visible");
  }, { passive: true });
  document.addEventListener("pointerleave", () => accent.classList.remove("is-visible"));
  document.addEventListener("pointerenter", () => accent.classList.add("is-visible"));
}
function initializeCookieNotice() {
  const notice = document.querySelector("#cookieNotice");
  const accept = document.querySelector("#cookieNoticeAccept");
  if (!notice || !accept) return;

  const hasDismissed = document.cookie
    .split(";")
    .some((entry) => entry.trim().startsWith("dbble_cookie_notice=accepted"));
  if (hasDismissed) return;

  notice.hidden = false;
  accept.addEventListener("click", () => {
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = "dbble_cookie_notice=accepted; Max-Age=31536000; Path=/; SameSite=Lax" + secure;
    notice.hidden = true;
  }, { once: true });
}

async function initializeApplication() {
  if (initializationStarted) return;
  initializationStarted = true;
  app = document.querySelector("#app");
  initializeCookieNotice();
  initializeMouseAccent();
  const savedAppearance = localStorage.getItem("dbl-appearance");
  currentTheme = appearanceModes.has(savedAppearance)
    ? savedAppearance
    : localStorage.getItem("dbl-theme") === "dark"
      ? "contrast"
      : "light";
  const savedTextSize = localStorage.getItem("dbl-text-size");
  currentTextSize = textSizeLevels.has(savedTextSize)
    ? savedTextSize
    : "medium";
  applyTheme();
  document.addEventListener("click", handleDocumentClick);
  document.addEventListener("change", handleDocumentChange);
  document.addEventListener("keydown", handleDocumentKeydown);
  window.addEventListener("hashchange", syncLocation);
  window.addEventListener("popstate", syncLocation);
  window.addEventListener("resize", syncSearchPlaceholder);

  const requestedRoute = location.hash;
  if (["#talent", "#business"].includes(requestedRoute)) {
    postAuthRoute = requestedRoute;
  }
  const pendingOAuthContext = readPendingOAuthContext();
  if (pendingOAuthContext?.route) postAuthRoute = pendingOAuthContext.route;

  supabase.auth.onAuthStateChange((event, session) => {
    const wasSignedIn = Boolean(currentUser);
    if (
      session?.user &&
      event !== "SIGNED_OUT" &&
      event !== "PASSWORD_RECOVERY" &&
      sessionStorage.getItem("dbble-oauth-context") &&
      localStorage.getItem("dbble-auth-otp-version") !== session.user.id
    ) {
      queueMicrotask(() => { void completeOAuthOtpHandoff(session.user); });
      return;
    }
    if ((pendingAuthVerification || authRequestInFlight) && session?.user && event !== "SIGNED_OUT") {
      currentUser = null;
      currentProfile = null;
      currentBusiness = null;
      updateAuthNavigation();
      return;
    }
    if (
      session?.user &&
      event !== "SIGNED_OUT" &&
      event !== "PASSWORD_RECOVERY" &&
      localStorage.getItem("dbble-auth-otp-version") !== session.user.id
    ) {
      currentUser = null;
      currentProfile = null;
      currentBusiness = null;
      updateAuthNavigation();
      queueMicrotask(() => {
        void supabase.auth.signOut({ scope: "local" }).catch((error) => {
          console.error("DBBLE rejected a session without email OTP verification:", error);
        });
      });
      return;
    }
    currentUser = session?.user || null;
    if (!currentUser) {
      currentProfile = null;
      currentBusiness = null;
    }
    updateAuthNavigation();

    if (event === "PASSWORD_RECOVERY") {
      localStorage.setItem("dbble-auth-otp-version", session?.user?.id || "");
      passwordRecoveryPending = true;
      sessionStorage.setItem("dbble-password-recovery", "true");
      history.replaceState(null, "", "#auth");
      render();
      return;
    }

    if (activeRoute === "#auth") initializeAuthRoute();

    if (
      authStateReady &&
      wasSignedIn &&
      !currentUser &&
      ["#talent", "#business"].includes(activeRoute)
    ) {
      postAuthRoute = activeRoute;
      history.replaceState(null, "", "#auth");
      render();
    }
  });

  // Listen before restoring the stored session so recovery callbacks are not missed.
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) console.error("Unable to restore DBBLE session:", sessionError);
  const restoredSessionUser = sessionData?.session?.user || null;
  if (restoredSessionUser && pendingOAuthContext && localStorage.getItem("dbble-auth-otp-version") !== restoredSessionUser.id) {
    await completeOAuthOtpHandoff(restoredSessionUser);
  } else if (restoredSessionUser && localStorage.getItem("dbble-auth-otp-version") !== restoredSessionUser.id) {
    // Sessions issued before mandatory OTP are not grandfathered into the new auth policy.
    const { error: legacySignOutError } = await supabase.auth.signOut({ scope: "local" });
    if (legacySignOutError) console.error("Unable to clear a pre-OTP session:", legacySignOutError);
    currentUser = null;
    currentProfile = null;
    currentBusiness = null;
  } else {
    currentUser = restoredSessionUser || currentUser;
  }
  if (currentUser) {
    try {
      await ensureProfileExists(currentUser);
    } catch (error) {
      currentProfile = null;
      currentBusiness = null;
      console.error("Unable to load DBBLE profile:", error);
    }
  }
  authStateReady = true;

  await loadProjects();
  if (currentUser && pendingOAuthContext) {
    const destination = profileOnboardingRequired()
      ? "#onboarding"
      : postAuthRoute || pendingOAuthContext.route || preferredWorkspaceRoute();
    history.replaceState(null, "", destination);
    if (!profileOnboardingRequired()) {
      postAuthRoute = null;
      sessionStorage.removeItem("dbble-oauth-context");
    }
  }
  render(location.hash === "#home-how" ? "home-how" : null);
}
function initializeWhenDomReady() {
  if (initializationStarted) return;
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeApplication, {
      once: true,
    });
  } else {
    initializeApplication();
  }
}
initializeWhenDomReady();