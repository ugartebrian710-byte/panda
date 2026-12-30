import { Check, Copy } from 'lucide-react';
import { useState } from 'react';

interface CopyButtonProps {
  value: string;
  label?: string;
  className?: string;
}

export function CopyButton({ value, label, className = '' }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable in restricted context
    }
  };

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      aria-label={label ? `Copy ${label}` : `Copy ${value}`}
      className={`inline-flex items-center gap-1.5 rounded-md border border-[#222631] bg-[#111318] px-2 py-1 text-xs font-medium text-slate-300 hover:border-slate-500 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 ${className}`}
    >
      {copied ? (
        <Check className="h-3.5 w-3.5 text-emerald-400" />
      ) : (
        <Copy className="h-3.5 w-3.5 text-slate-400" />
      )}
      <span>{copied ? 'Copied' : label || 'Copy'}</span>
    </button>
  );
}
