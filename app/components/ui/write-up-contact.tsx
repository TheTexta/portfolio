import { useEffect, useId, useRef, type ReactNode } from "react";

import { EDITORIAL_HEADER_LINK_CLASS } from "./editorial";
import styles from "./write-up-contact.module.css";

export function WriteUpContact({ children }: { children: ReactNode }) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 48rem)");
    const close = () => panel.current?.hidePopover?.();
    desktop.addEventListener("change", close);
    return () => desktop.removeEventListener("change", close);
  }, []);

  return (
    <div
      className="md:hidden"
      onBlur={(event) => {
        if (
          event.relatedTarget &&
          !event.currentTarget.contains(event.relatedTarget)
        ) {
          panel.current?.hidePopover?.();
        }
      }}
    >
      <button
        type="button"
        popoverTarget={id}
        aria-controls={id}
        className={`${EDITORIAL_HEADER_LINK_CLASS} ${styles.trigger} cursor-pointer uppercase`}
      >
        Contact
      </button>
      <div
        id={id}
        ref={panel}
        popover="auto"
        role="region"
        aria-label="Contact"
        className={styles.panel}
        onClick={(event) => {
          if (event.target instanceof Element && event.target.closest("a")) {
            event.currentTarget.hidePopover();
          }
        }}
      >
        <button
          type="button"
          className="absolute inset-0 touch-none"
          tabIndex={-1}
          aria-label="Dismiss contact"
          popoverTarget={id}
          popoverTargetAction="hide"
        />
        <div className={styles.paper}>
          <div className="mx-5 border-x border-ink font-normal normal-case">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
