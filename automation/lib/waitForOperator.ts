/**
 * Pauses the script until a key is pressed in the terminal, e.g. to inspect the page
 * or to do by hand something the script should not do.
 */
export function waitForOperator(
  message = "Press Enter to continue...",
): Promise<void> {
  return new Promise((resolve) => {
    process.stdout.write(`${message}\n`);

    process.stdin.setRawMode?.(true);
    process.stdin.resume();
    process.stdin.once("data", () => {
      process.stdin.setRawMode?.(false);
      process.stdin.pause();
      resolve();
    });
  });
}
