// Run before the page tools bundle, including in embedded web documents.
void chrome.runtime.sendMessage({kind: "desktop-document"}).catch(() => {});
