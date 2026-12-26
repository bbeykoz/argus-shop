import { screen, userEvent, waitFor } from '@testing-library/react-native';
import { useState } from 'react';
import { AttributeFields } from '../../components/sell/attribute-fields';
import type { AttributeDef } from '../../lib/api/sell-types';
import type { AttributeForm } from '../../lib/attribute-form';
import { fakeFetch, memoryTokens } from '../fakes';
import { renderApp } from '../render';

const CARS = '33333333-3333-4333-8333-333333333333';
const select = (key: string, name: string, dependsOn: string | null, required: boolean) =>
  ({
    key,
    type: 'SELECT',
    name,
    unit: null,
    hint: null,
    required,
    dependsOn,
    min: null,
    max: null,
    maxLength: null,
    options: [],
  }) satisfies AttributeDef;

const DEFS: AttributeDef[] = [
  {
    ...select('brand', 'Marka', null, true),
    options: [
      { value: 'bmw', label: 'BMW' },
      { value: 'fiat', label: 'Fiat' },
    ],
  },
  select('series', 'Seri', 'brand', true),
  select('model', 'Model', 'series', false),
];

const seen: AttributeForm[] = [];
function Form() {
  const [form, setForm] = useState<AttributeForm>({});
  seen.push(form);
  return (
    <AttributeFields
      categoryId={CARS}
      defs={DEFS}
      form={form}
      errors={() => undefined}
      onChange={setForm}
    />
  );
}

const path = (key: string, parent: string) =>
  `/v1/categories/${CARS}/attributes/${key}/options?parent=${parent}`;

beforeEach(() => {
  seen.length = 0;
});

it('marka → seri → model sırayla açılır; marka değişince altı temizlenir', async () => {
  const { fetch } = fakeFetch({
    [`GET /v1/categories/${CARS}/attributes/series/options`]: (call) => ({
      status: 200,
      body: call.url.endsWith('bmw')
        ? [{ value: 'bmw-x3', label: 'X3' }]
        : [{ value: 'fiat-egea', label: 'Egea' }],
    }),
    [`GET /v1/categories/${CARS}/attributes/model/options`]: (call) => ({
      status: 200,
      body: call.url === path('model', 'bmw-x3') ? [{ value: 'bmw-x3-20d', label: '20d' }] : [],
    }),
  });
  await renderApp(<Form />, { tokens: memoryTokens(), fetch });
  const user = userEvent.setup();
  expect(screen.queryByTestId('sell-attr-series')).not.toBeOnTheScreen();
  await user.press(await screen.findByTestId('sell-attr-brand-bmw'));
  await user.press(await screen.findByTestId('sell-attr-series-bmw-x3'));
  await user.press(await screen.findByTestId('sell-attr-model-bmw-x3-20d'));
  expect(seen.at(-1)).toEqual({ brand: 'bmw', series: 'bmw-x3', model: 'bmw-x3-20d' });

  await user.press(screen.getByTestId('sell-attr-brand-fiat'));
  expect(seen.at(-1)).toEqual({ brand: 'fiat' });
  // Modeli listelenmeyen seride model alanı boş başlık olarak kalmaz.
  await user.press(await screen.findByTestId('sell-attr-series-fiat-egea'));
  await waitFor(() => expect(screen.queryByTestId('sell-attr-model')).not.toBeOnTheScreen());
});

it('liste alınamazsa söylenir ve yeniden denenir', async () => {
  let tries = 0;
  const { fetch } = fakeFetch({
    [`GET /v1/categories/${CARS}/attributes/series/options`]: () => {
      tries += 1;
      return tries === 1
        ? { status: 503, body: { code: 'common.errors.unavailable', message: 'x' } }
        : { status: 200, body: [{ value: 'bmw-x3', label: 'X3' }] };
    },
  });
  await renderApp(<Form />, { tokens: memoryTokens(), fetch });
  const user = userEvent.setup();
  await user.press(await screen.findByTestId('sell-attr-brand-bmw'));
  await user.press(await screen.findByTestId('sell-attr-series-retry'));
  expect(await screen.findByTestId('sell-attr-series-bmw-x3')).toBeOnTheScreen();
});

it('uzun listede arama kısaltmayı ve Kiril yazımı da bulur', async () => {
  const names = ['Audi', 'BMW', 'Citroën', 'Dacia', 'Fiat', 'Ford', 'Lada', 'Opel', 'Volkswagen'];
  const brand = {
    ...select('brand', 'Marka', null, true),
    options: names.map((label) => ({ value: label.toLowerCase(), label })),
  };
  const { fetch } = fakeFetch({});
  await renderApp(
    <AttributeFields
      categoryId={CARS}
      defs={[brand]}
      form={{}}
      errors={() => undefined}
      onChange={() => undefined}
    />,
    { tokens: memoryTokens(), fetch },
  );
  const user = userEvent.setup();
  await user.press(await screen.findByTestId('sell-attr-brand'));
  await user.type(screen.getByTestId('sell-attr-brand-search'), 'vw');
  expect(screen.getByTestId('sell-attr-brand-volkswagen')).toBeOnTheScreen();
  expect(screen.queryByTestId('sell-attr-brand-audi')).toBeNull();
  await user.clear(screen.getByTestId('sell-attr-brand-search'));
  await user.type(screen.getByTestId('sell-attr-brand-search'), 'лада');
  expect(screen.getByTestId('sell-attr-brand-lada')).toBeOnTheScreen();
});
