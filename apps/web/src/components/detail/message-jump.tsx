'use client';

/** "Mesaj": ileti alanına kaydırır ve odağı oraya alır; betik yoksa sayfa içi bağlantıdır. */
export function MessageJump({
  label,
  className,
}: {
  readonly label: string;
  readonly className: string;
}) {
  return (
    <a
      href="#contact-text"
      className={className}
      onClick={(event) => {
        const field = document.getElementById('contact-text');
        if (!field) return;
        event.preventDefault();
        field.scrollIntoView({ block: 'center' });
        field.focus({ preventScroll: true });
      }}
      data-testid="bar-message"
    >
      {label}
    </a>
  );
}
