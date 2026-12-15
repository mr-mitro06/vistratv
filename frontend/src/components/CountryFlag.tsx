import { Globe } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getCountryFlagUrl } from '../services/api';

interface CountryFlagProps {
  code: string;
  fallback?: string;
  className?: string;
}

export function CountryFlag({ code, className = 'w-4 h-3' }: CountryFlagProps) {
  const url = getCountryFlagUrl(code);
  const [failed, setFailed] = useState(!url);

  useEffect(() => {
    setFailed(!url);
  }, [url]);

  if (!url || failed) {
    return <Globe className="w-3.5 h-3.5 text-white/60 shrink-0" aria-hidden="true" />;
  }

  return (
    <img
      src={url}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={`inline-block rounded-[2px] object-cover shrink-0 grayscale-[35%] contrast-110 shadow-sm ${className}`}
    />
  );
}
