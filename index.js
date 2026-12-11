import darkHeroImage from "./assets/dbl-hero-dark.svg?url";
import "./src/connection-test.js";

const projects = [
  {
    id: "ecommerce-refresh",
    title: "E-Commerce Website Refresh",
    business: "Lorem Studio",
    verified: true,
    type: "Hybrid",
    pay: "$2,400",
    hours: "24–32 hrs",
    difficulty: "Intermediate",
    category: "UI/UX Design",
    participation: "Team",
    positions: 2,
    skills: ["Figma", "User Flows", "E-Commerce UX"],
    featured: true,
    status: "Open",
    createdAt: "2026-10-20T12:00:00Z",
  },
  {
    id: "brand-system",
    title: "Brand System for a Local Bakery",
    business: "North & Grain",
    verified: true,
    type: "Paid",
    pay: "$1,800",
    hours: "18–24 hrs",
    difficulty: "Intermediate",
    category: "Branding",
    participation: "Individual",
    positions: 1,
    skills: ["Brand Strategy", "Typography", "Adobe CC"],
    featured: true,
    status: "Open",
    createdAt: "2026-11-14T12:00:00Z",
  },
  {
    id: "analytics-dashboard",
    title: "Analytics Dashboard Prototype",
    business: "Fieldwork Labs",
    verified: true,
    type: "Experience",
    pay: "Experience",
    hours: "20–30 hrs",
    difficulty: "Advanced",
    category: "UI/UX Design",
    participation: "Team",
    positions: 3,
    skills: ["React", "Data Viz", "Prototyping"],
    featured: false,
    status: "Open",
    createdAt: "2026-09-10T12:00:00Z",
  },
  {
    id: "launch-copy",
    title: "Product Launch Copy Pack",
    business: "Sonder Goods",
    verified: false,
    type: "Paid",
    pay: "$900",
    hours: "10–14 hrs",
    difficulty: "Beginner",
    category: "Writing",
    participation: "Individual",
    positions: 2,
    skills: ["Copywriting", "SEO", "Brand Voice"],
    featured: false,
    status: "Open",
    createdAt: "2026-12-02T12:00:00Z",
  },
  {
    id: "operations-dashboard",
    title: "Operations Workflow Redesign",
    business: "Common Assembly",
    verified: true,
    type: "Paid",
    pay: "$3,200",
    hours: "30–40 hrs",
    difficulty: "Advanced",
    category: "Software Engineering",
    participation: "Team",
    positions: 1,
    skills: ["Notion", "Automation", "JavaScript"],
    featured: false,
    status: "Open",
    createdAt: "2026-11-22T12:00:00Z",
  },
  {
    id: "community-campaign",
    title: "Community Launch Campaign",
    business: "Greenline Partners",
    verified: true,
    type: "Hybrid",
    pay: "$750 + credit",
    hours: "12–18 hrs",
    difficulty: "Beginner",
    category: "Digital Marketing",
    participation: "Individual",
    positions: 3,
    skills: ["Social", "Content", "Analytics"],
    featured: true,
    status: "Open",
    createdAt: "2026-12-08T12:00:00Z",
  },
];

