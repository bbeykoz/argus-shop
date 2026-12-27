import { getMarketConfig } from '@argus/config';
import { isBlocked, type Market } from '@argus/types';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import type { PublicListing, PublicQuestion, QuestionPage } from '../lib/api/listing-types';
import { dateText } from '../lib/format';
import { usePreferences } from '../lib/preferences';
import {
  askMode,
  QUESTION_REPORT_REASONS,
  type AskMode,
  type QuestionReportReason,
} from '../lib/questions';
import { useSession } from '../lib/session';
import { RADIUS, SPACE, TYPE, usePalette } from '../theme';
import { Chip } from './chip';
import { Sheet } from './search-sheets';
import { Body, Button, Card, Heading, Notice, TextField } from './ui';

const NOTE_MAX = 500;

type Open =
  | { readonly kind: 'ask' }
  | { readonly kind: 'reply'; readonly question: PublicQuestion }
  | { readonly kind: 'report'; readonly question: PublicQuestion };

/**
 * İlanın Soru-Cevap bölümü (giydirme e3, ADR-0108): herkese açık sorular, soru sorma, satıcının
 * cevabı ve şikâyet. Okunamazsa ya da markette kapalıysa hiç gösterilmez.
 */
export function ListingQuestions({
  listing,
  market,
}: {
  readonly listing: PublicListing;
  readonly market: Market;
}) {
  const { t } = useTranslation();
  const palette = usePalette();
  const { api, me } = useSession();
  const { locale } = usePreferences();
  const [page, setPage] = useState<QuestionPage | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const current = useRef(listing.id);
  current.current = listing.id;

  const read = useCallback(
    (cursor?: string) =>
      api.request<QuestionPage>(
        `/v1/listings/${encodeURIComponent(listing.id)}/questions` +
          (cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''),
        { auth: false },
      ),
    [api, listing.id],
  );

  useEffect(() => {
    let live = true;
    void read().then((result) => {
      if (live) setPage(result.ok && result.data.enabled ? result.data : null);
    });
    return () => {
      live = false;
    };
  }, [read]);

  if (!page) return null;

  const mode = askMode(listing, market, me);
  const isOwner = me?.id === listing.seller.id;
  const canAnswer = isOwner && !isBlocked(me?.status, 'startConversation');
  const limits = getMarketConfig(market).questions;

  const more = async () => {
    const cursor = page.nextCursor;
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    const result = await read(cursor);
    setLoadingMore(false);
    if (!result.ok || current.current !== listing.id) return;
    setPage((now) =>
      now
        ? {
            ...now,
            items: [
              ...now.items,
              ...result.data.items.filter((item) => !now.items.some((q) => q.id === item.id)),
            ],
            nextCursor: result.data.nextCursor,
          }
        : now,
    );
  };

  /** Metni gönderir; hata iletisini, başarıda null döndürür. Yanıt listeye hemen yazılır. */
  const send = async (text: string): Promise<string | null> => {
    if (open?.kind !== 'ask' && open?.kind !== 'reply') return null;
    const result = await api.request<PublicQuestion>(
      open.kind === 'ask'
        ? `/v1/listings/${encodeURIComponent(listing.id)}/questions`
        : `/v1/questions/${encodeURIComponent(open.question.id)}/answer`,
      { method: 'POST', body: { text } },
    );
    if (!result.ok) return result.error.message;
    const asked = open.kind === 'ask';
    setPage((now) =>
      now
        ? asked
          ? { ...now, count: now.count + 1, items: [result.data, ...now.items] }
          : {
              ...now,
              items: now.items.map((q) => (q.id === result.data.id ? result.data : q)),
            }
        : now,
    );
    setOpen(null);
    setNotice(t(asked ? 'questions.sent' : 'questions.replySent'));
    return null;
  };

  const report = async (reason: QuestionReportReason, note: string): Promise<string | null> => {
    if (open?.kind !== 'report') return null;
    const result = await api.request(
      `/v1/questions/${encodeURIComponent(open.question.id)}/report`,
      { method: 'POST', body: { reason, ...(note ? { note } : {}) } },
    );
    if (!result.ok) return result.error.message;
    setOpen(null);
    setNotice(t('questions.reportSent'));
    return null;
  };

  const show = (next: Open) => {
    setNotice(null);
    setOpen(next);
  };

  return (
    <View testID="listing-questions">
      <Card>
        <Heading>
          {page.count > 0 ? t('questions.titleCount', { count: page.count }) : t('questions.title')}
        </Heading>
        {notice ? (
          <Notice tone="success" testID="questions-notice">
            {notice}
          </Notice>
        ) : null}
        <AskButton mode={mode} onAsk={() => show({ kind: 'ask' })} />
        {page.items.length === 0 ? <Body muted>{t('questions.empty')}</Body> : null}
        {page.items.map((question) => (
          <View
            key={question.id}
            style={[styles.item, { borderTopColor: palette.border }]}
            testID={`question-${question.id}`}
          >
            <Text style={[TYPE.small, { color: palette.mutedForeground }]}>
              {`${question.author ?? t('questions.removed')} · ${dateText(question.createdAt, locale, market)}`}
            </Text>
            <Body>{question.text}</Body>
            {question.answer ? (
              <View
                style={[
                  styles.answer,
                  { backgroundColor: palette.muted, borderLeftColor: palette.trust },
                ]}
              >
                <Text style={[TYPE.small, styles.bold, { color: palette.foreground }]}>
                  {t('questions.answer')}
                </Text>
                <Body>{question.answer}</Body>
              </View>
            ) : (
              <Text style={[TYPE.small, { color: palette.mutedForeground }]}>
                {t('questions.waiting')}
              </Text>
            )}
            <View style={styles.actions}>
              {canAnswer && !question.answer ? (
                <Button
                  label={t('questions.reply')}
                  variant="secondary"
                  onPress={() => show({ kind: 'reply', question })}
                  testID={`question-reply-${question.id}`}
                />
              ) : null}
              {me?.market === market ? (
                <Button
                  label={t('questions.report')}
                  variant="link"
                  onPress={() => show({ kind: 'report', question })}
                  testID={`question-report-${question.id}`}
                />
              ) : null}
            </View>
          </View>
        ))}
        {page.nextCursor ? (
          <Button
            label={t('questions.more')}
            variant="secondary"
            busy={loadingMore}
            onPress={() => void more()}
            testID="questions-more"
          />
        ) : null}
      </Card>
      <Sheet
        visible={open !== null}
        title={
          open?.kind === 'reply'
            ? t('questions.reply')
            : open?.kind === 'report'
              ? t('questions.report')
              : t('questions.ask')
        }
        onClose={() => setOpen(null)}
        testID="question-sheet"
      >
        {open?.kind === 'report' ? <ReportForm onSend={report} /> : null}
        {open?.kind === 'ask' ? <TextForm kind="ask" max={limits.textMax} onSend={send} /> : null}
        {open?.kind === 'reply' ? (
          <>
            <Body muted>{open.question.text}</Body>
            <TextForm kind="reply" max={limits.answerMax} onSend={send} />
          </>
        ) : null}
      </Sheet>
    </View>
  );
}

