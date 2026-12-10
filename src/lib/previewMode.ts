/*
 * Local design preview: open the app without signing in, with the made-up demo company and documents,
 * saved only in this browser. It can only turn on in `next dev` with NEXT_PUBLIC_GEM_READY_PREVIEW=1;
 * a production build always has it off, so it can never skip sign-in on a deployed app.
 */
export const PREVIEW_MODE =
  process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_GEM_READY_PREVIEW === "1";
