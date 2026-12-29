const DB_NAME = 'sudoku-master-local';
const DB_VERSION = 1;
const STORE = 'records';
const DEFAULT_SETTINGS = { palette: 'Burgundy', themeMode: 'System', musicOn: true, musicStyle: 'Cyberpunk', soundOn: true, playerName: '', vibrationOn: true, showTimer: true, mistakeLimit: -1, dailyGoal: 1 };
const DEFAULT_STATS = { started: 0, solved: 0, streak: 0, lastDaily: '', best: [-1, -1, -1], xp: 0, rating: 800, flawless: 0, goalDate: '', goalCount: 0 };
let dbPromise;
function openDb() {
  if (!('indexedDB' in window)) return Promise.reject(new Error('IndexedDB is unavailable in this browser.'));
  if (!dbPromise) dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => { const db = request.result; if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE); };
    request.onsuccess = () => { const db = request.result; db.onversionchange = () => { db.close(); dbPromise = null; }; resolve(db); };
    request.onerror = () => reject(request.error || new Error('Could not open local storage.'));
    request.onblocked = () => reject(new Error('Storage upgrade is blocked by another open tab.'));
  });
  return dbPromise;
}
async function get(key, fallback) { const db = await openDb(); return new Promise((resolve, reject) => { const tx = db.transaction(STORE, 'readonly'); const req = tx.objectStore(STORE).get(key); req.onsuccess = () => resolve(req.result ?? fallback); req.onerror = () => reject(req.error); tx.onerror = () => reject(tx.error); }); }
async function put(key, value) { const db = await openDb(); return new Promise((resolve, reject) => { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).put(value, key); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error || new Error('Could not save local data.')); tx.onabort = () => reject(tx.error || new Error('Save was cancelled.')); }); }
async function remove(key) { const db = await openDb(); return new Promise((resolve, reject) => { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).delete(key); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); }); }
export async function loadAll() {
  const [settings, stats, game, introSeen] = await Promise.all([get('settings', DEFAULT_SETTINGS), get('stats', DEFAULT_STATS), get('game', null), get('introSeen', false)]);
  return { settings: { ...DEFAULT_SETTINGS, ...safeSettings(settings) }, stats: safeStats(stats), game, introSeen: introSeen === true };
}
function safeSettings(s) {
  if (!s || typeof s !== 'object') return {};
  const enums = { palette: ['Mint', 'Olive', 'Orange', 'Burgundy'], themeMode: ['System', 'Light', 'Dark'], musicStyle: ['Cyberpunk', 'MellowJazz', 'LoFi', 'Ambient'] };
  const out = {};
  for (const [key, values] of Object.entries(enums)) if (values.includes(s[key])) out[key] = s[key];
  for (const key of ['musicOn', 'soundOn', 'vibrationOn', 'showTimer']) if (typeof s[key] === 'boolean') out[key] = s[key];
  if (typeof s.playerName === 'string') out.playerName = s.playerName.replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, 14);
  if ([-1, 0, 3, 5].includes(s.mistakeLimit)) out.mistakeLimit = s.mistakeLimit;
  if ([1, 2, 3].includes(s.dailyGoal)) out.dailyGoal = s.dailyGoal;
  return out;
}
function safeStats(s) {
  if (!s || typeof s !== 'object') return { ...DEFAULT_STATS };
  const number = (v, min = 0) => Number.isSafeInteger(v) && v >= min ? Math.min(v, 100000000) : min;
  const best = Array.isArray(s.best) && s.best.length === 3 ? s.best.map((v) => Number.isSafeInteger(v) && v >= -1 ? Math.min(v, 86400 * 30) : -1) : [-1, -1, -1];
  return { started: number(s.started), solved: number(s.solved), streak: number(s.streak), lastDaily: typeof s.lastDaily === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.lastDaily) ? s.lastDaily : '', best, xp: number(s.xp), rating: number(s.rating, 800), flawless: number(s.flawless), goalDate: typeof s.goalDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.goalDate) ? s.goalDate : '', goalCount: number(s.goalCount) };
}
export const saveSettings = (s) => put('settings', safeSettings(s));
export const saveStats = (s) => put('stats', safeStats(s));
export const saveGame = (g) => put('game', g);
export const clearGame = () => remove('game');
export const markIntroSeen = () => put('introSeen', true);
export const resetProgress = async () => { await Promise.all([put('stats', { ...DEFAULT_STATS }), remove('game')]); };
export async function exportBackup() {
  const data = await loadAll();
  return { format: 'sudoku-master-backup', version: 1, exportedAt: new Date().toISOString(), settings: data.settings, stats: data.stats, game: data.game, introSeen: data.introSeen };
}
export async function importBackup(payload, isValidGame) {
  if (!payload || payload.format !== 'sudoku-master-backup' || payload.version !== 1 || typeof payload !== 'object') throw new Error('This is not a supported Sudoku Master backup.');
  const settings = safeSettings(payload.settings);
  const stats = safeStats(payload.stats);
  if (payload.game != null && !isValidGame(payload.game)) throw new Error('The backup contains an invalid saved game.');
  await Promise.all([put('settings', { ...DEFAULT_SETTINGS, ...settings }), put('stats', stats), payload.game ? put('game', payload.game) : remove('game'), put('introSeen', payload.introSeen === true)]);
  return { settings: { ...DEFAULT_SETTINGS, ...settings }, stats, game: payload.game || null, introSeen: payload.introSeen === true };
}
