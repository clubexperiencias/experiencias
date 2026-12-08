import { isLegacyDemoTestimonio } from './testimonios.service';

describe('isLegacyDemoTestimonio', () => {
  it('detects legacy seeded demo testimonials by id, email, or complete seeded content', () => {
    expect(isLegacyDemoTestimonio({ id: 'c16b277c-ad53-4245-94dc-e236d2e43e18' })).toBe(true);
    expect(isLegacyDemoTestimonio({ id: 'a11ac956-7d0f-4e55-a0ee-26c768a1f45f' })).toBe(true);
    expect(isLegacyDemoTestimonio({ id: '5c531f95-a93a-4978-98bf-1365c732ddf1' })).toBe(true);
    expect(isLegacyDemoTestimonio({ email: 'marcos.alvarez.cat@gmail.com' })).toBe(true);
    expect(
      isLegacyDemoTestimonio({
        content:
          'La atención personalizada del Club y la seriedad de los prestadores marcan una diferencia rotunda. Los cupos exclusivos para socios plenos nos permitieron acceder a travesías 4x4 que no se consiguen en ninguna agencia tradicional.',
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

  it('preserves genuine member testimonials that share a known seed opening with unrelated UUID and email', () => {
    expect(
      isLegacyDemoTestimonio({
        id: 'f7e8d9c0-1122-4334-9556-778899aabbcc',
        email: 'viajero.genuino@example.com',
        content:
          'Empecé como socio emergente reservando una travesía de senderismo en Belén con mi familia y terminamos sumándonos también al kayak en El Jumeal.',
      }),
    ).toBe(false);
    expect(
      isLegacyDemoTestimonio({
        id: '11223344-5566-4778-899a-bbccddeeff00',
        email: 'otra.socia@example.com',
        content:
          'La atención personalizada del Club y la seriedad de los prestadores marcan una diferencia rotunda en cada detalle de la reserva.',
      }),
    ).toBe(false);
  });
});
