import { Badge } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { videoDecisions, type ModerationVideo } from '../../lib/moderation';
import { approveVideoAction, rejectVideoAction } from '../../server/actions/moderation';
import { ActionButton } from '../action-button';
import { RejectForm } from './reject-form';

/** Videonun incelenmesi (rakip 3b): oynatıcı, eşit aralıklı kareler ve karar düğmeleri. */
export async function VideoReview({
  segment,
  video,
}: {
  readonly segment: string;
  readonly video: ModerationVideo;
}) {
  const t = await getTranslations('admin.videos');
  const tReject = await getTranslations('listing.rejectReasons');
  const can = videoDecisions(video.status);
  return (
    <div className="flex flex-col gap-4" data-testid="video-review" data-status={video.status}>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge tone={video.status === 'PENDING_REVIEW' ? 'primary' : 'neutral'}>
          {t(`status.${video.status}`)}
        </Badge>
        {video.rejectCode ? (
          <span className="text-muted-foreground">
            {[tReject(video.rejectCode), video.rejectNote].filter(Boolean).join(': ')}
          </span>
        ) : null}
      </div>
      {video.media ? (
        <video
          src={video.media.url}
          poster={video.media.poster}
          width={video.media.width}
          height={video.media.height}
          controls
          muted
          playsInline
          preload="none"
          aria-label={t('section')}
          className="max-h-96 w-full rounded-lg bg-black object-contain"
        />
      ) : null}
      {video.frames.length > 0 ? (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-6" aria-label={t('frames')}>
          {video.frames.map((frame) => (
            <li key={frame}>
              {/* eslint-disable-next-line @next/next/no-img-element -- süreli depo adresi */}
              <img
                src={frame}
                alt=""
                loading="lazy"
                className="aspect-square w-full rounded-md bg-muted object-cover"
              />
            </li>
          ))}
        </ul>
      ) : null}
      {can.approve ? (
        <ActionButton
          action={approveVideoAction.bind(null, segment, video.id)}
          label={t('approve')}
          testId="approve-video"
        />
      ) : null}
      {can.reject ? (
        <RejectForm
          action={rejectVideoAction.bind(null, segment, video.id)}
          label={t('reject')}
          testId="reject-video"
        />
      ) : null}
    </div>
  );
}
