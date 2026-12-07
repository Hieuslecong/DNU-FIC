export function normalizeNfc(text: string): string {
  return text.trim().normalize("NFC");
}

export function normalizeSearchText(text: string): string {
  return normalizeNfc(text)
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}
