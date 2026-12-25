import plans from "./plans.json" with { type: "json" };

// Billing sources that may grant a paid VPN plan. Unknown sources stay Free.
const PAID_SOURCES = new Set(["stripe", "google_play", "paypal"]);

// A current paid entitlement. The connector can prove these fields today.
export function currentPaidEntitlement(account, now = Date.now()) {
  const source = String(account?.plan_source ?? "").trim().toLowerCase();
  const status = String(account?.subscription_status ?? "").trim().toLowerCase();
  if (
    !account ||
    account.paid !== true ||
    account.is_trial !== false ||
    status !== "active" ||
    !PAID_SOURCES.has(source)
  )
    return false;
  const end = Date.parse(account.current_period_end);
  return (
    Number.isFinite(end) &&
    end > now &&
    account.plan !== "free" &&
    Object.hasOwn(plans, account.plan)
  );
}

export function paymentVerified(account) {
  return account?.first_payment_verified === true;
}

export function planFor(account, now = Date.now()) {
  return currentPaidEntitlement(account, now) && paymentVerified(account, now)
    ? account.plan
    : "free";
}
