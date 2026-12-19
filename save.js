// Spremanje napretka koje preživljava ažuriranja igre.
//
// Pravila za buduće verzije:
//  1. Ključ SAVE_KEY se NIKAD ne mijenja.
//  2. Kad se mijenja oblik podataka, poveća se SCHEMA_VERSION i doda se
//     funkcija u MIGRATIONS koja stari oblik pretvara u novi.
//  3. Nikad se ne briše polje koje igrač ima; nova polja dobivaju zadanu vrijednost.
//  4. Ako se spremljeni podaci ne mogu pročitati, ne brišu se nego se čuvaju
//     u rezervnom ključu, a učita se zadnja ispravna kopija.

const SAVE_KEY = "svjetlonosa.save";
const BACKUP_KEY = "svjetlonosa.save.backup";
const CORRUPT_KEY = "svjetlonosa.save.corrupt";
const SCHEMA_VERSION = 1;

function defaultSave() {
  return {
    schemaVersion: SCHEMA_VERSION,
    createdAt: Date.now(),
    bestScore: 0,
    sparks: 0,          // valuta za nadogradnje
    totalRuns: 0,
    upgrades: { magnet: 0, shield: 0, slowmo: 0 },
    settings: { sound: true, vibration: true },
  };
}

// MIGRATIONS[n] pretvara podatke iz verzije n u verziju n+1.
// Primjer za budućnost:
//   1: (s) => { s.skins = s.skins || ["osnovni"]; return s; },
const MIGRATIONS = {};

// Popunjava polja koja nedostaju zadanim vrijednostima, a postojeća ne dira.
function fillDefaults(target, defaults) {
  for (const k of Object.keys(defaults)) {
    const d = defaults[k];
    if (target[k] === undefined || target[k] === null) {
      target[k] = typeof d === "object" && d !== null ? JSON.parse(JSON.stringify(d)) : d;
    } else if (typeof d === "object" && d !== null && !Array.isArray(d) && typeof target[k] === "object") {
      fillDefaults(target[k], d);
    }
  }
  return target;
}

function migrate(data) {
  let v = Number(data.schemaVersion) || 1;
  while (v < SCHEMA_VERSION) {
    const step = MIGRATIONS[v];
    if (step) data = step(data);
    v += 1;
    data.schemaVersion = v;
  }
  // Novija verzija spremanja od igre (npr. igrač vratio stariju verziju):
  // ne diramo podatke, samo ih koristimo koliko znamo.
  return fillDefaults(data, defaultSave());
}

function tryParse(raw) {
  if (!raw) return null;
  try {
    const obj = JSON.parse(raw);
    return obj && typeof obj === "object" ? obj : null;
  } catch (e) {
    return null;
  }
}

const Save = {
  data: null,
  // true kad je spremljeni napredak iz NOVIJE verzije igre od ove: tada ne
  // spremamo ništa, da starija verzija iz predmemorije ne prepiše noviji napredak.
  readOnly: false,

  load() {
    let raw = null;
    try { raw = localStorage.getItem(SAVE_KEY); } catch (e) {}
    let obj = tryParse(raw);
    if (!obj && raw) {
      // Oštećeni podaci: sačuvaj ih za svaki slučaj i probaj rezervnu kopiju.
      try { localStorage.setItem(CORRUPT_KEY, raw); } catch (e) {}
    }
    if (!obj) {
      let backup = null;
      try { backup = localStorage.getItem(BACKUP_KEY); } catch (e) {}
      obj = tryParse(backup);
    }
    this.readOnly = !!obj && Number(obj.schemaVersion) > SCHEMA_VERSION;
    this.data = obj ? migrate(obj) : defaultSave();
    this.persist();
    // Zamoli preglednik da ne briše podatke igre kad ponestane prostora.
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
    return this.data;
  },

  persist() {
    if (this.readOnly) return;
    const json = JSON.stringify(this.data);
    try {
      const prev = localStorage.getItem(SAVE_KEY);
      if (prev && tryParse(prev)) localStorage.setItem(BACKUP_KEY, prev);
      localStorage.setItem(SAVE_KEY, json);
    } catch (e) {
      console.warn("Spremanje nije uspjelo", e);
    }
  },

  // Kod za prijenos napretka na drugi uređaj ili kao sigurnosna kopija.
  exportCode() {
    return btoa(unescape(encodeURIComponent(JSON.stringify(this.data))));
  },

  importCode(code) {
    const obj = tryParse(decodeURIComponent(escape(atob(code.trim()))));
    if (!obj || typeof obj.bestScore !== "number") throw new Error("Neispravan kod");
    if (Number(obj.schemaVersion) > SCHEMA_VERSION) throw new Error("Kod je iz novije verzije igre");
    this.data = migrate(obj);
    this.persist();
    return this.data;
  },
};

if (typeof module !== "undefined") module.exports = { Save, migrate, defaultSave, SCHEMA_VERSION };
