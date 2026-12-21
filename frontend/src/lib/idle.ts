const IDLE_AFTER = 5 * 60_000;

/**
 * Calls pause once the tab has been hidden for a while, and resume when it is
 * shown again. Open sockets keep a serverless backend running (and billing).
 */
export function pauseWhenHidden(pause: () => void, resume: () => void) {
  let paused = false;
  let timer: ReturnType<typeof setTimeout>;
  const onChange = () => {
    clearTimeout(timer);
    if (document.visibilityState === "hidden") {
      timer = setTimeout(() => {
        paused = true;
        pause();
      }, IDLE_AFTER);
    } else if (paused) {
      paused = false;
      resume();
    }
  };
  document.addEventListener("visibilitychange", onChange);
  onChange();
  return () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", onChange);
  };
}
