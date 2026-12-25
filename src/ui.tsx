import React from "react";

export const title = (s: string) => s[0].toUpperCase() + s.slice(1);

export function Switch({ on, label, disabled, click }: { on: boolean; label: string; disabled?: boolean; click: () => void }) {
  return (
    <button type="button" className="switch" role="switch" aria-label={label} aria-checked={on} disabled={disabled} onClick={click}>
      <i />
    </button>
  );
}
/** One setting: a name, one line of help and a control. */
export function Setting({ name, about, children }: { name: React.ReactNode; about?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="row">
      <span>
        <b>{name}</b>
        {about && <small>{about}</small>}
      </span>
      {children && <div className="rowControls">{children}</div>}
    </div>
  );
}
export type Run = (kind: string, value?: any, extra?: any) => Promise<boolean>;
