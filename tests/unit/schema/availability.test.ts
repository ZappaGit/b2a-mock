import { describe, expect, it } from 'vitest';
import {
  AVAILABILITY_URLS,
  availabilitySchema,
  explainAvailabilityError,
} from '../../../src/schema/availability.js';

describe('AVAILABILITY_URLS', () => {
  it('contiene los 12 valores de schema.org ItemAvailability como URL completa https', () => {
    expect(AVAILABILITY_URLS).toHaveLength(12);
    expect(AVAILABILITY_URLS).toContain('https://schema.org/InStock');
    expect(AVAILABILITY_URLS).toContain('https://schema.org/Reserved');
    expect(AVAILABILITY_URLS.every((url) => url.startsWith('https://schema.org/'))).toBe(true);
  });
});

describe('explainAvailabilityError', () => {
  it.each([
    ['InStock', 'usa la URL completa «https://schema.org/InStock»'],
    ['instock', 'usa la URL completa «https://schema.org/InStock»'],
    ['schema.org', 'solo se indica el dominio'],
    ['https://schema.org', 'solo se indica el dominio'],
    ['https://schema.org/', 'solo se indica el dominio'],
    ['http://schema.org/InStock', 'usa https: «https://schema.org/InStock»'],
    ['https://schema.org/instock', '¿quisiste decir «https://schema.org/InStock»?'],
    ['https://schema.org/Agotado', 'valores permitidos'],
    [42, 'URL completa de schema.org'],
  ])('para %j explica «%s»', (input, fragment) => {
    expect(explainAvailabilityError(input)).toContain(fragment);
  });
});

describe('availabilitySchema', () => {
  it.each(['https://schema.org/InStock', 'https://schema.org/Reserved', 'https://schema.org/SoldOut'])(
    'acepta %s, sin que le afecte el guardarraíl de dominios reservados',
    (url) => {
      expect(availabilitySchema.safeParse(url).success).toBe(true);
    },
  );

  it('rechaza el valor corto con la sugerencia de la URL completa', () => {
    const result = availabilitySchema.safeParse('InStock');

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toContain('https://schema.org/InStock');
  });

  it('rechaza un valor que no es texto', () => {
    expect(availabilitySchema.safeParse(42).success).toBe(false);
  });
});
