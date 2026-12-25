import { execute } from "./execute.ts";

/**
 * Ticks or unticks a checkbox, or ticks a radio button, from the script, the way a user would do it.
 *
 * It sets the wanted state, it doesn't toggle: asking for a state the element already has does nothing
 * (no events are sent, changed in the result is false). That makes it safe to repeat.
 *
 * How the state is changed, pick with option method:
 *
 *   "click" (default)  element.click(). The closest to a real user: the browser itself flips the state,
 *                      unticks other radios of the group and sends click, input and change. Works with
 *                      plain pages and with frameworks (React listens to click on checkboxes and radios).
 *   "pointer"          focus, pointerdown / mousedown, mouseup / pointerup, then element.click().
 *                      For pages which have to see the element pressed before they accept the change.
 *   "setter"           sets checked with the native setter of the prototype, then input + change.
 *                      No click event at all: for elements where a click does more than we want
 *                      (checkbox inside a clickable row, click opening something). Frameworks listening
 *                      to click (React) don't notice this one.
 *
 * Radio button can only be ticked: user can't untick it, another radio of the group has to be ticked.
 * Asking to untick a radio throws.
 *
 * Usage:
 *   await setChecked(tabId, "#newsletter", true);
 *   await setChecked(tabId, "#newsletter", false);
 *   await setChecked(tabId, '[name="delivery"][value="courier"]', true);     // radio of a group
 *   await setChecked(tabId, "#row7 input", true, { method: "setter" });
 *   // { method: "click", checked: true, changed: true }
 *
 * The result tells only about the element. It doesn't prove that the page accepted the change: verify with
 * getFormValues() (unticked checkbox is not in the form at all, ticked one has its value, "on" when
 * it has no value attribute) and with what the page shows.
 *
 * Throws when: selector doesn't match a checkbox or radio, the element is disabled, a radio is asked
 * to be unticked, or the element didn't end in the wanted state (the page refused the change).
 *
 * None of the events is trusted (event.isTrusted is false), page which checks that can't be driven this way.
 */
export const checkMethods = ["click", "pointer", "setter"] as const;

export type CheckMethod = (typeof checkMethods)[number];

export interface SetCheckedOptions {
  method?: CheckMethod;
}

export interface SetCheckedResult {
  method: CheckMethod;
  // state of the element right after the call
  checked: boolean;
  // false when the element already was in the wanted state and nothing was done
  changed: boolean;
}

export async function setChecked(
  tabId: string,
  selector: string,
  checked: boolean,
  { method = "click" }: SetCheckedOptions = {},
): Promise<SetCheckedResult> {
  if (!checkMethods.includes(method)) {
    throw new Error(`setChecked: unknown method >${method}<, available: ${checkMethods.join(", ")}`);
  }

  if (typeof checked !== "boolean") {
    throw new Error(`setChecked: third argument (checked) has to be true or false, got: ${checked}`);
  }

  const data = await execute(tabId, setCheckedInPage, selector, checked, method);

  const result = data as { checked?: boolean; changed?: boolean; error?: string };

  if (result?.error) {
    throw new Error(`setChecked: ${result.error}, selector >${selector}<`);
  }

  if (result?.checked !== checked) {
    throw new Error(
      `setChecked: element is ${result?.checked ? "ticked" : "not ticked"} after method "${method}", the page refused the change, selector >${selector}<`,
    );
  }

  return { method, checked: result.checked, changed: Boolean(result.changed) };
}

// Executed in the page: it is sent as source text, so it can't use anything from this module
function setCheckedInPage(selector: string, checked: boolean, method: string) {
  const element = document.querySelector(selector);

  if (!element) {
    return { error: "nothing matches selector" };
  }

  if (!(element instanceof HTMLInputElement) || (element.type !== "checkbox" && element.type !== "radio")) {
    return { error: `element <${element.tagName.toLowerCase()}> is not a checkbox nor a radio` };
  }

  if (element.disabled) {
    return { error: "the element is disabled" };
  }

  if (element.type === "radio" && !checked) {
    return { error: "radio can't be unticked, tick another radio of its group" };
  }

  const before = element.checked;

  if (before === checked) {
    return { checked: element.checked, changed: false };
  }

  const fire = (event: Event) => element.dispatchEvent(event);

  if (method === "click") {
    element.click();
  }

  if (method === "pointer") {
    element.focus();

    fire(new PointerEvent("pointerdown", { bubbles: true }));
    fire(new MouseEvent("mousedown", { bubbles: true }));
    fire(new MouseEvent("mouseup", { bubbles: true }));
    fire(new PointerEvent("pointerup", { bubbles: true }));

    element.click();
  }

  if (method === "setter") {
    // setter of the prototype, the same reason as in typeText(): going around value tracking of frameworks
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "checked")!.set!;

    setter.call(element, checked);

    fire(new Event("input", { bubbles: true }));
    fire(new Event("change", { bubbles: true }));
  }

  return { checked: element.checked, changed: before !== element.checked };
}