let app;
let activeRoute = null;
let currentTheme = "light";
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
  featured.replaceChildren(
    ...projects
      .filter((project) => project.featured)
      .slice(0, 3)
      .map(makeProjectCard),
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
function populateProjectDetail(id) {
  const project = projects.find((item) => item.id === id);
  if (!project) {
    throw new Error(`Unknown project ID: ${id}`);
  }
  const detail = document.querySelector("[data-project-detail]");
  detail.querySelector("[data-project-title]").textContent = project.title;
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
function routeFor(hash) {
  if (!hash || hash === "#home" || hash === "#home-how") return "#home";
  if (hash.startsWith("#project/")) {
    const projectId = hash.slice("#project/".length);
    return projects.some((project) => project.id === projectId)
      ? hash
      : "#not-found";
  }
  if (["#marketplace", "#talent", "#business", "#auth"].includes(hash)) {
    return hash;
  }
  return "#not-found";
}
function templateForRoute(route) {
  if (route === "#marketplace") return "marketplace-template";
  if (route.startsWith("#project/")) return "project-detail-template";
  if (route === "#talent") return "talent-template";
  if (route === "#business") return "business-template";
  if (route === "#auth") return "auth-template";
  if (route === "#home") return "home-template";
  return "not-found-template";
}
function scrollToTop(behavior = "smooth") {
  window.scrollTo({ top: 0, behavior });
}
function updateThemeButton() {
  const theme = app.querySelector("#themeBtn");
  if (!theme) return;
  const nextTheme = currentTheme === "dark" ? "light" : "dark";
  theme.setAttribute("aria-label", `Switch to ${nextTheme} theme`);
  theme.setAttribute("aria-pressed", currentTheme === "dark");
  theme.title = `Switch to ${nextTheme} theme`;
  theme.querySelector(".material-symbols-outlined").textContent =
    currentTheme === "dark" ? "light_mode" : "dark_mode";
}
function applyTheme() {
  document.documentElement.dataset.theme = currentTheme;
  document.querySelector('meta[name="theme-color"]').content =
    currentTheme === "dark" ? "#111215" : "#F5F2EC";
  const hero = app.querySelector(".hero-image");
  const darkImage = hero?.querySelector(".hero-material-art-dark");
  if (hero && darkImage) {
    if (currentTheme === "light") {
      hero.dataset.theme = "light";
    } else {
      const revealDarkImage = () => {
        if (hero.isConnected && currentTheme === "dark") {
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
  updateThemeButton();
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
function render(scrollTarget = null) {
  const hash = location.hash || "#home";
  const route = routeFor(hash);
  const shell = cloneTemplate("app-shell-template");
  shell
    .querySelector("[data-route-content]")
    .replaceWith(cloneTemplate(templateForRoute(route)));
  activeRoute = route;
  app.classList.remove("page-enter");
  app.replaceChildren(shell);
  void app.offsetWidth;
  app.classList.add("page-enter");
  updateActiveNavigation(hash, route);
  applyTheme();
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
  modalReturnFocus = document.activeElement;
  const backdrop = cloneTemplate("project-modal-template").firstElementChild;
  document.body.append(backdrop);
  app.querySelector(".shell").inert = true;
  document.body.classList.add("modal-open");
  const modal = document.querySelector("#projectModal");
  modal.querySelector("#closeModal").onclick = closeProjectModal;
  modal.onclick = (event) => {
    if (event.target === modal) closeProjectModal();
  };
  modal.querySelector("#newProjectTitle").focus();
  modal.querySelector("#projectForm").onsubmit = (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    modal.querySelector("[data-preview-title]").textContent = modal
      .querySelector("#newProjectTitle")
      .value.trim();
    modal.querySelector("[data-preview-category]").textContent =
      modal.querySelector("#newProjectCategory").value;
    modal.querySelector("[data-preview-deliverables]").textContent = modal
      .querySelector("#newProjectDeliverables")
      .value.trim();
    modal.querySelector("[data-preview-workload]").textContent = modal
      .querySelector("#newProjectWorkload")
      .value.trim();
    const preview = modal.querySelector("#projectPreview");
    preview.hidden = false;
    modal.querySelector("#projectPreviewTitle").focus();
    toast("Local preview only. Nothing was published or saved.");
  };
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
    grid.replaceChildren(
      ...(items.length
        ? items.map(makeProjectCard)
        : [cloneTemplate("empty-projects-template")]),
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
function initializeProjectRoute(route) {
  populateProjectDetail(route.split("/")[1]);
  const apply = document.querySelector("#applyForm");
  apply.onsubmit = (event) => {
    event.preventDefault();
    const notice = document.querySelector("#applyNotice");
    notice.textContent =
      "Applications aren't available in this prototype. Nothing was sent or saved.";
    notice.hidden = false;
  };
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
function initializeTalentRoute() {
  const content = document.querySelector("#workspaceContent");
  const tabs = [...document.querySelectorAll("[data-workspace-tab]")];
  const templates = {
    active: "workspace-active-template",
    applications: "workspace-applications-template",
    completed: "workspace-completed-template",
    profile: "workspace-profile-template",
  };
  tabs.forEach((tab) => {
    tab.onclick = () => {
      setSelectedTab(tab, tabs, content);
      swapPanel(content, templates[tab.dataset.workspaceTab]);
    };
    tab.onkeydown = (event) => handleTabKeydown(event, tabs);
  });
  setSelectedTab(tabs[0], tabs, content);
  swapPanel(content, templates.active);
}
function initializeBusinessRoute() {
  const content = document.querySelector("#businessWorkspaceContent");
  const tabs = [...document.querySelectorAll("[data-business-tab]")];
  const templates = {
    published: "business-published-template",
    applications: "business-applications-template",
    team: "business-team-template",
  };
  const showTab = (tab) => {
    setSelectedTab(tab, tabs, content);
    swapPanel(content, templates[tab.dataset.businessTab]);
    const newButton = content.querySelector("#newProjectBtn");
    if (newButton) newButton.onclick = openProjectModal;
  };
  tabs.forEach((tab) => {
    tab.onclick = () => showTab(tab);
    tab.onkeydown = (event) => handleTabKeydown(event, tabs);
  });
  showTab(tabs[0]);
}
function initializeAuthRoute() {
  const authForm = document.querySelector("#authForm");
  authForm.onsubmit = (event) => {
    event.preventDefault();
    const role = new FormData(authForm).get("role");
    const notice = document.querySelector("#authNotice");
    notice.textContent =
      role === "Business"
        ? "Business registration isn't available in this prototype. No account was created."
        : "Talent registration isn't available in this prototype. No account was created.";
    notice.hidden = false;
  };
}
function initializeActiveRoute(route) {
  if (route === "#home") initializeHomeRoute();
  else if (route === "#marketplace") initializeMarketplaceRoute();
  else if (route.startsWith("#project/")) initializeProjectRoute(route);
  else if (route === "#talent") initializeTalentRoute();
  else if (route === "#business") initializeBusinessRoute();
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

  const theme = target.closest("#themeBtn");
  if (theme) {
    currentTheme = currentTheme === "dark" ? "light" : "dark";
    localStorage.setItem("dbl-theme", currentTheme);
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

  const unavailableAction = target.closest("[data-unavailable-action]");
  if (unavailableAction) {
    event.preventDefault();
    toast(
      "Sign-in isn't available in this prototype. No account was accessed.",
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
function initializeApplication() {
  if (initializationStarted) return;
  initializationStarted = true;
  app = document.querySelector("#app");
  currentTheme =
    localStorage.getItem("dbl-theme") === "dark" ? "dark" : "light";
  applyTheme();
  document.addEventListener("click", handleDocumentClick);
  document.addEventListener("keydown", handleDocumentKeydown);
  window.addEventListener("hashchange", syncLocation);
  window.addEventListener("popstate", syncLocation);
  window.addEventListener("resize", syncSearchPlaceholder);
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
