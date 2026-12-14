const LINE_SEPARATORS = String.fromCharCode(0x2028, 0x2029);
const WHITESPACE_OR_CONTROL_RUN = new RegExp(`[\\s\\p{Cc}${LINE_SEPARATORS}]+`, 'gu');
const WHITESPACE_OR_CONTROL = new RegExp(`[\\s\\p{Cc}${LINE_SEPARATORS}]`, 'u');
const HTML_UNSAFE = new RegExp(`[<>&${LINE_SEPARATORS}]`, 'g');

const XML_ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};

const HTML_UNSAFE_ESCAPES: Readonly<Record<string, string>> = {
  '<': '\\u003c',
  '>': '\\u003e',
  '&': '\\u0026',
  [String.fromCharCode(0x2028)]: '\\u2028',
  [String.fromCharCode(0x2029)]: '\\u2029',
};

/** Reduce saltos de línea, tabuladores y caracteres de control a un único espacio. */
export function singleLine(text: string): string {
  return text.replace(WHITESPACE_OR_CONTROL_RUN, ' ').trim();
}

export function escapeXml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => XML_ESCAPES[char] ?? char);
}

export function escapeMarkdownText(text: string): string {
  return text.replace(/[\\[\]()<>]/g, '\\$&');
}

/** JSON con sangría de dos espacios, seguro para incrustar dentro de un `<script>` HTML. */
export function jsonForHtml(value: unknown): string {
  return JSON.stringify(value, null, 2).replace(HTML_UNSAFE, (char) => HTML_UNSAFE_ESCAPES[char] ?? char);
}

/** Valida un valor que se escribe tal cual en una directiva de una sola línea. */
export function assertSafeToken(value: string, label: string): string {
  if (value === '' || WHITESPACE_OR_CONTROL.test(value)) {
    throw new Error(
      `${label} no válido: no puede estar vacío ni contener espacios, saltos de línea o caracteres de control`,
    );
  }
  return value;
}
