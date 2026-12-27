// Up to two initials from the public name; empty when it has no letters or digits.
export function authorInitials(name: string | null | undefined) {
  const words = (name || '').split(/\s+/).map(word => word.match(/[\p{L}\p{N}]/u)?.[0]).filter(Boolean) as string[]
  return (words.length > 1 ? words[0] + words[words.length - 1] : words[0] || '').toLocaleUpperCase()
}
