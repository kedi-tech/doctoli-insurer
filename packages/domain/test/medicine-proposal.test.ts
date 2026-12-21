import { describe, expect, it } from 'vitest';

import { joinForm, parseQuantity } from '../src/medicine-proposal';

describe('medicine proposals', () => {
  it('joins the form and the packaging', () => {
    expect(joinForm('comprimé', ' boîte de 20 ')).toBe('comprimé, boîte de 20');
    expect(joinForm('sachet', ' ')).toBe('sachet');
  });

  it('accepts whole quantities only', () => {
    expect(parseQuantity('0')).toBe(0);
    expect(parseQuantity('1 200')).toBe(1200);
    expect(parseQuantity('')).toBeUndefined();
    expect(parseQuantity('-3')).toBeUndefined();
    expect(parseQuantity('2,5')).toBeUndefined();
  });
});
