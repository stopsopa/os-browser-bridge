import { execute } from "./execute.ts";

/**
 * Returns files of a form the way the browser itself would send them on submit (file entries of
 * FormData of the form), with a hash of the content of every file.
 *
 * Why: it is the way to verify uploadFile(). getFormValues() tells only names of the files. A name
 * proves nothing, the file could be empty or cut. Here every file comes with its size, type and sha256
 * of its content computed in the page, so it can be compared with the file on the disk
 * (hashFile() from uploads.ts): equal hash means the whole content is in the form, byte for byte.
 *
 * Only file fields are returned, for the other fields use getFormValues(). Every name has a list,
 * because one field can hold more files. Field without a chosen file is missing.
 *
 * Usage:
 *   const files = await getFormFiles(tabId);              // the first form of the page
 *   const files = await getFormFiles(tabId, "#form");
 *   // { avatar: [{ name: "photo.png", size: 5120, type: "image/png", sha256: "ab12..." }] }
 *
 * Throws when selector doesn't match a form. Needs a page served from https or from localhost /
 * 127.0.0.1 (hashing is available in the browser only there).
 */
export interface FormFile {
  name: string;
  size: number;
  type: string;
  // sha256 of the content as hex
  sha256: string;
}

export async function getFormFiles(tabId: string, formSelector: string = "form"): Promise<Record<string, FormFile[]>> {
  const data = await execute(
    tabId,
    async (formSelector: string) => {
      const form = document.querySelector(formSelector);

      if (!(form instanceof HTMLFormElement)) {
        return null;
      }

      if (!crypto?.subtle) {
        return { error: "hashing is not available on this page (crypto.subtle needs https or localhost)" };
      }

      const files: Record<string, { name: string; size: number; type: string; sha256: string }[]> = {};

      for (const [name, value] of new FormData(form).entries()) {
        if (typeof value === "string") {
          continue;
        }

        // file field without a chosen file is in FormData as an empty file without name
        if (!value.name && value.size === 0) {
          continue;
        }

        const content = await value.arrayBuffer();

        const digest = await crypto.subtle.digest("SHA-256", content);

        const sha256 = Array.from(new Uint8Array(digest))
          .map((byte) => byte.toString(16).padStart(2, "0"))
          .join("");

        if (!files[name]) {
          files[name] = [];
        }

        files[name].push({ name: value.name, size: value.size, type: value.type, sha256 });
      }

      return { files };
    },
    formSelector,
    { timeoutMs: 30_000 },
  );

  const result = data as { files?: Record<string, FormFile[]>; error?: string } | null;

  if (!result) {
    throw new Error(`getFormFiles: selector >${formSelector}< doesn't match a form`);
  }

  if (result.error) {
    throw new Error(`getFormFiles: ${result.error}`);
  }

  return result.files ?? {};
}
