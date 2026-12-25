// Runs before the page body exists. In-page links such as "Skip to solver" replace the
// address fragment, possibly before index.js has started, so keep the latest shared
// puzzle fragment seen until then. The keys match applyHash() in index.js.
{
  document.documentElement.dataset.opening = "";
  const remember = fragment => {
    const params = new URLSearchParams(fragment.slice(1));
    if (["digits", "ops", "parens", "mode"].some(key => params.has(key))) {
      document.documentElement.dataset.puzzleFragment = fragment;
    }
  };
  remember(location.hash);
  addEventListener("hashchange", event => remember(new URL(event.newURL).hash));
}

// If the solver script or one of its modules cannot load or start, the controls stay inert;
// say so instead of "Loading…" forever. A failed download is reported on the script element
// and does not bubble, so listen while capturing; a script that breaks reports on the window.
// Once startup has enabled the controls, a script error no longer means the solver is missing.
addEventListener("error", event => {
  if (event.target !== window && !(event.target instanceof HTMLScriptElement)) return;
  if (!document.querySelector(".puzzle-inputs[inert]")) return;
  const status = document.querySelector("#result-status");
  if (status) status.textContent = "Couldn’t load";
  const expression = document.querySelector("#expression");
  if (expression) expression.textContent = "The solver didn’t load. Check your connection and reload the page.";
  // An in-page link may have replaced the shared puzzle; put it back so reloading opens it.
  const fragment = document.documentElement.dataset.puzzleFragment;
  if (fragment) history.replaceState(null, "", fragment);
}, true);
