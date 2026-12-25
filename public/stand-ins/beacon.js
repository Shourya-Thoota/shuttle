// Shuttle stand-in for the Scorecard Research beacon. It counts nobody.
window.COMSCORE = { beacon() {}, purge() { window._comscore = []; } };
