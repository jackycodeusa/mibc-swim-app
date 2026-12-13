/** Email helpers shared by the setup screens and both backends. */

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

export const looksLikeEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

/** Codes last this long, and allow this many wrong tries. Same as supabase/schema.sql. */
export const CODE_MINUTES = 10;
export const CODE_TRIES = 5;
