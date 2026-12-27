import { ScrollView, StyleSheet, View } from 'react-native';
import type { ListingCard } from '../lib/api/listing-types';
import { SPACE } from '../theme';
import { ListingCardView } from './listing-card';

/** Ücretli öne çıkarılan ilanlar: sonuçların üstünde yana kayan bant. */
export function PromotedStrip({ cards }: { readonly cards: readonly ListingCard[] }) {
  if (cards.length === 0) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.strip}
      testID="search-promoted"
    >
      {cards.map((card) => (
        <View key={card.id} style={styles.card}>
          <ListingCardView card={card} />
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  strip: { gap: SPACE.md },
  card: { width: 150 },
});
