import { isLegacyDemoTestimonio } from './testimonios.service';

describe('isLegacyDemoTestimonio', () => {
  it('detects legacy seeded demo testimonials by id, email, or seeded content', () => {
    expect(isLegacyDemoTestimonio({ id: 'c16b277c-ad53-4245-94dc-e236d2e43e18' })).toBe(true);
    expect(isLegacyDemoTestimonio({ id: 'a11ac956-7d0f-4e55-a0ee-26c768a1f45f' })).toBe(true);
    expect(isLegacyDemoTestimonio({ id: '5c531f95-a93a-4978-98bf-1365c732ddf1' })).toBe(true);
    expect(isLegacyDemoTestimonio({ email: 'marcos.alvarez.cat@gmail.com' })).toBe(true);
    expect(
      isLegacyDemoTestimonio({
        content:
          'La atención personalizada del Club y la seriedad de los prestadores marcan una diferencia rotunda.',
      }),
    ).toBe(true);
  });

  it('keeps genuine member testimonials untouched', () => {
    expect(
      isLegacyDemoTestimonio({
        id: '8c39bbb0-ac0d-45c4-80f2-132e651c27aa',
        email: 'socio.real@example.com',
        content: 'Excelente salida de kayak en el Dique El Jumeal.',
      }),
    ).toBe(false);
  });
});
