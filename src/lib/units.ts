export type WeightUnit = 'kg' | 'lb'

const KG_TO_LB = 2.20462

/** Convert a stored kilogram value into the user's preferred display unit. */
export function toDisplayWeight(kg: number, unit: WeightUnit): number {
  if (unit === 'lb') return Math.round(kg * KG_TO_LB * 10) / 10
  return Math.round(kg * 10) / 10
}

/** Convert a user-entered weight in their preferred unit back to kilograms for storage. */
export function toStorageKg(value: number, unit: WeightUnit): number {
  if (unit === 'lb') return Math.round((value / KG_TO_LB) * 100) / 100
  return value
}

/** Format a stored kilogram value with its unit label. */
export function formatWeight(kg: number, unit: WeightUnit): string {
  return `${toDisplayWeight(kg, unit).toLocaleString()} ${unit}`
}
