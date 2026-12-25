// Follow YouTube's replaceable player across client-side navigation.
export function watchYouTubePlayer() {
  const playerSelector = "#movie_player.html5-video-player";
  const skipButtons =
    "button.ytp-ad-skip-button, button.ytp-ad-skip-button-modern, button.ytp-skip-ad-button, .ytp-ad-skip-button-container button";
  const overlayClose = "button.ytp-ad-overlay-close-button";
  let player: Element | null = null;
  let last: HTMLButtonElement | null = null;
  let frame = 0;
  let bindFrame = 0;

  function isClickable(button: HTMLButtonElement) {
    return (
      !button.disabled &&
      !button.closest("[aria-disabled=true], [hidden], [aria-hidden=true]") &&
      button.checkVisibility({
        checkOpacity: true,
        checkVisibilityCSS: true,
      }) &&
      button.getClientRects().length > 0
    );
  }

  function check() {
    frame = 0;
    if (!player) return;
    const overlay = player.querySelector<HTMLButtonElement>(overlayClose);
    if (overlay && isClickable(overlay)) overlay.click();

    if (!player.matches(".ad-showing, .ad-interrupting")) {
      last = null;
      return;
    }
    const ready = Array.from(
      player.querySelectorAll<HTMLButtonElement>(skipButtons),
    ).find(isClickable);
    if (!ready) {
      last = null;
      return;
    }
    if (ready !== last) {
      last = ready;
      ready.click();
    }
  }

  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(check);
  };
  const controls = new MutationObserver(schedule);

  function bind() {
    bindFrame = 0;
    if (player?.isConnected) return;
    const next = document.querySelector(playerSelector);
    if (next === player) return;
    controls.disconnect();
    player = next;
    last = null;
    if (player) {
      controls.observe(player, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: [
          "class",
          "style",
          "hidden",
          "disabled",
          "aria-disabled",
          "aria-hidden",
        ],
      });
      schedule();
    }
  }

  const scheduleBind = () => {
    if (player?.isConnected) return;
    if (!bindFrame) bindFrame = requestAnimationFrame(bind);
  };
  const placement = new MutationObserver(scheduleBind);

  function pause() {
    controls.disconnect();
    placement.disconnect();
    cancelAnimationFrame(frame);
    cancelAnimationFrame(bindFrame);
    frame = 0;
    bindFrame = 0;
    player = null;
    last = null;
  }

  function sync() {
    pause();
    if (document.hidden) return;
    placement.observe(document, { childList: true, subtree: true });
    bind();
  }

  document.addEventListener("visibilitychange", sync);
  window.addEventListener("pagehide", pause);
  window.addEventListener("pageshow", sync);
  sync();

  return () => {
    document.removeEventListener("visibilitychange", sync);
    window.removeEventListener("pagehide", pause);
    window.removeEventListener("pageshow", sync);
    pause();
  };
}
