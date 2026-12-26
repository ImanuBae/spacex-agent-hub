"use client";
import LearningOrbitMark from "../landing/LearningOrbitMark";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ComponentProps } from "react";
import { zaloContactUrl } from "../ui/zalo-contact";
import ChatSandbox from "./ChatSandbox";
import "./chat.css";

const openChat = "hub:open-chat";
const mobileQuery = "(max-width: 600px)";

export function ChatButton({ onClick, ...props }: ComponentProps<"button">) {
  return <button {...props} type="button" aria-haspopup="dialog" onClick={event => {
    onClick?.(event);
    if (!event.defaultPrevented) window.dispatchEvent(new CustomEvent(openChat, { detail: event.currentTarget }));
  }} />;
}

export default function ChatWidget() {
  const path = usePathname();
  const visible = path === "/" || /^\/(khoa-hoc|student)(\/|$)/.test(path);
  const [open, setOpen] = useState(false);
  const [suggestion, setSuggestion] = useState<{text:string}>();
  const [loaded, setLoaded] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const active = visible && open;

  function close() {
    dialog.current?.close();
    setOpen(false);
    trigger.current?.focus();
  }

  useEffect(() => {
    if (!visible) return;
    function show(event: Event) {
      trigger.current = (event as CustomEvent<HTMLElement>).detail;
      if (trigger.current.dataset.draft) setSuggestion({text:trigger.current.dataset.draft});
      setLoaded(true);
      setOpen(true);
    }
    window.addEventListener(openChat, show);
    return () => window.removeEventListener(openChat, show);
  }, [visible]);

  useEffect(() => {
    const panel = dialog.current;
    if (!active || !panel) return;
    const mobile = window.matchMedia(mobileQuery);
    const viewport = window.visualViewport;
    function size() {
      if (!panel || !viewport) return;
      panel.style.setProperty("--chat-viewport-height", `${viewport.height}px`);
      panel.style.setProperty("--chat-viewport-top", `${viewport.offsetTop}px`);
    }
    function display() {
      if (!panel) return;
      if (panel.open) panel.close();
      if (mobile.matches) panel.showModal();
      else panel.show();
      panel.querySelector<HTMLElement>(".chat-widget-dismiss")?.focus();
      size();
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape" && !mobile.matches) {
        event.preventDefault();
        close();
      }
    }
    display();
    mobile.addEventListener("change", display);
    viewport?.addEventListener("resize", size);
    viewport?.addEventListener("scroll", size);
    window.addEventListener("keydown", escape);
    return () => {
      panel.close();
      mobile.removeEventListener("change", display);
      viewport?.removeEventListener("resize", size);
      viewport?.removeEventListener("scroll", size);
      window.removeEventListener("keydown", escape);
    };
  }, [active]);

  return <>
    {visible && <div className="chat-launchers">
      {!active && path === "/" && <a className="chat-messenger-launcher" href="https://m.me/1035296763009985" target="_blank" rel="noopener noreferrer" aria-label="Liên hệ qua Messenger" title="Messenger">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 2C6.36 2 2 6.1 2 11.64a9.41 9.41 0 0 0 3.14 7.18c.17.15.27.36.28.58l.05 1.78c.02.56.6.93 1.12.7l1.99-.88c.17-.07.36-.09.54-.04.92.25 1.88.38 2.88.38 5.64 0 10-4.1 10-9.7C22 6.1 17.64 2 12 2Z" />
          <path fill="#0879f9" d="m6 14.5 3-4.75a1.5 1.5 0 0 1 2.17-.39l2.39 1.79a.61.61 0 0 0 .72 0L17.5 8.7a.5.5 0 0 1 .73.65l-3 4.75a1.5 1.5 0 0 1-2.17.39l-2.39-1.79a.61.61 0 0 0-.72 0L6.73 15.15a.5.5 0 0 1-.73-.65Z" />
        </svg>
      </a>}
      {!active && <a className="chat-zalo-launcher" href={zaloContactUrl} target="_blank" rel="noopener noreferrer" aria-label="Liên hệ qua Zalo">
        Zalo
      </a>}
      <ChatButton className="chat-launcher" aria-controls="consultation-chat" aria-expanded={active}
        onClick={event => { if (active) { event.preventDefault(); close(); } }}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l1.7-3.2A8.5 8.5 0 1 1 21 11.5Z" /><path d="M9 11.5h7" />
        </svg>
        Tư vấn
      </ChatButton>
    </div>}
    <dialog ref={dialog} id="consultation-chat" aria-labelledby="chat-title" className="chat-stage chat-widget"
      onCancel={event => { event.preventDefault(); close(); }}>
      {loaded && <ChatSandbox suggestion={suggestion} active={active} onClose={close} />}
    </dialog>
  </>;
}
