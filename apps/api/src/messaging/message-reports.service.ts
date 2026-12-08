import { decodeId } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { normalizeLine } from '../listings/listing-rules.js';
import { ConversationsService } from './conversations.service.js';
import { MESSAGE_REPORT_NOTE_MAX, type MessageReportInput } from './messaging.schemas.js';

/**
 * Sohbet şikâyeti (Faz 4a; moderatör kuyruğu 4f). Şikâyet sohbetin marketinde tutulur; bir
 * tarafın sohbette tek açık şikâyeti olur. İsteğe bağlı olarak karşı tarafın tek iletisi
 * gösterilir.
 */
@Injectable()
export class MessageReportsService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly conversations: ConversationsService,
  ) {}

  async report(auth: AuthUser, conversationId: string, input: MessageReportInput): Promise<void> {
    const located = await this.conversations.locate(auth, conversationId);
    const note = normalizeLine(input.note ?? '');
    if (note.length > MESSAGE_REPORT_NOTE_MAX) {
      throw new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
        fields: [{ field: 'note', code: 'too_big' }],
      });
    }
    if (input.reason === 'OTHER' && note.length === 0) {
      throw new AppException('messaging.errors.reportNoteRequired', HttpStatus.BAD_REQUEST, {
        fields: [{ field: 'note', code: 'too_small' }],
      });
    }
    const db = this.databases.db(located.market);
    let messageId: string | null = null;
    if (input.messageId !== undefined) {
      const decoded = decodeId(input.messageId);
      const message =
        decoded?.market === located.market
          ? await db.message.findFirst({
              where: { id: decoded.uuid, conversationId: located.conversation.id },
              select: { id: true, side: true },
            })
          : null;
      // Yalnızca karşı tarafın iletisi şikâyet edilir.
      if (!message || message.side === located.side) {
        throw new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
          fields: [{ field: 'messageId', code: 'invalid' }],
        });
      }
      messageId = message.id;
    }
    const open = await db.messageReport.findFirst({
      where: { conversationId: located.conversation.id, side: located.side, status: 'OPEN' },
      select: { id: true },
    });
    if (open) throw new AppException('messaging.errors.alreadyReported', HttpStatus.CONFLICT);
    try {
      await db.messageReport.create({
        data: {
          conversationId: located.conversation.id,
          side: located.side,
          messageId,
          reason: input.reason,
          note: note || null,
        },
      });
    } catch (error) {
      if ((error as { code?: unknown } | null)?.code === 'P2002') {
        throw new AppException('messaging.errors.alreadyReported', HttpStatus.CONFLICT);
      }
      throw error;
    }
  }
}
