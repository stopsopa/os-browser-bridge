import { execute } from "./execute.ts";

/**
 * Types text into a form field (input, textarea) from the script, the way a user would fill it.
 * Works the same for <input> and <textarea>, text for a textarea can have new lines ("\n").
 *
 * There is no single way which works on every page: code in the page can't produce real (trusted)
 * keyboard events, it can only change the value and dispatch synthetic events, and pages differ in what
 * they listen to. That is why there are few methods, each imitating the user from a different side.
 * Pick with option method:
 *
 *   "setter" (default)  sets value with the native setter of the element's prototype, then input + change.
 *                       Works with plain pages and with React and similar frameworks, which wrap the
 *                       value property of the element to notice changes (plain assignment is invisible to them).
 *   "value"             element.value = value, then input. The simplest one, for plain pages listening to input.
 *   "pointer"           focus, pointerdown / mousedown, element.value = value, input, mouseup / pointerup, change.
 *                       For fields which have to be "clicked" first and commit on change.
 *   "keys"              focus, then for every character: keydown, value += char, input, keyup.
 *                       New line in the text is sent as Enter key.
 *                       For pages reacting to every key (masks, counters, autocomplete, hotkeys).
 *                       When the page cancels keydown (handles the key itself) the character is not added.
 *   "paste"             focus, paste event carrying the text, then element.value = value and input.
 *                       For pages with own paste handling (one time codes split to boxes ...).
 *                       When the page cancels paste (inserted the text itself) the value is not set.
 *
 * Default is "setter": it is the only one which gets through value tracking of frameworks and it also
 * sends both events most pages commit on. Reach for the others when the page needs what they imitate.
 *
 * None of them produces trusted events (event.isTrusted is false), page which checks that
 * can't be filled this way.
 *
 * Returned value is only what the element holds right after typing. It doesn't prove that the page accepted
 * it: verify with getFormValues() (what the browser would submit) and with what the page shows.
 *
 * Usage:
 *   await typeText(tabId, "#email", "john@example.com");
 *   await typeText(tabId, "[name=card]", "4111111111111111", { method: "keys" });
 *   await typeText(tabId, "#code1", "123456", { method: "paste" });
 *   await typeText(tabId, "#name", " Smith", { method: "keys", clear: false }); // append to current value
 *
 * Option clear (default true) matters only for "keys": false keeps current value and types after it,
 * other methods always replace the whole value.
 *
 * Throws when selector matches nothing, element is not a form field or method is unknown.
 */
export const typeMethods = ["setter", "value", "pointer", "keys", "paste"] as const;

export type TypeMethod = (typeof typeMethods)[number];

export interface TypeTextOptions {
  method?: TypeMethod;
  clear?: boolean;
}

export interface TypeTextResult {
  method: TypeMethod;
  // value of the element right after typing (page might have reformatted it)
  value: string;
}

export async function typeText(
  tabId: string,
  selector: string,
  value: string,
  { method = "setter", clear = true }: TypeTextOptions = {},
): Promise<TypeTextResult> {
  if (!typeMethods.includes(method)) {
    throw new Error(`typeText: unknown method >${method}<, available: ${typeMethods.join(", ")}`);
  }

  if (typeof value !== "string") {
    throw new Error(`typeText: value has to be a string, got: ${typeof value}`);
  }

  const data = await execute(tabId, typeInPage, selector, value, method, clear);

  const result = data as { value?: string; error?: string };

  if (result?.error) {
    throw new Error(`typeText: ${result.error}, selector >${selector}<`);
  }

  return { method, value: String(result?.value ?? "") };
}

// Executed in the page: it is sent as source text, so it can't use anything from this module
function typeInPage(selector: string, value: string, method: string, clear: boolean) {
  const element = document.querySelector(selector) as HTMLInputElement | null;

  if (!element) {
    return { error: "nothing matches selector" };
  }

  if (!("value" in element)) {
    return { error: `element <${(element as Element).tagName.toLowerCase()}> is not a form field` };
  }

  const fire = (event: Event) => element.dispatchEvent(event);

  if (method === "setter") {
    // setter of the prototype, not of the element: frameworks (React) define their own value property
    // on the element to track changes, going around it makes the following input event look like real typing
    let proto: object = HTMLInputElement.prototype;

    if (element instanceof HTMLTextAreaElement) {
      proto = HTMLTextAreaElement.prototype;
    }

    if (element instanceof HTMLSelectElement) {
      proto = HTMLSelectElement.prototype;
    }

    const setter = Object.getOwnPropertyDescriptor(proto, "value")!.set!;

    setter.call(element, value);

    fire(new Event("input", { bubbles: true }));
    fire(new Event("change", { bubbles: true }));
  }

  if (method === "value") {
    element.value = value;

    fire(new Event("input", { bubbles: true }));
  }

  if (method === "pointer") {
    element.focus();

    fire(new PointerEvent("pointerdown", { bubbles: true }));
    fire(new MouseEvent("mousedown", { bubbles: true }));

    element.value = value;

    fire(new Event("input", { bubbles: true }));

    fire(new MouseEvent("mouseup", { bubbles: true }));
    fire(new PointerEvent("pointerup", { bubbles: true }));

    fire(new Event("change", { bubbles: true }));
  }

  if (method === "keys") {
    element.focus();

    if (clear) {
      element.value = "";
    }

    for (const char of value) {
      // new line in the text is the Enter key (textarea)
      const newLine = char === "\n";

      const keyOptions = {
        key: newLine ? "Enter" : char,
        bubbles: true,
        cancelable: true,
      };

      // dispatchEvent returns false when the page called preventDefault(): it handles the key itself,
      // browser would not insert the character then, so we don't either
      const insert = fire(new KeyboardEvent("keydown", keyOptions));

      if (insert) {
        element.value += char;

        fire(
          new InputEvent("input", {
            bubbles: true,
            data: newLine ? null : char,
            inputType: newLine ? "insertLineBreak" : "insertText",
          }),
        );
      }

      fire(new KeyboardEvent("keyup", keyOptions));
    }
  }

  if (method === "paste") {
    element.focus();

    const clipboardData = new DataTransfer();

    clipboardData.setData("text", value);

    // the same as with keydown: cancelled paste means the page inserted the text on its own
    const insert = fire(
      new ClipboardEvent("paste", {
        clipboardData,
        bubbles: true,
        cancelable: true,
      }),
    );

    if (insert) {
      element.value = value;

      fire(new Event("input", { bubbles: true }));
    }
  }

  return { value: element.value };
}
