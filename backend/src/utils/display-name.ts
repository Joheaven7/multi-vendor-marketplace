/**
 * The only form of a customer's name that is ever shown publicly.
 *   "Hanna Bekele" -> "Hanna B."    "Hanna" -> "Hanna"
 */
export function displayName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "Customer";
  if (parts.length === 1) return parts[0];

  const last = parts[parts.length - 1];
  return `${parts[0]} ${last.charAt(0).toUpperCase()}.`;
}