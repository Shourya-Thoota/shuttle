const descriptions = {
  test: "Shuttle blocked its harmless test destination before DNS resolution.",
  network:
    "Restricted network. The destination points to an address reserved for local or infrastructure services.",
  policy:
    "Operator policy. The destination matches a domain rule reviewed by the Shuttle operator.",
  threat:
    "Threat intelligence. This domain or a parent domain appears on the HaGeZi threat list.",
};
const params = new URLSearchParams(location.hash.slice(1));
document.getElementById("destination").textContent = params.get("host") || "";
document.getElementById("reason").textContent =
  descriptions[params.get("reason") || location.hash.slice(1)] ||
  "VPN destination protection prevented this connection.";
document.getElementById("report").href = chrome.runtime.getURL(
  "dashboard.html#VPN%20%26%20Devices",
);
