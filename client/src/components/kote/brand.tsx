/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */
import { useRef, useState, type ButtonHTMLAttributes } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Info, MessageCircle } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { APP_NAME, CREDIT } from '@shared/credits';

export const FORT_IMAGE = '/manus-storage/public/async-images/pWg3fNN3VUuFsa20XFXplW/image-1.webp';

const CREDIT_LINE_PREFIX = CREDIT.line.slice(0, CREDIT.line.length - CREDIT.url.length);

function CreditLine() {
  return (
    <span className="credit-line">
      {CREDIT_LINE_PREFIX}
      <a href={CREDIT.url} target="_blank" rel="noopener noreferrer" aria-label={`${CREDIT.url} (opens in new tab)`}>
        {CREDIT.url}
        <ArrowUpRight size={12} aria-hidden="true" />
      </a>
    </span>
  );
}

function ContactLine() {
  return (
    <a href={CREDIT.contact.link} target="_blank" rel="noopener noreferrer" aria-label={`Chat with ${CREDIT.name} on WhatsApp`}>
      {CREDIT.contact.label}: {CREDIT.contact.whatsapp}
    </a>
  );
}

export function FortMark({ className = '' }: { className?: string }) {
  return <svg className={className} viewBox="0 0 32 36" fill="none" aria-hidden="true"><path d="M3 3h6v6h4V3h6v6h4V3h6v27a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V3Z" fill="currentColor" /><path d="M12 33V23a4 4 0 1 1 8 0v10" fill="var(--bg)" /><path d="M3 15h26M3 24h7M22 24h7M9 9v6M22 9v6" stroke="var(--bg)" strokeOpacity=".25" strokeWidth="1" /></svg>;
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return <Link to="/" className="brand" aria-label={`${APP_NAME} home`}><FortMark />{!compact && <><span>{APP_NAME}</span><span className="brand-kannada" lang="kn">ಕೋಟೆ</span></>}</Link>;
}

export function Credit({ compact = false }: { compact?: boolean }) {
  if (compact) return <CompactCredit />;

  return <div className="credit"><CreditLine /><ContactLine /></div>;
}

function CompactCredit() {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const suppressFocusOpenRef = useRef(false);
  const closePopover = () => {
    suppressFocusOpenRef.current = true;
    setOpen(false);
    window.requestAnimationFrame(() => {
      triggerRef.current?.focus();
      suppressFocusOpenRef.current = false;
    });
  };
  return (
    <Popover open={open} onOpenChange={(nextOpen) => { if (nextOpen) setOpen(true); else closePopover(); }}>
      <PopoverTrigger asChild>
        <button ref={triggerRef} className="credit-popover-trigger" type="button" aria-label="Show Kote credit and WhatsApp contact" onFocus={() => { if (!suppressFocusOpenRef.current) setOpen(true); }}>
          <Info size={17} aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="credit-popover-content" side="right" align="end" onCloseAutoFocus={(event) => event.preventDefault()}>
        <div className="credit-popover-copy">
          <CreditLine />
          <ContactLine />
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function WhatsAppButton({ floating = false, compact = false }: { floating?: boolean; compact?: boolean }) {
  const className = floating ? 'whatsapp-floating' : compact ? 'btn btn-outline whatsapp-compact' : 'btn btn-outline';
  return <a className={className} href={CREDIT.contact.link} target="_blank" rel="noopener noreferrer" aria-label={`Chat with ${CREDIT.name} on WhatsApp`} title={compact ? `${CREDIT.contact.label}: ${CREDIT.contact.whatsapp}` : undefined}><MessageCircle size={floating ? 24 : 18} aria-hidden="true" />{!floating && !compact && 'Chat on WhatsApp'}</a>;
}

export function Severity({ level }: { level: string }) {
  const l = level?.toLowerCase() || 'info';
  return <span className={`severity severity-${l}`}><span aria-hidden="true" className={`severity-shape shape-${l}`} />{level || 'Info'}</span>;
}

export function Button({ children, className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button className={`btn ${className || 'btn-primary'}`} {...props}>{children}</button>;
}

export async function api<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api/v1${path}`, { credentials: 'include', ...options, headers: { 'Content-Type': 'application/json', ...options.headers } });
  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('json') ? await response.json() : await response.text();
  if (!response.ok) {
    const error = new Error(data?.error?.message || data?.message || 'We couldn’t complete that request. Please try again.');
    Object.assign(error, { status: response.status, fields: data?.error?.fields });
    throw error;
  }
  return data;
}
