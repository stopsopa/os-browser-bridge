import { execute } from "./execute.ts";

/**
 * Clicks an element of the page from the script.
 *
 * Real click of a user is not one event but a whole sequence (pointerdown, mousedown, pointerup, mouseup,
 * click), and pages differ in which part of it they listen to: plain buttons react to click, many
 * custom widgets (dropdowns, menus) open already on mousedown or pointerdown, some react to keyboard.
 * Code in the page can't make a real click, it can only send those events itself, so there are
 * few methods, each sending a different part. Pick with option method:
 *
 *   "full" (default)  pointerdown, mousedown, focus, pointerup, mouseup, click: the whole sequence of a real
 *                     click. Works for everything listening to any pointer or mouse event.
 *   "native"          element.click(). The simplest, for plain buttons and links. Event has no coordinates
 *                     and elements which are not html (svg) don't have this method at all.
 *   "event"           click event only.
 *   "mouse"           mousedown, mouseup, click. For widgets opening on mousedown.
 *   "pointer"         pointerdown, pointerup, click. For widgets opening on pointerdown.
 *   "enter"           keydown and keyup of Enter key, then click. For elements activated from keyboard.
 *                     Element which handles both Enter and click gets activated twice.
 *
 * Pointer and mouse events carry coordinates of the centre of the element (pages computing position
 * of the click get something sensible), left button, and bubble like the real ones.
 *
 * Usage:
 *   await click(tabId, "#submit");
 *   await click(tabId, "[data-testid=menu]", { method: "pointer" });
 *   // { method: "pointer", tag: "button" }
 *
 * The result tells only that events were sent. Verify what the page did: waitForSelector() for what
 * should show up, getHtml() / getFormValues() for the state. Click doesn't wait for anything.
 *
 * Throws when selector matches nothing, the element is disabled (a user can't click it either),
 * method is unknown or the element has no click() method (method "native" on svg).
 *
 * None of the events is trusted (event.isTrusted is false), page which checks that can't be driven this way.
 */
export const clickMethods = ["full", "native", "event", "mouse", "pointer", "enter"] as const;

export type ClickMethod = (typeof clickMethods)[number];

export interface ClickOptions {
  method?: ClickMethod;
}

export interface ClickResult {
  method: ClickMethod;
  // tag of the clicked element, lowercase
  tag: string;
}

export async function click(
  tabId: string,
  selector: string,
  { method = "full" }: ClickOptions = {},
): Promise<ClickResult> {
  if (!clickMethods.includes(method)) {
    throw new Error(`click: unknown method >${method}<, available: ${clickMethods.join(", ")}`);
  }

  const data = await execute(tabId, clickInPage, selector, method);

  const result = data as { tag?: string; error?: string };

  if (result?.error) {
    throw new Error(`click: ${result.error}, selector >${selector}<`);
  }

  return { method, tag: String(result?.tag ?? "") };
}

// Executed in the page: it is sent as source text, so it can't use anything from this module
function clickInPage(selector: string, method: string) {
  const element = document.querySelector(selector) as HTMLElement | null;

  if (!element) {
    return { error: "nothing matches selector" };
  }

  const tag = element.tagName.toLowerCase();

  if (element.matches(":disabled")) {
    return { error: `element <${tag}> is disabled` };
  }

  const rect = element.getBoundingClientRect();

  const base = {
    bubbles: true,
    cancelable: true,
    composed: true,
    view: window,
    clientX: rect.left + rect.width / 2,
    clientY: rect.top + rect.height / 2,
    button: 0,
  };

  const pointer = {
    ...base,
    pointerId: 1,
    pointerType: "mouse",
    isPrimary: true,
  };

  // buttons: which buttons are held at the moment of the event, left one while it is pressed
  const fire = {
    pointerdown: () => element.dispatchEvent(new PointerEvent("pointerdown", { ...pointer, buttons: 1 })),
    pointerup: () => element.dispatchEvent(new PointerEvent("pointerup", { ...pointer, buttons: 0 })),
    mousedown: () => element.dispatchEvent(new MouseEvent("mousedown", { ...base, buttons: 1 })),
    mouseup: () => element.dispatchEvent(new MouseEvent("mouseup", { ...base, buttons: 0 })),
    click: () => element.dispatchEvent(new MouseEvent("click", { ...base, buttons: 0 })),
  };

  if (method === "full") {
    fire.pointerdown();
    fire.mousedown();

    if (typeof element.focus === "function") {
      element.focus();
    }

    fire.pointerup();
    fire.mouseup();
    fire.click();
  }

  if (method === "native") {
    if (typeof element.click !== "function") {
      return { error: `element <${tag}> has no click() method, use another method` };
    }

    element.click();
  }

  if (method === "event") {
    fire.click();
  }

  if (method === "mouse") {
    fire.mousedown();
    fire.mouseup();
    fire.click();
  }

  if (method === "pointer") {
    fire.pointerdown();
    fire.pointerup();
    fire.click();
  }

  if (method === "enter") {
    const key = { bubbles: true, cancelable: true, composed: true, key: "Enter", code: "Enter" };

    element.dispatchEvent(new KeyboardEvent("keydown", key));
    element.dispatchEvent(new KeyboardEvent("keyup", key));

    fire.click();
  }

  return { tag };
}
