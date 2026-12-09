'use client';

import { Alert, Button, Card, Field, fieldAria, Input } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState, useEffect, useRef, useState } from 'react';
import { IDLE, type FormState } from '@argus/bff';
import { handoverAction } from '../../server/actions/orders';
import { FormAlert, SubmitButton } from '../form-parts';

interface DetectedBarcode {
  readonly rawValue: string;
}
interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<readonly DetectedBarcode[]>;
}
type BarcodeDetectorCtor = new (options: { formats: string[] }) => BarcodeDetectorLike;

/** Tarayıcının yerleşik QR okuyucusu (Chrome/Android, Safari 17+); yoksa yalnızca PIN. */
function detectorCtor(): BarcodeDetectorCtor | null {
  if (typeof window === 'undefined') return null;
  const ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
  return ctor && typeof navigator.mediaDevices?.getUserMedia === 'function' ? ctor : null;
}

/**
 * Alıcı buluşmada satıcının kodunu girer veya QR'ı kamerayla okutur (ADR-0033). Okunan QR
 * aynı forma yazılıp gönderilir; doğrulama API'dedir. Görüntü cihazdan çıkmaz.
 */
export function HandoverEntry({ orderId }: { readonly orderId: string }) {
  const t = useTranslations('web.orders');
  const [state, action] = useActionState(handoverAction.bind(null, orderId), IDLE as FormState);
  const [code, setCode] = useState(state.values?.code ?? '');
  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState(false);
  const [supported, setSupported] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const error = state.fields?.code;

  useEffect(() => setSupported(detectorCtor() !== null), []);

  useEffect(() => {
    if (!scanning) return;
    const Ctor = detectorCtor();
    if (!Ctor) return;
    let stream: MediaStream | undefined;
    let timer: number | undefined;
    let stopped = false;
    const detector = new Ctor({ formats: ['qr_code'] });
    const stop = () => {
      stopped = true;
      if (timer) window.clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
    const tick = async () => {
      const video = videoRef.current;
      if (stopped || !video) return;
      try {
        const found = (await detector.detect(video)).find((b) =>
          b.rawValue.startsWith('ARGUS-HO:'),
        );
        if (found) {
          setCode(found.rawValue);
          setScanning(false);
          // Değer DOM'a yazıldıktan sonra gönder.
          window.setTimeout(() => formRef.current?.requestSubmit(), 0);
          return;
        }
      } catch {
        // Kare henüz hazır değil; sonraki karede tekrar.
      }
      timer = window.setTimeout(() => void tick(), 250);
    };
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      .then(async (media) => {
        stream = media;
        if (stopped || !videoRef.current) return stop();
        videoRef.current.srcObject = media;
        await videoRef.current.play();
        void tick();
      })
      .catch(() => {
        setCameraError(true);
        setScanning(false);
      });
    return stop;
  }, [scanning]);

  return (
    <Card className="flex flex-col gap-3" data-testid="handover-entry">
      <h2 className="font-semibold">{t('handover.buyerTitle')}</h2>
      <p className="text-sm text-muted-foreground">{t('handover.buyerHint')}</p>
      {supported ? (
        scanning ? (
          <div className="flex flex-col gap-2">
            <video ref={videoRef} className="w-full rounded-md bg-black" muted playsInline />
            <Button type="button" variant="outline" onClick={() => setScanning(false)}>
              {t('handover.stopScan')}
            </Button>
          </div>
        ) : (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setCameraError(false);
              setScanning(true);
            }}
            data-testid="handover-scan"
          >
            {t('handover.scan')}
          </Button>
        )
      ) : null}
      {cameraError ? <Alert tone="warning">{t('handover.cameraError')}</Alert> : null}
      <form ref={formRef} action={action} className="flex flex-col gap-3">
        <Field id="handover-code" label={t('handover.pinLabel')} error={error}>
          <Input
            name="code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={80}
            required
            {...fieldAria('handover-code', error)}
            data-testid="handover-input"
          />
        </Field>
        <FormAlert state={state} />
        <SubmitButton variant="trust" data-testid="handover-submit">
          {t('handover.submit')}
        </SubmitButton>
      </form>
    </Card>
  );
}
