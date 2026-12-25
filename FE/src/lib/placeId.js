/** Id tempat dari URL. "003", "3.0", dan sejenisnya ditolak (null). */
export function parsePlaceId(value) {
  if (!/^[1-9]\d{0,9}$/.test(String(value ?? ""))) return null;
  const id = Number(value);
  return id <= 2_147_483_647 ? id : null;
}
