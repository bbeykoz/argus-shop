import { HOME_TOPICS } from '@argus/config';
import { describe, expect, it } from 'vitest';
import { HOME_TOPIC_COUNT, homeTopics } from './home-topics';
import type { CategoryNode } from './listing-api';

const node = (key: string, children: CategoryNode[] = []): CategoryNode => ({
  id: `id-${key}`,
  key,
  name: key,
  slug: key.split('.').at(-1)!,
  listingType: 'PHYSICAL',
  icon: null,
  children,
});

describe('homeTopics', () => {
  it('yapılandırma sırasıyla, tam yolla; markette kapalı kategori atlanır', () => {
    const tree = [
      node('fashion', [node('fashion.shoes')]),
      node('vehicles', [node('vehicles.cars')]),
    ];
    const topics = homeTopics(tree, ['vehicles.cars', 'realEstate', 'fashion.shoes']);
    expect(topics.map((topic) => [topic.id, topic.path])).toEqual([
      ['id-vehicles.cars', ['vehicles', 'cars']],
      ['id-fashion.shoes', ['fashion', 'shoes']],
    ]);
    expect(topics[0]!.look).toEqual(expect.objectContaining({ tint: expect.any(String) }));
  });

  it('en çok sekiz karo; yedekler kapalı kategorinin yerini doldurur', () => {
    expect(homeTopics(HOME_TOPICS.map((key) => node(key)))).toHaveLength(HOME_TOPIC_COUNT);
    expect(HOME_TOPICS.length).toBeGreaterThan(HOME_TOPIC_COUNT);
    expect(new Set(HOME_TOPICS).size).toBe(HOME_TOPICS.length);
  });
});
