import { SUPPORT_CATEGORIES } from '@argus/config';
import { z } from 'zod';
import { SUPPORT_FILE_TYPES } from './support-rules.js';

/** Uzunluk üst sınırları market ayarından denetlenir (servis); burada yalnızca mutlak sınır. */
const uploadKeys = z.array(z.string().max(300)).max(10).default([]);
const publicId = z.string().min(3).max(64);

export const supportUploadSchema = z.strictObject({
  contentType: z.enum(SUPPORT_FILE_TYPES),
  size: z.number().int().positive(),
});

export const createTicketSchema = z.strictObject({
  category: z.enum(SUPPORT_CATEGORIES),
  subject: z.string().max(500),
  body: z.string().max(10_000),
  orderId: publicId.optional(),
  listingId: publicId.optional(),
  uploadKeys,
});

export const ticketMessageSchema = z.strictObject({
  body: z.string().max(10_000),
  uploadKeys,
});

export const ticketRatingSchema = z.strictObject({
  rating: z.number().int().min(1).max(5),
  comment: z.string().max(2000).optional(),
});

export const SUPPORT_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const;

/** Görevli iletisi: `internal` iç nottur, kullanıcıya gösterilmez ve durumu değiştirmez. */
export const deskMessageSchema = z.strictObject({
  body: z.string().max(10_000),
  internal: z.boolean().default(false),
});

export const deskUpdateSchema = z
  .strictObject({
    priority: z.enum(SUPPORT_PRIORITIES).optional(),
    category: z.enum(SUPPORT_CATEGORIES).optional(),
  })
  .refine((v) => v.priority !== undefined || v.category !== undefined, {
    message: 'priority veya category gerekli',
  });

/** Görevli kapatırken isteğe bağlı son yanıt. */
export const deskCloseSchema = z.strictObject({ body: z.string().max(10_000).optional() });

export type SupportUploadInput = z.output<typeof supportUploadSchema>;
export type CreateTicketInput = z.output<typeof createTicketSchema>;
export type TicketMessageInput = z.output<typeof ticketMessageSchema>;
export type TicketRatingInput = z.output<typeof ticketRatingSchema>;
export type DeskMessageInput = z.output<typeof deskMessageSchema>;
export type DeskUpdateInput = z.output<typeof deskUpdateSchema>;
