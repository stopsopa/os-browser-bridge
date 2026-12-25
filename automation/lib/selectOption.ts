import { execute } from "./execute.ts";

/**
 * Chooses option(s) of a native dropdown (<select>) from the script, the way a user would do it.
 *
 * Changing the selection alone is not enough: the page learns about it from events, which the browser
 * sends only for real user actions. So after changing the selection this function sends them itself.
 * Which events are needed depends on the page, pick with option method:
 *
 *   "change" (default)  selects the option(s), then input + change. What almost every page listens to,
 *                       frameworks (React and similar) included.
 *   "pointer"           focus, pointerdown / mousedown, selects, input + change, mouseup / pointerup / click.
 *                       For dropdowns which have to be "opened" by the user before the page accepts a choice.
 *
 * The option is pointed with choice, understood according to option by:
 *
 *   by: "value" (default)  value attribute of the option:   selectOption(tabId, "#country", "pl")
 *   by: "label"            text the user sees (trimmed):    selectOption(tabId, "#country", "Poland", { by: "label" })
 *   by: "index"            position, counted from 0:        selectOption(tabId, "#country", 2, { by: "index" })
 *
 * For <select multiple> choice can be a list, it becomes the whole new selection (options not listed
 * are unselected, empty list unselects everything):
 *   await selectOption(tabId, "#toppings", ["cheese", "ham"]);
 *
 * Returns what is selected right after: { method, by, values: ["pl"], labels: ["Poland"] }.
 * It doesn't prove that the page accepted it: verify with getFormValues() (what the browser would
 * submit) and with what the page shows.
 *
 * Throws when: selector doesn't match a <select>, the select or the option is disabled, there is no
 * such option (message lists available ones), more options are given for a select without multiple.
 *
 * Only native <select>. Custom dropdowns built from divs are not selects: they need clicking
 * on the element which opens them and then on the option.
 *
 * None of the events is trusted (event.isTrusted is false), page which checks that can't be driven this way.
 */
export const selectMethods = ["change", "pointer"] as const;

export type SelectMethod = (typeof selectMethods)[number];

export const selectBy = ["value", "label", "index"] as const;

export type SelectBy = (typeof selectBy)[number];

export interface SelectOptionOptions {
  method?: SelectMethod;
  by?: SelectBy;
}

export interface SelectOptionResult {
  method: SelectMethod;
  by: SelectBy;
  // values and labels of options selected right after the call
  values: string[];
  labels: string[];
}

export async function selectOption(
  tabId: string,
  selector: string,
  choice: string | number | (string | number)[],
  { method = "change", by = "value" }: SelectOptionOptions = {},
): Promise<SelectOptionResult> {
  if (!selectMethods.includes(method)) {
    throw new Error(`selectOption: unknown method >${method}<, available: ${selectMethods.join(", ")}`);
  }

  if (!selectBy.includes(by)) {
    throw new Error(`selectOption: unknown by >${by}<, available: ${selectBy.join(", ")}`);
  }

  const list = Array.isArray(choice) ? choice : [choice];

  // everything travels to the page as text, index is turned back to number there
  const choices = list.map((item) => String(item));

  const data = await execute(tabId, selectInPage, selector, choices, by, method);

  const result = data as { values?: string[]; labels?: string[]; error?: string };

  if (result?.error) {
    throw new Error(`selectOption: ${result.error}, selector >${selector}<`);
  }

  return { method, by, values: result?.values ?? [], labels: result?.labels ?? [] };
}

// Executed in the page: it is sent as source text, so it can't use anything from this module
function selectInPage(selector: string, choices: string[], by: string, method: string) {
  const select = document.querySelector(selector);

  if (!select) {
    return { error: "nothing matches selector" };
  }

  if (!(select instanceof HTMLSelectElement)) {
    return { error: `element <${select.tagName.toLowerCase()}> is not a <select>` };
  }

  if (select.disabled) {
    return { error: "the select is disabled" };
  }

  if (choices.length > 1 && !select.multiple) {
    return { error: `${choices.length} options given for a select without multiple` };
  }

  if (choices.length === 0 && !select.multiple) {
    return { error: "no option given" };
  }

  const options = Array.from(select.options);

  const label = (option: HTMLOptionElement) => option.label.trim();

  const wanted: HTMLOptionElement[] = [];

  for (const choice of choices) {
    let option: HTMLOptionElement | undefined;

    if (by === "value") {
      option = options.find((o) => o.value === choice);
    }

    if (by === "label") {
      option = options.find((o) => label(o) === choice.trim());
    }

    if (by === "index") {
      option = options[Number(choice)];
    }

    if (!option) {
      const available = options.map((o, index) => `${index}: value >${o.value}< label >${label(o)}<`).join(", ");

      return { error: `no option with ${by} >${choice}<, available: ${available}` };
    }

    // browser doesn't let the user pick disabled option (nor option of disabled group)
    const group = option.parentElement;

    if (option.disabled || (group instanceof HTMLOptGroupElement && group.disabled)) {
      return { error: `option with ${by} >${choice}< is disabled` };
    }

    wanted.push(option);
  }

  const fire = (event: Event) => select.dispatchEvent(event);

  if (method === "pointer") {
    select.focus();

    fire(new PointerEvent("pointerdown", { bubbles: true }));
    fire(new MouseEvent("mousedown", { bubbles: true }));
  }

  if (select.multiple) {
    for (const option of options) {
      option.selected = wanted.includes(option);
    }
  } else {
    wanted[0].selected = true;
  }

  fire(new Event("input", { bubbles: true }));
  fire(new Event("change", { bubbles: true }));

  if (method === "pointer") {
    fire(new MouseEvent("mouseup", { bubbles: true }));
    fire(new PointerEvent("pointerup", { bubbles: true }));
    fire(new MouseEvent("click", { bubbles: true }));
  }

  const selected = Array.from(select.selectedOptions);

  return {
    values: selected.map((o) => o.value),
    labels: selected.map(label),
  };
}
