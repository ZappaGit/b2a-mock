import { describe, expect, it } from 'vitest';
import { acpCurrency, toMinorUnits } from '../../../src/acp/minor-units.js';

describe('toMinorUnits', () => {
  it('convierte un importe con dos decimales a enteros de céntimos', () => {
    expect(toMinorUnits(6.9)).toBe(690);
  });

  it('redondea en lugar de truncar: 0,29 € son 29 céntimos aunque 0,29 × 100 dé 28,999…', () => {
    expect(toMinorUnits(0.29)).toBe(29);
  });

  it('acepta importes grandes sin notación científica ni pérdida de precisión', () => {
    expect(toMinorUnits(1_000_000_000)).toBe(100_000_000_000);
  });

  it('devuelve 0 para importes cero', () => {
    expect(toMinorUnits(0)).toBe(0);
  });
});

describe('acpCurrency', () => {
  it('pasa el código ISO 4217 a minúsculas, como en los ejemplos de ACP', () => {
    expect(acpCurrency('EUR')).toBe('eur');
  });
});
