// Génère l'identifiant de connexion des gérants à partir du nom de la station.
// Exemple : "Station Kipé" -> "gerant.station.kipe@etscf.gn"

export const MANAGER_EMAIL_DOMAIN = 'etscf.gn';

export function slugifyStationName(stationName: string): string {
  const slug = String(stationName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    // Retire le préfixe éventuel "station" pour éviter "station.station...".
    .replace(/^\s*station\b[\s._-]*/i, '')
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/\.{2,}/g, '.')
    .replace(/^\.+|\.+$/g, '');

  return slug || 'locale';
}

export function buildManagerEmail(stationName: string): string {
  return `gerant.station.${slugifyStationName(stationName)}@${MANAGER_EMAIL_DOMAIN}`;
}
