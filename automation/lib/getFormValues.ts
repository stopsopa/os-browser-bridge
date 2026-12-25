import { execute } from "./execute.ts";

/**
 * Returns values of a form the way the browser itself would send them on submit (FormData of the form).
 *
 * Why: it is the most native way to learn what really is in the form. Reading element.value of the field
 * we just typed into only repeats what we set. FormData is built by the browser from the whole form:
 * all fields by their name, with disabled fields, unchecked checkboxes and fields without name left out,
 * exactly what the server would receive. Use it to verify typeText() and other actions on forms.
 *
 * It tells what the browser would submit, not what the javascript of the page believes: page with its
 * own state (React and similar) can still hold something else, check also what the page shows.
 *
 * Every name has a list of values, because more fields can share one name. Files are returned as their names.
 *
 * Usage:
 *   const values = await getFormValues(tabId);              // the first form of the page
 *   const values = await getFormValues(tabId, "#login");
 *   // { email: ["john@example.com"], digit: ["1", "2", "3"] }
 *
 * Throws when selector doesn't match a form.
 */
export async function getFormValues(tabId: string, formSelector: string = "form"): Promise<Record<string, string[]>> {
  const data = await execute(
    tabId,
    (formSelector: string) => {
      const form = document.querySelector(formSelector);

      if (!(form instanceof HTMLFormElement)) {
        return null;
      }

      const values: Record<string, string[]> = {};

      for (const [name, value] of new FormData(form).entries()) {
        if (!values[name]) {
          values[name] = [];
        }

        values[name].push(typeof value === "string" ? value : value.name);
      }

      return values;
    },
    formSelector,
  );

  if (!data || typeof data !== "object") {
    throw new Error(`getFormValues: selector >${formSelector}< doesn't match a form`);
  }

  return data as Record<string, string[]>;
}
