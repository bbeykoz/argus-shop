import { deviceTimeZone } from './messaging';

describe('mesaj yardımcıları', () => {
  it('cihazın saat dilimi', () => {
    expect(deviceTimeZone()).toEqual(expect.any(String));
  });
});
