// Lets `tsc` check a fresh clone: expo-env.d.ts (which declares .css imports)
// is only made by `expo start`, and it isn't in git.
declare module '*.css';
