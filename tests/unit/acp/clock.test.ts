import { describe, expect, test } from 'vitest';
import { createClock } from '../../../src/acp/clock.js';

describe('createClock', () => {
  test('reports the base time when nothing has been advanced', () => {
    // Arrange
    const clock = createClock(() => 1_000);

    // Act
    const now = clock.now();

    // Assert
    expect(now).toBe(1_000);
  });

  test('moves forward by the advanced amount, tracking the base clock', () => {
    // Arrange
    let base = 1_000;
    const clock = createClock(() => base);

    // Act
    clock.advance(500);
    base = 2_000;

    // Assert
    expect(clock.now()).toBe(2_500);
  });

  test('returns to the base time after reset', () => {
    // Arrange
    const clock = createClock(() => 1_000);
    clock.advance(60_000);

    // Act
    clock.reset();

    // Assert
    expect(clock.now()).toBe(1_000);
  });

  test('accepts an advance of zero', () => {
    // Arrange
    const clock = createClock(() => 1_000);

    // Act
    clock.advance(0);

    // Assert
    expect(clock.now()).toBe(1_000);
  });

  test.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])('rejects the advance %s, because the clock must never move back or to fractions', (amount) => {
    // Arrange
    const clock = createClock(() => 1_000);

    // Act
    const attempt = () => clock.advance(amount);

    // Assert
    expect(attempt).toThrow(RangeError);
    expect(clock.now()).toBe(1_000);
  });
});
