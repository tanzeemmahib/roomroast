export type PushToTalkKey = {
  code: string;
  label: string;
};

export const DEFAULT_PUSH_TO_TALK_KEY: PushToTalkKey = {
  code: "Space",
  label: "Space",
};

function supportsClosest(target: EventTarget | null): target is EventTarget & {
  closest(selectors: string): Element | null;
} {
  return (
    typeof target === "object" &&
    target !== null &&
    "closest" in target &&
    typeof target.closest === "function"
  );
}

export function shouldHandlePushToTalk(
  event: Pick<KeyboardEvent, "code" | "repeat" | "defaultPrevented" | "target">,
  key: PushToTalkKey,
) {
  if (event.defaultPrevented || event.repeat || event.code !== key.code) return false;
  const target = event.target;
  if (!supportsClosest(target)) return true;
  return !(
    target.closest(
      "input, textarea, select, button, a, [contenteditable='true'], [role='button'], [role='textbox']",
    )
  );
}
