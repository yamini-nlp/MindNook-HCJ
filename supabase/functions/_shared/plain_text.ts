export function toPlainText(value: string): string {
  return value
    .replace(/^[ \t]*[*+-][ \t]+/gm, "• ")
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, "")
    .replace(/\*\*|__|`/g, "")
    .replace(/(^|[^\w*])\*(?=\S)([^*\n]+?)\*(?![\w*])/g, "$1$2")
    .replace(/\*{2,}/g, "")
    .trim();
}