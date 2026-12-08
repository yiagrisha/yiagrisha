import {playPortfolioSound} from "./portfolio-sfx.js";

// Center the intro itself, rather than reserving a full screen before the work.
const mobileIntro = document.querySelector(".portfolio-profile");
if (mobileIntro) {
  const layout = mobileIntro.closest(".portfolio-layout");
  const mobile = matchMedia("(width < 720px)");
  const positionIntro = () => {
    if (mobile.matches) layout.style.setProperty("--portfolio-mobile-intro-height", `${mobileIntro.getBoundingClientRect().height}px`);
    else layout.style.removeProperty("--portfolio-mobile-intro-height");
  };
  new ResizeObserver(positionIntro).observe(mobileIntro);
  mobile.addEventListener("change", positionIntro);
  positionIntro();
}

const contacts = document.querySelector("[data-contact-disclosure]");
if (contacts) {
  const desktopParent = contacts.parentElement;
  const desktopNext = contacts.nextSibling;
  const mobile = matchMedia("(width < 720px)");
  const placeContacts = () => {
    // Paint the fixed dock at page level, outside the sidebar stacking context.
    if (mobile.matches) document.body.append(contacts);
    else desktopParent.insertBefore(contacts, desktopNext);
  };
  placeContacts();
  mobile.addEventListener("change", placeContacts);

  const trigger = contacts.querySelector(".portfolio-contact-toggle");
  const panel = contacts.querySelector(".portfolio-contact-panel");
  const isOpen = () => trigger.getAttribute("aria-expanded") === "true";
  const setOpen = (open) => {
    trigger.setAttribute("aria-expanded", String(open));
    contacts.toggleAttribute("data-open", open);
    panel.inert = !open;
  };
  trigger.addEventListener("click", () => setOpen(!isOpen()));
  contacts.addEventListener("focusout", (event) => {
    if (isOpen() && event.relatedTarget && !contacts.contains(event.relatedTarget)) setOpen(false);
  });
  document.addEventListener("pointerdown", (event) => {
    if (isOpen() && !contacts.contains(event.target)) setOpen(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !isOpen()) return;
    if (contacts.contains(document.activeElement)) {
      event.preventDefault();
      trigger.focus({preventScroll:true});
    }
    setOpen(false);
  });
}

const copyResetTimers = new WeakMap();

document.querySelectorAll("[data-copy-email]").forEach((button) => {
  button.addEventListener("click", async () => {
    const email = button.dataset.copyEmail;
    if (!email) return;
    playPortfolioSound("copy");

    let copied = false;
    try {
      await navigator.clipboard.writeText(email);
      copied = true;
    } catch {
      const field = document.createElement("textarea");
      field.value = email;
      field.setAttribute("readonly", "");
      field.style.position = "fixed";
      field.style.opacity = "0";
      document.body.append(field);
      field.select();
      copied = document.execCommand("copy");
      field.remove();
    }

    if (!copied) return;
    button.classList.add("is-copied");
    button.setAttribute("aria-label", "Email copied");

    window.clearTimeout(copyResetTimers.get(button));
    const resetTimer = window.setTimeout(() => {
      button.classList.remove("is-copied");
      button.setAttribute("aria-label", "Copy email address");
    }, 1800);
    copyResetTimers.set(button, resetTimer);
  });
});

const portfolioProjects = [...document.querySelectorAll("[data-portfolio-project]")];
if (portfolioProjects.length) {
  let activeCase = -1;
  let frame = 0;
  const updateActiveCase = () => {
    frame = 0;
    let index = 0;
    portfolioProjects.forEach((project, i) => {
      if (project.getBoundingClientRect().top <= window.innerHeight / 2) index = i;
    });
    if (index === activeCase) return;
    activeCase = index;
    document.documentElement.dataset.portfolioCase = String(index);
    window.dispatchEvent(new CustomEvent("portfolio:case-change", { detail: { index } }));
  };
  const scheduleActiveCase = () => {
    if (!frame) frame = window.requestAnimationFrame(updateActiveCase);
  };
  window.addEventListener("scroll", scheduleActiveCase, { passive: true });
  window.addEventListener("resize", scheduleActiveCase);
  updateActiveCase();
}
