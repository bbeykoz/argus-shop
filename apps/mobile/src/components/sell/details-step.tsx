import { localizedUrl } from '@argus/config';
import { DESCRIPTION_MAX, TITLE_MAX } from '@argus/types';
import { openBrowserAsync } from 'expo-web-browser';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { env } from '../../lib/env';
import { isMobileType } from '../../lib/quick-listing';
import type { QuickListing } from '../../lib/use-quick-listing';
import { SPACE, TYPE, usePalette } from '../../theme';
import { Chip } from '../chip';
import { Button, Heading, Loading, Notice, TextField } from '../ui';
import { AttributeFields } from './attribute-fields';
import { CategoryPicker } from './category-picker';
import { useIssueText } from './issue-text';

/**
 * Ayrıntılar: başlık (öneriyle dolabilir), kategori (fotoğraftan öneri, arama, ağaç), alanlar
 * ve açıklama. Dijital ürün ve iş kategorisinde ilan sitede tamamlanır.
 */
export function DetailsStep({ flow }: { readonly flow: QuickListing }) {
  const { t } = useTranslation();
  const palette = usePalette();
  const issue = useIssueText(flow.issues);
  const categoryError = issue('categoryId');
  const [picking, setPicking] = useState(false);
  const { draft, suggestion } = flow;
  const suggested =
    suggestion.status === 'ready'
      ? suggestion.suggestion.categories.filter((c) => c.id !== draft.category?.id)
      : [];

  const continueOnWeb = async () => {
    const id = await flow.createForWeb();
    if (!id) return;
    await openBrowserAsync(
      localizedUrl(env.siteUrls[flow.market], flow.locale, 'editListing', undefined, { id }),
    );
  };

  return (
    <View style={styles.step} testID="sell-step-details">
      <Heading>{t('sell.details.title')}</Heading>
      <TextField
        label={t('sell.details.listingTitle')}
        value={draft.title}
        onChangeText={(title) => flow.update({ title })}
        maxLength={TITLE_MAX}
        error={issue('title')}
        testID="sell-title"
      />

      <View style={styles.group}>
        <Text style={[TYPE.label, { color: palette.foreground }]}>
          {t('sell.details.category')}
        </Text>
        {suggestion.status === 'loading' ? (
          <View style={styles.row}>
            <Loading />
            <Text style={[TYPE.small, { color: palette.mutedForeground }]}>
              {t('sell.details.suggesting')}
            </Text>
          </View>
        ) : null}
        {suggested.length > 0 ? (
          <View style={styles.chips} testID="sell-suggested">
            {suggested.map((category) => (
              <Chip
                key={category.id}
                label={category.name}
                active={false}
                onPress={() => void flow.chooseCategory(category)}
                testID={`sell-suggested-${category.id}`}
              />
            ))}
          </View>
        ) : null}
        {draft.category ? (
          <Text style={[TYPE.body, { color: palette.foreground }]} testID="sell-category">
            {[...draft.category.parents, draft.category.name].join(' › ')}
          </Text>
        ) : null}
        <Button
          label={
            draft.category ? t('sell.details.changeCategory') : t('sell.details.chooseCategory')
          }
          variant="secondary"
          onPress={() => setPicking(true)}
          testID="sell-choose-category"
        />
        {categoryError ? (
          <Text style={[TYPE.small, { color: palette.danger }]}>{categoryError}</Text>
        ) : null}
      </View>

      {draft.category && !isMobileType(draft.category.listingType) ? (
        <>
          <Notice tone="info" testID="sell-web-only">
            {t('sell.details.webOnly')}
          </Notice>
          <Button
            label={t('sell.details.continueOnWeb')}
            busy={flow.busy === 'saving'}
            onPress={() => void continueOnWeb()}
            testID="sell-continue-web"
          />
        </>
      ) : null}

      {draft.category && isMobileType(draft.category.listingType) ? (
        flow.schema ? (
          <AttributeFields
            categoryId={draft.category.id}
            defs={flow.schema.attributes}
            form={draft.attributes}
            errors={issue}
            onChange={flow.setAttributes}
          />
        ) : (
          <Loading />
        )
      ) : null}

      <TextField
        label={t('sell.details.description')}
        value={draft.description}
        onChangeText={(description) => flow.update({ description })}
        maxLength={DESCRIPTION_MAX}
        multiline
        numberOfLines={5}
        textAlignVertical="top"
        error={issue('description')}
        testID="sell-description"
      />

      <CategoryPicker
        visible={picking}
        initialQuery={draft.title.trim()}
        onPick={(category) => {
          setPicking(false);
          void flow.chooseCategory(category);
        }}
        onClose={() => setPicking(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  step: { gap: SPACE.md },
  group: { gap: SPACE.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm },
});
