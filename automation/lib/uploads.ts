import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

/**
 * Directory var/uploads and helpers around it, shared by the server module (uploadServer.ts, which
 * saves there files posted to POST /automation/upload) and by the scripts testing uploads.
 *
 * It exists to check uploads end to end: a script puts a file into a form in the browser, the page
 * submits the form to the server, the server saves what it received in var/uploads, and the script
 * compares that file with the original one on the disk. Only then we know that the upload really works.
 *
 * The directory is not cleared automatically: every script using it calls cleanUploads() at its start,
 * so it never reads files left by another run.
 *
 * Usage:
 *   await cleanUploads();                              // empty var/uploads (creates it when missing)
 *   const names = await listUploads();                 // ["report.txt", ...] sorted
 *   const hash = await hashFile("var/uploads/report.txt"); // sha256 as hex
 *   const file = path.join(uploadsDir, "report.txt");
 */
export const uploadsDir = path.resolve(import.meta.dirname, "..", "..", "var", "uploads");

// Creates var/uploads when it is missing
export async function ensureUploadsDir(): Promise<void> {
  await fs.mkdir(uploadsDir, { recursive: true });
}

// Removes everything from var/uploads (creates the directory when it is missing)
export async function cleanUploads(): Promise<void> {
  await fs.rm(uploadsDir, { recursive: true, force: true });

  await ensureUploadsDir();
}

// Names of files in var/uploads, sorted
export async function listUploads(): Promise<string[]> {
  await ensureUploadsDir();

  const names = await fs.readdir(uploadsDir);

  return names.sort();
}

// sha256 of content of a file as hex, the same format the browser side functions return (getFormFiles)
export async function hashFile(file: string): Promise<string> {
  const content = await fs.readFile(file);

  return crypto.createHash("sha256").update(content).digest("hex");
}