function AskButton({ mode, onAsk }: { readonly mode: AskMode; readonly onAsk: () => void }) {
  const { t } = useTranslation();
  switch (mode) {
    case 'ask':
    case 'login':
      return (
        <Button
          label={t('questions.ask')}
          variant="secondary"
          onPress={mode === 'ask' ? onAsk : () => router.push('/login')}
          testID="question-ask"
        />
      );
    case 'phone':
      return (
        <>
          <Body muted>{t('questions.phone')}</Body>
          <Button
            label={t('messages.contactVerify')}
            variant="secondary"
            onPress={() => router.push('/phone')}
            testID="question-verify-phone"
          />
        </>
      );
    case 'otherMarket':
      return <Body muted>{t('questions.otherMarket')}</Body>;
    case 'closed':
      return null;
  }
}

function TextForm({
  kind,
  max,
  onSend,
}: {
  readonly kind: 'ask' | 'reply';
  readonly max: number;
  readonly onSend: (text: string) => Promise<string | null>;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    const failure = await onSend(text.trim());
    setBusy(false);
    setError(failure);
  };
  return (
    <>
      <Body muted>{t(kind === 'ask' ? 'questions.hint' : 'questions.replyHint', { max })}</Body>
      <TextField
        label={t(kind === 'ask' ? 'questions.label' : 'questions.replyLabel')}
        value={text}
        onChangeText={setText}
        multiline
        maxLength={max}
        error={error ?? undefined}
        testID="question-text"
      />
      <Button
        label={t(kind === 'ask' ? 'questions.submit' : 'questions.replySubmit')}
        onPress={() => void submit()}
        busy={busy}
        disabled={text.trim() === ''}
        testID="question-send"
      />
    </>
  );
}

function ReportForm({
  onSend,
}: {
  readonly onSend: (reason: QuestionReportReason, note: string) => Promise<string | null>;
}) {
  const { t } = useTranslation();
  const [reason, setReason] = useState<QuestionReportReason | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!reason) return;
    setBusy(true);
    const failure = await onSend(reason, note.trim());
    setBusy(false);
    setError(failure);
  };
  return (
    <>
      <View style={styles.actions} accessibilityRole="radiogroup">
        {QUESTION_REPORT_REASONS.map((value) => (
          <Chip
            key={value}
            label={t(`review:reportReasons.${value}`)}
            active={reason === value}
            onPress={() => setReason(value)}
            testID={`question-report-${value}`}
          />
        ))}
      </View>
      <TextField
        label={t('questions.reportNote')}
        value={note}
        onChangeText={setNote}
        multiline
        maxLength={NOTE_MAX}
        error={error ?? undefined}
        testID="question-report-note"
      />
      <Button
        label={t('questions.reportSubmit')}
        onPress={() => void submit()}
        busy={busy}
        disabled={reason === null || (reason === 'OTHER' && note.trim() === '')}
        testID="question-report-send"
      />
    </>
  );
}

const styles = StyleSheet.create({
  item: { gap: SPACE.sm, paddingTop: SPACE.md, borderTopWidth: StyleSheet.hairlineWidth },
  answer: { gap: 2, padding: SPACE.md, borderLeftWidth: 3, borderRadius: RADIUS.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm },
  bold: { fontWeight: '700' },
});
