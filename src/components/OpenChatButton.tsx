"use client";
import { openChat } from "./chat-events";

export default function OpenChatButton({
  label,
  prefill,
  className,
}: {
  label: string;
  prefill?: string;
  className?: string;
}) {
  return (
    <button type="button" className={className} onClick={() => openChat(prefill)}>
      {label}
    </button>
  );
}
