import { Module } from '@nestjs/common';
import { ModerationModule } from '../moderation/moderation.module.js';
import {
  ListingVideosModerationController,
  MyListingVideoController,
} from './listing-videos.controller.js';
import { ListingVideosService } from './listing-videos.service.js';
import { VideoProcessor } from './video-processor.service.js';
import { VideoTranscoder } from './video-transcoder.js';
import { VideoQueue } from './video.queue.js';

/** İlan videosu (rakip 3b, ADR-0123). */
@Module({
  imports: [ModerationModule],
  controllers: [MyListingVideoController, ListingVideosModerationController],
  providers: [ListingVideosService, VideoProcessor, VideoTranscoder, VideoQueue],
  exports: [VideoTranscoder],
})
export class ListingVideosModule {}
