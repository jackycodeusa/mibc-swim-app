/**
 * A small key-value store that survives app reloads, on this device only.
 * Phone: expo-sqlite's localStorage. Web: the browser's localStorage
 * (device-store.web.ts). Used for "Remember me" and the saved member ID.
 */
import 'expo-sqlite/localStorage/install';

export const deviceStore: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> = globalThis.localStorage;
