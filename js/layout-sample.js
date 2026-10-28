const copyResetTimers = new WeakMap();

document.querySelectorAll("[data-copy-email]").forEach((button) => {
  button.addEventListener("click", async () => {
    const email = button.dataset.copyEmail;
    if (!email) return;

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

const portfolioHeading = document.querySelector("[data-portfolio-heading]");
const portfolioDescription = document.querySelector("[data-portfolio-description]");
const portfolioProjects = [...document.querySelectorAll("[data-portfolio-project]")];

if (portfolioDescription && portfolioProjects.length) {
  const gsap = window.gsap;
  const splitTextPlugin = window.SplitText;
  if (gsap && splitTextPlugin) gsap.registerPlugin(splitTextPlugin);

  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let activeProject = -1;
  let updateScheduled = false;
  let descriptionSplit;

  const renderDescription = (project, animate) => {
    descriptionSplit?.revert();
    descriptionSplit = undefined;
    const source = project.querySelector(".portfolio-project__description");
    if (!source) return;
    if (portfolioHeading) portfolioHeading.textContent = project.dataset.projectHeading;

    portfolioDescription.replaceChildren(
      ...[...source.childNodes].map((node) => node.cloneNode(true)),
    );

    if (!animate || !gsap || !splitTextPlugin || prefersReducedMotion.matches) return;

    if (portfolioHeading) {
      gsap.killTweensOf(portfolioHeading);
      gsap.fromTo(portfolioHeading,
        { autoAlpha: 0, y: 4 },
        { duration: 0.35, autoAlpha: 1, y: 0, ease: "power2.out", clearProps: "transform,visibility,opacity" },
      );
    }

    descriptionSplit = splitTextPlugin.create(portfolioDescription, {
      type: "words",
      tag: "span",
      ignore: ".portfolio-mvideo-link, .portfolio-tbank-mention, .portfolio-no-break",
    });

    gsap.from(portfolioDescription.children, {
      duration: 0.35,
      autoAlpha: 0,
      y: 8,
      stagger: 0.025,
      ease: "power2.out",
      clearProps: "transform,visibility,opacity",
    });
  };

  renderDescription(portfolioProjects[0], false);
  activeProject = 0;

  const updatePortfolioDescription = () => {
    updateScheduled = false;

    const threshold = window.innerHeight / 2;
    let visibleProject = 0;
    portfolioProjects.forEach((project, index) => {
      if (project.getBoundingClientRect().top <= threshold) visibleProject = index;
    });

    const brand = { MV: "mvideo", TB: "tbank" }[portfolioProjects[visibleProject].dataset.projectCompany];
    document.querySelectorAll("[data-experience-brand]").forEach((item) => {
      item.classList.toggle("is-active", item.dataset.experienceBrand === brand);
    });

    const isDesktop = window.matchMedia("(width >= 720px)").matches;
    const nextProject = isDesktop ? visibleProject : 0;

    if (nextProject === activeProject) return;
    activeProject = nextProject;

    renderDescription(portfolioProjects[activeProject], isDesktop);
  };

  const scheduleDescriptionUpdate = () => {
    if (updateScheduled) return;
    updateScheduled = true;
    window.requestAnimationFrame(updatePortfolioDescription);
  };

  window.addEventListener("scroll", scheduleDescriptionUpdate, { passive: true });
  window.addEventListener("resize", scheduleDescriptionUpdate);
  updatePortfolioDescription();
}

const backToTopButton = document.querySelector("[data-back-to-top]");
const portfolioProfile = document.querySelector(".left-column");

if (backToTopButton && portfolioProfile) {
  const mobileLayout = window.matchMedia("(width < 720px)");
  const updateBackToTop = () => {
    backToTopButton.hidden = !mobileLayout.matches ||
      portfolioProfile.getBoundingClientRect().bottom > window.innerHeight / 2;
  };

  backToTopButton.addEventListener("click", () => {
    window.scrollTo({
      top: 0,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  });
  window.addEventListener("scroll", updateBackToTop, { passive: true });
  window.addEventListener("resize", updateBackToTop);
  updateBackToTop();
}

const portfolioScrollHint = document.querySelector("[data-scroll-hint]");
if (portfolioScrollHint) {
  const updateScrollHint = () => {
    portfolioScrollHint.classList.toggle("is-hidden", window.scrollY > 24);
  };
  window.addEventListener("scroll", updateScrollHint, { passive: true });
  updateScrollHint();
}
