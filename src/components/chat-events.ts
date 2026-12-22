// Lets any button on the page open the chat, optionally with a prefilled message.
export const OPEN_CHAT = "pimbom:open-chat";
export const openChat = (prefill?: string) =>
  window.dispatchEvent(new CustomEvent(OPEN_CHAT, { detail: { prefill } }));
