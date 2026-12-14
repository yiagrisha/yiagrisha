// The case videos simply play: muted, looping, no pause control.
// Each file is attached only when its frame nears the screen; until then the
// poster image (the video's first frame) stands in for it, and the video
// fades in over it once it is actually playing.
document.querySelectorAll("[data-case-video]").forEach((frame) => {
  const video = frame.querySelector("video");
  if (!video) return;
  video.muted = true;

  const play = () => video.play().catch(() => {});
  const load = () => {
    const source = video.dataset.src;
    if (!source || video.getAttribute("src")) return;
    video.preload = "auto";
    video.src = source;
    play();
  };
  video.addEventListener("playing", () => frame.setAttribute("data-video-ready", ""), { once: true });

  // iPad and iPhone can still refuse to start on their own (Low Power Mode):
  // try again once the file can play, and on the visitor's first tap.
  ["loadeddata", "canplay"].forEach((type) => video.addEventListener(type, () => {
    if (video.paused) play();
  }));
  const retry = () => {
    if (video.getAttribute("src") && video.paused) play();
  };
  ["pointerup", "touchend", "keydown"].forEach((type) =>
    document.addEventListener(type, retry, { passive: true }));

  new IntersectionObserver(([entry], observer) => {
    if (!entry.isIntersecting) return;
    load();
    observer.disconnect();
  }, { rootMargin: "50% 0px" }).observe(frame);
});
