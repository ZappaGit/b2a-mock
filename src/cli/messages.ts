type Translation = readonly [pattern: RegExp, replacement: string];

/** Commander solo emite estos errores de uso en inglés; se traducen para mantener el CLI en español. */
const COMMANDER_TRANSLATIONS: readonly Translation[] = [
  [/^error: missing required argument '(.+?)'.*$/, "error: falta el argumento obligatorio '$1'"],
  [/^error: required option '(.+?)' not specified.*$/, "error: falta la opción obligatoria '$1'"],
  [/^error: unknown option '(.+?)'.*$/, "error: opción desconocida '$1'"],
  [/^error: unknown command '(.+?)'.*$/, "error: comando desconocido '$1'"],
  [/^error: too many arguments.*$/, 'error: demasiados argumentos'],
  [/^error: option '(.+?)' argument missing.*$/, "error: la opción '$1' necesita un valor"],
  [
    /^error: option '(.+?)' argument '(.*?)' is invalid\. Allowed choices are (.+?)\.?$/,
    "error: valor '$2' no válido para la opción '$1'. Valores permitidos: $3",
  ],
];

function translateLine(line: string): string {
  const match = COMMANDER_TRANSLATIONS.find(([pattern]) => pattern.test(line));
  return match === undefined ? line : line.replace(match[0], match[1]);
}

export function translateCommanderMessage(text: string): string {
  return text.split('\n').map(translateLine).join('\n');
}
