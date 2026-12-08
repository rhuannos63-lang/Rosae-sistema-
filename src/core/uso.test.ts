import { describe, expect, it } from 'vitest';
import { erroIgnoravel } from './uso';

describe('erroIgnoravel', () => {
  it('ignora internet e login', () => {
    expect(erroIgnoravel('TypeError: Failed to fetch')).toBe(true);
    expect(erroIgnoravel('Invalid login credentials')).toBe(true);
    expect(erroIgnoravel('ResizeObserver loop completed with undelivered notifications.')).toBe(true);
  });
  it('guarda defeitos de verdade', () => {
    expect(erroIgnoravel("Cannot read properties of undefined (reading 'valor')")).toBe(false);
    expect(erroIgnoravel('[tela] null value in column "obra_id" violates not-null constraint')).toBe(false);
  });
});
