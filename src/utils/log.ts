export const log = (...args: unknown[]): void => {
  if (typeof process !== "undefined" && process.env?.DEBUG) {
    console.log("[EmberReconciler]", ...args)
  }
}
