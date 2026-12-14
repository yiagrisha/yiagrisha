document.querySelectorAll("[data-case-video]").forEach((frame) => {
  const video = frame.querySelector("video");
  const toggle = frame.querySelector("[data-video-toggle]");
  const glyph = toggle?.querySelector(".portfolio-case-video__glyph");
  if (!video) return;

  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const desktopHover = matchMedia("(min-width: 720px) and (hover: hover) and (pointer: fine)");
  let inView = false;
  let preference = "auto";
  let pressAnimation;
  video.muted = true;

  // The file is attached only when the frame nears the screen; until then the
  // poster image (the video's first frame) stands in for it.
  const load = () => {
    const source = video.dataset.src;
    if (!source || video.getAttribute("src")) return;
    video.preload = "auto";
    video.src = source;
  };
  video.addEventListener("playing", () => frame.setAttribute("data-video-ready", ""), { once: true });

  const sync = () => {
    const playing = !video.paused && !video.ended;
    frame.toggleAttribute("data-playing", playing);
    toggle?.setAttribute("aria-label", playing ? "Pause video" : "Play video");
  };

  // iPad and iPhone can refuse to start a video on their own (Low Power Mode,
  // or play() called before the file is ready). Try again once the file can
  // play, and on the visitor's first tap anywhere: a tap lets the page start it.
  let blocked = false;
  const play = () => {
    load();
    video.play().then(() => { blocked = false; }, () => { blocked = true; sync(); });
    sync();
  };

  const updatePlayback = () => {
    if (!inView || document.hidden || preference === "pause" ||
        (motion.matches && preference === "auto")) {
      video.pause();
      sync();
    } else if (video.paused) {
      play();
    }
  };

  if (toggle) {
    toggle.hidden = false;
    toggle.addEventListener("click", (event) => {
      if (!motion.matches) {
        pressAnimation?.cancel();
        const desktop = desktopHover.matches && event.pointerType !== "touch";
        const target = desktop ? glyph : frame;
        const scale = desktop ? 0.82 : 0.975;
        pressAnimation = target?.animate([
          { transform: "scale(1)", easing: "ease-out" },
          { transform: `scale(${scale})`, offset: 0.31, easing: "ease-out" },
          { transform: "scale(1)" },
        ], { duration: desktop ? 175 : 215 });
      }

      if (video.paused || video.ended) {
        preference = "play";
        play();
      } else {
        preference = "pause";
        video.pause();
        sync();
      }
    });
  }

  ["play", "pause", "ended"].forEach((event) => video.addEventListener(event, sync));
  ["loadeddata", "canplay"].forEach((event) => video.addEventListener(event, () => {
    if (video.paused) updatePlayback();
  }));
  const retryAfterTap = (event) => {
    // A tap on the video itself goes to its own play/pause button instead.
    if (!blocked || event.target.closest?.("[data-case-video]")) return;
    updatePlayback();
  };
  ["pointerup", "touchend", "keydown"].forEach((type) =>
    document.addEventListener(type, retryAfterTap, { passive: true }));
  document.addEventListener("visibilitychange", updatePlayback);
  motion.addEventListener("change", () => {
    if (motion.matches) pressAnimation?.cancel();
    updatePlayback();
  });
  new IntersectionObserver(([entry], observer) => {
    if (!entry.isIntersecting) return;
    load();
    observer.disconnect();
  }, { rootMargin: "50% 0px" }).observe(frame);
  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    updatePlayback();
  }).observe(frame);
  sync();
});
