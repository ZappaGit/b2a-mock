import type { PathSegment, ValidationIssue } from '../../load/format-issues.js';
import { asArray, asRecord, asString, dig, productPaths, type UnknownRecord } from './safe-read.js';

interface EnumUsage {
  readonly enumName: string;
  readonly path: readonly PathSegment[];
  readonly value: string;
}

type UsageCollector = (raw: unknown) => EnumUsage[];

function collectApprovalMode(raw: unknown): EnumUsage[] {
  const value = asString(dig(raw, 'checkout', 'approval_mode'));
  return value === undefined
    ? []
    : [{ enumName: 'approval_mode', path: ['checkout', 'approval_mode'], value }];
}

function collectFulfillment(raw: unknown): EnumUsage[] {
  return productPaths(raw, 'fulfillment').flatMap((path): EnumUsage[] => {
    const value = asString(dig(raw, ...path));
    return value === undefined ? [] : [{ enumName: 'fulfillment_type', path, value }];
  });
}

/** Cada lugar donde la definición usa un valor de enumeración se registra con una línea aquí. */
const USAGE_COLLECTORS: readonly UsageCollector[] = [collectApprovalMode, collectFulfillment];
const KNOWN_ENUM_NAMES: readonly string[] = ['approval_mode', 'fulfillment_type'];

const MAX_LISTED_VALUES = 20;

/** Acota el mensaje: con miles de valores definidos, listarlos todos en cada error multiplicaría la salida. */
function listValues(values: readonly string[]): string {
  const listed = values.slice(0, MAX_LISTED_VALUES).join(', ');
  return values.length > MAX_LISTED_VALUES ? `${listed}, …` : listed;
}

function definedValues(declared: UnknownRecord | undefined, enumName: string): string[] | undefined {
  if (declared === undefined || !Object.hasOwn(declared, enumName)) {
    return undefined;
  }
  const values = asArray(declared[enumName]) ?? [];
  return values.filter((value): value is string => typeof value === 'string');
}

function unknownEnumNameIssues(declared: UnknownRecord | undefined): ValidationIssue[] {
  return Object.keys(declared ?? {})
    .filter((name) => !KNOWN_ENUM_NAMES.includes(name))
    .map((name) => ({
      path: ['enums', name],
      message: `enum desconocido «${name}»; enums reconocidos: ${KNOWN_ENUM_NAMES.join(', ')}`,
    }));
}

function usageIssues(usage: EnumUsage, declared: UnknownRecord | undefined): ValidationIssue[] {
  const values = definedValues(declared, usage.enumName);
  if (values === undefined) {
    return [
      { path: usage.path, message: `el enum «${usage.enumName}» no está declarado en «enums»` },
    ];
  }
  if (values.includes(usage.value)) {
    return [];
  }
  return [
    {
      path: usage.path,
      message: `valor «${usage.value}» no definido en enums.${usage.enumName} (definidos: ${listValues(values)})`,
    },
  ];
}

/** Regla D2.d: todo valor de enumeración usado debe estar definido en `enums`. */
export function checkEnumReferences(raw: unknown): ValidationIssue[] {
  const declared = asRecord(dig(raw, 'enums'));
  const usages = USAGE_COLLECTORS.flatMap((collect) => collect(raw));
  return [
    ...unknownEnumNameIssues(declared),
    ...usages.flatMap((usage) => usageIssues(usage, declared)),
  ];
}
