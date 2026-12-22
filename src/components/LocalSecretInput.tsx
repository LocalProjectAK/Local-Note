import type {CSSProperties, KeyboardEvent} from 'react';
import {Eye, EyeOff} from 'lucide-react';

interface LocalSecretInputProps {
  id: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  revealed: boolean;
  onToggleRevealed?: () => void;
  toggleAriaLabel?: string;
  onEnter?: () => void;
  placeholder?: string;
  autoFocus?: boolean;
  disabled?: boolean;
  className?: string;
}

function supportsWebkitTextSecurity(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.CSS !== 'undefined' &&
    typeof window.CSS.supports === 'function' &&
    window.CSS.supports('-webkit-text-security', 'disc')
  );
}

/**
 * Masked input for local-only Web Crypto passphrases/PINs.
 * Uses CSS `-webkit-text-security: disc` on Chromium/WebKit so browsers and
 * password managers do not trigger "Create a strong password" or autofill UI.
 */
export function LocalSecretInput({
  id,
  name,
  value,
  onChange,
  revealed,
  onToggleRevealed,
  toggleAriaLabel,
  onEnter,
  placeholder,
  autoFocus,
  disabled,
  className = '',
}: LocalSecretInputProps) {
  const canUseTextSecurity = supportsWebkitTextSecurity();
  const inputType = revealed || canUseTextSecurity ? 'text' : 'password';
  const inputStyle = {
    WebkitTextSecurity: revealed ? 'none' : canUseTextSecurity ? 'disc' : 'none',
  } as CSSProperties;

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.nativeEvent.isComposing && onEnter) {
      e.preventDefault();
      onEnter();
    }
  };

  const inputElement = (
    <input
      id={id}
      name={name}
      type={inputType}
      style={revealed || canUseTextSecurity ? inputStyle : undefined}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={handleKeyDown}
      placeholder={placeholder}
      autoFocus={autoFocus}
      disabled={disabled}
      autoComplete="off"
      spellCheck={false}
      autoCapitalize="none"
      autoCorrect="off"
      data-lpignore="true"
      data-1p-ignore="true"
      data-bwignore="true"
      data-form-type="other"
      className={className}
    />
  );

  if (!onToggleRevealed) {
    return inputElement;
  }

  return (
    <div className="relative">
      {inputElement}
      <button
        type="button"
        onClick={onToggleRevealed}
        aria-label={toggleAriaLabel ?? (revealed ? 'Hide passphrase' : 'Show passphrase')}
        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
      >
        {revealed ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
      </button>
    </div>
  );
}
