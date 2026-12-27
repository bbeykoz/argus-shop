-- Ana sayfanın sol ve sağ dikey bannerı (giydirme son, ADR-0110).
ALTER TYPE "AdSlot" ADD VALUE IF NOT EXISTS 'HOME_LEFT';
ALTER TYPE "AdSlot" ADD VALUE IF NOT EXISTS 'HOME_RIGHT';
