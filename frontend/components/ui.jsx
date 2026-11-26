"use client";
import { useEffect, useRef } from "react";

export function Button({
  variant = "default",
  className = "",
  type = "button",
  ...props
}) {
  const styles = {
    default: "",
    primary: "btn-primary",
    quiet: "btn-ghost",
    danger: "btn-error btn-outline",
  };
  return (
    <button
      type={type}
      className={"btn " + styles[variant] + " " + className}
      {...props}
    />
  );
}
export function Badge({ children, tone = "neutral" }) {
  return (
    <span
      className={
        "badge badge-soft " +
        {
          neutral: "badge-neutral",
          good: "badge-success",
          warn: "badge-warning",
          brand: "badge-primary",
        }[tone]
      }
    >
      {children}
    </span>
  );
}
export function Panel({ title, action = null, children, className = "" }) {
  return (
    <section className={"card panel " + className}>
      <header className="panel-head">
        <h2>{title}</h2>
        {action}
      </header>
      {children}
    </section>
  );
}
export function Field({ label, children }) {
  return (
    <label className="fieldset">
      <span className="fieldset-legend">{label}</span>
      {children}
    </label>
  );
}
export function Dialog({ title, close, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog ref={ref} className="modal" onCancel={close} aria-label={title}>
      <div className="modal-box">
        <header className="panel-head">
          <h2>{title}</h2>
          <Button variant="quiet" aria-label="닫기" onClick={close}>
            ✕
          </Button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
export function Tabs({ options, value, onChange, label }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map(([key, name]) => (
        <button
          type="button"
          key={key}
          aria-pressed={key === value}
          onClick={() => onChange(key)}
        >
          {name}
        </button>
      ))}
    </div>
  );
}
export const won = (n) => Math.round(n).toLocaleString("ko-KR") + "원";
export const offsetMonth = (month, n) =>
  new Date(Date.UTC(+month.slice(0, 4), +month.slice(5) - 1 + n, 1))
    .toISOString()
    .slice(0, 7);
