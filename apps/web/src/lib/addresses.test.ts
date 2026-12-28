import { describe, expect, it } from 'vitest';
import { addressFields, addressLine, usableAddresses, type SavedAddress } from './addresses';

const home: SavedAddress = {
  id: 'a',
  label: 'Ev',
  isDefault: true,
  regionId: 'r',
  placeNames: ['Kadıköy', 'İstanbul'],
  address: {
    kind: 'ADDRESS',
    fullName: 'Ali Veli',
    phone: '+905327654321',
    placeId: 'p',
    line: 'Bahariye Cad. No: 5',
    postalCode: '34710',
  },
};
const office: SavedAddress = {
  ...home,
  id: 'b',
  placeNames: [],
  regionId: null,
  address: {
    kind: 'POINT',
    fullName: 'Иван Петров',
    phone: '+359888123456',
    carrier: 'econt',
    pointCode: '1234',
  },
};

describe('adres defteri', () => {
  it('kayıtlı adresi form alanlarına çevirir, boş alan eklemez', () => {
    expect(addressFields(home.address)).toEqual({
      'address.kind': 'ADDRESS',
      'address.fullName': 'Ali Veli',
      'address.phone': '+905327654321',
      'address.placeId': 'p',
      'address.line': 'Bahariye Cad. No: 5',
      'address.postalCode': '34710',
    });
    expect(addressFields({ ...home.address, postalCode: '' })).not.toHaveProperty(
      'address.postalCode',
    );
  });

  it('tek satır yazar', () => {
    expect(addressLine(home)).toBe('Bahariye Cad. No: 5, 34710 Kadıköy, İstanbul');
    expect(addressLine(office, 'Econt')).toBe('Econt, 1234');
  });

  it('ofis adresi yalnızca firması açıksa seçilebilir', () => {
    expect(usableAddresses([home, office], [])).toEqual([home]);
    expect(usableAddresses([home, office], ['speedy'])).toEqual([home]);
    expect(usableAddresses([home, office], ['econt'])).toEqual([home, office]);
  });
});
