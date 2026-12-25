// Shuttle stand-in for Chartbeat. Pages call it on every view, so each call answers.
(() => {
  const none = () => {};
  window.pSUPERFLY = Object.assign(window.pSUPERFLY || {}, { activity: none, addEngagementListener: none, virtualPage: none, virtualReferrer: none });
  window._cbq = { push: none };
  window._cbv = window._cbv || { push: none };
})();
